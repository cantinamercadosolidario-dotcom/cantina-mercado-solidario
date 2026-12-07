const key = 'cantina-demo-v1';
const initial = {
  products: [
    {id:1,name:'Coxinha',category:'Salgados',price:650,cost:280,stock:25,active:true},
    {id:2,name:'Pão de queijo',category:'Salgados',price:450,cost:180,stock:20,active:true},
    {id:3,name:'Bolo de chocolate',category:'Doces',price:700,cost:320,stock:8,active:true},
    {id:4,name:'Suco de laranja',category:'Bebidas',price:550,cost:210,stock:5,active:true}
  ],
  orders:[], expenses:[], closes:[], event:'', cashOpen:false, openingFloat:0, customers:[], next:1
};
const app = document.querySelector('#app');
let state = read();
let cart = {};
let latest;
let customerDraft={name:'',phone:''};
let queueFilter='abertas';
let orderSearch='';
let volunteerPreview=false;
let routeBeforePreview='';
let counterAttempt;
const productSearch={cardapio:'',estoque:''};
const routes = new Map([
  ['#cardapio',null],['#dashboard','Dashboard'],['#pedidos','Pedidos'],
  ['#estoque','Produtos'],['#financeiro','Financeiro'],['#caixa','Caixa'],['#clientes','Clientes'],
  ['#compras','Compras'],['#pendencias','Pendências'],['#administracao','Administração']
]);
function currentRoute() {
  if (hosted) {
    if (!teamPage) return '#cardapio';
    if (!canManage()||volunteerPreview) {
      if (location.hash==='#caixa') return '#caixa';
      if (!volunteerPreview&&location.hash==='#dashboard'&&serverState?.sharedDashboard?.widgets.length) return '#dashboard';
      return '#pedidos';
    }
    if (!routes.get(location.hash)) return location.hash==='#painel'?'#pedidos':'#dashboard';
  }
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
  const saved=hosted ? (serverState?structuredClone(serverState):{...structuredClone(initial),products:[]}) :
    JSON.parse(localStorage.getItem(key)||'null')||structuredClone(initial);
  return normalize(saved);
}
function normalize(saved) {
  saved.cashOpen ??= Boolean(saved.event);
  saved.openingFloat ??= 0;
  saved.customers ??= [];
  saved.purchases ??= [];
  saved.tasks ??= [];
  saved.workNext ??= 1;
  saved.repasses ??= [];
  saved.projectPhotos ??= [];
  saved.products = saved.products.map(product => {
    const example = !hosted && initial.products.find(item => item.id===product.id);
    return {cost:example?.cost ?? null,stock:example?.stock ?? 0,...product};
  });
  return saved;
}
function save() {
  if (hosted) {
    if (canManage()) return onlineAction('state',{revision:serverRevision,data:state});
    return undefined;
  }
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
const menuCategories=['Refrigerantes','Lanches','Chocolates','Chicletes','Salgados','Doces','Bebidas','Outros'];
const categoryName=product=>product.category?.trim()||'Outros';
const categoryKey=name=>name.trim().toLocaleLowerCase('pt-BR');
const searchKey=value=>categoryKey(value).normalize('NFD').replace(/\p{Diacritic}/gu,'');
function searchProducts(kind) {
  return `<label class="product-search">Buscar produto<input type="search" data-product-search="${kind}" value="${escape(productSearch[kind])}" placeholder="Nome ou categoria" maxlength="80"></label>
    <p class="card muted" data-search-empty role="status" hidden>Nenhum produto encontrado.</p>`;
}
function applyProductSearch(input) {
  const terms=searchKey(input.value).split(/\s+/).filter(Boolean);
  let visible=0;
  for (const item of app.querySelectorAll('[data-search-product]')) {
    const haystack=searchKey(item.dataset.searchProduct);
    item.hidden=!terms.every(term=>haystack.includes(term));
    if (!item.hidden) visible++;
  }
  for (const section of app.querySelectorAll('.menu-category')) section.hidden=!section.querySelector('[data-search-product]:not([hidden])');
  for (const link of app.querySelectorAll('[data-category-jump]')) {
    link.hidden=Boolean(document.getElementById('menu-category-'+link.dataset.categoryJump)?.parentElement.hidden);
  }
  const shortcuts=app.querySelector('.category-shortcuts');
  if (shortcuts) shortcuts.hidden=!shortcuts.querySelector('button:not([hidden])');
  app.querySelector('[data-search-empty]').hidden=visible>0;
}
const productSearchText=product=>escape(product.name+' '+categoryName(product));
const lowStockProducts=()=>state.products.filter(product=>product.active && available(product)<=5);
function stockWarning() {
  const low=lowStockProducts();
  if (!low.length) return '';
  return `<aside class="notice stock-warning"><strong>Estoque baixo</strong>
    <p>${low.slice(0,6).map(product=>`${escape(product.name)} · ${available(product)} disponíveis`).join(' | ')}
    ${low.length>6?` · +${low.length-6} produtos`:''}</p></aside>`;
}
function categorizeProducts() {
  const groups=new Map();
  for (const product of state.products) {
    const name=categoryName(product);
    const key=categoryKey(name);
    if (!groups.has(key)) groups.set(key,{name,key,products:[]});
    groups.get(key).products.push(product);
  }
  return [...groups.values()];
}
const examplePhotos=new Map([['refrigerantes','refrigerante'],['refrigerante','refrigerante'],['bebidas','refrigerante'],
  ['lanches','lanche'],['lanche','lanche'],['chocolates','chocolate'],['chocolate','chocolate'],
  ['chicletes','chiclete'],['chiclete','chiclete'],['salgados','salgado']]);
function productPhoto(product,key) {
  const name=searchKey(product.name);
  const example=name.includes('pao de queijo')?'pao-de-queijo':examplePhotos.get(key)||'salgado';
  return `<figure class="product-photo"><img src="${escape(product.photo||'/produtos/'+example+'.webp')}" alt="" loading="lazy" decoding="async">
    ${product.photo?'':'<figcaption>Imagem ilustrativa</figcaption>'}</figure>`;
}
function menuProducts() {
  const groups=categorizeProducts();
  if (!groups.length) return '<p class="card muted">O cardápio ainda está sendo preparado.</p>';
  const shortcuts=groups.length>1?`<nav class="category-shortcuts" aria-label="Categorias do cardápio">
    ${groups.map(({name},index)=>`<button class="alt" type="button" data-category-jump="${index}">${escape(name)}</button>`).join('')}
  </nav>`:'';
  return searchProducts('cardapio')+shortcuts+groups.map(({name,key,products},index)=>`<section class="menu-category" aria-labelledby="menu-category-${index}">
    <h3 id="menu-category-${index}" tabindex="-1">${escape(name)}</h3><div class="cards">
    ${products.map(product=>`<article class="card product-card" data-search-product="${productSearchText(product)}">
      ${productPhoto(product,key)}
      <h4>${escape(product.name)}</h4>
      <div class="row spread"><span class="money">${money(product.price)}</span><button data-add="${product.id}" ${state.cashOpen && product.active && available(product)>(cart[product.id]||0)&&(cart[product.id]||0)<99?'':'disabled'} aria-label="${product.active && available(product)?'Adicionar ':'Esgotado: '}${escape(product.name)}">${product.active && available(product)?'Adicionar':'Esgotado'}</button></div>
    </article>`).join('')}</div></section>`).join('');
}
function projectCard() {
  const photos=state.projectPhotos||[];
  return `<section id="project-card" class="project-feature" tabindex="-1" aria-label="Conheça o Mercado Solidário">
    <div class="project-player">
      <video class="project-video" poster="/projeto/mercado-solidario.jpg" playsinline preload="none" aria-label="Vídeo do Mercado Solidário">
        <source src="/projeto/mercado-solidario.mp4" type="video/mp4">
      </video>
      <button type="button" class="project-play" data-project-play aria-label="Assistir ao vídeo: Conheça o Mercado Solidário">
        <span class="project-play-icon" aria-hidden="true">▶</span>
      </button>
    </div>
    <div id="project-details">
      <div class="project-content">
        <h2>Sobre o projeto</h2>
        <p>Essa cantina apoia o Mercado Solidário no cuidado com famílias da nossa comunidade.</p>
        <blockquote>“Há maior felicidade em dar do que em receber.” <span>Atos 20:35</span></blockquote>
        ${photos.length?`<h2>Mural de fotos</h2><div class="project-gallery">${photos.map(({photo,caption})=>`<figure><img src="${escape(photo)}" alt="${escape(caption||'Registro do Mercado Solidário')}" loading="lazy" decoding="async">
          ${caption?`<figcaption>${escape(caption)}</figcaption>`:''}</figure>`).join('')}</div>`:''}
      </div>
    </div>
  </section>`;
}
const receiptDirections=new Map([
  ['Aguardando pagamento','Pague no balcão informando esta senha.'],
  ['Em preparo','Pagamento registrado. Seu pedido está sendo preparado.'],
  ['Pronto','Seu pedido está pronto. Informe a senha no balcão para retirar.'],
  ['Entregue','Seu pedido foi entregue. Obrigado por apoiar a cantina!'],
  ['Cancelado','Seu pedido foi cancelado. Se precisar, fale com a cantina.'],
  ['Estornado','O pagamento foi estornado. Se precisar, fale com a cantina.']
]);
function customerReceipt(order) {
  const status=order.status==='Pronto'?'Pronto para retirar':order.status;
  return `<section class="notice customer-receipt" aria-labelledby="receipt-heading-${order.id}">
    <h3 id="receipt-heading-${order.id}">Pedido <strong>${number(order)}</strong></h3>
    <div role="status"><span class="order-status ${orderStatusClass.get(order.status)||''}">${escape(status)}</span>
      <p>${escape(receiptDirections.get(order.status)||'Confira seu pedido no balcão.')}</p></div>
    <p class="muted">${order.items.map(item=>`${item.qty} × ${escape(item.name)}`).join(' · ')} · <strong>${money(subtotal(order.items))}</strong></p>
  </section>`;
}
const customerNavIcons={
  menu:'<path d="M5 3h12a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V5a2 2 0 0 1 1-2zm0 14h14M8 7h7m-7 4h7"/>',
  cart:'<path d="M2 4h3l3 12h11l3-9H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="m14 14-2.6-2.4a1.4 1.4 0 0 1 2-2l.6.5.6-.5a1.4 1.4 0 0 1 2 2Z"/>',
  orders:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 4h6"/>',
  project:'<path d="m2 11 10-8 10 8M5 10v11h14V10m-7 8-2.7-2.5a1.5 1.5 0 0 1 2.2-2.1l.5.5.5-.5a1.5 1.5 0 0 1 2.2 2.1z"/>',
  donation:'<path d="M12 12 8 8a2.4 2.4 0 0 1 3.4-3.4l.6.6.6-.6A2.4 2.4 0 0 1 16 8zM3 11v4l5 5h3v-3l-4-4H5m16-2v4l-5 5h-3v-3l4-4h2"/>'
};
function customerNavigation(quantity,orders,route) {
  const entries=[
    ['menu','Cardápio','cardapio',''],
    ['cart','Carrinho','seu-pedido',quantity||''],
    ['orders','Meus pedidos','meus-pedidos',orders.some(order=>order.status==='Pronto')?'!':''],
    ['project','Nosso projeto','project-card',''],
    ['donation','Contribuir','contribuir','']
  ];
  return `<nav class="customer-bottom-nav" aria-label="Menu do cardápio">
    ${entries.map(([icon,label,id,badge])=>`<a href="#${id}" ${route===id?'aria-current="page"':''} class="${icon==='cart'&&quantity?'cart-filled':''}">
      <span class="customer-nav-icon"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${customerNavIcons[icon]}</svg>
      ${badge?`<small aria-label="${icon==='orders'?'Pedido pronto':badge+' itens no carrinho'}">${badge}</small>`:''}</span><span>${label}</span></a>`).join('')}
  </nav>`;
}
function contribution() {
  const pix=state.donationPix;
  let details='<p>O Pix para contribuições ainda não está disponível neste cardápio.</p>';
  if (pix) {
    const qr=qrcode(0,'M');
    qr.addData(pix);
    qr.make();
    details=`<p>Recebedor: <strong>${escape(state.donationRecipient)}</strong></p>
      <img src="${qr.createDataURL(4,16)}" alt="QR Code Pix para contribuir com o Mercado Solidário">
      <label>Pix copia e cola<input readonly value="${escape(pix)}"></label>
      <button type="button" data-copy-donation>Copiar Pix</button> <span role="status" data-donation-status></span>`;
  }
  return `<section class="card customer-donation" id="contribuir"><h2>Contribuir via Pix</h2>
    <p>Sua contribuição ajuda a cuidar de famílias da nossa comunidade. Use o balcão para pagar sua comanda.</p>${details}</section>`;
}
const customerPages=new Set(['seu-pedido','meus-pedidos','project-card','contribuir']);
function customerPage() {
  const route=location.hash.slice(1);
  return customerPages.has(route)?route:'cardapio';
}
function menu() {
  const items=selected();
  const quantity=items.reduce((sum,item)=>sum+item.qty,0);
  const orders=hosted?[activeReceipt,...orderHistory.map(entry=>entry.order)].filter(Boolean):
    [state,...state.closes].flatMap(event=>event.orders).filter(order=>order.id===latest);
  const distinct=[...new Map(orders.map(order=>[order.id,order])).values()];
  const route=customerPage();
  const back='<a class="customer-back" href="#cardapio">← Voltar ao cardápio</a>';
  let content;
  if (route==='seu-pedido') {
    content=`<h1>Carrinho</h1><section class="card" id="seu-pedido"><h2>Seu pedido</h2>
  ${items.map(item => `<div class="row spread order-cart-line"><span>${item.qty} × ${escape(item.name)}</span>
    <div class="row"><button class="alt" type="button" data-remove="${item.id}" aria-label="Remover uma unidade de ${escape(item.name)}">−</button>
    <button class="alt" type="button" data-add="${item.id}" ${state.cashOpen&&available(state.products.find(product=>product.id===item.id))>item.qty&&item.qty<99?'':'disabled'} aria-label="Acrescentar uma unidade de ${escape(item.name)}">+</button></div></div>`).join('') || '<p class="muted">Adicione itens do cardápio.</p>'}
  <p class="row spread"><strong>Total</strong><strong>${money(subtotal(items))}</strong></p>
  ${state.cashOpen && items.length ? `<form id="customer-order" class="order-form">
    <label>Seu nome<input name="customerName" autocomplete="name" required maxlength="80" value="${escape(customerDraft.name)}"></label>
    <label>Telefone com DDD<input name="phone" type="tel" autocomplete="tel" required maxlength="24" value="${escape(customerDraft.phone)}"></label>
    <small class="muted">A cantina usa seu nome e telefone para identificar o pedido e entrar em contato.${hosted?'':' Na demonstração, use dados fictícios.'}</small>
    <button>Enviar pedido</button></form>` : !state.cashOpen ? '<p class="notice">A cantina recebe pedidos quando o caixa está aberto.</p>' : ''}
    ${items.length?'<p class="muted">Depois de enviar o pedido, pague no balcão com a sua senha.</p>':'<a class="contact-link" href="#cardapio">Escolher produtos</a>'}</section>`;
  } else if (route==='meus-pedidos') {
    const inProgress=distinct.filter(order=>!finalOrder(order));
    const finished=distinct.filter(finalOrder);
    content=`<h1>Meus pedidos</h1><p class="muted">Pedidos feitos neste navegador.</p>
      ${inProgress.length?`<h2>Em andamento</h2>${inProgress.map(customerReceipt).join('')}`:''}
      ${finished.length?`<h2>Finalizados</h2>${finished.map(customerReceipt).join('')}`:''}
      ${distinct.length?'':'<p class="card">Você ainda não tem pedidos neste navegador.</p>'}`;
  } else if (route==='project-card') {
    content=`<h1>Mercado Solidário</h1>${projectCard()}`;
  } else if (route==='contribuir') {
    content=`<h1>Contribuir</h1><p>Ajude o Mercado Solidário a cuidar de famílias da nossa comunidade.</p>${contribution()}`;
  } else {
    content=`<section class="hero menu-hero customer-menu-hero">
      <p class="eyebrow">${state.cashOpen?'Cantina aberta':'Cantina fechada'}</p>
      <h1>Cardápio</h1><p>${state.cashOpen?'Monte seu pedido e pague no balcão com a senha.':'Consulte os produtos. Os pedidos começam quando a cantina abrir.'}</p>
      </section>
      <a class="project-teaser" href="#project-card">
        <span class="project-teaser-cover" aria-hidden="true"><img src="/projeto/mercado-solidario.jpg" alt=""><span>▶</span></span>
        <span><strong>Conheça o Mercado Solidário</strong><small>Assista ao vídeo</small></span>
        <span class="project-teaser-arrow" aria-hidden="true">→</span>
      </a>
      <div class="customer-products">${menuProducts()}</div>
      ${quantity?`<a class="customer-cart-summary" href="#seu-pedido"><span>Revisar pedido <small>${quantity} ${quantity===1?'item':'itens'}</small></span><strong>${money(subtotal(items))}</strong></a>`:''}`;
  }
  return `<div class="customer-page ${route==='cardapio'?'customer-menu':''}">${route==='cardapio'?'':back}${content}</div>${customerNavigation(quantity,distinct,route)}`;
}

const finalOrder = order => ['Entregue','Cancelado','Estornado'].includes(order.status);
function applyOrderSearch() {
  const query=orderSearch.trim().replace(/^#\s*/,'');
  const hasQuery=orderSearch.trim()!=='';
  let visible=0;
  for (const card of app.querySelectorAll('[data-order-number]')) {
    card.hidden=hasQuery?(!/^\d+$/.test(query)||Number(query)!==Number(card.dataset.orderNumber)):card.dataset.orderGroup!==queueFilter;
    if (!card.hidden) visible++;
  }
  const empty=app.querySelector('[data-order-empty]');
  empty.hidden=visible>0;
  empty.textContent=hasQuery?'Nenhuma comanda com essa senha.':queueFilter==='finalizadas'?'Nenhuma comanda finalizada neste caixa.':'Nenhuma comanda em aberto.';
}
const orderStatusClass = new Map([
  ['Aguardando pagamento','is-waiting'],['Em preparo','is-preparing'],['Pronto','is-ready'],
  ['Entregue','is-paid'],['Estornado','is-refunded'],['Cancelado','is-cancelled']
]);
function orderItemEditor(order) {
  if (!hosted||order.status!=='Aguardando pagamento') return '';
  const choices=state.products.filter(product=>product.active&&available(product)>0&&
    (order.items.find(item=>item.id===product.id)?.qty??0)<99);
  return `<details class="order-item-editor"><summary>Adicionar item</summary>
    ${choices.length?`<form data-add-order-item="${order.id}">
      <label>Produto<select name="productId" required><option value="">Selecione</option>
      ${choices.map(product=>{const price=order.items.find(item=>item.id===product.id)?.price??product.price;
        return `<option value="${product.id}">${escape(product.name)} · ${money(price)}</option>`;}).join('')}</select></label>
      <label>Quantidade<input type="number" name="qty" min="1" max="99" value="1" required></label>
      <button type="submit">Adicionar à comanda</button>
    </form>`:'<p class="muted">Nenhum produto disponível para adicionar.</p>'}</details>`;
}
function queue() {
  const open=state.orders.filter(order=>!finalOrder(order));
  const closed=state.orders.filter(finalOrder);
  const display=[...open,...closed.slice().reverse()];
  const switcher=`<div class="card queue-overview"><div><h2>Fila do balcão</h2>
    <p class="muted">${state.cashOpen?`Caixa aberto · ${escape(state.event)}`:'Caixa fechado'}</p></div>
    <div class="row" aria-label="Filtrar comandas"><button type="button" data-queue-filter="abertas" aria-pressed="${queueFilter==='abertas'}">Abertas · ${open.length}</button>
    <button type="button" data-queue-filter="finalizadas" aria-pressed="${queueFilter==='finalizadas'}">Finalizadas · ${closed.length}</button></div><label class="order-search">Buscar pela senha<input data-order-search type="search" inputmode="numeric" placeholder="Ex.: 023" maxlength="12" value="${escape(orderSearch)}"></label></div>`;
  return switcher+stockWarning()+counterForm()+display.map(order => `<article class="card queue-card" data-order-number="${order.id}" data-order-group="${finalOrder(order)?'finalizadas':'abertas'}">
    <div class="row spread"><h3 class="order-id">${number(order)} <span class="order-status ${orderStatusClass.get(order.status)||''}">${order.status}</span></h3><strong>${money(subtotal(order.items))}</strong></div>
    <p>${order.items.map(item => `${item.qty} × ${escape(item.name)}`).join(' · ')}</p>
    ${order.customerName ? `<p>Cliente: ${escape(order.customerName)}</p>` : ''}
    ${order.method ? `<p class="muted">${order.status==='Estornado'?'Pagamento estornado':'Comanda fechada'} · ${paymentLabel(order.method)}${order.paidBy?' · '+escape(order.paidBy):''}</p>` : ''}
    ${orderItemEditor(order)}
    ${order.status==='Aguardando pagamento' ? `<form data-pay="${order.id}" data-pay-total="${subtotal(order.items)}"><label>Forma de pagamento<select name="method" required><option value="">Selecione</option>${methods.map(method => `<option>${method}</option>`).join('')}</select></label>
    ${hosted?'':'<label>Recebido por<input name="operator" maxlength="80" autocomplete="name" required></label>'}
    <label>Observação (opcional)<input name="paymentNote" maxlength="120"></label><button>Fechar comanda</button><button class="alt" type="button" data-cancel="${order.id}">Cancelar comanda</button></form>` : ''}
    ${hosted&&canManage()&&!volunteerPreview&&order.method&&order.status!=='Estornado'?`<details><summary>Estornar venda</summary><form data-refund="${order.id}"><label>Motivo<input name="reason" maxlength="120" required></label><label><input type="checkbox" name="restock"> Devolver ao estoque</label><button type="submit" class="alt">Confirmar estorno</button></form></details>`:''}
    ${['Em preparo','Pronto'].includes(order.status) ? `<button data-next="${order.id}">${order.status==='Pronto'?'Marcar como entregue':'Marcar como pronto'}</button>` : ''}
  </article>`).join('')+'<p class="card muted" data-order-empty role="status" hidden></p>';
}
function productFields(product={}) {
  const amount = cents => cents == null ? '' : (cents/100).toFixed(2);
  return `<label>Nome<input name="name" required maxlength="80" value="${escape(product.name||'')}"></label>
  <label>Categoria<input name="category" list="product-categories" maxlength="40" required placeholder="Ex.: Lanches" value="${escape(product.category||'')}"></label>
  <label>Preço de venda (R$)<input name="price" type="number" min=".01" max="9999" step=".01" required value="${amount(product.price)}"></label>
  <label>Custo unitário (R$)<input name="cost" type="number" min="0" max="9999" step=".01" required value="${amount(product.cost)}"></label>
  <label>Estoque físico<input name="stock" type="number" min="${reserved(product.id)}" max="99999" step="1" required value="${product.stock ?? 0}"></label>
  ${hosted?`<label>Foto do produto<input name="photo" type="file" accept="image/*"></label>
    ${product.photo?`<label class="remove-photo"><input name="removePhoto" type="checkbox"> Remover foto atual</label>`:''}`:''}`;
}
function products() {
  const suggestions=new Map(menuCategories.map(name=>[categoryKey(name),name]));
  for (const {key,name} of categorizeProducts()) if (!suggestions.has(key)) suggestions.set(key,name);
  return `<datalist id="product-categories">${[...suggestions.values()].map(name=>`<option value="${escape(name)}"></option>`).join('')}</datalist>
    <p class="muted">Pedidos aguardando pagamento reservam unidades. Ao confirmar o pagamento, as unidades saem do estoque físico.</p>
    <article class="card"><h2>Novo produto</h2><p class="muted">Escolha uma categoria sugerida ou digite uma nova.</p><form id="product">${productFields()}<button>Cadastrar</button></form></article>` +
    stockWarning()+(state.products.length?searchProducts('estoque'):'')+
    state.products.map(product => `<article class="card" data-search-product="${productSearchText(product)}"><h3>${escape(product.name)}</h3>
      <p>${available(product)} disponíveis · ${reserved(product.id)} reservadas · ${product.active?'À venda':'Venda pausada'}</p>
      <form data-product="${product.id}">${productFields(product)}<button>Salvar produto</button><button type="button" class="alt" data-toggle="${product.id}">${product.active?'Pausar venda':'Disponibilizar'}</button></form></article>`).join('');
}
function report(orders,expenses) {
  const paid=orders.filter(order=>order.method&&order.status!=='Estornado');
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
function customerRanking(paid) {
  const names=new Map(state.customers.map(customer=>[customer.phone,customer.name]));
  const customers=new Map();
  for (const order of paid) {
    if (!order.customerPhone) continue;
    const customer=customers.get(order.customerPhone)||{
      name:names.get(order.customerPhone)||order.customerName||'Cliente',count:0,spent:0
    };
    customer.count++;
    customer.spent+=subtotal(order.items);
    customers.set(order.customerPhone,customer);
  }
  return [...customers.values()].sort((a,b)=>b.count-a.count||b.spent-a.spent||a.name.localeCompare(b.name,'pt-BR')).slice(0,5);
}
function barChart(title,values,format,empty='Sem dados neste período.') {
  const max=Math.max(1,...values.map(([,value])=>value));
  return `<article class="card dashboard-chart"><h2>${title}</h2>${values.length?`<ul>
    ${values.map(([name,value])=>`<li><div class="row spread"><span>${escape(name)}</span><strong>${format(value)}</strong></div>
      <div class="chart-track" aria-hidden="true"><span style="width:${Math.round(value*100/max)}%"></span></div></li>`).join('')}
    </ul>`:`<p class="muted">${empty}</p>`}</article>`;
}
function dailyReceipts(orders) {
  const days=new Map();
  for (const order of orders) {
    const paidAt=order.paidAt||order.createdAt;
    if (!paidAt||!Number.isFinite(Date.parse(paidAt))) continue;
    const day=cashDay.format(new Date(paidAt));
    days.set(day,(days.get(day)||0)+subtotal(order.items));
  }
  return [...days].sort(([a],[b])=>a.localeCompare(b)).slice(-7).map(([day,amount])=>[dayLabel(day),amount]);
}
const dashboardOptions=[
  ['recebimentos','Recebimentos por dia'],['produtos','Produtos mais vendidos'],
  ['clientes','Clientes campeões (nome e pedidos pagos)'],['estoque','Alertas de estoque baixo']
];
function dashboardSettings() {
  if (!hosted||profile.role!=='owner') return '';
  const enabled=state.volunteerWidgets||[];
  return `<details class="card dashboard-settings"><summary>O que o voluntário pode ver</summary>
    <p>As opções abaixo valem para todas as contas de voluntário.</p>
    <form id="dashboard-widgets"><fieldset><legend>Indicadores compartilhados</legend>
    ${dashboardOptions.map(([key,label])=>`<label><input type="checkbox" name="widget" value="${key}" ${enabled.includes(key)?'checked':''}> ${label}</label>`).join('')}
    </fieldset><button>Salvar visibilidade</button></form></details>`;
}
function volunteerDashboard() {
  const data=state.sharedDashboard;
  const sections=[
    data.recebimentos&&barChart('Recebimentos por dia',data.recebimentos.map(([day,value])=>[dayLabel(day),value]),money),
    data.produtos&&barChart('Produtos mais vendidos',data.produtos.map(item=>[item.name,item.qty]),qty=>qty+' un.'),
    data.clientes&&barChart('Clientes campeões',data.clientes.map(item=>[item.name,item.count]),count=>count+(count===1?' pedido':' pedidos')),
    data.estoque&&`<article class="card"><h2>Estoque baixo</h2>${data.estoque.length?data.estoque.map(item=>`<p>${escape(item.name)} · ${item.stock} disponíveis</p>`).join(''):'<p>Nenhum item com estoque baixo.</p>'}</article>`
  ];
  return `<div class="dashboard-charts">${sections.filter(Boolean).join('')}</div>`;
}
function dashboard() {
  if (hosted&&!canManage()) return volunteerDashboard();
  const all=[state,...state.closes];
  const r=report(all.flatMap(event=>event.orders),all.flatMap(event=>event.expenses));
  const ranking=customerRanking(r.paid);
  const leader=r.products[0];
  const low=lowStockProducts();
  const pending=state.orders.filter(order=>order.status==='Aguardando pagamento');
  return `<div class="card queue-overview"><div><h2>${state.cashOpen?'Caixa aberto':'Caixa fechado'}</h2>
  <p class="muted">${state.cashOpen?escape(state.event):'Cadastre produtos e abra o caixa antes de começar o atendimento.'}</p></div>
  <div class="row"><a class="contact-link" href="${state.cashOpen?'#pedidos':'#caixa'}">${state.cashOpen?'Ver pedidos':'Abrir caixa'}</a>
  <a class="secondary-link" href="#estoque">Produtos e estoque</a></div></div>
  ${dashboardSettings()}
  <h2>Todos os eventos</h2><div class="metrics">
  ${metric('Faturamento geral',money(r.sales))}${metric('Pedidos pagos',r.paid.length)}
  ${metric('Ticket médio',money(r.paid.length?r.sales/r.paid.length:0))}
  ${metric('Lucro bruto',knownMoney(r.gross,r.missing))}
  ${metric('Resultado após despesas',knownMoney(r.gross-r.spent,r.missing))}
  ${metric('Pedidos aguardando pagamento',pending.length)}
  ${metric('Mais vendido',leader?`${escape(leader.name)} <span class="metric-unit">${leader.qty} un.</span>`:'Sem vendas')}</div>
  <div class="dashboard-charts">${barChart('Recebimentos por dia',dailyReceipts(r.paid),money)}
  ${barChart('Produtos mais vendidos por unidade',r.products.slice(0,5).map(item=>[item.name,item.qty]),qty=>qty+' un.')}</div>
  <article class="card"><h2>Estoque baixo</h2>${low.length?low.map(product=>`<p>${escape(product.name)} · ${available(product)} disponíveis</p>`).join(''):'<p>Nenhum produto à venda com 5 unidades ou menos.</p>'}</article>
  <article class="card"><h2>Produtos mais vendidos</h2>${productReport(all.flatMap(event=>event.orders),[])}</article>
  <article class="card"><h2>Clientes campeões</h2>
    <p class="muted">Por quantidade de pedidos pagos, com desempate pelo valor das compras.</p>
    ${ranking.length?`<div class="scroll"><table><thead><tr><th>Cliente</th><th>Pedidos pagos</th><th>Total em compras</th></tr></thead>
    <tbody>${ranking.map(customer=>`<tr><th scope="row">${escape(customer.name)}</th><td>${customer.count}</td><td>${money(customer.spent)}</td></tr>`).join('')}</tbody></table></div>`:
      '<p>O ranking aparece quando há vendas pagas com cliente identificado.</p>'}</article>`;
}
const cashDay = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
const dayLabel = day => day ? day.split('-').reverse().join('/') : 'Sem data registrada';
const closedDay = close => close.businessDate || (close.closedAt ? cashDay.format(new Date(close.closedAt)) : '');
const expectedCash = event => (event.openingFloat ?? 0) + report(event.orders,event.expenses).methodsTotal.Dinheiro
  - event.expenses.filter(expense=>expense.method==='Dinheiro').reduce((sum,expense)=>sum+expense.amount,0);
function cashReconciliation(event) {
  if (event.openingFloat == null) return '';
  const counted=event.countedCash;
  return `<p>Fundo inicial ${money(event.openingFloat)} · Dinheiro esperado ${money(expectedCash(event))}
    ${counted==null?'':` · Dinheiro contado ${money(counted)} · Diferença ${money(counted-expectedCash(event))}`}</p>`;
}
const operatorCashView=()=>hosted&&(volunteerPreview||!canManage());
const operatorRoute=hash=>hash==='#pedidos'||hash==='#caixa'||!volunteerPreview&&hash==='#dashboard'&&Boolean(serverState?.sharedDashboard?.widgets.length);
function cashTotals(orders,expenses) {
  if (!operatorCashView()) return totals(orders,expenses);
  const summary=report(orders,expenses);
  return `<div class="metrics">${metric('Recebimentos líquidos',money(summary.sales))}
    ${metric('Saídas registradas',money(summary.spent))}</div>
    <p>${reportMethods.filter(method=>summary.methodsTotal[method]).map(method=>`${paymentLabel(method)} ${money(summary.methodsTotal[method])}`).join(' · ')}</p>`;
}
function closeHistory() {
  const groups=new Map();
  for (const close of state.closes) {
    const day=closedDay(close);
    const today=cashDay.format(new Date());
    if (operatorCashView()&&day!==today&&(!close.closedAt||cashDay.format(new Date(close.closedAt))!==today)) continue;
    if (!groups.has(day)) groups.set(day,[]);
    groups.get(day).push(close);
  }
  return `<h2>${operatorCashView()?'Fechamentos de hoje':'Fechamentos por dia'}</h2>${groups.size ? [...groups].map(([day,closes])=>`
    <section class="card cash-section">
      <h3>${dayLabel(day)}</h3><div class="row report-fields">${hosted?'':'<label>Responsável pela emissão<input data-report-issuer maxlength="80" autocomplete="name" required></label>'}
      <button type="button" class="alt" data-export="pdf" data-cash-day="${escape(day)}">Gerar PDF diário</button><span class="export-status" role="status"></span></div>
      ${cashTotals(closes.flatMap(close=>close.orders),closes.flatMap(close=>close.expenses))}
      ${closes.map(close=>`<p><strong>${escape(close.event)}</strong></p>${cashReconciliation(close)}`).join('')}
    </section>`).join('') : '<p>Nenhum caixa fechado.</p>'}`;
}
const customerMenuURL = () => new URL(hosted?'/':'#cardapio',window.location.href).href;
function cashControl() {
  const menuURL=customerMenuURL();
  const qr=qrcode(0,'M');
  qr.addData(menuURL);
  qr.make();
  const inProgress=state.orders.some(order=>!['Entregue','Cancelado','Estornado'].includes(order.status));
  const control=state.cashOpen ? `<article class="card"><h2>Caixa aberto · ${escape(state.event)}</h2>
    ${cashTotals(state.orders,state.expenses)}${cashReconciliation(state)}
    ${state.openedBy?`<p>Aberto por ${escape(state.openedBy)} · ${dateLabel(state.openedAt)}</p>`:''}
    <form id="close">${hosted?'':'<label>Responsável pelo fechamento<input name="operator" maxlength="80" autocomplete="name" required></label>'}<label>Dinheiro contado (R$)<input name="countedCash" type="number" min="0" step=".01" max="999999" required></label>
      <button ${inProgress?'disabled':''}>Fechar caixa</button>
      ${inProgress?'<small>Entregue ou cancele os pedidos em aberto antes de fechar.</small>':''}</form></article>`
    : `<article class="card"><h2>Caixa fechado</h2>
      <form id="open"><label>Data<input name="businessDate" type="date" value="${cashDay.format(new Date())}" ${operatorCashView()?'readonly':''} required></label>
      <label>Nome do culto ou evento<input name="event" maxlength="80" placeholder="Ex.: Culto da manhã" required></label>
      ${hosted?'':'<label>Responsável pela abertura<input name="operator" maxlength="80" autocomplete="name" required></label>'}
      <label>Fundo de troco (R$)<input name="openingFloat" type="number" min="0" step=".01" max="999999" required value="0"></label><button>Abrir caixa</button></form></article>`;
  return `${control}${operatorCashView()?'':`<article class="card"><h2>QR code do cardápio</h2>
    <p>Escaneie ou abra o link do cardápio.${hosted?' Os pedidos aparecem na fila da equipe.':' Nesta demo, o acesso é privado e os pedidos ficam neste navegador.'}</p>
    <div class="qr-box"><img src="${qr.createDataURL(5,20)}" alt="QR code para abrir o cardápio"></div>
    <div class="row"><button type="button" data-copy-menu>Copiar link</button>
    <button type="button" class="alt" data-print-qr>Baixar imagem para imprimir</button>
    <a href="${escape(menuURL)}" target="_blank" rel="noopener">Abrir cardápio</a></div>
    <label class="menu-address">Link do cardápio<input type="url" readonly value="${escape(menuURL)}"></label>
    <p role="status" id="qr-action-status"></p></article>`}${closeHistory()}`;
}
function cash() {
  const pending=state.orders.filter(order=>order.status==='Aguardando pagamento').length;
  return `<article class="card"><h2>Relatório mensal</h2><p class="muted">Inclui os caixas fechados no mês selecionado.</p>
    <div class="row report-fields"><label>Mês<input data-report-month type="month" value="${cashDay.format(new Date()).slice(0,7)}" required></label>
    ${hosted?'':'<label>Responsável pela emissão<input data-report-issuer maxlength="80" autocomplete="name" required></label>'}
    <button type="button" class="alt" data-export="pdf" data-cash-month>Gerar PDF mensal</button>
    <button type="button" class="alt" data-export="xlsx" data-cash-month>Baixar planilha do mês</button><span class="export-status" role="status"></span></div></article>
    <article class="card"><h2>Planilha por período</h2><p class="muted">Selecione as datas dos caixas fechados.</p>
    <div class="row report-fields"><label>Data inicial<input data-report-start type="date" value="${cashDay.format(new Date()).slice(0,7)}-01" required></label>
    <label>Data final<input data-report-end type="date" value="${cashDay.format(new Date())}" required></label>
    <button type="button" class="alt" data-export="xlsx" data-cash-range>Baixar planilha do período</button><span class="export-status" role="status"></span></div></article>
    ${hosted?`<article class="card"><h2>Repasses ao Mercado Solidário</h2>
    <p class="muted">Registre o valor efetivamente repassado. O lançamento fica no histórico de repasses.</p>
    <form id="repasse"><label>Data<input type="date" name="day" value="${cashDay.format(new Date())}" required></label>
    <label>Valor (R$)<input type="number" name="amount" min=".01" max="999999" step=".01" required></label>
    <label>Observação<input name="description" maxlength="100"></label><button>Registrar repasse</button></form>
    ${state.repasses.map(item=>`<p>${escape(dayLabel(item.day))} · ${money(item.amount)} · ${escape(item.description||item.recordedBy||'')}</p>`).join('')}</article>`:''}
    ${state.cashOpen?`<article class="card"><h2>${escape(state.event)}</h2>${totals(state.orders,state.expenses)}<p>${pending} pedido(s) aguardando pagamento</p></article>
    <article class="card"><h2>Entradas do evento</h2>${state.orders.filter(order=>order.method).map(order=>`<p class="row spread"><span>Pedido ${number(order)} · ${paymentLabel(order.method)}</span><strong>${money(subtotal(order.items))}</strong></p>`).join('') || '<p>Nenhum pagamento confirmado.</p>'}</article>
    <article class="card"><h2>Rentabilidade por produto</h2>${productReport(state.orders,state.expenses)}</article>
    <h2>Despesas adicionais</h2><p class="muted">Registre despesas que ainda não estão no custo unitário dos produtos.</p>
    <form class="card" id="expense"><label>Descrição<input name="description" maxlength="100" required></label>
    <label>Valor (R$)<input name="amount" type="number" min=".01" max="9999" step=".01" required></label>
    <label>Forma de pagamento<select name="method">${methods.map(method=>`<option>${method}</option>`).join('')}</select></label><button>Registrar despesa</button></form>
    ${state.expenses.map(expense=>`<p class="card">${escape(expense.description)} · ${money(expense.amount)}${expense.method?' · '+paymentLabel(expense.method):''}</p>`).join('')}`
    : '<p class="notice">Abra o caixa para registrar vendas e despesas. <a href="#caixa">Ir para Caixa</a></p>'}
    ${closeHistory()}`;
}
let customerSearch='';
const normalizeCustomerSearch=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
function applyCustomerSearch() {
  const query=normalizeCustomerSearch(customerSearch);
  const digits=query.replace(/\D/g,'');
  let visible=0;
  for (const card of app.querySelectorAll('[data-customer-phone]')) {
    card.hidden=!(normalizeCustomerSearch(card.dataset.customerName).includes(query)||
      digits&&/^[\d+\s().-]+$/.test(query)&&card.dataset.customerPhone.includes(digits));
    if (!card.hidden) visible++;
  }
  app.querySelector('[data-customer-empty]').hidden=Boolean(visible);
}
function customers() {
  const history=new Map();
  for (const order of [...state.orders,...state.closes.flatMap(close=>close.orders)]) {
    if (!order.customerPhone) continue;
    if (!history.has(order.customerPhone)) history.set(order.customerPhone,[]);
    history.get(order.customerPhone).push(order);
  }
  return `<div class="card"><label>Buscar por nome ou telefone<input type="search" data-customer-search value="${escape(customerSearch)}"></label></div>
    <p class="card" data-customer-empty hidden>${state.customers.length?'Nenhum cliente encontrado.':'Quem fizer um pedido com nome e telefone aparece aqui.'}</p>`+
    state.customers.map(customer=>{
      const orders=(history.get(customer.phone)||[]).sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0));
      const last=orders.find(order=>Number.isFinite(Date.parse(order.createdAt)));
      return `<article class="card" data-customer-name="${escape(customer.name)}" data-customer-phone="${escape(customer.phone)}">
        <div class="row spread"><div><h2>${escape(customer.name)}</h2>
          <p>+${escape(customer.phone)} · ${customer.orderCount} pedido(s)</p>
          <p class="muted">${last?`Último pedido · ${dateLabel(last.createdAt)}`:'Último pedido sem data registrada'}</p></div>
          <a class="contact-link" href="https://wa.me/${encodeURIComponent(customer.phone)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir WhatsApp de ${escape(customer.name)}">WhatsApp</a></div>
        <details><summary>Histórico de pedidos</summary>${orders.length?`<ul>${orders.map(order=>`<li><strong>${number(order)}</strong> · ${Number.isFinite(Date.parse(order.createdAt))?dateLabel(order.createdAt):'Sem data'} · ${escape(order.status)} · ${money(subtotal(order.items))}<br>${order.items.map(item=>`${item.qty} × ${escape(item.name)}`).join(' · ')}</li>`).join('')}</ul>`:'<p>Nenhum pedido disponível no histórico.</p>'}</details>
        ${hosted?`<details><summary>Corrigir cadastro</summary><form data-customer-edit="${escape(customer.phone)}">
          <label>Nome<input name="name" value="${escape(customer.name)}" maxlength="80" required></label>
          <label>Telefone com DDD<input type="tel" name="phone" value="+${escape(customer.phone)}" maxlength="25" required></label>
          <button>Salvar cadastro</button></form></details>`:''}</article>`;
    }).join('');
}
function purchases() {
  const lowStock=state.products.filter(product=>product.active && available(product)<=5);
  return `<article class="card"><h2>Registrar reposição</h2>
    <form id="purchase"><label>Produto<select name="productId" required><option value="">Selecione</option>${state.products.map(product=>`<option value="${product.id}">${escape(product.name)}</option>`).join('')}</select></label>
    <label>Unidades para comprar<input name="qty" type="number" min="1" max="99999" step="1" required></label><button>Adicionar à lista</button></form>
    ${lowStock.length?`<p class="muted">Estoque baixo: ${lowStock.map(product=>escape(product.name)+' ('+available(product)+')').join(' · ')}</p>`:''}</article>
    ${state.purchases.map(purchase=>`<article class="card row spread">
      <div><h3>${escape(purchase.name)}</h3><p>${purchase.qty} unidade(s) · ${purchase.received?'Recebida':purchase.canceled?'Cancelada':'A comprar'}</p></div>
      ${purchase.received || purchase.canceled?'':`<div class="row"><button data-receive="${purchase.id}">Receber e repor estoque</button><button class="alt" data-cancel-purchase="${purchase.id}">Cancelar</button></div>`}
    </article>`).join('') || '<p class="card">Nenhuma compra registrada.</p>'}`;
}
function tasks() {
  return `<article class="card"><h2>Nova pendência</h2><form id="task">
    <label>O que precisa ser feito?<input name="title" maxlength="80" required placeholder="Ex.: consertar o freezer"></label>
    <label>Detalhes<input name="details" maxlength="180" placeholder="Opcional"></label><button>Adicionar pendência</button></form></article>
    ${state.tasks.map(task=>`<article class="card row spread"><div><h3>${escape(task.title)}</h3>
      <p>${task.done?'Resolvida':'Em aberto'}${task.details?' · '+escape(task.details):''}</p></div>
    <button class="alt" data-update-task="${task.id}">${task.done?'Reabrir':'Marcar como resolvida'}</button></article>`).join('') || '<p class="card">Nenhuma pendência registrada.</p>'}`;
}
const sections={Administração:adminPanel,Dashboard:dashboard,Pedidos:queue,Produtos:products,Financeiro:cash,Caixa:cashControl,Clientes:customers,Compras:purchases,Pendências:tasks};
const labels={Administração:'Administração',Dashboard:'Dashboard',Pedidos:'Pedidos',Produtos:'Produtos e estoque',Financeiro:'Financeiro',Caixa:'Caixa',Clientes:'Clientes',Compras:'Compras',Pendências:'Pendências'};
function render() {
  tab=routes.get(currentRoute());
  view=tab?'painel':'cardapio';
  document.body.classList.toggle('is-cardapio',view==='cardapio');
  for (const link of document.querySelectorAll('[data-route]')) {
    if (hosted&&teamPage) link.hidden=(volunteerPreview||!canManage())&&!operatorRoute(link.hash);
    if (link.hash===currentRoute()) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  const pending = state.orders.filter(order=>order.status==='Aguardando pagamento').length;
  const badge = document.querySelector('#pending-count');
  if (badge) {badge.hidden=!pending;
  badge.textContent=String(pending);
  badge.setAttribute('aria-label',pending+' aguardando pagamento');}
  const exportButtons = hosted && (tab==='Administração'||teamPage&&(!canManage()||volunteerPreview))?'':`<div class="row export-bar"><button class="alt" data-export="pdf">Exportar PDF</button>${view==='painel' && tab==='Financeiro'?'<button data-export="xlsx">Exportar planilha (.xlsx)</button>':''}<span class="export-status" role="status"></span></div>`;
  app.innerHTML = view==='cardapio' ? menu() :
    `<section class="hero panel-heading"><div><p class="eyebrow">Painel da equipe${hosted?'':' · Demonstração'}</p><h1>${labels[tab]}</h1><p>${volunteerPreview?'Prévia do voluntário':hosted?escape(profile.name||'Equipe'):'Dados deste navegador'}</p></div>
    <div class="row">${hosted&&canManage()&&!volunteerPreview?'<button class="alt" type="button" data-volunteer-preview>Ver como voluntário</button>':''}${exportButtons}</div></section>
    ${volunteerPreview?'<aside class="notice row spread"><span>Prévia de visualização. Ações de atendimento desativadas.</span><button type="button" data-exit-volunteer-preview>Voltar à gestão</button></aside>':''}
    ${sections[tab]()}`;
  if (volunteerPreview) {
    for (const control of app.querySelectorAll('.queue-card button,.queue-card input,.queue-card select,.counter-card button,.counter-card input,.counter-card select,#open button,#close button,[data-cash-day]')) control.disabled=true;
  }
  if (tab==='Pedidos') applyOrderSearch();
  if (tab==='Clientes') applyCustomerSearch();
  const search=app.querySelector('[data-product-search]');
  if (search) applyProductSearch(search);
}
document.addEventListener('click',event=>{
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if ('projectPlay' in data) {
    const video=button.parentElement.querySelector('video');
    button.disabled=true;
    video.play().then(()=>{
      video.controls=true;
      button.hidden=true;
      video.focus({preventScroll:true});
    }).catch(()=>{
      button.disabled=false;
      video.controls=true;
      button.hidden=true;
      video.focus({preventScroll:true});
    });
    return;
  }
  if ('volunteerPreview' in data || 'exitVolunteerPreview' in data) {
    if (!hosted||!teamPage||!canManage()) return;
    if ('volunteerPreview' in data) {
      routeBeforePreview=location.hash;
      volunteerPreview=true;
    } else {
      volunteerPreview=false;
      if (location.hash!==routeBeforePreview) location.hash=routeBeforePreview;
    }
    queueFilter='abertas';
    render();
    app.querySelector(volunteerPreview?'[data-exit-volunteer-preview]':'[data-volunteer-preview]')?.focus();
    return;
  }
  if ('removeProjectPhoto' in data && canManage()) {
    state=read();
    state.projectPhotos=state.projectPhotos.filter(item=>item.photo!==data.removeProjectPhoto);
    save();
    return;
  }
  if ('categoryJump' in data) {
    const heading=document.getElementById('menu-category-'+data.categoryJump);
    heading?.scrollIntoView({block:'start'});
    heading?.focus({preventScroll:true});
    return;
  }
  if (data.queueFilter) {
    queueFilter=data.queueFilter;
    orderSearch='';
    render();
    document.querySelector('[data-queue-filter][aria-pressed="true"]')?.focus();
    return;
  }
  if ("retryOnline" in data) return location.reload();
  if ('copyDonation' in data) {
    const status=app.querySelector('[data-donation-status]');
    navigator.clipboard.writeText(state.donationPix).then(()=>{status.textContent='Pix copiado.';})
      .catch(()=>{status.textContent='Selecione e copie o código no campo acima.';});
    return;
  }
  if (data.export) downloadReport(button);
  if ('copyMenu' in data) copyMenuLink();
  if ('printQr' in data) downloadQrCard(button);
  if (data.add || data.remove) {
    const id=data.add||data.remove;
    cart[id]=(cart[id]||0)+(data.add?1:-1);
    render();
    const scope=button.closest('#seu-pedido')?app.querySelector('#seu-pedido'):app;
    (scope.querySelector(`[data-${data.add?'add':'remove'}="${id}"]:not(:disabled)`)||app.querySelector('#seu-pedido'))?.focus({preventScroll:true});
  }
  if (data.receive || data.cancelPurchase || data.updateTask) {
    state=read();
    const purchase=state.purchases.find(item=>item.id===Number(data.receive || data.cancelPurchase));
    const task=state.tasks.find(item=>item.id===Number(data.updateTask));
    if (purchase && !purchase.received && !purchase.canceled) {
      if (data.receive) {
        const product=state.products.find(item=>item.id===purchase.productId);
        if (!product || product.stock+purchase.qty>99999) return window.alert('Confira o cadastro e o limite de estoque do produto.');
        product.stock+=purchase.qty;
        purchase.received=true;
      } else purchase.canceled=true;
    }
    if (task) task.done=!task.done;
    save();
  }
  if (hosted && (data.next || data.cancel)) {
    const id=Number(data.next||data.cancel);
    const order=state.orders.find(item=>item.id===id);
    if (data.cancel&&order&&!window.confirm('Cancelar a comanda '+number(order)+' e liberar os itens para venda?')) return;
    if (order) onlineAction(data.next?'next':'cancel',{id,expected:order.status});
    return;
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
app.addEventListener('input',event=>{
  if ('orderSearch' in event.target.dataset) {orderSearch=event.target.value;applyOrderSearch();return;}
  if ('customerSearch' in event.target.dataset) {customerSearch=event.target.value;applyCustomerSearch();return;}
  const kind=event.target.dataset.productSearch;
  if (kind) {
    productSearch[kind]=event.target.value;
    applyProductSearch(event.target);
    return;
  }
  if (event.target.form?.id!=='customer-order') return;
  if (event.target.name==='customerName') customerDraft.name=event.target.value;
  if (event.target.name==='phone') customerDraft.phone=event.target.value;
});
app.addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.target;
  const fields=new FormData(form);
  const value=name=>String(fields.get(name)||'').trim();
  if (form.id==='login'||volunteerPreview) return;
  state=read();
  if (hosted && form.dataset.customerEdit) {
    const digits=value('phone').replace(/\D/g,'');
    const phone=digits.length===10||digits.length===11?'55'+digits:digits;
    const original=form.dataset.customerEdit;
    const duplicate=state.customers.find(customer=>customer.phone===phone&&customer.phone!==original);
    if (duplicate&&!confirm(`Unir este cadastro ao de ${duplicate.name}? Os pedidos dos dois ficarão no mesmo histórico.`)) return;
    return onlineAction('customer-edit',{original,name:value('name'),phone,merge:Boolean(duplicate),revision:serverRevision});
  }
  if (hosted && form.id==='customer-order') {
    if (requestInProgress || !state.cashOpen) return;
    if (!receiptToken || !sessionStorage.getItem('cantina-pending-receipt')) {
      receiptToken=Array.from(crypto.getRandomValues(new Uint8Array(24)),byte=>byte.toString(16).padStart(2,'0')).join('');
    }
    sessionStorage.setItem(receiptKey,receiptToken);
    sessionStorage.setItem('cantina-pending-receipt',receiptToken);
    const ok=await onlineAction('order',{name:value('customerName'),phone:value('phone'),token:receiptToken,items:selected().map(({id,qty})=>({id,qty}))});
    if (ok) {
      cart={};
      sessionStorage.removeItem('cantina-pending-receipt');
      location.hash='#meus-pedidos';
    }
    return;
  }
  if (hosted && form.dataset.addOrderItem) {
    const id=Number(form.dataset.addOrderItem);
    const productId=Number(value('productId'));
    const order=state.orders.find(item=>item.id===id);
    const expectedQuantity=order?.items.find(item=>item.id===productId)?.qty??0;
    return onlineAction('add-item',{id,productId,qty:Number(value('qty')),expectedQuantity});
  }
  if (hosted && form.dataset.pay) return onlineAction('pay',{
    id:Number(form.dataset.pay),expectedTotal:Number(form.dataset.payTotal),method:value('method'),note:value('paymentNote')
  });
  if (hosted && form.dataset.refund) return onlineAction('refund',{id:Number(form.dataset.refund),reason:value('reason'),restock:fields.has('restock')});
  if (hosted && form.id==='counter') {
    const items=state.products.map(({id})=>({id,qty:Number(value('qty-'+id))})).filter(item=>item.qty>0);
    const input={items,method:value('method'),note:value('paymentNote')};
    const signature=JSON.stringify(input);
    if (counterAttempt?.signature!==signature) {
      counterAttempt={signature,token:Array.from(crypto.getRandomValues(new Uint8Array(24)),byte=>byte.toString(16).padStart(2,'0')).join('')};
    }
    if (await onlineAction('counter',{...input,token:counterAttempt.token})) counterAttempt=null;
    return;
  }
  if (hosted && form.id==='dashboard-widgets' && profile.role==='owner') {
    if (await onlineAction('dashboard-config',{revision:serverRevision,widgets:fields.getAll('widget')})) {
      const settings=app.querySelector('.dashboard-settings');
      if (settings) settings.open=true;
    }
    return;
  }
  if (hosted && form.id==='team-access') {
    if (await onlineAction('team',{email:value('email'),role:value('role')})) await refreshAdmin();
    return;
  }
  if (hosted && form.id==='project-photo' && canManage()) {
    const file=fields.get('photo');
    if (!file?.size||state.projectPhotos.length>=3||requestInProgress) return;
    try {
      const photo=await uploadSelectedPhoto(form,file);
      if (state.projectPhotos.some(item=>item.photo===photo)) return window.alert('Essa foto já está na galeria.');
      state.projectPhotos.push({photo,caption:value('caption')});
      return save();
    } catch (error) {window.alert(error.message);}
    return;
  }
  if (hosted && form.id==='restore-backup') {
    try {
      const file=fields.get('file');
      if (!file||file.size>1_750_000) throw new Error();
      const backup=JSON.parse(await file.text());
      if (backup.format!=='cantina-v1') throw new Error();
      await restoreData(backup.data);
    } catch {window.alert('Escolha um arquivo de backup válido da cantina.');}
    return;
  }
  if (form.id==='customer-order') {
    if (!state.cashOpen) return render();
    const digits=value('phone').replace(/\D/g,'');
    const phone=digits.length===10 || digits.length===11?'55'+digits:digits;
    const customerName=value('customerName');
    if (!customerName || !/^55[1-9]{2}[2-9]\d{7,8}$/.test(phone)) {
      return window.alert('Informe seu nome e um telefone brasileiro com DDD.');
    }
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
    const customer=state.customers.find(item=>item.phone===phone);
    if (customer) {
      customer.name=customerName;
      customer.orderCount++;
    } else state.customers.unshift({name:customerName,phone,orderCount:1});
    state.orders.push({id:latest,items,customerName,customerPhone:phone,createdAt:new Date().toISOString(),status:'Aguardando pagamento'});
    cart={};customerDraft={name:customerName,phone:value('phone')};location.hash='#meus-pedidos';return save();
  }
  if (form.dataset.pay && state.cashOpen) {
    const order=state.orders.find(item=>item.id===Number(form.dataset.pay));
    if (order?.status==='Aguardando pagamento' && methods.includes(value('method'))) {
      const operator=value('operator');
      if (!operator) return window.alert('Informe quem recebeu o pagamento.');
      const enough=order.items.every(item=>state.products.find(product=>product.id===item.id)?.stock>=item.qty);
      if (!enough) return window.alert('Ajuste o estoque físico antes de confirmar este pedido.');
      for (const item of order.items) {
        const product=state.products.find(product=>product.id===item.id);
        product.stock-=item.qty;
      }
      order.method=value('method');
      order.paidBy=operator;
      order.paymentNote=value('paymentNote');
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
    const category=value('category').replace(/\s+/g,' ');
    if (!category || category.length>40) return window.alert('Informe uma categoria com até 40 caracteres.');
    const fields={name:value('name'),category,price:Math.round(Number(value('price'))*100),cost:Math.round(Number(value('cost'))*100),stock};
    if (hosted) {
      const photoInputs=new FormData(form);
      const file=photoInputs.get('photo');
      fields.photo=existing?.photo||null;
      if (photoInputs.has('removePhoto')) fields.photo=null;
      if (file?.size) {
        if (requestInProgress) return;
        try {fields.photo=await uploadSelectedPhoto(form,file);}
        catch (error) {window.alert(error.message);return;}
      }
    }
    if (existing) Object.assign(existing,fields);
    else state.products.push({id:Math.max(0,...state.products.map(item=>item.id))+1,...fields,active:true});
  }
  if (form.id==='purchase') {
    const product=state.products.find(item=>item.id===Number(value('productId')));
    const qty=Number(value('qty'));
    if (!product || !Number.isInteger(qty) || qty<1 || qty>99999) return;
    state.purchases.unshift({id:state.workNext++,productId:product.id,name:product.name,qty});
  }
  if (form.id==='task' && value('title')) {
    state.tasks.unshift({id:state.workNext++,title:value('title'),details:value('details'),done:false});
  }
  if (form.id==='repasse' && hosted && canManage()) {
    const day=value('day');
    const amount=Math.round(Number(value('amount'))*100);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isSafeInteger(amount)||amount<=0) return;
    state.repasses.unshift({day,amount,description:value('description'),recordedBy:profile.name});
  }
  if (hosted && form.id==='open') return onlineAction('open-cash',{
    revision:serverRevision,businessDate:value('businessDate'),event:value('event'),openingFloat:Math.round(Number(value('openingFloat'))*100)
  });
  if (hosted && form.id==='close') return onlineAction('close-cash',{
    revision:serverRevision,countedCash:Math.round(Number(value('countedCash'))*100)
  });
  if (form.id==='open' && !state.cashOpen) {
    const businessDate=value('businessDate');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) return window.alert('Informe a data do caixa.');
    const eventName=value('event');
    if (!eventName) return window.alert('Informe o nome do culto ou evento.');
    const operator=hosted?profile.name:value('operator');
    if (!operator) return window.alert('Informe quem está abrindo o caixa.');
    state.cashOpen=true;
    state.openedBy=operator;
    if (hosted) state.openedById=profile.id;
    state.businessDate=businessDate;
    state.event=eventName;
    state.openingFloat=Math.round(Number(value('openingFloat'))*100);
    state.openedAt=new Date().toISOString();
  }
  if (form.id==='expense' && state.cashOpen && value('description') && methods.includes(value('method'))) {
    state.expenses.push({description:value('description'),method:value('method'),recordedAt:new Date().toISOString(),amount:Math.round(Number(value('amount'))*100)});
  }
  if (form.id==='close' && state.cashOpen && state.orders.every(order=>['Entregue','Cancelado','Estornado'].includes(order.status))) {
    const operator=hosted?profile.name:value('operator');
    if (!operator) return window.alert('Informe quem está fechando o caixa.');
    state.closes.unshift({event:state.event,businessDate:state.businessDate,openedBy:state.openedBy,openedById:state.openedById,closedBy:operator,closedById:hosted?profile.id:undefined,openedAt:state.openedAt,closedAt:new Date().toISOString(),openingFloat:state.openingFloat,
      countedCash:Math.round(Number(value('countedCash'))*100),orders:state.orders,expenses:state.expenses});
    state.cashOpen=false;state.event='';state.openingFloat=0;delete state.openedAt;delete state.openedBy;delete state.openedById;delete state.businessDate;
    state.orders=[];state.expenses=[];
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
  if (hosted && tab==='Administração') refreshAdmin();
  const heading=app.querySelector('h1');
  if (heading) {heading.tabIndex=-1;heading.focus({preventScroll:true});}
  window.scrollTo(0,0);
}
navigation.addEventListener('click',event=>{
  const link=event.target.closest('a');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.hash && (link.hash===location.hash || link.hash===currentRoute() && !location.hash)) {
    event.preventDefault();
    showPage();
  }
});
window.addEventListener('hashchange',showPage);
window.addEventListener('storage',event=>{if(!hosted&&event.key===key){state=read();render();}});
if (hosted) {beginOnline().then(()=>{if (canManage()&&tab==='Administração') refreshAdmin();});}
else render();
