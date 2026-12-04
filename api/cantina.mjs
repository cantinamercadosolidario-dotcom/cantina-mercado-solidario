const paymentMethods = ['Pix','Dinheiro','Cartão de crédito','Cartão de débito'];
const statuses = ['Aguardando pagamento','Em preparo','Pronto','Entregue','Cancelado','Estornado'];
const seed = {products:[],orders:[],expenses:[],closes:[],customers:[],purchases:[],tasks:[],repasses:[],cashOpen:false,openingFloat:0,event:'',next:1,workNext:1};
const clean = (value,size) => typeof value==='string' ? value.trim().slice(0,size) : '';
const checked = (condition,message,status=400) => {
  if (!condition) throw Object.assign(new Error(message),{status});
};
const publicItem = ({id,name,price,qty}) => ({id,name,price,qty});
const publicOrder = ({id,items,status}) => ({id,items:items.map(publicItem),status});
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const date = () => new Date().toISOString();
function send(data,status=200) {
  return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
function getStore(env) {
  const url=env.SUPABASE_URL;
  const key=env.SUPABASE_SERVICE_ROLE_KEY;
  checked(url&&key&&env.SUPABASE_PUBLISHABLE_KEY&&env.CANTINA_OWNER_EMAIL,'Configuração da hospedagem incompleta.',503);
  const prefix=new URL(url).origin;
  async function rest(table,{filter={},method='GET',body,prefer}={}) {
    const endpoint=new URL('/rest/v1/'+table,prefix);
    for (const [name,value] of Object.entries(filter)) endpoint.searchParams.set(name,value);
    const response=await fetch(endpoint,{
      method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',
        ...(prefer?{Prefer:prefer}:{})},body:body===undefined?undefined:JSON.stringify(body)
    });
    if (!response.ok) throw new Error('Supabase REST '+response.status);
    const raw=await response.text();
    return raw?JSON.parse(raw):[];
  }
  async function auth(path,{token,body}={}) {
    const response=await fetch(new URL('/auth/v1/'+path,prefix),{
      method:body?'POST':'GET',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',
        ...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined
    });
    if (response.status===429) checked(false,'Muitas tentativas de login. Aguarde antes de tentar novamente.',429);
    return response.ok?response.json():null;
  }
  const bucket='cantina-produtos';
  const photoBase=prefix+'/storage/v1/object/public/'+bucket+'/';
  async function uploadPhoto(data) {
    const filename=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
      byte=>byte.toString(16).padStart(2,'0')).join('')+'.jpg';
    const storage=(path,options)=>fetch(new URL('/storage/v1/'+path,prefix),{
      ...options,headers:{apikey:key,Authorization:'Bearer '+key,...options.headers}
    });
    const upload=()=>storage('object/'+bucket+'/'+filename,{
      method:'POST',headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400','x-upsert':'true'},body:data
    });
    let response=await upload();
    if (response.status===400 || response.status===404) {
      // Storage can report a missing bucket as HTTP 400 on object uploads.
      const bucketResponse=await storage('bucket/'+bucket,{method:'GET'});
      if (bucketResponse.status===400 || bucketResponse.status===404) {
        const created=await storage('bucket',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id:bucket,name:bucket,public:true,allowed_mime_types:['image/jpeg'],file_size_limit:350000})});
        if (!created.ok && created.status!==409) throw new Error('Supabase Storage bucket '+created.status);
        response=await upload();
      }
    }
    if (!response.ok) throw new Error('Supabase Storage upload '+response.status);
    return photoBase+filename;
  }
  return {rest,auth,photoBase,uploadPhoto};
}
async function identity(request,env,db) {
  const header=request.headers.get('authorization')||'';
  if (!header.startsWith('Bearer ')) return null;
  const user=await db.auth('user',{token:header.slice(7)});
  const email=user?.email?.toLowerCase();
  if (!user?.id||!email||!user.email_confirmed_at) return null;
  const role=email===env.CANTINA_OWNER_EMAIL.trim().toLowerCase()?'owner':
    (await db.rest('cantina_roles',{filter:{email:'eq.'+email,select:'role'}}))[0]?.role;
  return {id:user.id,email,name:clean(user.user_metadata?.full_name,80)||email,role};
}
const manager = person => person?.role==='owner' || person?.role==='gestao';
async function current(db) {
  const filter={id:'eq.1',select:'revision,body'};
  let [row]=await db.rest('cantina_state',{filter});
  if (!row) {
    await db.rest('cantina_state',{method:'POST',body:{id:1,revision:0,body:seed},prefer:'resolution=ignore-duplicates,return=minimal'});
    [row]=await db.rest('cantina_state',{filter});
  }
  return {revision:row.revision,state:row.body};
}
async function persist(db,revision,state) {
  const bytes=new TextEncoder().encode(JSON.stringify(state)).length;
  checked(bytes<=1_700_000,'O limite de dados desta instalação foi atingido.',413);
  const rows=await db.rest('cantina_state',{filter:{id:'eq.1',revision:'eq.'+revision,select:'revision'},
    method:'PATCH',body:{revision:revision+1,body:state},prefer:'return=representation'});
  return rows.length===1;
}
function available(state,id) {
  const stock=state.products.find(product=>product.id===id)?.stock ?? 0;
  return stock-state.orders.filter(order=>order.status==='Aguardando pagamento')
    .flatMap(order=>order.items).filter(item=>item.id===id).reduce((sum,item)=>sum+item.qty,0);
}
function menuState(state) {
  return {...seed,cashOpen:state.cashOpen,projectPhotos:state.projectPhotos||[],products:state.products.map(({id,name,category,price,active,photo})=>
    ({id,name,category,price,active,photo,stock:Math.max(0,available(state,id))}))};
}
function staffState(state) {
  const publicState=menuState(state);
  return {...publicState,products:publicState.products.map(product=>({...product,stock:state.products.find(item=>item.id===product.id).stock})),orders:state.orders.map(order=>({...publicOrder(order),customerName:order.customerName,
    method:order.method,paidBy:order.paidBy,paidAt:order.paidAt,paymentNote:order.paymentNote})),
    event:state.event};
}
function lines(state,items) {
  checked(Array.isArray(items)&&items.length>0&&items.length<=50,'Selecione os produtos.');
  const ids=new Set();
  return items.map(({id,qty})=>{
    checked(Number.isSafeInteger(id)&&Number.isSafeInteger(qty)&&qty>0&&qty<=99&&!ids.has(id),'Confira as quantidades.');
    ids.add(id);
    const product=state.products.find(item=>item.id===id);
    checked(product?.active&&available(state,id)>=qty,'O estoque mudou. Confira as quantidades e tente novamente.',409);
    return {id,name:product.name,price:product.price,cost:product.cost,qty};
  });
}
function receive(state,order,args,person) {
  checked(paymentMethods.includes(args.method),'Selecione a forma de pagamento.');
  for (const item of order.items) {
    const product=state.products.find(itemProduct=>itemProduct.id===item.id);
    checked(product?.stock>=item.qty,'Estoque insuficiente para fechar esta comanda.',409);
    product.stock-=item.qty;
  }
  Object.assign(order,{method:args.method,paidAt:date(),paidBy:person.name,paidById:person.id,
    paymentNote:clean(args.note,120),status:'Em preparo'});
}
function change(state,action,args,person) {
  checked(state.cashOpen,'A cantina está com o caixa fechado.',409);
  if (action==='order') {
    const token=clean(args.token,80);
    checked(/^[a-f0-9]{48}$/.test(token),'Atualize a página para fazer o pedido.');
    const prior=[...state.orders,...state.closes.flatMap(close=>close.orders)].find(item=>item.token===token);
    if (prior) return {reply:publicOrder(prior),unchanged:true};
    const name=clean(args.name,80);
    const digits=clean(args.phone,25).replace(/\D/g,'');
    const phone=digits.length===10||digits.length===11?'55'+digits:digits;
    checked(name&&/^55[1-9]{2}[2-9]\d{7,8}$/.test(phone),'Informe nome e telefone com DDD.');
    checked(state.orders.filter(order=>order.status==='Aguardando pagamento'&&order.customerPhone===phone).length<3,
      'Há três pedidos deste telefone aguardando pagamento.',409);
    checked(state.orders.filter(order=>order.status==='Aguardando pagamento').length<100,
      'A fila está cheia. Aguarde ou fale com a cantina.',409);
    const order={id:state.next++,items:lines(state,args.items),status:'Aguardando pagamento',createdAt:date(),customerName:name,customerPhone:phone,token};
    const customer=state.customers.find(customer=>customer.phone===phone);
    if (customer) {customer.name=name;customer.orderCount++;}
    else state.customers.unshift({name,phone,orderCount:1});
    state.orders.push(order);
    return {reply:publicOrder(order)};
  }
  checked(person?.role,'Faça login com uma conta autorizada.',403);
  if (action==='counter') {
    const token=clean(args.token,80);
    checked(/^[a-f0-9]{48}$/.test(token),'Atualize a página para registrar a venda.');
    const previous=state.orders.find(order=>order.counterToken===token&&order.paidById===person.id);
    if (previous) return {unchanged:true};
    const order={id:state.next++,items:lines(state,args.items),createdAt:date(),channel:'Balcão',counterToken:token};
    receive(state,order,args,person);
    state.orders.push(order);
    return {};
  }
  const order=state.orders.find(item=>item.id===args.id);
  checked(order,'Comanda não encontrada.',404);
  if (action==='pay') {
    checked(order.status==='Aguardando pagamento','A comanda já foi atualizada.',409);
    receive(state,order,args,person);
  } else if (action==='cancel') {
    checked(order.status==='Aguardando pagamento','Só comandas sem pagamento podem ser canceladas.',409);
    order.status='Cancelado';
  } else if (action==='next') {
    checked(args.expected===order.status&&['Em preparo','Pronto'].includes(order.status),'A comanda já foi atualizada.',409);
    order.status=order.status==='Em preparo'?'Pronto':'Entregue';
  } else if (action==='refund') {
    checked(manager(person)&&order.method&&order.status!=='Estornado','O estorno exige acesso de gestão.',403);
    const reason=clean(args.reason,120);
    checked(reason,'Informe o motivo do estorno.');
    if (args.restock===true) {
      for (const item of order.items) {
        const product=state.products.find(product=>product.id===item.id);
        checked(product,'Produto não encontrado para devolução.',409);
        product.stock+=item.qty;
      }
    }
    order.refund={reason,at:date(),by:person.name,byId:person.id,restock:args.restock===true};
    order.status='Estornado';
  } else checked(false,'Operação desconhecida.',404);
  return {};
}
const record = value => value && typeof value==='object' && !Array.isArray(value);
const text = (value,max) => typeof value==='string' && value.length<=max;
const cents = value => Number.isSafeInteger(value)&&value>=0&&value<=999999999;
function validateState(state,photoBase) {
  const validPhoto=photo=>typeof photo==='string'&&photo.startsWith(photoBase)&&/^[a-f0-9]{64}\.jpg$/.test(photo.slice(photoBase.length));
  const lists=['products','orders','expenses','closes','customers','purchases','tasks','repasses'];
  checked(record(state)&&lists.every(key=>Array.isArray(state[key]))&&typeof state.cashOpen==='boolean'&&
    Number.isSafeInteger(state.next)&&state.next>0&&Number.isSafeInteger(state.workNext)&&state.workNext>0,
    'Formato do arquivo de dados inválido.');
  checked(state.projectPhotos==null || Array.isArray(state.projectPhotos)&&state.projectPhotos.length<=3&&
    state.projectPhotos.every(item=>record(item)&&validPhoto(item.photo)&&text(item.caption,100)),
    'Há fotos inválidas na galeria do projeto.');
  checked(state.products.every(product=>record(product)&&Number.isSafeInteger(product.id)&&product.id>0&&
    text(product.name,80)&&text(product.category,40)&&cents(product.price)&&product.price>0&&
    (product.cost==null||cents(product.cost))&&cents(product.stock)&&typeof product.active==='boolean'&&
    (product.photo==null || validPhoto(product.photo))),
    'Há produtos inválidos no arquivo.');
  checked(new Set(state.products.map(item=>item.id)).size===state.products.length,'Há produtos duplicados.');
  const orders=new Set();
  for (const group of [state,...state.closes]) {
    checked(record(group)&&text(group.event,80)&&(!group.businessDate||/^\d{4}-\d{2}-\d{2}$/.test(group.businessDate))&&
      Array.isArray(group.orders)&&Array.isArray(group.expenses),
      'Há caixas inválidos no arquivo.');
    checked(group.orders.every(order=>{
      if (!record(order)||!Number.isSafeInteger(order.id)||order.id<=0||order.id>=state.next||orders.has(order.id)) return false;
      orders.add(order.id);
      return statuses.includes(order.status)&&(!order.method||[...paymentMethods,'Cartão'].includes(order.method))&&
        Array.isArray(order.items)&&order.items.length>0&&order.items.every(item=>record(item)&&
          Number.isSafeInteger(item.id)&&item.id>0&&Number.isSafeInteger(item.qty)&&item.qty>0&&
          cents(item.price)&&text(item.name,80)&&(item.cost==null||cents(item.cost)));
    }), 'Há comandas inválidas no arquivo.');
    checked(group.expenses.every(expense=>record(expense)&&text(expense.description,100)&&cents(expense.amount)&&
      (!expense.method||paymentMethods.includes(expense.method))), 'Há despesas inválidas no arquivo.');
  }
  for (const [key,numeric] of [['customers',['orderCount']],['purchases',['id','qty']],['tasks',['id']],['repasses',['amount']]]) {
    checked(state[key].every(item=>record(item)&&numeric.every(field=>cents(item[field]))),'Há registros auxiliares inválidos.');
  }
  return state;
}
async function data(request,env,path) {
  const db=getStore(env);
  const person=await identity(request,env,db);
  const operator=Boolean(person?.role);
  const admin=manager(person);
  if (request.method==='GET') {
    if (path==='/api/session') return send({id:person?.id,name:person?.name,role:person?.role??null,signedIn:Boolean(person)});
    if (path==='/api/team') {
      checked(person?.role==='owner','A gestão de acessos exige o titular da conta.',403);
      return send({roles:await db.rest('cantina_roles',{filter:{select:'email,role',order:'email.asc'}})});
    }
    const {revision,state}=await current(db);
    if (path==='/api/menu') return send({data:menuState(state)});
    if (path==='/api/staff') {
      checked(operator,'Faça login com uma conta autorizada.',403);
      return send({revision,data:admin?state:staffState(state)});
    }
    if (path==='/api/backups') {
      checked(admin,'Acesso restrito à gestão.',403);
      const backups=await db.rest('cantina_backups',{filter:{select:'day,revision',order:'day.desc'}});
      return send({backups});
    }
    if (path==='/api/backup') {
      checked(admin,'Acesso restrito à gestão.',403);
      const day=new URL(request.url).searchParams.get('day');
      const old=day?(await db.rest('cantina_backups',{filter:{day:'eq.'+day,select:'revision,body'}}))[0]:null;
      checked(!day||old,'Cópia automática não encontrada.',404);
      return send({format:'cantina-v1',exportedAt:date(),revision:old?.revision??revision,data:old?old.body:state});
    }
    checked(false,'Página não encontrada.',404);
  }
  checked(request.method==='POST','Método não permitido.',405);
  checked(request.headers.get('origin')===new URL(request.url).origin,'Origem inválida.',403);
  checked(request.headers.get('content-type')?.startsWith('application/json'),'Formato inválido.',415);
  checked(Number(request.headers.get('content-length')||0)<=1_750_000,'Arquivo muito grande.',413);
  const body=await request.text();
  checked(new TextEncoder().encode(body).length<=1_750_000,'Arquivo muito grande.',413);
  const args=JSON.parse(body);
  checked(record(args),'Dados inválidos.');
  if (path==='/api/photo') {
    checked(admin,'Acesso restrito à gestão.',403);
    checked(typeof args.image==='string'&&args.image.length<=466672&&/^[A-Za-z0-9+/]+={0,2}$/.test(args.image),'Foto inválida ou muito grande.');
    const bytes=Uint8Array.from(atob(args.image),character=>character.charCodeAt(0));
    checked(bytes.length<=350000&&bytes.length>=32&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&
      bytes.at(-2)===255&&bytes.at(-1)===217,'Use uma imagem JPEG válida.');
    return send({photo:await db.uploadPhoto(bytes)});
  }
  if (path==='/api/login') {
    const email=clean(args.email,254).toLowerCase();
    const password=typeof args.password==='string'?args.password:'';
    checked(emailPattern.test(email)&&password&&password.length<=256,'Informe seu e-mail e sua senha.');
    const result=await db.auth('token?grant_type=password',{body:{email,password}});
    checked(result?.access_token,'Conta ou senha inválida.',401);
    return send({token:result.access_token});
  }
  if (path==='/api/team') {
    checked(person?.role==='owner','A gestão de acessos exige o titular da conta.',403);
    const email=clean(args.email,254).toLowerCase();
    checked(emailPattern.test(email)&&email!==person.email,'Informe um e-mail válido de outra pessoa.');
    if (args.role==='remove') await db.rest('cantina_roles',{method:'DELETE',filter:{email:'eq.'+email}});
    else {
      checked(['gestao','voluntario'].includes(args.role),'Perfil inválido.');
      await db.rest('cantina_roles',{method:'POST',body:{email,role:args.role},prefer:'resolution=merge-duplicates,return=minimal'});
    }
    return send({ok:true});
  }
  if (path==='/api/receipt') {
    checked(/^[a-f0-9]{48}$/.test(args.token||''),'Comanda inválida.');
    const {state}=await current(db);
    const order=[...state.orders,...state.closes.flatMap(close=>close.orders)].find(order=>order.token===args.token);
    checked(order,'Comanda não encontrada.',404);
    return send({order:publicOrder(order)});
  }
  if (path==='/api/state') {
    checked(admin,'Acesso restrito à gestão.',403);
    checked(Number.isSafeInteger(args.revision),'Versão inválida.');
    const next=validateState(args.data,db.photoBase);
    const {revision,state}=await current(db);
    checked(revision===args.revision,'Outra pessoa atualizou os dados. Confira a tela e tente novamente.',409);
    if (args.restore===true) {
      checked(!state.cashOpen,'Feche o caixa antes de restaurar uma cópia.',409);
      await db.rest('cantina_backups',{method:'POST',body:{day:'Antes da restauração '+date(),revision,body:state},prefer:'return=minimal'});
    }
    checked(await persist(db,revision,next),'Outra pessoa atualizou os dados. Confira a tela e tente novamente.',409);
    return send({revision:revision+1,data:next});
  }
  const action=path.slice('/api/'.length);
  checked(['order','pay','cancel','next','counter','refund'].includes(action),'Página não encontrada.',404);
  if (action!=='order') checked(operator,'Faça login com uma conta autorizada.',403);
  for (let attempt=0;attempt<5;attempt++) {
    const {revision,state}=await current(db);
    const result=change(state,action,args,person);
    if (result.unchanged || await persist(db,revision,state)) {
      return send(action==='order'?{order:result.reply}:{ok:true});
    }
  }
  return send({error:'O caixa está ocupado. Aguarde e tente de novo.'},409);
}

export async function handle(request,env,path=new URL(request.url).pathname) {
  try {return await data(request,env,path);}
  catch (error) {
    if (!error.status && !(error instanceof SyntaxError)) console.error(error.message);
    return send({error:error.status?error.message:error instanceof SyntaxError?'Dados inválidos.':'Serviço indisponível. Tente novamente.'},error.status??(error instanceof SyntaxError?400:503));
  }
}

export default async function handler(req,res) {
  const origin=new URL('https://'+req.headers.host).origin;
  const parsed=new URL(req.url,origin);
  const action=parsed.searchParams.get('action') || parsed.pathname.split('/').at(-1);
  const path='/api/'+action;
  const headers=new Headers();
  for (const [key,value] of Object.entries(req.headers)) {
    if (value!==undefined) headers.set(key,Array.isArray(value)?value.join(','):value);
  }
  const body=['GET','HEAD'].includes(req.method)?undefined:
    typeof req.body==='string'?req.body:JSON.stringify(req.body??{});
  const request=new Request(new URL(path,origin),{method:req.method,headers,body});
  const response=await handle(request,process.env,path);
  for (const [key,value] of response.headers) res.setHeader(key,value);
  res.status(response.status).send(await response.text());
}
