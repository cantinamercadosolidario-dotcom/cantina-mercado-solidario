const hosted = document.documentElement.hasAttribute('data-hosted');
const teamPage = location.pathname.replace(/\/$/,'')==='/equipe';
let serverState;
let serverRevision;
let profile={role:null};
let requestInProgress=false;
let refreshInProgress=false;
let operationVersion=0;
let teamRoles=[];
let backupDates=[];
const canManage=()=>profile.role==='owner'||profile.role==='gestao';
const authKey='cantina-auth';
let authToken=sessionStorage.getItem(authKey);
const receiptKey='cantina-server-receipt';
const orderHistoryKey='cantina-receipt-history';
function readOrderHistory() {
  try {
    const history=JSON.parse(localStorage.getItem(orderHistoryKey)||'[]');
    return Array.isArray(history)?history:[];
  } catch {return [];}
}
let orderHistory=teamPage?[]:readOrderHistory();
let receiptToken=sessionStorage.getItem(receiptKey)||orderHistory[0]?.token;
function rememberReceipt(order, token) {
  if (!token) return;
  const existing=orderHistory.find(entry=>entry.token===token);
  const entry={token,order};
  if (existing) orderHistory=orderHistory.map(item=>item.token===token?entry:item);
  else orderHistory=[entry,...orderHistory].slice(0,10);
  try {localStorage.setItem(orderHistoryKey,JSON.stringify(orderHistory));} catch {}
}
let activeReceipt=orderHistory.find(entry=>entry.token===receiptToken)?.order;

