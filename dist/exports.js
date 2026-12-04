const exportDate = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const exportMoney = {money:true};
const column = (name,options={}) => ({name,...options});
const monetaryColumns = names => names.map(name=>column(name,exportMoney));
const dateLabel = date => date && Number.isFinite(Date.parse(date)) ? exportDate.format(new Date(date)) : '';
const cashSummaryColumns = [column('Evento'),...monetaryColumns([
  'Pix','Dinheiro','Crédito','Débito','Cartão sem modalidade','Faturamento líquido',
  'Custo dos itens','Despesas','Lucro bruto','Resultado após despesas'
])];
function cashSummaryRow(name,r) {
  return [name,...reportMethods.map(method=>r.methodsTotal[method]),r.sales,r.missing?null:r.cost,r.spent,r.missing?null:r.gross,r.missing?null:r.gross-r.spent];
}
function profitTable(name,r) {
  return {name,columns:[column('Produto'),column('Unidades'),...monetaryColumns(['Receita','Custo médio/un.','Custo total','Lucro bruto']),column('Margem',{percent:true})],
    rows:r.products.map(item=>[item.name,item.qty,item.revenue,item.missing?null:item.cost/item.qty,item.missing?null:item.cost,item.missing?null:item.revenue-item.cost,item.missing?null:(item.revenue-item.cost)/item.revenue])};
}
function financeReport({day,month,start,end,issuer}={}) {
  const limited=operatorCashView();
  const daily=day!==undefined;
  const monthly=month!==undefined;
  const ranged=start!==undefined && end!==undefined;
  const events=daily ? state.closes.filter(close=>closedDay(close)===day) :
    monthly ? state.closes.filter(close=>closedDay(close).slice(0,7)===month) :
    ranged ? state.closes.filter(close=>closedDay(close)>=start && closedDay(close)<=end) : [...(state.cashOpen?[state]:[]),...state.closes];
  const allOrders=events.flatMap(event=>event.orders);
  const allExpenses=events.flatMap(event=>event.expenses);
  const movements=[];
  const repasses=state.repasses.filter(item=>daily?item.day===day:monthly?item.day.slice(0,7)===month:ranged?item.day>=start&&item.day<=end:true);
  for (const event of events) {
    for (const order of event.orders.filter(item=>item.method)) {
      movements.push([event.event,dateLabel(order.paidAt),'Entrada',number(order),paymentLabel(order.method),
        subtotal(order.items),0,order.paidBy||'',order.items.map(item=>item.qty+' × '+item.name).join(', ')+(order.paymentNote?' · '+order.paymentNote:'')]);
      if (order.status==='Estornado'&&order.refund) movements.push([event.event,dateLabel(order.refund.at),'Estorno',number(order),paymentLabel(order.method),0,subtotal(order.items),order.refund.by,order.refund.reason]);
    }
    for (const expense of event.expenses) {
      movements.push([event.event,dateLabel(expense.recordedAt),'Saída','',paymentLabel(expense.method)||'',0,expense.amount,'',expense.description]);
    }
  }
  const summaryFields=limited?[0,1,2,3,4,5,6,8]:cashSummaryColumns.map((_,i)=>i);
  const summaryRows=[cashSummaryRow(daily?'Total do dia':monthly?'Total do mês':ranged?'Total do período':'Todos os eventos',report(allOrders,allExpenses)),...events.map(event=>cashSummaryRow(event.event,report(event.orders,event.expenses)))];
  const profitability=events.map(event=>profitTable(event.event,report(event.orders,event.expenses)));
  return {title:daily?'Fluxo do dia · '+dayLabel(day):monthly?'Relatório mensal · '+month.split('-').reverse().join('/'):ranged?'Financeiro · '+dayLabel(start)+' a '+dayLabel(end):'Financeiro',
    slug:daily?'fluxo-'+(day||'sem-data'):monthly?'financeiro-'+month:ranged?'financeiro-'+start+'-a-'+end:'financeiro',issuer,wide:true,tables:[
    {name:'Abertura e fechamento',columns:[column('Data'),column('Culto ou evento'),column('Aberto por'),column('Abertura'),column('Fechado por'),column('Fechamento')],
      rows:events.map(event=>[dayLabel(closedDay(event)),event.event,event.openedBy||'Sem registro',dateLabel(event.openedAt),event.closedBy||'Sem registro',dateLabel(event.closedAt)])},
    {name:'Resumo do caixa',columns:summaryFields.map(index=>cashSummaryColumns[index]),rows:summaryRows.map(row=>summaryFields.map(index=>row[index]))},
    {name:'Conferência de dinheiro',columns:[column('Evento'),...monetaryColumns(['Fundo de troco','Dinheiro esperado','Dinheiro contado','Diferença'])],
      rows:events.filter(event=>event.openingFloat!=null).map(event=>[event.event,event.openingFloat,expectedCash(event),event.countedCash,event.countedCash==null?null:event.countedCash-expectedCash(event)])},
    {name:'Fluxo de caixa',columns:[column('Evento'),column('Data e hora'),column('Tipo'),column('Pedido'),column('Pagamento'),...monetaryColumns(['Entradas','Saídas']),column('Recebido por'),column('Descrição e observação')],rows:movements},
    ...(!limited?[{name:'Rentabilidade por produto',columns:[column('Evento'),...profitTable('',{products:[]}).columns],rows:profitability.flatMap(table=>table.rows.map(row=>[table.name,...row]))}]:[]),
    ...(!limited&&repasses.length?[{name:'Repasses ao Mercado Solidário',columns:[column('Data'),...monetaryColumns(['Valor']),column('Responsável'),column('Observação')],rows:repasses.map(item=>[dayLabel(item.day),item.amount,item.recordedBy||'',item.description||''])}]:[])
  ], note:limited?'O faturamento líquido considera os estornos registrados no caixa.':'Resultado após despesas = faturamento − custo dos itens vendidos − despesas adicionais. Campos de custo e lucro em branco indicam custo histórico indisponível.'};
}
function pageReport() {
  if (view==='cardapio') {
    const tables=[{name:'Produtos',columns:[column('Produto'),column('Categoria'),...monetaryColumns(['Preço']),column('Disponibilidade')],
      rows:state.products.map(product=>[product.name,product.category,product.price,product.active && available(product)?'Disponível':'Esgotado'])}];
    const order=state.orders.find(item=>item.id===latest);
    const items=order?.items ?? selected();
    if (items.length) tables.push({name:order?`Pedido ${number(order)} · ${order.status}`:'Seu pedido',columns:[column('Produto'),column('Unidades'),...monetaryColumns(['Subtotal'])],rows:[...items.map(item=>[item.name,item.qty,item.price*item.qty]),['Total','',subtotal(items)]]});
    return {title:'Cardápio',slug:'cardapio',tables};
  }
  if (tab==='Financeiro' || tab==='Caixa') return financeReport();
  if (tab==='Clientes') return {title:'Clientes',slug:'clientes',tables:[{name:'Cadastro de clientes',
    columns:[column('Nome'),column('Telefone'),column('Pedidos')],
    rows:state.customers.map(customer=>[customer.name,'+'+customer.phone,customer.orderCount])}]};
  if (tab==='Compras') return {title:'Compras',slug:'compras',tables:[{name:'Lista de reposição',
    columns:[column('Produto'),column('Unidades'),column('Situação')],
    rows:state.purchases.map(item=>[item.name,item.qty,item.received?'Recebida':item.canceled?'Cancelada':'A comprar'])}]};
  if (tab==='Pendências') return {title:'Pendências',slug:'pendencias',tables:[{name:'Lista de pendências',
    columns:[column('Pendência'),column('Detalhes'),column('Situação')],
    rows:state.tasks.map(item=>[item.title,item.details,item.done?'Resolvida':'Em aberto'])}]};
  if (tab==='Pedidos') return {title:'Pedidos',slug:'pedidos',wide:true,tables:[{name:state.event,columns:[column('Pedido'),column('Status'),column('Itens'),column('Pagamento'),...monetaryColumns(['Total'])],rows:state.orders.map(order=>[number(order),order.status,order.items.map(item=>item.qty+' × '+item.name).join(', '),paymentLabel(order.method)||'',subtotal(order.items)])}]};
  if (tab==='Produtos') return {title:'Produtos e estoque',slug:'estoque',wide:true,tables:[{name:'Posição do estoque',columns:[column('Produto'),column('Categoria'),...monetaryColumns(['Preço de venda','Custo unitário']),column('Estoque físico'),column('Reservado'),column('Disponível'),column('Situação')],rows:state.products.map(product=>[product.name,product.category,product.price,product.cost,product.stock,reserved(product.id),available(product),product.active?'À venda':'Venda pausada'])}]};
  const events=[state,...state.closes];
  const r=report(events.flatMap(event=>event.orders),events.flatMap(event=>event.expenses));
  return {title:'Dashboard',slug:'dashboard',tables:[
    {name:'Indicadores gerais',columns:[column('Indicador'),column('Valor')],rows:[
      ['Faturamento geral',money(r.sales)],['Pedidos pagos',r.paid.length],
      ['Ticket médio',money(r.paid.length?r.sales/r.paid.length:0)],
      ['Lucro bruto',knownMoney(r.gross,r.missing)],['Resultado após despesas',knownMoney(r.gross-r.spent,r.missing)],
      ['Pedidos aguardando pagamento',state.orders.filter(order=>order.status==='Aguardando pagamento').length]
    ]},
    {name:'Estoque baixo',columns:[column('Produto'),column('Disponível')],rows:state.products.filter(product=>product.active && available(product)<=5).map(product=>[product.name,available(product)])},
    profitTable('Produtos mais vendidos',r)
  ]};
}
const exportLibraries=new Map();
function loadExportLibrary(name) {
  if (!exportLibraries.has(name)) {
    exportLibraries.set(name,new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='vendor/'+name+'.js';
      script.onload=resolve;
      script.onerror=()=>{exportLibraries.delete(name);script.remove();reject(new Error('Falha ao carregar '+name));};
      document.head.append(script);
    }));
  }
  return exportLibraries.get(name);
}
function printValue(value,field) {
  if (value==null) return '—';
  if (field.money) return money(value);
  if (field.percent) return value.toLocaleString('pt-BR',{style:'percent',maximumFractionDigits:1});
  return String(value);
}
function savePdf(model,logo) {
  const doc=new window.jspdf.jsPDF({orientation:model.wide?'landscape':'portrait'});
  const width=doc.internal.pageSize.getWidth();
  const height=doc.internal.pageSize.getHeight();
  const margin=12;
  let y=39;
  for (const table of model.tables) {
    if (y+23>height-13) {doc.addPage();y=39;}
    doc.setFont('helvetica','bold').setFontSize(12).setTextColor(28);
    doc.text(table.name,margin,y,{maxWidth:width-2*margin});
    const rows=table.rows.length?table.rows:[['Sem registros']];
    window.autoTable(doc,{
      startY:y+4,margin:{top:39,right:margin,bottom:15,left:margin},
      head:[table.columns.map(field=>field.name)],
      body:rows.map(row=>row.map((value,index)=>printValue(value,table.columns[index]))),
      theme:'striped',styles:{font:'helvetica',fontSize:8,cellPadding:2.2,overflow:'linebreak'},
      headStyles:{fillColor:[255,202,54],textColor:28},
      alternateRowStyles:{fillColor:[247,245,239]},rowPageBreak:'avoid'
    });
    y=doc.lastAutoTable.finalY+10;
  }
  if (model.note) {
    if (y+16>height-12) {doc.addPage();y=39;}
    doc.setFont('helvetica','normal').setFontSize(8).setTextColor(55);
    doc.text(model.note,margin,y,{maxWidth:width-2*margin});
  }
  const pages=doc.getNumberOfPages();
  for (let page=1;page<=pages;page++) {
    doc.setPage(page);
    doc.setFillColor(25,25,24).rect(0,0,width,28,'F');
    doc.setFillColor(255,202,54).rect(0,28,width,1.3,'F');
    doc.addImage(logo,'PNG',margin,6,49,16);
    doc.setFont('helvetica','bold').setFontSize(15).setTextColor(255);
    doc.text(model.title,margin+56,12);
    doc.setFont('helvetica','normal').setFontSize(8);
    doc.text('Cantina Mercado Solidário · Emissão: '+dateLabel(new Date()),margin+56,18);
    if (model.issuer) doc.text('Emitido por: '+model.issuer,margin+56,23,{maxWidth:width-margin*2-56});
    doc.setTextColor(75);
    doc.text(`${page} / ${pages}`,width-margin,height-8,{align:'right'});
  }
  doc.save('cantina-'+model.slug+'.pdf');
}
async function saveWorkbook(model) {
  const workbook=new window.ExcelJS.Workbook();
  workbook.creator='Cantina Mercado Solidário';
  for (const table of model.tables) {
    const sheet=workbook.addWorksheet(table.name,{views:[{state:'frozen',ySplit:3}]});
    sheet.columns=table.columns.map(field=>({width:Math.max(17,field.name.length+3),style:field.money?{numFmt:'"R$" #,##0.00;[Red]-"R$" #,##0.00'}:field.percent?{numFmt:'0.0%'}:{}}));
    if (table.name==='Fluxo de caixa') sheet.getColumn(9).width=42;
    sheet.mergeCells(1,1,1,table.columns.length);
    sheet.getCell('A1').value='CANTINA MERCADO SOLIDÁRIO · '+table.name;
    sheet.getCell('A1').font={bold:true,color:{argb:'FFFFFFFF'},size:14};
    sheet.getCell('A1').fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF191918'}};
    sheet.getRow(1).height=25;
    sheet.getRow(3).values=table.columns.map(field=>field.name);
    sheet.getRow(3).eachCell(cell=>{
      cell.font={bold:true,color:{argb:'FF191918'}};
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFCA36'}};
    });
    table.rows.forEach((values,index)=>{
      const row=sheet.addRow(values.map((value,i)=>value==null?'':table.columns[i].money?value/100:value));
      if (index%2===0) row.eachCell({includeEmpty:true},cell=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF7F5EF'}};});
    });
    if (table.rows.length) sheet.autoFilter={from:{row:3,column:1},to:{row:sheet.rowCount,column:table.columns.length}};
  }
  const instructions=workbook.addWorksheet('Legenda');
  instructions.getColumn(1).width=105;
  instructions.addRow(['Cantina Mercado Solidário · Notas']);
  instructions.addRow([model.note]).alignment={wrapText:true};
  instructions.getRow(2).height=38;
  const buffer=await workbook.xlsx.writeBuffer();
  const url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const link=document.createElement('a');
  link.href=url;link.download='cantina-'+model.slug+'.xlsx';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function downloadReport(button) {
  const fields=button.parentElement;
  const status=fields.querySelector('[role="status"]');
  const issuer=hosted?profile.name:fields.querySelector('[data-report-issuer]')?.value.trim();
  const month=fields.querySelector('[data-report-month]')?.value;
  const daily='cashDay' in button.dataset;
  const monthly='cashMonth' in button.dataset;
  const ranged='cashRange' in button.dataset;
  const start=fields.querySelector('[data-report-start]')?.value;
  const end=fields.querySelector('[data-report-end]')?.value;
  if (ranged && (!start || !end || start>end)) {
    status.textContent='Informe um intervalo válido, com data final igual ou posterior à inicial.';
    return;
  }
  if ((daily || monthly) && button.dataset.export==='pdf' && !issuer) {
    status.textContent='Informe quem está emitindo o relatório.';
    fields.querySelector('[data-report-issuer]').focus();
    return;
  }
  if (monthly && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    status.textContent='Selecione o mês do relatório.';
    return;
  }
  button.disabled=true;
  status.textContent='Gerando arquivo…';
  try {
    state=read();
    const model=daily || monthly || ranged ? financeReport({day:button.dataset.cashDay,month,start,end,issuer}) : pageReport();
    if (button.dataset.export==='xlsx') {
      await loadExportLibrary('exceljs');
      await saveWorkbook(model);
    } else {
      const [,logo]=await Promise.all([loadExportLibrary('jspdf'),fetch('logo-mercado.png').then(async response=>{
        if (!response.ok) throw new Error('Logo indisponível');
        return new Uint8Array(await response.arrayBuffer());
      })]);
      await loadExportLibrary('jspdf-autotable');
      savePdf(model,logo);
    }
    status.textContent='Arquivo gerado.';
  } catch (error) {
    console.error(error);
    status.textContent='Não foi possível gerar o arquivo. Tente novamente.';
  } finally {
    button.disabled=false;
  }
}

async function copyMenuLink() {
  const status=document.querySelector('#qr-action-status');
  try {
    await navigator.clipboard.writeText(customerMenuURL());
    status.textContent='Link copiado.';
  } catch {
    const field=document.querySelector('.menu-address input');
    field.focus();
    field.select();
    status.textContent='Selecione Copiar para guardar o link.';
  }
}
async function downloadQrCard(button) {
  const status=document.querySelector('#qr-action-status');
  button.disabled=true;
  status.textContent='Preparando imagem…';
  try {
    const qr=qrcode(0,'M');
    qr.addData(customerMenuURL());
    qr.make();
    const logo=new Image();
    logo.src='/logo-mercado-transparente.png';
    const contours=new Image();
    contours.src='/contornos-cantina.svg';
    await Promise.all([logo.decode(),contours.decode(),document.fonts.load('800 72px Inter')]);
    const canvas=document.createElement('canvas');
    canvas.width=1200;
    canvas.height=1696;
    const ctx=canvas.getContext('2d');
    const block=(x,y,width,height,radius,color)=>{
      ctx.beginPath();
      ctx.roundRect(x,y,width,height,radius);
      ctx.fillStyle=color;
      ctx.fill();
    };
    const write=(text,y,font,color,max=1030)=>{
      ctx.fillStyle=color;
      ctx.font=font+' Inter, sans-serif';
      ctx.fillText(text,600,y,max);
    };
    ctx.fillStyle='#f7f2e6';
    ctx.fillRect(0,0,1200,1696);
    block(54,48,1092,1598,38,'#fffefa');
    block(54,48,1092,333,38,'#191918');
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(54,48,1092,333,38);
    ctx.clip();
    ctx.globalAlpha=.24;
    ctx.drawImage(contours,465,-120,840,620);
    ctx.restore();
    ctx.drawImage(logo,355,133,490,160);
    block(54,350,1092,14,0,'#ffca36');
    ctx.textAlign='center';
    write('Peça pelo celular',493,'800 83px','#191918');
    write('Escaneie o código com a câmera',574,'500 38px','#554a37');
    const count=qr.getModuleCount();
    const step=Math.floor(609/(count+8));
    const box=step*(count+8);
    const x=Math.floor((1200-box)/2);
    const y=625;
    block(x-16,y-16,box+32,box+32,22,'#ffca36');
    ctx.fillStyle='#fff';
    ctx.fillRect(x,y,box,box);
    ctx.fillStyle='#000';
    for (let row=0;row<count;row++) {
      for (let col=0;col<count;col++) {
        if (qr.isDark(row,col)) ctx.fillRect(x+(col+4)*step,y+(row+4)*step,step,step);
      }
    }
    block(192,1290,816,98,49,'#ffca36');
    write('Pagamento no balcão',1355,'800 47px','#191918');
    write('Informe a senha do pedido',1445,'650 36px','#29241c');
    write(new URL(customerMenuURL()).host,1505,'500 26px','#69573a');
    write('Há maior felicidade em dar do que em receber. · Atos 20:35',1585,'500 26px','#69573a',980);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('Falha ao criar imagem');
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;link.download='qr-cardapio-mercado-solidario.png';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    status.textContent='Imagem gerada.';
  } catch (error) {
    console.error(error);
    status.textContent='Não foi possível gerar a imagem. Tente novamente.';
  } finally {
    button.disabled=false;
  }
}
