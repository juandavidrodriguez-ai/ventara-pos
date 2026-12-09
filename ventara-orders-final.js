/* VENTARA POS — Pedidos. Módulo aislado: #orders + window.db.orders. */
(()=>{'use strict';
const S=['Pendiente','Entregado','Cancelado'],q=s=>document.querySelector(s),root=()=>q('#orders');
const canManageOrders=()=>typeof window.ventaraCanAccess==='function'&&window.ventaraCanAccess('orders');
const denyOrders=()=>{toast('Tu usuario no tiene permiso para modificar pedidos.');return false};
const appActive=()=>{const login=document.getElementById('loginScreen'),main=document.getElementById('mainApp');return !!main&&main.style.display!=='none'&&(!login||login.style.display==='none')};
function installOrdersFilterGuard(){/* Sin selectores globales: la duplicada se identifica por su input exacto. */}
function removeDuplicateFilter(){
  const r=root(); if(!r)return;
  r.querySelectorAll('input[placeholder="NIT o cliente"]').forEach(input=>{
    const box=input.closest('.field');
    if(box && box!==r && !box.contains(document.getElementById('ventaraOrderFilterText'))){
      box.style.display='none';
    }else{
      input.style.display='none';
    }
  });
}
const getDb=()=>{try{if(typeof db!=='undefined'&&db&&typeof db==='object')return db}catch(e){}try{if(typeof window.db==='object'&&window.db)return window.db}catch(e){}return null};
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const money=v=>{try{return typeof window.money==='function'?window.money(Number(v)||0):'$ '+Number(v||0).toLocaleString('es-CO')}catch{return '$ '+Number(v||0).toLocaleString('es-CO')}};
const products=()=>{const d=getDb();return Array.isArray(d?.products)?d.products:[]};
const customers=()=>{const d=getDb();return Array.isArray(d?.customers)?d.customers:Array.isArray(d?.clients)?d.clients:[]};
const orders=()=>{const d=getDb();if(!d)return[];d.orders=Array.isArray(d.orders)?d.orders:[];return d.orders};
const pn=p=>String(p?.name||p?.nombre||p?.description||p?.descripcion||'Producto');
const pp=p=>Number(p?.price??p?.salePrice??p?.sellingPrice??p?.precioVenta??p?.precio??p?.unitPrice??0)||0;
const cn=c=>String(c?.name||c?.fullName||c?.nombre||c?.businessName||c?.razonSocial||c?.commercialName||'Cliente');
const cp=c=>String(c?.phone||c?.telephone||c?.telefono||c?.mobile||c?.celular||c?.phoneNumber||'');
const ca=c=>String(c?.address||c?.direccion||c?.deliveryAddress||'');
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const date=v=>{const a=String(v||'').split('-');return a.length===3?(`${a[2]}/${a[1]}/${a[0]}`):String(v||'—')};

/* Identificadores: siempre cadena limpia, sin formato monetario. */
const normalizeIdentifier=value=>String(value??'').replace(/\D/g,'');
const identifierFields=o=>[
  o?.id,o?.number,o?.orderNumber,o?.invoice,o?.invoiceNumber,o?.factura,
  o?.reference,o?.referencia,o?.ref,o?.customerId,o?.clientId,o?.phone,
  o?.document,o?.documento,o?.cedula,o?.identification,o?.identificacion,
  o?.nit,o?.uniqueCode,o?.codigoUnico,o?.barcode,o?.codigoBarras,o?.sku
].map(normalizeIdentifier).filter(Boolean);

let mutationInFlight=false;
const toast=m=>{try{if(typeof window.toast==='function')window.toast(m);else console.log('[VENTARA]',m)}catch{}};
let draft=[],editingId=null,filters={text:'',status:'Todos',alert:'Todos',dateMode:'all',date:''};
const normalize=s=>S.includes(String(s))?String(s):'Pendiente';
const alertInfo=o=>{const st=normalize(o?.status);if(st==='Entregado')return ['ENTREGADO','g'];if(st==='Cancelado')return ['CANCELADO','r'];const d=String(orderDate(o)||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return ['SIN FECHA','m'];const t=today();if(d<t)return ['¡VENCIDO / RETRASADO!','r'];if(d>t)return ['PROGRAMADO','b'];const tm=String(o?.deliveryTime||'');if(/^\d{2}:\d{2}$/.test(tm)){const now=new Date(),cur=`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;if(cur>tm)return ['¡VENCIDO / RETRASADO!','r'];}return ['¡ENTREGAR HOY!','w']};
const badge=(v,c)=>`<span class="badge ${c}">${esc(v)}</span>`;
const total=o=>Number.isFinite(Number(o?.total))?Number(o.total)||0:(Array.isArray(o?.items)?o.items:[]).reduce((a,i)=>a+(Number(i?.qty)||0)*(Number(i?.price)||0),0);
const customerFor=o=>{const a=customers();const cid=o?.customerId??o?.clientId??'';return a.find(c=>String(c?.id)===String(cid))||a.find(c=>cn(c)===String(o?.customer||''))||a[0]};
const orderId=o=>String(o?.id||o?.number||'');
const orderDate=o=>o?.deliveryDate||o?.date||'';

/* La búsqueda compara identificadores normalizados; no exige puntos de miles. */
const latestOrderDate=()=>orders().map(x=>String(orderDate(x)||'')).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)).sort().pop()||'';
const matches=o=>{
  const text=String(filters.text||'').trim().toLowerCase();
  const cleanText=normalizeIdentifier(filters.text);
  const c=customerFor(o)||{};
  const textual=[
    o?.customer,o?.address,o?.phone,cn(c),cp(c),c?.businessName,c?.razonSocial
  ].map(x=>String(x??'').toLowerCase()).join(' ');
  const identifiers=identifierFields({...o,...c});
  if(text && !textual.includes(text) && !(cleanText && identifiers.some(id=>id===cleanText || id.includes(cleanText))))return false;
  if(filters.status!=='Todos'&&normalize(o.status)!==filters.status)return false;
  if(filters.alert!=='Todos'&&alertInfo(o)[0]!==filters.alert)return false;
  const od=String(orderDate(o)||'');if(filters.dateMode==='date'&&od!==filters.date)return false;if(filters.dateMode==='latest'&&od!==latestOrderDate())return false;return true
};
const statusOptions=s=>S.map(x=>`<option value="${x}" ${x===normalize(s)?'selected':''}>${x}</option>`).join('');
function history(o,action){o.history=Array.isArray(o.history)?o.history:[];o.history.push({action,at:new Date().toISOString()})}
function row(o){const [al,ac]=alertInfo(o),c=customerFor(o),st=normalize(o.status);return `<tr><td><b>${esc(orderId(o)||'—')}</b></td><td>${esc(o.customer||cn(c)||'Consumidor Final')}</td><td style="white-space:normal">${esc(o.address||'—')}<br><small class="muted">${esc(o.phone||cp(c)||'Sin teléfono')}</small></td><td>${esc([date(orderDate(o)),o.deliveryTime].filter(x=>x&&x!=='—').join(' · ')||'Sin programar')}</td><td><b>${money(total(o))}</b></td><td><select class="order-status-select" data-id="${esc(o.id)}" aria-label="Estado del pedido ${esc(o.id)}">${statusOptions(st)}</select></td><td>${badge(al,ac)}</td><td><div class="actions" style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="btn sm" data-action="details" data-id="${esc(o.id)}">Ver detalles</button>${st==='Pendiente'?'<button type="button" class="btn sm success" data-action="deliver" data-id="'+esc(o.id)+'">Marcar entregado</button><button type="button" class="btn sm danger" data-action="cancel" data-id="'+esc(o.id)+'">Cancelar</button>':''}<button type="button" class="btn sm danger" data-action="delete" data-id="${esc(o.id)}">Eliminar</button></div></td></tr>`}
function render(){if(!canManageOrders()){const r=root();if(r)r.innerHTML='<div class="card"><b>Acceso restringido</b><p>Tu usuario no tiene permiso para consultar pedidos.</p></div>';return false}const r=root(),all=orders();if(!r)return false;installOrdersFilterGuard();const list=all.filter(matches),t=today(),pending=all.filter(o=>normalize(o.status)==='Pendiente'),todayN=pending.filter(o=>orderDate(o)===t).length,overdue=pending.filter(o=>orderDate(o)&&orderDate(o)<t).length,scheduled=pending.filter(o=>orderDate(o)&&orderDate(o)>t).length,delivered=all.filter(o=>normalize(o.status)==='Entregado').length,cancelled=all.filter(o=>normalize(o.status)==='Cancelado').length;
r.innerHTML=`<div class="head"><div><h1>Pedidos</h1><p>Despacho, entregas programadas y seguimiento preventivo.</p></div><div class="actions"><button id="ventaraNewOrder" class="btn primary" type="button">+ Nuevo pedido</button></div></div>
<div class="card ventara-orders-card"><div class="ventara-orders-summary" style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:12px"><span><b>${pending.length}</b> pendientes</span><span><b>${todayN}</b> entregar hoy</span><span><b>${overdue}</b> retrasados</span><span><b>${scheduled}</b> programados</span><span><b>${delivered}</b> entregados</span><span><b>${cancelled}</b> cancelados</span></div>
<div class="ventara-orders-filters" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin:14px 0"><div class="field" style="flex:1;min-width:220px"><label>Buscar pedido</label><input id="ventaraOrderFilterText" type="search" value="${esc(filters.text)}" placeholder="Pedido, factura, referencia, cédula, único o cliente"></div><div class="field"><label>Estado</label><select id="ventaraOrderFilterStatus"><option>Todos</option>${S.map(s=>`<option ${filters.status===s?'selected':''}>${s}</option>`).join('')}</select></div><div class="field"><label>Alerta</label><select id="ventaraOrderFilterAlert"><option>Todos</option><option ${filters.alert==='¡ENTREGAR HOY!'?'selected':''}>¡ENTREGAR HOY!</option><option ${filters.alert==='¡VENCIDO / RETRASADO!'?'selected':''}>¡VENCIDO / RETRASADO!</option><option ${filters.alert==='PROGRAMADO'?'selected':''}>PROGRAMADO</option><option ${filters.alert==='ENTREGADO'?'selected':''}>ENTREGADO</option><option ${filters.alert==='CANCELADO'?'selected':''}>CANCELADO</option><option ${filters.alert==='SIN FECHA'?'selected':''}>SIN FECHA</option></select></div><button type="button" class="btn" id="ventaraOrderDateButton">Fecha${filters.dateMode==='date'&&filters.date?' · '+esc(date(filters.date)):filters.dateMode==='latest'?' · Último':''}</button><button type="button" class="btn" id="ventaraClearOrderFilters">Limpiar filtros</button></div>
<div class="tablewrap"><table class="table"><thead><tr><th>ID PEDIDO</th><th>CLIENTE</th><th>DIRECCIÓN / TEL.</th><th>FECHA / HORA ENTREGA</th><th>TOTAL</th><th>ESTADO</th><th>ALERTA</th><th>ACCIONES</th></tr></thead><tbody>${list.length?list.map(row).join(''):'<tr><td colspan="8" class="empty">No hay pedidos que coincidan con los filtros.</td></tr>'}</tbody></table></div></div>`;
bindList();removeDuplicateFilter();return true}
function bindList(){const r=root();r.querySelector('#ventaraNewOrder')?.addEventListener('click',()=>openModal());r.querySelector('#ventaraOrderFilterText')?.addEventListener('input',e=>{filters.text=e.target.value;render()});r.querySelector('#ventaraOrderFilterStatus')?.addEventListener('change',e=>{filters.status=e.target.value;render()});r.querySelector('#ventaraOrderFilterAlert')?.addEventListener('change',e=>{filters.alert=e.target.value;render()});r.querySelector('#ventaraOrderDateButton')?.addEventListener('click',()=>openDateFilter());r.querySelector('#ventaraClearOrderFilters')?.addEventListener('click',()=>{filters={text:'',status:'Todos',alert:'Todos',dateMode:'all',date:''};render()});r.querySelectorAll('.order-status-select').forEach(s=>s.addEventListener('change',()=>setStatus(s.dataset.id,s.value)));r.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('click',()=>{const o=orders().find(x=>String(x.id)===String(b.dataset.id));if(!o)return;b.dataset.action==='details'?details(o):b.dataset.action==='deliver'?setStatus(o.id,'Entregado'):b.dataset.action==='cancel'?confirm(`¿Cancelar el pedido ${o.id}?`)&&setStatus(o.id,'Cancelado'):b.dataset.action==='delete'&&confirm(`¿Eliminar definitivamente el pedido ${o.id}? Esta acción no se puede deshacer.`)&&deleteOrder(o.id)}))}
function frame(id,title,html){document.getElementById(id)?.remove();const e=document.createElement('div');e.id=id;e.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:100000';e.innerHTML=`<div style="width:min(980px,94vw);max-height:92vh;overflow:auto;background:#fff;border-radius:14px;padding:22px"><div style="display:flex;justify-content:space-between;align-items:center"><h2>${title}</h2><button class="btn sm" id="${id}Close">✕</button></div>${html}</div>`;document.body.appendChild(e);q('#'+id+'Close').onclick=()=>e.remove();return e}
function openDateFilter(){const e=frame('ventaraOrderDateFilter','Buscar pedidos por fecha',`<div class="form"><div class="field"><label>Fecha</label><select id="orderDateMode"><option value="all" ${filters.dateMode==='all'?'selected':''}>Todas las fechas</option><option value="latest" ${filters.dateMode==='latest'?'selected':''}>Más recientes / último pedido</option><option value="date" ${filters.dateMode==='date'?'selected':''}>Una fecha específica</option></select></div><div class="field"><label>Fecha específica</label><input id="orderDateValue" type="date" value="${esc(filters.date||'')}" ${filters.dateMode==='date'?'':'disabled'}></div></div><div class="actions" style="margin-top:16px"><button type="button" class="btn" id="orderDateCancel">Cancelar</button><button type="button" class="btn success" id="orderDateApply">Buscar</button></div>`);const mode=q('#orderDateMode'),value=q('#orderDateValue');mode.onchange=()=>{value.disabled=mode.value!=='date';if(mode.value==='date'&&!value.value)value.value=today()};q('#orderDateCancel').onclick=()=>e.remove();q('#orderDateApply').onclick=()=>{filters.dateMode=mode.value;filters.date=mode.value==='date'?value.value:'';e.remove();render()}}
function openModal(order=null){if(!canManageOrders())return denyOrders();const d=getDb();if(!d)return toast('Los datos todavía no están disponibles.');editingId=order?.id||null;draft=(order?.items||[]).map(i=>({productId:i.productId,name:i.name||'Producto',qty:Number(i.qty)||1,price:Number(i.price)||0,subtotal:Number(i.subtotal)||((Number(i.qty)||0)*(Number(i.price)||0))}));const c=customerFor(order||{}),ps=products().filter(p=>p.active!==false).map(p=>`<option value="${esc(p.id)}">${esc(pn(p))} — ${money(pp(p))}</option>`).join(''),cs=customers().map(c=>`<option value="${esc(c.id)}" ${String(c.id)===String(order?.customerId||'')?'selected':''}>${esc(cn(c))}${cp(c)?' · '+esc(cp(c)):''}</option>`).join('');const e=frame('ventaraOrderModal',order?'Editar pedido '+order.id:'Nuevo pedido',`<form id="ventaraOrderForm"><div class="form"><div class="field"><label>Cliente</label><select id="oCustomer"><option value="">Consumidor Final</option>${cs}</select></div><div class="field"><label>Teléfono</label><input id="oPhone" value="${esc(order?.phone||cp(c))}"></div><div class="field full"><label>Dirección de entrega</label><input id="oAddress" value="${esc(order?.address||ca(c))}"></div><div class="field"><label>Fecha de entrega</label><input id="oDate" type="date" value="${esc(order?.deliveryDate||today())}"></div><div class="field"><label>Hora de entrega</label><input id="oTime" type="time" value="${esc(order?.deliveryTime||'')}"></div><div class="field"><label>Estado</label><select id="oStatus">${statusOptions(order?.status||'Pendiente')}</select></div></div><h3>Productos del pedido</h3><div style="display:grid;grid-template-columns:minmax(0,1fr) 120px auto;gap:10px;align-items:end"><div class="field"><label>Producto</label><select id="oProduct"><option value="">Selecciona un producto...</option>${ps}</select></div><div class="field"><label>Cantidad</label><input id="oQty" type="number" min="1" step="1" value="1"></div><button id="oAdd" type="button" class="btn primary">+ Agregar ítem</button></div><div class="tablewrap"><table class="table"><thead><tr><th>Producto</th><th>Cantidad</th><th>Precio Unit.</th><th>Subtotal</th><th>Eliminar</th></tr></thead><tbody id="oItems"></tbody></table></div><div class="totalline grand"><span>Total</span><b id="oTotal"></b></div><div class="actions" style="margin-top:16px"><button id="oCancel" type="button" class="btn">Cancelar</button><button id="oSave" type="button" class="btn success">Guardar pedido</button></div></form>`);q('#oCustomer').onchange=()=>{const x=customers().find(z=>String(z.id)===q('#oCustomer').value);if(x){q('#oPhone').value=cp(x);q('#oAddress').value=ca(x)}};q('#oAdd').onclick=add;q('#oCancel').onclick=()=>e.remove();q('#oSave').onclick=()=>q('#ventaraOrderForm')?.requestSubmit();q('#ventaraOrderForm').onsubmit=submit;items()}
function add(){const p=products().find(x=>String(x.id)===q('#oProduct').value),qty=Math.max(1,Math.floor(Number(q('#oQty').value)||1));if(!p)return toast('Selecciona un producto.');const x=draft.find(i=>String(i.productId)===String(p.id));if(x)x.qty+=qty;else draft.push({productId:p.id,name:pn(p),qty,price:pp(p)});draft.forEach(x=>x.subtotal=x.qty*x.price);items()}
function items(){const b=q('#oItems');if(!b)return;b.innerHTML=draft.length?draft.map((x,i)=>`<tr><td>${esc(x.name)}</td><td><input class="order-qty" data-i="${i}" type="number" min="1" step="1" value="${x.qty}" style="width:90px"></td><td>${money(x.price)}</td><td><b>${money(x.qty*x.price)}</b></td><td><button type="button" class="btn sm danger" data-del="${i}">Eliminar</button></td></tr>`).join(''):'<tr><td colspan="5" class="empty">Agrega productos al pedido.</td></tr>';b.querySelectorAll('[data-del]').forEach(x=>x.onclick=()=>{draft.splice(Number(x.dataset.del),1);items()});b.querySelectorAll('.order-qty').forEach(x=>x.onchange=()=>{draft[Number(x.dataset.i)].qty=Math.max(1,Math.floor(Number(x.value)||1));items()});q('#oTotal').textContent=money(draft.reduce((a,x)=>a+x.qty*x.price,0))}
function closeOrderModal(e){if(!e)return;try{e.remove()}catch(err){console.warn('[VENTARA] order modal close',err)}}
async function deleteOrder(id){
 if(!canManageOrders())return denyOrders();
 if(mutationInFlight)return toast('Hay otra operación de pedidos en curso. Espera la confirmación.');
 const d=getDb();if(!d||!Array.isArray(d.orders))return;
 const i=d.orders.findIndex(x=>String(x.id)===String(id));if(i<0)return toast('No se encontró el pedido.');
 const before=structuredClone(d),targetId=String(id);mutationInFlight=true;
 try{
  d.orders.splice(i,1);
  const synced=await window.persistCriticalChange(before,state=>!(state.orders||[]).some(x=>String(x.id)===targetId));
  if(!synced){render();return toast('La eliminación no se confirmó en la nube. El pedido se conservó.')}
  render();toast('Pedido eliminado y confirmado en la nube.');
 }catch(err){console.error('[VENTARA] order delete',err);toast('No se pudo confirmar la eliminación.')}
 finally{mutationInFlight=false}
} 
async function submit(e){
 if(!canManageOrders()){e.preventDefault();return denyOrders()}
 e.preventDefault();
 if(mutationInFlight)return toast('Hay otra operación de pedidos en curso. Espera la confirmación.');
 if(!draft.length)return toast('Agrega al menos un producto al pedido.');
 const d=getDb();if(!d)return toast('Los datos todavía no están disponibles.');
 const c=customers().find(x=>String(x.id)===q('#oCustomer').value),now=new Date().toISOString();
 const payload={customer:c?cn(c):'Consumidor Final',customerId:c?.id||null,address:q('#oAddress').value.trim(),phone:q('#oPhone').value.trim(),deliveryDate:q('#oDate').value,deliveryTime:q('#oTime').value,items:draft.map(x=>({...x,subtotal:x.qty*x.price})),total:draft.reduce((a,x)=>a+x.qty*x.price,0),status:normalize(q('#oStatus').value)};
 const before=structuredClone(d),editing=!!editingId,targetId=editing?String(editingId):(typeof uid==='function'?uid('ped'):'PED-'+Date.now()+'-'+Math.random().toString(36).slice(2,8));
 mutationInFlight=true;
 try{
  let expectedUpdatedAt=now;
  if(editing){
   const o=d.orders.find(x=>String(x.id)===targetId);
   if(!o){mutationInFlight=false;return toast('No se encontró el pedido.')}
   Object.assign(o,payload,{updatedAt:now});history(o,'Pedido actualizado');
  }else{
   const o={id:targetId,...payload,createdAt:now,updatedAt:now,history:[{action:'Creado',at:now}]};
   d.orders.unshift(o);
  }
  const synced=await window.persistCriticalChange(before,state=>(state.orders||[]).some(x=>String(x.id)===targetId&&Math.abs((Number(x.total)||0)-payload.total)<0.005&&String(x.updatedAt||x.createdAt||'')===expectedUpdatedAt));
  if(!synced){render();toast('El pedido no se confirmó en la nube. No se dará por creado ni actualizado.');return}
  editingId=null;closeOrderModal(document.getElementById('ventaraOrderModal'));render();
  toast(editing?'Pedido actualizado y confirmado en la nube.':'Pedido creado y confirmado en la nube.');
 }catch(err){console.error('[VENTARA] order save',err);toast('No se pudo confirmar el pedido. No se dará por guardado.')}
 finally{mutationInFlight=false}
}async function setStatus(id,status){
 if(!canManageOrders())return denyOrders();
 if(mutationInFlight)return toast('Hay otra operación de pedidos en curso. Espera la confirmación.');
 const d=getDb(),o=d?.orders?.find(x=>String(x.id)===String(id));if(!o||!S.includes(status))return;
 const before=structuredClone(d),targetId=String(id),now=new Date().toISOString();mutationInFlight=true;
 try{
  o.status=status;o.updatedAt=now;if(status==='Entregado')o.deliveredAt=now;if(status==='Cancelado')o.cancelledAt=now;history(o,'Estado: '+status);
  const synced=await window.persistCriticalChange(before,state=>(state.orders||[]).some(x=>String(x.id)===targetId&&x.status===status&&String(x.updatedAt||'')===now));
  if(!synced){render();return toast('El cambio de estado no se confirmó en la nube. Se conservó el estado anterior.')}
  render();toast('Pedido '+o.id+': '+status+' · confirmado en la nube.');
 }catch(err){console.error('[VENTARA] order status',err);toast('No se pudo confirmar el cambio de estado.')}
 finally{mutationInFlight=false}
}
function details(o){if(!canManageOrders())return denyOrders();const items=(o.items||[]).map(x=>`<tr><td>${esc(x.name)}</td><td>${x.qty}</td><td>${money(x.price)}</td><td>${money(x.qty*x.price)}</td></tr>`).join('');frame('ventaraOrderDetails','Detalle del pedido',`<div class="form"><div class="field"><label>ID PEDIDO</label><input value="${esc(o.id)}" disabled></div><div class="field"><label>CLIENTE</label><input value="${esc(o.customer||'Consumidor Final')}" disabled></div><div class="field"><label>TELÉFONO</label><input value="${esc(o.phone||'—')}" disabled></div><div class="field full"><label>DIRECCIÓN</label><input value="${esc(o.address||'—')}" disabled></div><div class="field"><label>FECHA</label><input value="${esc(date(o.deliveryDate))}" disabled></div><div class="field"><label>HORA</label><input value="${esc(o.deliveryTime||'—')}" disabled></div><div class="field"><label>ESTADO</label><select id="detailStatus">${statusOptions(o.status)}</select></div></div><div class="tablewrap"><table class="table"><thead><tr><th>Producto</th><th>Cantidad</th><th>Precio Unit.</th><th>Subtotal</th></tr></thead><tbody>${items||'<tr><td colspan="4">Sin ítems</td></tr>'}</tbody></table></div><div class="totalline grand"><span>Total</span><b>${money(total(o))}</b></div><div class="actions" style="margin-top:16px"><button type="button" class="btn" id="detailClose">Cerrar</button><button type="button" class="btn primary" id="detailEdit">Editar</button></div>`);q('#detailStatus').onchange=()=>{setStatus(o.id,q('#detailStatus').value);document.getElementById('ventaraOrderDetails')?.remove()};q('#detailClose').onclick=()=>document.getElementById('ventaraOrderDetails')?.remove();q('#detailEdit').onclick=()=>{document.getElementById('ventaraOrderDetails')?.remove();openModal(o)}}
function mount(){const r=root();if(!r)return false;if(!r.querySelector('.ventara-orders-card'))return render();return true}
function watch(){let scheduled=false;const tick=()=>{if(!appActive())return;if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;if(!appActive())return;const r=root();if(r&&!r.querySelector('.ventara-orders-card'))render();else removeDuplicateFilter()})};const host=document.getElementById('mainApp');if(!host)return;new MutationObserver(tick).observe(host,{childList:true,subtree:true});tick()}
window.ventaraOrders={render,openNew:()=>openModal(),setStatus};window.renderOrders=render;window.openOrderModal=()=>openModal();window.setOrderStatus=setStatus;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{installOrdersFilterGuard();watch()},{once:true});else{installOrdersFilterGuard();watch();}

/* Cobro a crédito: validación DOM aislada y delegación al flujo nativo de venta. */
/* Normaliza el ID del cliente elegido en el selector de crédito.
   El <select> siempre entrega strings; los datos antiguos pueden tener IDs numéricos.
   Se conserva el finishSale nativo y toda su lógica de crédito/persistencia. */
function installCreditClientIdNormalization(){
  if(window.__ventaraCreditClientIdNormalization)return;
  const nativeFinishSale=window.finishSale;
  if(typeof nativeFinishSale!=='function'){
    console.warn('[VENTARA] finishSale nativo aún no está disponible; no se instaló la normalización.');
    return;
  }
  window.finishSale=function(methodOverride,totalOverride){
    if(methodOverride==='Crédito'){
      try{
        const select=document.getElementById('creditClientSelect');
        const selectedId=select ? String(select.value||'').trim() : '';
        const clients=typeof db!=='undefined' && Array.isArray(db?.clients) ? db.clients : [];
        const selectedClient=clients.find(c=>c && c.id!=null && String(c.id).trim()===selectedId);
        if(!selectedId || !selectedClient){
          if(typeof toast==='function')toast('No se pudo identificar al cliente seleccionado. Vuelve a seleccionarlo.');
          return null;
        }
        /* Restaurar el tipo original del ID para que la búsqueda estricta nativa coincida. */
        posClient=selectedClient.id;
      }catch(error){
        console.error('[VENTARA] No se pudo normalizar el cliente de crédito:',error);
        if(typeof toast==='function')toast('No se pudo validar el cliente seleccionado.');
        return null;
      }
    }
    return nativeFinishSale.apply(this,arguments);
  };
  window.__ventaraCreditClientIdNormalization=true;
}
installCreditClientIdNormalization();

function installCreditPaymentGuard(){
  if(window.__ventaraCreditPaymentGuard)return;
  window.__ventaraCreditPaymentGuard=true;
  document.addEventListener('click',function(ev){
    const button=ev.target.closest('button'); if(!button)return;
    if(!(button.textContent||'').trim().includes('CONFIRMAR Y REGISTRAR VENTA'))return;
    const creditFields=document.getElementById('creditFields');
    if(!creditFields || getComputedStyle(creditFields).display==='none')return;
    const creditSelect=document.getElementById('creditClientSelect') || creditFields.querySelector('select');
    const selectedOpt=creditSelect && creditSelect.selectedIndex>=0 ? creditSelect.options[creditSelect.selectedIndex] : null;
    const clientId=creditSelect ? creditSelect.value : '';
    const clientName=selectedOpt ? selectedOpt.text : '';
    if(!clientId && (!clientName || clientName.toLowerCase().includes('selecciona'))){
      ev.preventDefault();ev.stopImmediatePropagation();alert('Por favor selecciona un cliente para la venta a crédito.');return;
    }
    ev.preventDefault();ev.stopImmediatePropagation();
    try{
      if(typeof window.selectPay==='function')window.selectPay('Crédito');
      const attr=button.getAttribute('onclick')||'';const m=attr.match(/confirmPayment\(([^,]+)/);const total=Number(m&&m[1])||0;
      if(typeof window.confirmPayment==='function'){window.confirmPayment(total,ev)}
      else alert('No se encontró la función de registro de venta.');
    }catch(err){console.error('[VENTARA] Cobro crédito:',err);alert('No se pudo registrar la venta a crédito: '+(err&&err.message||String(err)))}
  },true);
}
installCreditPaymentGuard();

/* Abonos: saldo real, historial consultable y flujo visual aislado de cartera. */
const ventaraAbonoNumber=value=>{const s=String(value??'');const cleaned=s.replace(/[^0-9,-]/g,'');if(!cleaned)return 0;if(cleaned.includes(',')){const parts=cleaned.split(',');if(parts.length===2&&parts[1].length<=2)return Number(cleaned.replace(/\./g,'').replace(',','.'))||0}return Number(cleaned.replace(/[.,]/g,''))||0};
function ventaraAbonoClientByRow(fila){const d=getDb();const cells=fila?.querySelectorAll?.('td');const visibleName=String(cells?.[0]?.textContent||'').trim().split(/\s*\n\s*/)[0].trim();const clients=Array.isArray(d?.clients)?d.clients:[];return{client:clients.find(c=>String(c?.name||'').trim()===visibleName)||null,name:visibleName||'Cliente',balanceText:String(cells?.[2]?.textContent||'$0').trim(),cells}}
function ventaraAbonoHistory(client){const d=getDb();const payments=Array.isArray(d?.payments)?d.payments:[];return payments.filter(p=>String(p?.clientId||'')===String(client?.id||'')&&(p?.type==='abono_cartera'||p?.category==='Abono de cartera'||p?.isCreditPayment===true)).sort((a,b)=>String(b?.dateTime||b?.date||'').localeCompare(String(a?.dateTime||a?.date||'')))}
function ventaraMostrarConsulta(client){if(!client)return;const history=ventaraAbonoHistory(client);const initial=history.length?history.reduce((max,p)=>Math.max(max,Number(p?.saldoAnterior)||0),Number(client.balance)||0):Number(client.balance)||0;const rows=history.length?history.map(p=>{const saldoAnterior=Number(p?.saldoAnterior)||0;const valor=Number(p?.value)||0;const restante=Number(p?.saldoRestante);return '<tr><td>'+String(p?.dateTime||p?.date||'—')+'</td><td>'+money(valor)+'</td><td>'+money(Number.isFinite(restante)?restante:Math.max(0,saldoAnterior-valor))+'</td><td>'+esc(p?.refFactura||p?.invoiceRef||'S/N')+'</td></tr>'}).join(''):'<tr><td colspan="4" class="empty">No hay abonos registrados para este cliente.</td></tr>';const html='<div class="head" style="margin-bottom:12px"><div><h2>Consulta de abonos</h2><p class="muted">'+esc(client.name||'Cliente')+'</p></div><button class="btn" type="button" id="ventaraCloseAbonoConsulta">Cerrar</button></div>'+'<div class="grid cols3" style="margin-bottom:16px"><div class="card kpi"><div class="label">Saldo inicial registrado</div><div class="value">'+money(initial)+'</div></div><div class="card kpi"><div class="label">Saldo pendiente actual</div><div class="value">'+money(client.balance||0)+'</div></div><div class="card kpi"><div class="label">Total abonado</div><div class="value">'+money(history.reduce((a,p)=>a+(Number(p?.value)||0),0))+'</div></div></div>'+'<div class="tablewrap"><table class="table"><thead><tr><th>Fecha y hora</th><th>Valor abonado</th><th>Saldo restante</th><th>Factura / Ref.</th></tr></thead><tbody>'+rows+'</tbody></table></div>';if(typeof window.openModal==='function'){window.openModal(html);setTimeout(()=>document.getElementById('ventaraCloseAbonoConsulta')?.addEventListener('click',()=>window.closeModal?.()),0)}}
function ventaraAgregarConsultar(){const receivables=document.getElementById('receivables');if(!receivables)return;receivables.querySelectorAll('tr').forEach(fila=>{const cells=fila.querySelectorAll('td');if(cells.length<6||fila.querySelector('.ventara-consultar-abono'))return;const actions=cells[cells.length-1];const abonar=Array.from(actions.querySelectorAll('button')).find(b=>(b.textContent||'').trim().toLowerCase()==='abonar');if(!abonar)return;const consultar=document.createElement('button');consultar.type='button';consultar.className='btn sm ventara-consultar-abono';consultar.textContent='Consultar';consultar.title='Consultar historial de abonos';consultar.style.marginLeft='7px';actions.insertBefore(consultar,abonar.nextSibling)})}
function ventaraGuardarAbono(fila,info,montoInput,refInput){const client=info.client;if(!client)return false;const saldoAnterior=Number(client.balance)||ventaraAbonoNumber(info.balanceText);const monto=ventaraAbonoNumber(montoInput?.value);if(!Number.isFinite(monto)||monto<=0){alert('El monto debe ser mayor a $0.');montoInput?.focus();return false}const montoAplicado=Math.min(monto,saldoAnterior);const refFactura=String(refInput?.value||'').trim()||'S/N';const fechaHora=new Date().toLocaleString('es-CO');const nuevoSaldo=Math.max(0,saldoAnterior-montoAplicado);client.balance=nuevoSaldo;const d=getDb();d.payments=Array.isArray(d.payments)?d.payments:[];d.payments.unshift({id:typeof uid==='function'?uid('pa'):'pa-'+Date.now(),date:today(),dateTime:fechaHora,clientId:client.id,value:montoAplicado,method:'Efectivo',type:'abono_cartera',category:'Abono de cartera',isCreditPayment:true,saldoAnterior,saldoRestante:nuevoSaldo,refFactura});try{localStorage.setItem('ventara_pos_v1',JSON.stringify(d))}catch(err){console.warn('[VENTARA] abono local save',err)}try{if(typeof window.cloudSave==='function')Promise.resolve(window.cloudSave()).catch(err=>console.warn('[VENTARA] abono cloud save',err))}catch(err){console.warn('[VENTARA] abono cloud save',err)}if(fila&&info.cells?.[2])info.cells[2].textContent=money(nuevoSaldo);return{saldoAnterior,montoAplicado,refFactura,fechaHora,nuevoSaldo}}
function ventaraMostrarComprobanteAbono(data,nombreCliente){const html='<div style="max-width:620px;margin:auto"><div style="text-align:center;padding:4px 0 14px"><div style="font-size:34px;line-height:1">✓</div><h2 style="margin:8px 0 4px">Abono registrado</h2><p class="muted" style="margin:0">Comprobante de abono a crédito</p></div><div class="card" style="box-shadow:none;border:1px solid var(--border);margin-bottom:14px"><div class="grid cols2" style="gap:12px"><div><small class="muted">Cliente</small><div><b>'+esc(nombreCliente)+'</b></div></div><div><small class="muted">Fecha y hora</small><div><b>'+esc(data.fechaHora)+'</b></div></div><div><small class="muted">Factura / Ref.</small><div><b>'+esc(data.refFactura)+'</b></div></div><div><small class="muted">Saldo anterior</small><div><b>'+money(data.saldoAnterior)+'</b></div></div></div></div><div class="card" style="box-shadow:none;border:1px solid var(--border);margin-bottom:14px"><div class="totalline"><span>Valor abonado</span><b>'+money(data.montoAplicado)+'</b></div><div class="totalline grand"><span>Saldo pendiente</span><b>'+money(data.nuevoSaldo)+'</b></div></div><div class="actions" style="justify-content:flex-end"><button type="button" class="btn primary" id="ventaraCerrarComprobante">Aceptar</button></div></div>';if(typeof window.openModal==='function'){window.openModal(html);setTimeout(()=>document.getElementById('ventaraCerrarComprobante')?.addEventListener('click',()=>{window.closeModal?.();const receivables=document.getElementById('receivables');if(receivables)ventaraAgregarConsultar()}),0)}}
function ventaraMostrarAbonoForm(fila,info){if(!info.client){alert('No se encontró el cliente en los datos actuales.');return}const saldo=Number(info.client.balance)||ventaraAbonoNumber(info.balanceText);const nombre=info.name;const refDefault='FAC-'+Math.floor(1000+Math.random()*9000);const html='<div style="max-width:620px;margin:auto"><div class="head" style="margin-bottom:18px"><div><h2 style="margin-bottom:4px">Registrar abono</h2><p class="muted" style="margin:0">Abono a crédito del cliente</p></div><button class="btn" type="button" id="ventaraCancelarAbono">Cerrar</button></div><div class="card" style="box-shadow:none;border:1px solid var(--border);margin-bottom:16px"><div class="grid cols2" style="gap:14px"><div><small class="muted">Cliente</small><div style="font-size:18px"><b>'+esc(nombre)+'</b></div></div><div><small class="muted">Saldo pendiente actual</small><div style="font-size:18px"><b>'+money(saldo)+'</b></div></div></div></div><div class="form"><div class="field"><label>Valor a abonar</label><input id="ventaraAbonoMonto" type="number" min="1" step="1" placeholder="Ej. 1000" autofocus></div><div class="field"><label>Factura / Remisión (opcional)</label><input id="ventaraAbonoRef" value="'+esc(refDefault)+'" placeholder="FAC-0000"></div></div><div style="margin-top:10px;padding:11px 13px;border-radius:10px;background:var(--bg,#f5f7f9);border:1px solid var(--border)"><span class="muted">El saldo se actualizará automáticamente después de registrar el abono.</span></div><div class="actions" style="justify-content:flex-end;margin-top:18px"><button type="button" class="btn" id="ventaraCancelarAbono2">Cancelar</button><button type="button" class="btn primary" id="ventaraRegistrarAbono">Registrar abono</button></div></div>';if(typeof window.openModal==='function'){window.openModal(html);setTimeout(()=>{document.getElementById('ventaraCancelarAbono')?.addEventListener('click',()=>window.closeModal?.());document.getElementById('ventaraCancelarAbono2')?.addEventListener('click',()=>window.closeModal?.());const monto=document.getElementById('ventaraAbonoMonto'),ref=document.getElementById('ventaraAbonoRef'),registrar=document.getElementById('ventaraRegistrarAbono');registrar?.addEventListener('click',()=>{const data=ventaraGuardarAbono(fila,info,monto,ref);if(data)ventaraMostrarComprobanteAbono(data,nombre)});monto?.focus()},0)}}

document.addEventListener('click',function(e){
  const btn=e.target.closest?.('.ventara-consultar-abono');
  if(!btn)return;
  e.preventDefault();e.stopImmediatePropagation();
  const fila=btn.closest('tr'),info=ventaraAbonoClientByRow(fila);
  if(info.client)ventaraMostrarConsulta(info.client);else alert('No se encontró el cliente en los datos actuales.');
},true);

/* El botón ABONAR usa ahora el flujo nativo openPaymentModal() de index.html. No se intercepta para evitar duplicar la lógica de cartera. */

function ventaraAbonoWatch(){ventaraAgregarConsultar();const receivables=document.getElementById('receivables');if(receivables&&!window.__ventaraAbonoObserver){window.__ventaraAbonoObserver=true;new MutationObserver(()=>ventaraAgregarConsultar()).observe(receivables,{childList:true,subtree:true})}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ventaraAbonoWatch,{once:true});else ventaraAbonoWatch();

})();