const key = 'cantina-demo-v1';
const initial = {
  products: [
    {id:1,name:'Coxinha',category:'Salgados',price:650,active:true},
    {id:2,name:'Pão de queijo',category:'Salgados',price:450,active:true},
    {id:3,name:'Bolo de chocolate',category:'Doces',price:700,active:true},
    {id:4,name:'Suco de laranja',category:'Bebidas',price:550,active:true}
  ],
  orders:[], expenses:[], closes:[], event:'Culto de domingo', next:1
};
const app = document.querySelector('#app');
let state = read();
let cart = {};
let latest;
let tab = 'Pedidos';
let view = location.hash === '#painel' ? 'painel' : 'cardapio';
const methods = ['Pix','Dinheiro','Cartão'];
const currency = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const money = cents => currency.format(cents/100);
const number = order => '#' + String(order.id).padStart(3,'0');
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const subtotal = items => items.reduce((total,item) => total + item.price * item.qty,0);
function read() {
  return JSON.parse(localStorage.getItem(key) || 'null') || structuredClone(initial);
}
function save() {
  localStorage.setItem(key,JSON.stringify(state));
  render();
}
function selected() {
  return state.products.filter(product => product.active && cart[product.id]>0)
    .map(product => ({...product,qty:cart[product.id]}));
}
function menu() {
  const items = selected();
  const order = state.orders.find(item => item.id===latest);
  return `<section class="hero"><p class="eyebrow">Cantina aberta · Demonstração</p><h1>O que vamos pedir?</h1><p>Escolha no cardápio e pague no balcão com a senha do pedido.</p></section>
  <div class="grid"><section><h2>Cardápio</h2><div class="cards">${state.products.map(product => `<article class="card">
    <div class="symbol" aria-hidden="true">${({Salgados:'🥐',Doces:'🍰',Bebidas:'🥤'})[product.category] || '🍴'}</div>
    <small class="muted">${escape(product.category)}</small><h3>${escape(product.name)}</h3>
    <div class="row spread"><span class="money">${money(product.price)}</span><button data-add="${product.id}" ${product.active?'':'disabled'} aria-label="${product.active?'Adicionar ':'Esgotado: '}${escape(product.name)}">${product.active?'Adicionar':'Esgotado'}</button></div>
  </article>`).join('')}</div></section><aside class="card"><h2>Seu pedido</h2>
  ${order ? `<div class="notice" role="status"><strong>${number(order)}</strong> · ${order.status}<br>${order.status==='Aguardando pagamento'?'Informe a senha no balcão.':''}</div>` : ''}
  ${items.map(item => `<p class="row spread"><span>${item.qty} × ${escape(item.name)}</span><button class="alt" data-remove="${item.id}" aria-label="Remover uma unidade de ${escape(item.name)}">−</button></p>`).join('') || '<p class="muted">Adicione itens do cardápio.</p>'}
  <p class="row spread"><strong>Total</strong><strong>${money(subtotal(items))}</strong></p><button data-send ${items.length?'':'disabled'}>Enviar pedido</button></aside></div>`;
}
function queue() {
  return state.orders.slice().reverse().map(order => `<article class="card">
    <div class="row spread"><h3>${number(order)} · ${order.status}</h3><strong>${money(subtotal(order.items))}</strong></div>
    <p>${order.items.map(item => `${item.qty} × ${escape(item.name)}`).join(' · ')}</p>
    ${order.method ? `<p class="muted">Pago com ${order.method}</p>` : ''}
    ${order.status==='Aguardando pagamento' ? `<form data-pay="${order.id}"><select name="method" aria-label="Forma de pagamento">${methods.map(method => `<option>${method}</option>`).join('')}</select><button>Confirmar pagamento</button><button class="alt" type="button" data-cancel="${order.id}">Cancelar pedido</button></form>` : ''}
    ${['Em preparo','Pronto'].includes(order.status) ? `<button data-next="${order.id}">${order.status==='Pronto'?'Marcar como entregue':'Marcar como pronto'}</button>` : ''}
  </article>`).join('') || '<p class="card">Os pedidos enviados aparecem aqui.</p>';
}
function products() {
  return `<form class="card" id="product"><input name="name" placeholder="Nome do produto" aria-label="Nome do produto" required maxlength="80"><select name="category" aria-label="Categoria"><option>Salgados</option><option>Doces</option><option>Bebidas</option><option>Outros</option></select><input name="price" aria-label="Preço em reais" placeholder="Preço em R$" type="number" required min=".01" max="9999" step=".01"><button>Cadastrar</button></form>` +
  state.products.map(product => `<div class="card row spread"><span><strong>${escape(product.name)}</strong> · ${money(product.price)}</span><button class="alt" data-toggle="${product.id}">${product.active?'Marcar como esgotado':'Disponibilizar'}</button></div>`).join('');
}
function totals(orders,expenses) {
  const sums = methods.map(method => orders.filter(order => order.method===method).reduce((sum,order) => sum+subtotal(order.items),0));
  const sales = sums.reduce((sum,amount) => sum+amount,0);
  const spent = expenses.reduce((sum,expense) => sum+expense.amount,0);
  return `<p>${methods.map((method,index)=>method+' '+money(sums[index])).join(' · ')}</p><p>Vendas ${money(sales)} · Despesas ${money(spent)}</p><strong>Resultado ${money(sales-spent)}</strong>`;
}
function cash() {
  const pending = state.orders.filter(order => order.status==='Aguardando pagamento').length;
  return `<article class="card"><h3>${escape(state.event)}</h3>${totals(state.orders,state.expenses)}<p>${pending} pedido(s) aguardando pagamento</p></article>
    <form class="card" id="expense"><input name="description" placeholder="Descrição da despesa" aria-label="Descrição da despesa" maxlength="100" required><input name="amount" placeholder="Valor em R$" aria-label="Valor da despesa em reais" type="number" min=".01" max="9999" step=".01" required><button>Registrar despesa</button></form>
    ${state.expenses.map(expense=>`<p class="card">${escape(expense.description)} · ${money(expense.amount)}</p>`).join('')}
    <form class="card" id="close"><input name="event" placeholder="Nome do próximo evento" aria-label="Nome do próximo evento" maxlength="80" required><button ${state.orders.some(order=>!['Entregue','Cancelado'].includes(order.status))?'disabled':''}>Fechar caixa e abrir próximo</button><small>Entregue ou cancele os pedidos em aberto antes de fechar.</small></form>
    ${state.closes.map(close=>`<article class="card"><h3>${escape(close.event)} · Caixa fechado</h3>${totals(close.orders,close.expenses)}</article>`).join('')}`;
}
function render() {
  app.innerHTML = view==='cardapio' ? menu() : `<section class="hero"><p class="eyebrow">Demonstração · Dados deste navegador</p><h1>Painel da equipe</h1><div class="row">${['Pedidos','Produtos','Caixa'].map(item=>`<button class="${tab===item?'':'alt'}" data-tab="${item}">${item}</button>`).join('')}</div></section>${({Pedidos:queue,Produtos:products,Caixa:cash})[tab]()}`;
}
document.addEventListener('click',event=>{
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.view) location.hash = data.view;
  if (data.tab) {tab=data.tab;render();}
  if (data.add) {cart[data.add]=(cart[data.add]||0)+1;render();}
  if (data.remove) {cart[data.remove]--;render();}
  if ('send' in data) {
    state=read();
    const items=selected();
    if (!items.length) return render();
    latest=state.next++;
    sessionStorage.setItem('cantina-latest',latest);
    state.orders.push({id:latest,items,status:'Aguardando pagamento'});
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
      order.method=value('method');
      order.status='Em preparo';
    }
  }
  if (form.id==='product' && value('name')) state.products.push({id:Math.max(0,...state.products.map(item=>item.id))+1,name:value('name'),category:value('category'),price:Math.round(Number(value('price'))*100),active:true});
  if (form.id==='expense' && value('description')) state.expenses.push({description:value('description'),amount:Math.round(Number(value('amount'))*100)});
  if (form.id==='close' && value('event') && state.orders.every(order=>['Entregue','Cancelado'].includes(order.status))) {
    state.closes.unshift({event:state.event,orders:state.orders,expenses:state.expenses});
    state.event=value('event');state.orders=[];state.expenses=[];
  }
  save();
});
latest=Number(sessionStorage.getItem('cantina-latest'));
window.addEventListener('hashchange',()=>{view=location.hash==='#painel'?'painel':'cardapio';render();});
window.addEventListener('storage',event=>{if(event.key===key){state=read();render();}});
render();
