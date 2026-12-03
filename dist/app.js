const key = 'cantina-demo-v1';
const initial = {
  products: [
    {id:1,name:'Coxinha',category:'Salgados',price:650,cost:280,stock:25,active:true},
    {id:2,name:'Pão de queijo',category:'Salgados',price:450,cost:180,stock:20,active:true},
    {id:3,name:'Bolo de chocolate',category:'Doces',price:700,cost:320,stock:8,active:true},
    {id:4,name:'Suco de laranja',category:'Bebidas',price:550,cost:210,stock:5,active:true}
  ],
  orders:[], expenses:[], closes:[], event:'Culto de domingo', next:1
};
const app = document.querySelector('#app');
let state = read();
let cart = {};
let latest;
const routes = new Map([
  ['#cardapio',null],['#dashboard','Dashboard'],['#pedidos','Pedidos'],
  ['#estoque','Produtos'],['#financeiro','Financeiro']
]);
function currentRoute() {
  if (location.hash==='#painel') return '#pedidos';
  return routes.has(location.hash) ? location.hash : '#cardapio';
}
let tab = routes.get(currentRoute());
let view = tab ? 'painel' : 'cardapio';
const methods = ['Pix','Dinheiro','Cartão de crédito','Cartão de débito'];
const legacyCard = 'Cartão';
const paymentLabel = method => method===legacyCard ? 'Cartão sem modalidade' : method;
const reportMethods = [...methods,legacyCard];
const currency = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const money = cents => currency.format(cents/100);
const number = order => '#' + String(order.id).padStart(3,'0');
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const subtotal = items => items.reduce((total,item) => total + item.price * item.qty,0);
function read() {
  const saved = JSON.parse(localStorage.getItem(key) || 'null') || structuredClone(initial);
  saved.products = saved.products.map(product => {
    const example = initial.products.find(item => item.id===product.id);
    return {cost:example?.cost ?? null,stock:example?.stock ?? 0,...product};
  });
  return saved;
}
function save() {
  localStorage.setItem(key,JSON.stringify(state));
  render();
}
function reserved(id) {
  return state.orders.filter(order => order.status==='Aguardando pagamento')
    .flatMap(order => order.items).filter(item => item.id===id)
    .reduce((sum,item) => sum+item.qty,0);
}
const available = product => Math.max(0,product.stock-reserved(product.id));
function selected() {
  return state.products.filter(product => product.active && available(product)>0 && cart[product.id]>0)
    .map(product => ({...product,qty:Math.min(cart[product.id],available(product))}));
}
function menu() {
  const items = selected();
  const order = state.orders.find(item => item.id===latest);
  return `<section class="hero"><p class="eyebrow">Cantina aberta · Demonstração</p><h1>O que vamos pedir?</h1><p>Escolha no cardápio e pague no balcão com a senha do pedido.</p></section>
  <div class="grid"><section><h2>Cardápio</h2><div class="cards">${state.products.map(product => `<article class="card">
    <div class="symbol" aria-hidden="true">${({Salgados:'🥐',Doces:'🍰',Bebidas:'🥤'})[product.category] || '🍴'}</div>
    <small class="muted">${escape(product.category)}</small><h3>${escape(product.name)}</h3>
    <div class="row spread"><span class="money">${money(product.price)}</span><button data-add="${product.id}" ${product.active && available(product)>(cart[product.id]||0)?'':'disabled'} aria-label="${product.active && available(product)?'Adicionar ':'Esgotado: '}${escape(product.name)}">${product.active && available(product)?'Adicionar':'Esgotado'}</button></div>
  </article>`).join('')}</div></section><aside class="card"><h2>Seu pedido</h2>
  ${order ? `<div class="notice" role="status"><strong>${number(order)}</strong> · ${order.status}<br>${order.status==='Aguardando pagamento'?'Informe a senha no balcão.':''}</div>` : ''}
  ${items.map(item => `<p class="row spread"><span>${item.qty} × ${escape(item.name)}</span><button class="alt" data-remove="${item.id}" aria-label="Remover uma unidade de ${escape(item.name)}">−</button></p>`).join('') || '<p class="muted">Adicione itens do cardápio.</p>'}
  <p class="row spread"><strong>Total</strong><strong>${money(subtotal(items))}</strong></p><button data-send ${items.length?'':'disabled'}>Enviar pedido</button></aside></div>`;
}
function queue() {
  return state.orders.slice().reverse().map(order => `<article class="card">
    <div class="row spread"><h3>${number(order)} · ${order.status}</h3><strong>${money(subtotal(order.items))}</strong></div>
    <p>${order.items.map(item => `${item.qty} × ${escape(item.name)}`).join(' · ')}</p>
    ${order.method ? `<p class="muted">Pago com ${paymentLabel(order.method)}</p>` : ''}
    ${order.status==='Aguardando pagamento' ? `<form data-pay="${order.id}"><select name="method" aria-label="Forma de pagamento">${methods.map(method => `<option>${method}</option>`).join('')}</select><button>Confirmar pagamento</button><button class="alt" type="button" data-cancel="${order.id}">Cancelar pedido</button></form>` : ''}
    ${['Em preparo','Pronto'].includes(order.status) ? `<button data-next="${order.id}">${order.status==='Pronto'?'Marcar como entregue':'Marcar como pronto'}</button>` : ''}
  </article>`).join('') || '<p class="card">Os pedidos enviados aparecem aqui.</p>';
}
function productFields(product={}) {
  const amount = cents => cents == null ? '' : (cents/100).toFixed(2);
  return `<label>Nome<input name="name" required maxlength="80" value="${escape(product.name||'')}"></label>
  <label>Categoria<select name="category">${['Salgados','Doces','Bebidas','Outros'].map(category=>`<option ${product.category===category?'selected':''}>${category}</option>`).join('')}</select></label>
  <label>Preço de venda (R$)<input name="price" type="number" min=".01" max="9999" step=".01" required value="${amount(product.price)}"></label>
  <label>Custo unitário (R$)<input name="cost" type="number" min="0" max="9999" step=".01" required value="${amount(product.cost)}"></label>
  <label>Estoque físico<input name="stock" type="number" min="${reserved(product.id)}" max="99999" step="1" required value="${product.stock ?? 0}"></label>`;
}
function products() {
  return `<p class="muted">Pedidos aguardando pagamento reservam unidades. Ao confirmar o pagamento, as unidades saem do estoque físico.</p>
    <article class="card"><h2>Novo produto</h2><form id="product">${productFields()}<button>Cadastrar</button></form></article>` +
    state.products.map(product => `<article class="card"><h3>${escape(product.name)}</h3>
      <p>${available(product)} disponíveis · ${reserved(product.id)} reservadas · ${product.active?'À venda':'Venda pausada'}</p>
      <form data-product="${product.id}">${productFields(product)}<button>Salvar produto</button><button type="button" class="alt" data-toggle="${product.id}">${product.active?'Pausar venda':'Disponibilizar'}</button></form></article>`).join('');
}
function report(orders,expenses) {
  const paid=orders.filter(order=>order.method);
  const rows=new Map();
  const methodsTotal=Object.fromEntries(reportMethods.map(method=>[method,0]));
  for (const order of paid) {
    methodsTotal[order.method]+=subtotal(order.items);
    for (const item of order.items) {
      const row=rows.get(item.id)||{name:item.name,qty:0,revenue:0,cost:0,missing:false};
      row.qty+=item.qty;
      row.revenue+=item.price*item.qty;
      row.missing ||= item.cost==null;
      row.cost+=(item.cost ?? 0)*item.qty;
      rows.set(item.id,row);
    }
  }
  const products=[...rows.values()].sort((a,b)=>b.qty-a.qty);
  const sales=Object.values(methodsTotal).reduce((sum,amount)=>sum+amount,0);
  const spent=expenses.reduce((sum,expense)=>sum+expense.amount,0);
  const cost=products.reduce((sum,product)=>sum+product.cost,0);
  const missing=products.some(product=>product.missing);
  return {paid,products,methodsTotal,sales,spent,cost,missing,gross:sales-cost};
}
const metric = (label,value) => `<div class="card">${label}<strong>${value}</strong></div>`;
const knownMoney = (value,missing) => missing ? 'Sem custo registrado' : money(value);
function totals(orders,expenses) {
  const r=report(orders,expenses);
  return `<div class="metrics">${metric('Faturamento',money(r.sales))}${metric('Despesas adicionais',money(r.spent))}
  ${metric('Custo dos itens vendidos',knownMoney(r.cost,r.missing))}
  ${metric('Resultado após despesas',knownMoney(r.gross-r.spent,r.missing))}</div>
  <p>${reportMethods.filter(method=>method!==legacyCard || r.methodsTotal[method]).map(method=>paymentLabel(method)+' '+money(r.methodsTotal[method])).join(' · ')}</p>`;
}
function productReport(orders,expenses) {
  const r=report(orders,expenses);
  return r.products.length ? `<div class="scroll"><table><thead><tr><th>Produto</th><th>Unidades</th><th>Receita</th><th>Custo médio/un.</th><th>Custo total</th><th>Lucro bruto</th><th>Margem</th></tr></thead>
  <tbody>${r.products.map(row=>`<tr><th scope="row">${escape(row.name)}</th><td>${row.qty}</td><td>${money(row.revenue)}</td>
  <td>${knownMoney(row.cost/row.qty,row.missing)}</td><td>${knownMoney(row.cost,row.missing)}</td><td>${knownMoney(row.revenue-row.cost,row.missing)}</td>
  <td>${row.missing?'—':((row.revenue-row.cost)*100/row.revenue).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'}</td></tr>`).join('')}</tbody></table></div>` : '<p>Os produtos aparecem aqui assim que houver pedidos pagos.</p>';
}
function dashboard() {
  const all=[state,...state.closes];
  const r=report(all.flatMap(event=>event.orders),all.flatMap(event=>event.expenses));
  const low=state.products.filter(product=>product.active && available(product)<=5);
  const pending=state.orders.filter(order=>order.status==='Aguardando pagamento');
  return `<h2>Todos os eventos</h2><div class="metrics">
  ${metric('Faturamento geral',money(r.sales))}${metric('Pedidos pagos',r.paid.length)}
  ${metric('Ticket médio',money(r.paid.length?r.sales/r.paid.length:0))}
  ${metric('Lucro bruto',knownMoney(r.gross,r.missing))}
  ${metric('Resultado após despesas',knownMoney(r.gross-r.spent,r.missing))}
  ${metric('Pedidos aguardando pagamento',pending.length)}</div>
  <article class="card"><h2>Estoque baixo</h2>${low.length?low.map(product=>`<p>${escape(product.name)} · ${available(product)} disponíveis</p>`).join(''):'<p>Nenhum produto à venda com 5 unidades ou menos.</p>'}</article>
  <article class="card"><h2>Produtos mais vendidos</h2>${productReport(all.flatMap(event=>event.orders),[])}</article>`;
}
function cash() {
  const pending = state.orders.filter(order => order.status==='Aguardando pagamento').length;
  return `<article class="card"><div class="row spread"><h2>${escape(state.event)}</h2></div>${totals(state.orders,state.expenses)}<p>${pending} pedido(s) aguardando pagamento</p></article>
    <article class="card"><h2>Entradas do evento</h2>${state.orders.filter(order=>order.method).map(order=>`<p class="row spread"><span>Pedido ${number(order)} · ${paymentLabel(order.method)}</span><strong>${money(subtotal(order.items))}</strong></p>`).join('') || '<p>Nenhum pagamento confirmado.</p>'}</article>
    <article class="card"><h2>Rentabilidade por produto</h2>${productReport(state.orders,state.expenses)}</article><h2>Despesas adicionais</h2><p class="muted">Registre despesas que ainda não estão no custo unitário dos produtos.</p><form class="card" id="expense"><input name="description" placeholder="Descrição da despesa" aria-label="Descrição da despesa" maxlength="100" required><input name="amount" placeholder="Valor em R$" aria-label="Valor da despesa em reais" type="number" min=".01" max="9999" step=".01" required><button>Registrar despesa</button></form>
    ${state.expenses.map(expense=>`<p class="card">${escape(expense.description)} · ${money(expense.amount)}</p>`).join('')}
    <form class="card" id="close"><input name="event" placeholder="Nome do próximo evento" aria-label="Nome do próximo evento" maxlength="80" required><button ${state.orders.some(order=>!['Entregue','Cancelado'].includes(order.status))?'disabled':''}>Fechar caixa e abrir próximo</button><small>Entregue ou cancele os pedidos em aberto antes de fechar.</small></form>
    ${state.closes.map(close=>`<article class="card"><h3>${escape(close.event)} · Caixa fechado</h3>${totals(close.orders,close.expenses)}${productReport(close.orders,close.expenses)}</article>`).join('')}`;
}
const sections={Dashboard:dashboard,Pedidos:queue,Produtos:products,Financeiro:cash};
const labels={Dashboard:'Dashboard',Pedidos:'Pedidos',Produtos:'Produtos e estoque',Financeiro:'Financeiro'};
function render() {
  for (const link of document.querySelectorAll('[data-route]')) {
    if (link.hash===currentRoute()) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  const pending = state.orders.filter(order=>order.status==='Aguardando pagamento').length;
  const badge = document.querySelector('#pending-count');
  badge.hidden=!pending;
  badge.textContent=String(pending);
  badge.setAttribute('aria-label',pending+' aguardando pagamento');
  const exportButtons = `<div class="row export-bar"><button class="alt" data-export="pdf">Exportar PDF</button>${view==='painel' && tab==='Financeiro'?'<button data-export="xlsx">Exportar planilha (.xlsx)</button>':''}<span class="export-status" role="status"></span></div>`;
  app.innerHTML = exportButtons + (view==='cardapio' ? menu() : `<section class="hero"><p class="eyebrow">Painel da equipe · Demonstração</p><h1>${labels[tab]}</h1><p>Dados deste navegador</p></section>${sections[tab]()}`);
}
document.addEventListener('click',event=>{
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.export) downloadReport(button);
  if (data.add) {cart[data.add]=(cart[data.add]||0)+1;render();}
  if (data.remove) {cart[data.remove]--;render();}
  if ('send' in data) {
    state=read();
    const items=selected();
    const requested=Object.values(cart).reduce((sum,quantity)=>sum+quantity,0);
    if (items.reduce((sum,item)=>sum+item.qty,0)!==requested) {
      cart=Object.fromEntries(items.map(item=>[item.id,item.qty]));
      window.alert('O estoque mudou. Confira as quantidades disponíveis antes de enviar.');
      return render();
    }
    if (!items.length) return render();
    latest=state.next++;
    sessionStorage.setItem('cantina-latest',latest);
    state.orders.push({id:latest,items,createdAt:new Date().toISOString(),status:'Aguardando pagamento'});
    cart={};save();
  }
  if (data.toggle || data.next || data.cancel) {
    state=read();
    const product=state.products.find(item=>item.id===Number(data.toggle));
    const order=state.orders.find(item=>item.id===Number(data.next || data.cancel));
    if (product) product.active=!product.active;
    if (data.cancel && order?.status==='Aguardando pagamento') order.status='Cancelado';
    if (data.next && order?.status==='Em preparo') order.status='Pronto';
    else if (data.next && order?.status==='Pronto') order.status='Entregue';
    save();
  }
});
app.addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.target;
  const fields=new FormData(form);
  const value=name=>String(fields.get(name)||'').trim();
  state=read();
  if (form.dataset.pay) {
    const order=state.orders.find(item=>item.id===Number(form.dataset.pay));
    if (order?.status==='Aguardando pagamento' && methods.includes(value('method'))) {
      const enough=order.items.every(item=>state.products.find(product=>product.id===item.id)?.stock>=item.qty);
      if (!enough) return window.alert('Ajuste o estoque físico antes de confirmar este pedido.');
      for (const item of order.items) {
        const product=state.products.find(product=>product.id===item.id);
        product.stock-=item.qty;
      }
      order.method=value('method');
      order.paidAt=new Date().toISOString();
      order.status='Em preparo';
    }
  }
  if (form.id==='product' || form.dataset.product) {
    const id=Number(form.dataset.product);
    const existing=state.products.find(product=>product.id===id);
    const stock=Number(value('stock'));
    if (!value('name') || !Number.isInteger(stock) || stock<reserved(id)) {
      return window.alert('Confira o nome e mantenha estoque suficiente para os pedidos reservados.');
    }
    const fields={name:value('name'),category:value('category'),price:Math.round(Number(value('price'))*100),cost:Math.round(Number(value('cost'))*100),stock};
    if (existing) Object.assign(existing,fields);
    else state.products.push({id:Math.max(0,...state.products.map(item=>item.id))+1,...fields,active:true});
  }
  if (form.id==='expense' && value('description')) state.expenses.push({description:value('description'),recordedAt:new Date().toISOString(),amount:Math.round(Number(value('amount'))*100)});
  if (form.id==='close' && value('event') && state.orders.every(order=>['Entregue','Cancelado'].includes(order.status))) {
    state.closes.unshift({event:state.event,closedAt:new Date().toISOString(),orders:state.orders,expenses:state.expenses});
    state.event=value('event');state.orders=[];state.expenses=[];
  }
  save();
});
latest=Number(sessionStorage.getItem('cantina-latest'));
const navigation = document.querySelector('#navigation');
const menuToggle = document.querySelector('#menu-toggle');
const menuClose = document.querySelector('#menu-close');
const overlay = document.querySelector('#menu-overlay');
const mobileHeader = document.querySelector('#mobile-header');
const content = document.querySelector('#workspace-content');
const mobileLayout = window.matchMedia('(max-width: 879px)');
function setMenu(open,restoreFocus=true) {
  open = open && mobileLayout.matches;
  const wasOpen = navigation.classList.contains('is-open');
  navigation.classList.toggle('is-open',open);
  menuToggle.setAttribute('aria-expanded',String(open));
  overlay.hidden=!open;
  mobileHeader.inert=open;
  content.inert=open;
  document.body.classList.toggle('menu-open',open);
  if (open) menuClose.focus();
  else if (wasOpen && restoreFocus && mobileLayout.matches) menuToggle.focus();
}
menuToggle.addEventListener('click',()=>setMenu(true));
for (const control of [menuClose,overlay]) control.addEventListener('click',()=>setMenu(false));
mobileLayout.addEventListener('change',()=>setMenu(false,false));
document.addEventListener('keydown',event=>{
  if (!navigation.classList.contains('is-open')) return;
  if (event.key==='Escape') {
    setMenu(false);
    return;
  }
  if (event.key!=='Tab') return;
  const first=navigation.querySelector('a');
  const last=navigation.querySelector('a[href="#financeiro"]');
  if (event.shiftKey && document.activeElement===first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement===last) {
    event.preventDefault();
    first.focus();
  }
});
function showPage() {
  tab=routes.get(currentRoute());
  view=tab?'painel':'cardapio';
  setMenu(false,false);
  render();
  const heading=app.querySelector('h1');
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
  window.scrollTo(0,0);
}
navigation.addEventListener('click',event=>{
  const link=event.target.closest('a');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.hash===location.hash || link.hash===currentRoute() && !location.hash) {
    event.preventDefault();
    showPage();
  }
});
window.addEventListener('hashchange',showPage);
window.addEventListener('storage',event=>{if(event.key===key){state=read();render();}});
render();