async function api(path,body) {
  const headers=authToken&&teamPage?{Authorization:'Bearer '+authToken}:{};
  const response=await fetch('/api/'+path,body===undefined?{cache:'no-store',headers}:{
    method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const result=await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error||'Não foi possível comunicar com a cantina.'),{status:response.status});
  return result;
}
function updateServerState(result) {
  const changed=serverRevision!==result.revision || JSON.stringify(serverState)!==JSON.stringify(result.data);
  serverState=result.data;
  serverRevision=result.revision;
  state=read();
  return changed;
}
async function refreshOnline(expectedVersion=operationVersion) {
  if (!profile.role&&teamPage) return false;
  const result=await api(teamPage?'staff':'menu');
  if (expectedVersion!==operationVersion) return false;
  let changed=updateServerState(result);
  if (!teamPage && receiptToken) {
    try {
      const {order}=await api('receipt',{token:receiptToken});
      changed ||= JSON.stringify(activeReceipt)!==JSON.stringify(order);
      activeReceipt=order;
      rememberReceipt(order,receiptToken);
    } catch {
      // A pending request can be retried with the same key.
    }
  }
  if (!teamPage && location.hash==='#meus-pedidos') {
    const pending=orderHistory.filter(entry=>entry.token!==receiptToken&&!finalOrder(entry.order));
    await Promise.all(pending.map(async entry=>{
      try {
        const {order}=await api('receipt',{token:entry.token});
        if (expectedVersion!==operationVersion) return;
        if (JSON.stringify(entry.order)!==JSON.stringify(order)) changed=true;
        rememberReceipt(order,entry.token);
      } catch {}
    }));
  }
  return changed;
}
async function onlineAction(path,body) {
  if (requestInProgress) return false;
  requestInProgress=true;
  operationVersion++;
  const controls=[...app.querySelectorAll('button:not(:disabled)')];
  for (const button of controls) button.disabled=true;
  app.setAttribute('aria-busy','true');
  let redraw=false;
  try {
    const result=await api(path,body);
    if (result.order) {activeReceipt=result.order;rememberReceipt(result.order,body.token);}
    if (result.data) updateServerState(result);
    else {
      try {await refreshOnline();}
      catch {
        if (teamPage) window.alert('Operação registrada. Atualize a página para conferir a fila.');
      }
    }
    redraw=true;
    return true;
  } catch (error) {
    window.alert(error.message);
    if (path==='state' || error.status===409 || error.status===403) {
      try {await refreshOnline();}
      catch {state=read();}
      redraw=true;
    }
    return false;
  } finally {
    requestInProgress=false;
    app.removeAttribute('aria-busy');
    if (redraw) render();
    else for (const button of controls) button.disabled=false;
  }
}
async function beginOnline() {
  const appHeader=document.querySelector('.mobile-header');
  const nav=document.querySelector('#navigation');
  if (teamPage) {
    for (const link of nav.querySelectorAll('a[href="#cardapio"]')) {
      link.href='/';
      link.removeAttribute('data-route');
    }
  } else {
    nav.innerHTML='<div class="sidebar-head"><a class="brand" href="/"><img src="/logo-mercado-transparente.png" alt="Cantina Mercado Solidário"></a></div><nav class="sidebar-nav"><a class="nav-item" href="/equipe">Login</a></nav>';
    appHeader.innerHTML='<a class="brand" href="/"><img src="/logo-mercado-transparente.png" alt="Cantina Mercado Solidário"></a><a class="staff-access" href="/equipe">Login</a>';
  }
  try {
    if (teamPage) {
      profile=await api('session');
      if (!profile.role) {
        nav.hidden=true;
        document.body.classList.add('customer-site');
        appHeader.innerHTML='<a class="brand" href="/"><img src="/logo-mercado-transparente.png" alt="Cantina Mercado Solidário"></a>';
        app.innerHTML=`<article class="card"><h1>Painel da equipe</h1>
          <p>${profile.signedIn?'Sua conta ainda não está autorizada. Fale com a gestão da cantina.':'Entre com a conta autorizada pela gestão da cantina.'}</p>
          <form id="login" class="order-form"><label>E-mail<input name="email" type="email" autocomplete="username" required></label>
          <label>Senha<input name="password" type="password" autocomplete="current-password" required></label>
          <button>Entrar</button><span role="status"></span></form></article>`;
        return;
      }
      if (!canManage()) for (const link of nav.querySelectorAll('[data-route]')) {
        link.hidden=!operatorRoute(link.hash);
      }
      nav.querySelector('.sidebar-footer').innerHTML='<button type="button" class="alt" data-sign-out>Sair da conta</button>';
    } else document.body.classList.add('customer-site');
    await refreshOnline();
    render();
    setInterval(async()=>{
      const searchSelector='[data-order-search],[data-product-search],[data-customer-search]';
      const active=document.activeElement;
      const editingSearch=active?.matches(searchSelector);
      const video=app.querySelector('.project-video');
      if (requestInProgress||refreshInProgress||document.hidden||(video&&!video.paused&&!video.ended)||
          (!editingSearch&&active?.matches('input,select,textarea,button'))||app.querySelector('details[open]:has(form),[data-customer-phone] details[open]')) return;
      refreshInProgress=true;
      const expectedVersion=operationVersion;
      try {
        if (await refreshOnline(expectedVersion)&&expectedVersion===operationVersion) {
          const focusedSearch=app.contains(document.activeElement)&&document.activeElement.matches(searchSelector);
          const position=focusedSearch?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null;
          render();
          const fresh=position&&app.querySelector(searchSelector);
          if (fresh) {fresh.focus({preventScroll:true});fresh.setSelectionRange(...position);}
        }
      }
      catch (error) {
        if (teamPage&&error.status===403) {
          sessionStorage.removeItem(authKey);
          location.reload();
        }
      } finally {refreshInProgress=false;}
    },teamPage?5000:9000);
  } catch {
    app.innerHTML='<article class="card"><h1>Conexão indisponível</h1><p role="alert">Não foi possível acessar a cantina agora.</p><button type="button" data-retry-online>Carregar novamente</button></article>';
  }
}
function counterForm() {
  if (!hosted || !teamPage || !state.cashOpen) return '';
  return `<details class="card counter-card"><summary>Nova venda no balcão</summary>
    <form id="counter" class="order-form">
      ${state.products.filter(product=>product.active&&available(product)>0).map(product=>`<label>${escape(product.name)} · ${money(product.price)}
        <input type="number" name="qty-${product.id}" min="0" max="${Math.min(available(product),99)}" step="1" placeholder="0"></label>`).join('')}
      <label>Forma de pagamento<select name="method" required><option value="">Selecione</option>${methods.map(method=>`<option>${method}</option>`).join('')}</select></label>
      <label>Observação (opcional)<input name="paymentNote" maxlength="120"></label><button>Registrar venda paga</button>
    </form></details>`;
}
function adminPanel() {
  const last=localStorage.getItem('cantina-last-backup');
  const due=!last||Date.now()-Number(last)>7*86400000;
  const project=`<article class="card"><h2>Fotos do Mercado Solidário</h2>
    <p>Publique até três fotos no card do cardápio. A primeira fica em destaque. Use imagens com autorização para publicação.</p>
    <div class="project-gallery">${state.projectPhotos.map(item=>`<figure><img src="${escape(item.photo)}" alt="${escape(item.caption||'Foto do projeto')}" loading="lazy">
      <figcaption>${escape(item.caption||'Foto do projeto')}</figcaption><button type="button" class="alt" data-remove-project-photo="${escape(item.photo)}">Retirar do cardápio</button></figure>`).join('')}</div>
    ${state.projectPhotos.length<3?`<form id="project-photo"><label>Foto do projeto<input name="photo" type="file" accept="image/*" required></label>
    <label>Legenda<input name="caption" maxlength="100" placeholder="Ex.: Atendimento no Mercado Solidário"></label>
    <button>Publicar foto</button></form>`:''}</article>`;
  return project+`<article class="card"><h2>Guia da coordenação</h2><p>Consulte o passo a passo de atendimento, fechamento e primeiros testes.</p><a class="contact-link" href="/guias/guia-coordenacao.pdf" target="_blank" rel="noopener">Abrir guia em PDF</a></article><article class="card"><h2>Backups</h2>
    <p>O banco guarda uma cópia antes da primeira alteração de cada dia. Baixe também uma cópia para guardar fora do app.</p>
    ${due?'<p class="notice">Lembrete: baixe uma cópia nesta semana.</p>':''}
    <a class="contact-link" href="/api/backup" data-download-backup>Baixar backup completo</a>
    ${backupDates.map(item=>`<p><a href="/api/backup?day=${encodeURIComponent(item.day)}" data-download-backup>Cópia · ${escape(item.day)}</a></p>`).join('')}
    <form id="restore-backup"><label>Restaurar cópia JSON<input name="file" type="file" accept=".json,application/json" required></label><button>Restaurar cópia</button></form>
    ${localStorage.getItem(key)?'<p>Há dados da demo neste navegador.</p><button type="button" data-import-demo>Importar dados da demo</button>':''}</article>
    ${profile.role==='owner'?`<article class="card"><h2>Acessos da equipe</h2><p>Cadastre a conta em Supabase Authentication e autorize o mesmo e-mail aqui.</p>
    <form id="team-access"><label>E-mail<input name="email" type="email" maxlength="254" required></label><label>Perfil<select name="role"><option value="voluntario">Voluntário</option><option value="gestao">Gestão</option><option value="remove">Remover acesso</option></select></label><button>Salvar acesso</button></form>
    ${teamRoles.map(person=>`<p>${escape(person.email)} · ${person.role==='gestao'?'Gestão':'Voluntário'}</p>`).join('')}</article>`:''}`;
}
async function refreshAdmin() {
  try {
    ({backups:backupDates}=await api('backups'));
    if (profile.role==='owner') ({roles:teamRoles}=await api('team'));
  } catch (error) {window.alert(error.message);}
  if (tab==='Administração') render();
}
async function restoreData(data) {
  if (!data || !window.confirm('Substituir os dados atuais por esta cópia? O caixa precisa estar fechado.')) return;
  await onlineAction('state',{data:normalize(data),revision:serverRevision,restore:true});
  await refreshAdmin();
}
if (hosted) {
  document.addEventListener('submit',async event=>{
    const form=event.target;
    if (form.id!=='login') return;
    event.preventDefault();
    const fields=new FormData(form);
    const status=form.querySelector('[role="status"]');
    const button=form.querySelector('button');
    button.disabled=true;
    try {
      const {token}=await api('login',{email:fields.get('email'),password:fields.get('password')});
      authToken=token;
      sessionStorage.setItem(authKey,token);
      location.reload();
    } catch (error) {status.textContent=error.message;button.disabled=false;}
  });
  document.addEventListener('click',async event=>{
    if (event.target.closest('[data-sign-out]')) {
      sessionStorage.removeItem(authKey);
      location.assign('/equipe');
      return;
    }
    const backup=event.target.closest('[data-download-backup]');
    if (backup) {
      event.preventDefault();
      try {
        const result=await api(backup.getAttribute('href').slice(5));
        const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
        const link=document.createElement('a');
        link.href=url;link.download='cantina-backup-'+new Date().toISOString().slice(0,10)+'.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
        localStorage.setItem('cantina-last-backup',String(Date.now()));
        render();
      } catch (error) {window.alert(error.message);}
    }
    if (event.target.closest('[data-import-demo]')) {
      try {await restoreData(JSON.parse(localStorage.getItem(key)));}
      catch {window.alert('Não foi possível abrir os dados da demo.');}
    }
  });
}

async function productPhotoData(file) {
  if (file.size>20_000_000) throw new Error('Escolha uma foto com até 20 MB.');
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    try {await image.decode();}
    catch {throw new Error('Não foi possível abrir a foto. Escolha uma imagem JPG, PNG ou WebP.');}
    const scale=Math.min(1,850/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for (const quality of [.82,.65,.48]) {
      const encoded=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if (encoded?.length<=466660) return encoded;
    }
    throw new Error('A foto ficou muito grande. Tente outra imagem.');
  } finally {URL.revokeObjectURL(url);}
}

async function uploadSelectedPhoto(form,file) {
  requestInProgress=true;
  operationVersion++;
  const submit=form.querySelector('button[type="submit"],button:not([type])');
  const original=submit.textContent;
  submit.disabled=true;
  submit.textContent='Enviando foto…';
  try {return (await api('photo',{image:await productPhotoData(file)})).photo;}
  finally {
    requestInProgress=false;
    submit.disabled=false;
    submit.textContent=original;
  }
}
