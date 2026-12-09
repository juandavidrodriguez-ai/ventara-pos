/* VENTARA POS — FASE 1: inyección visual aislada + consulta pasiva. */
(()=>{
  'use strict';
  const W=window;
  const getDb=()=>{try{if(W.db&&typeof W.db==='object')return W.db;return (typeof db!=='undefined'&&db&&typeof db==='object')?db:null}catch(e){try{return (typeof db!=='undefined'&&db&&typeof db==='object')?db:null}catch(_){return null}}};
  const products=()=>{try{const d=getDb();return Array.isArray(d?.products)?d.products:[]}catch(e){return[]}};

  function getSuppliersList(){try{
    const d=getDb();
    if(Array.isArray(d?.suppliers)&&d.suppliers.length>0)return d.suppliers;
    try{
      const stored=W.localStorage?.getItem('db_suppliers');
      if(stored){const parsed=JSON.parse(stored);if(Array.isArray(parsed))return parsed;if(parsed&&Array.isArray(parsed.suppliers))return parsed.suppliers;}
    }catch(e){console.warn('[VENTARA] storage db_suppliers',e)}
    const keys=['suppliers','ventara_suppliers','pos_suppliers','db'];
    for(const key of keys){
      try{
        const data=W.localStorage?.getItem(key);
        if(!data)continue;
        const parsed=JSON.parse(data);
        if(Array.isArray(parsed)&&parsed.length>0)return parsed;
        if(parsed&&Array.isArray(parsed.suppliers)&&parsed.suppliers.length>0)return parsed.suppliers;
      }catch(e){console.warn('[VENTARA] storage suppliers',key,e)}
    }
  }catch(e){console.error('[VENTARA] Error leyendo proveedores:',e)}
    return [];
  }
  const suppliers=getSuppliersList;
  const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;').replace(/'/g,'&#39;');
  const supplierIdOf=(s,i)=>String(s?.id??s?.supplierId??s?.codigo??s?._id??i);
  const supplierNameOf=(s)=>String(s?.nombre||s?.name||s?.razonSocial||s?.empresa||s?.proveedor||s?.nombreComercial||'Proveedor sin nombre');
  const supplierName=id=>{try{const list=suppliers(),s=list.find((x,i)=>supplierIdOf(x,i)===String(id));return s?supplierNameOf(s):'Sin Proveedor'}catch(e){return'Sin Proveedor'}};
  const productModal=()=>{try{return document.getElementById('productModal')||[...document.querySelectorAll('.modalbox')].find(m=>m.querySelector('#f_cat')||m.querySelector('#f_name'))||null}catch(e){return null}};

  function syncSupplierDropdown(selected){try{
    const list=getSuppliersList();
    const select=document.getElementById('productSupplier');
    if(!select)return;
    const current=selected!==undefined?String(selected):String(select.value||'');
    select.innerHTML='<option value="">Sin Proveedor</option>';
    list.forEach(s=>{try{
      const val=s?.id||s?.supplierId||s?._id||s?.codigo||s?.nombre||s?.name||'';
      const text=s?.nombre||s?.name||s?.razonSocial||s?.empresa||s?.proveedor||s?.nombreComercial||val;
      if(text){
        const opt=document.createElement('option');
        opt.value=String(val);opt.textContent=String(text);select.appendChild(opt);
      }
    }catch(e){console.warn('[VENTARA] supplier item',e)}});
    if(current)select.value=current;
  }catch(e){console.error('[VENTARA] syncSupplierDropdown',e)}}
  const loadSuppliersIntoDropdown=syncSupplierDropdown;

  function productIdFromModal(){try{
    const m=productModal();
    const b=[...(m?.querySelectorAll('.actions button')||[])].find(x=>/guardar/i.test(x.textContent||''));
    const raw=b?.getAttribute('onclick')||'';
    const match=raw.match(/saveProduct\(['"]([^'"]*)['"]\)/);
    return match?match[1]:'';
  }catch(e){return''}}

  function hydrate(){try{
    const id=productIdFromModal(),p=products().find(x=>String(x?.id)===String(id));
    const s=document.getElementById('productSupplier'),mx=document.getElementById('productMaxStock');
    if(p&&s)s.value=String(p.supplierId??'');
    if(p&&mx)mx.value=Number.isFinite(+p.stockMax)?p.stockMax:0;
  }catch(e){console.warn('[VENTARA] hydrate',e)}}

  function injectFields(){try{
    const m=productModal();if(!m)return false;
    const category=document.getElementById('f_cat');
    const min=document.getElementById('f_min');
    if(!category&&!min)return false;
    const currentId=productIdFromModal();
    const currentProduct=products().find(x=>String(x?.id)===String(currentId));
    const currentDb=getDb();
    const currentSuppliers=(currentDb&&Array.isArray(currentDb.suppliers))?currentDb.suppliers:(()=>{try{const parsed=JSON.parse(W.localStorage?.getItem('db_suppliers')||'[]');return Array.isArray(parsed)?parsed:(Array.isArray(parsed?.suppliers)?parsed.suppliers:[])}catch(e){return[]}})();
    let optionsHTML='<option value="">Sin Proveedor</option>';
    currentSuppliers.forEach(s=>{try{
      const id=s?.id||s?.supplierId||s?.nit||s?.nombre;
      const name=s?.nombre||s?.razonSocial||s?.name||s?.empresa;
      if(name)optionsHTML+=`<option value="${esc(id??'')}">${esc(name)}</option>`;
    }catch(e){console.warn('[VENTARA] supplier html option',e)}});
    if(!document.getElementById('productSupplier')){
      const host=category?.closest('.field')||m.querySelector('.form');
      if(host){const wrap=document.createElement('div');wrap.className='field';wrap.dataset.ventaraPhase1='supplier';wrap.innerHTML=`<label>Proveedor</label><select id="productSupplier" class="form-control">${optionsHTML}</select>`;host.insertAdjacentElement('afterend',wrap)}
    }else{
      const select=document.getElementById('productSupplier');
      if(select)select.innerHTML=optionsHTML;
    }
    const supplierSelect=document.getElementById('productSupplier');
    if(supplierSelect&&currentProduct)supplierSelect.value=String(currentProduct.supplierId??'');
    if(!document.getElementById('productMaxStock')){
      const host=min?.closest('.field')||m.querySelector('.form');
      if(host){const wrap=document.createElement('div');wrap.className='field';wrap.dataset.ventaraPhase1='max';wrap.innerHTML='<label>Stock Máximo / Objetivo</label><input id="productMaxStock" class="form-control" type="number" min="0" step="0.001" placeholder="0">';host.insertAdjacentElement('afterend',wrap)}
    }
    hydrate();
    attachSaveHook();
    return !!document.getElementById('productSupplier')&&!!document.getElementById('productMaxStock');
  }catch(e){console.warn('[VENTARA] inject fields',e);return false}}

  function attachSaveHook(){try{
    const m=productModal(),b=[...(m?.querySelectorAll('.actions button')||[])].find(x=>/guardar/i.test(x.textContent||''));
    if(!m||!b||b.dataset.ventaraPhase1Save==='1')return;
    b.dataset.ventaraPhase1Save='1';
    b.addEventListener('click',()=>{try{
      const id=productIdFromModal(),code=document.getElementById('f_code')?.value||'',name=document.getElementById('f_name')?.value||'',supplierId=document.getElementById('productSupplier')?.value||'',supplierName=document.getElementById('productSupplier')?.selectedOptions?.[0]?.textContent||'',min=Number(document.getElementById('f_min')?.value||0),max=Number(document.getElementById('productMaxStock')?.value||0);
      setTimeout(()=>persistAfterNativeSave({id,code,name,supplierId,supplierName,min,max},0),350);
    }catch(e){console.warn('[VENTARA] save hook',e)}},{capture:true});
  }catch(e){console.warn('[VENTARA] attach save',e)}}

  let phase1SaveInFlight=false;
  async function persistAfterNativeSave(x,attempt=0){try{
    if(phase1SaveInFlight)return;
    const nativeSaveBusy=(()=>{try{return typeof catalogMutationInFlight!=='undefined'&&catalogMutationInFlight}catch(e){return false}})();
    if(productModal()||nativeSaveBusy){if(attempt<20)return setTimeout(()=>persistAfterNativeSave(x,attempt+1),200);console.warn('[VENTARA] Se omitió la actualización extendida: el guardado principal no terminó o el formulario sigue abierto.');return}
    const d=getDb();if(!d||!Array.isArray(d.products))return;
    let p=x.id?d.products.find(v=>String(v?.id)===String(x.id)):null;
    if(!p&&x.code)p=d.products.find(v=>String(v?.code||'')===String(x.code));
    if(!p&&x.name)p=d.products.find(v=>String(v?.name||'').trim()===String(x.name).trim());
    if(!p)return;
    const before=structuredClone(d),productId=String(p.id),supplierId=x.supplierId||'',supplierName=x.supplierName||'',stockMin=Number.isFinite(x.min)&&x.min>0?x.min:0,stockMax=Number.isFinite(x.max)&&x.max>0?x.max:0;
    if(String(p.supplierId||'')===supplierId&&String(p.supplierName||'')===supplierName&&Number(p.stockMin||0)===stockMin&&Number(p.stockMax||0)===stockMax&&Number(p.min||0)===stockMin)return;
    phase1SaveInFlight=true;p.supplierId=supplierId;p.supplierName=supplierName;p.stockMin=stockMin;p.stockMax=stockMax;p.min=stockMin;
    const synced=typeof W.persistCriticalChange==='function'&&await W.persistCriticalChange(before,state=>(state.products||[]).some(v=>String(v.id)===productId&&String(v.supplierId||'')===supplierId&&String(v.supplierName||'')===supplierName&&Number(v.stockMin||0)===stockMin&&Number(v.stockMax||0)===stockMax&&Number(v.min||0)===stockMin));
    if(!synced)W.toast?.('El artículo se guardó, pero no se confirmó la información adicional de proveedor y stock máximo. Revisa el artículo antes de continuar.');
  }catch(e){console.warn('[VENTARA] persistence',e)}finally{phase1SaveInFlight=false}}

  function injectButton(){try{
    const root=document.getElementById('products');if(!root)return false;
    document.getElementById('ventaraPhase1AlertsBtn')?.remove();document.getElementById('btnConsultAlerts')?.remove();
    const b=document.createElement('button');b.id='btnConsultAlerts';b.type='button';b.className='btn btn-warning';b.textContent='🔔 Consultar Alertas';b.addEventListener('click',()=>{try{showAlerts()}catch(e){console.warn('[VENTARA] alerts click',e)}});
    const actions=root.querySelector('.head .actions')||root.querySelector('.actions');if(!actions)return false;actions.appendChild(b);return true;
  }catch(e){console.warn('[VENTARA] inject button',e);return false}}

  function showAlerts(){try{
    const rows=products().filter(p=>{
      const stock=Number(p?.stock??p?.stockActual??0);
      const min=Number(p?.min??p?.stockMin);
      return Number.isFinite(stock)&&Number.isFinite(min)&&min>0&&stock<=min;
    }).map(p=>{
      const stock=Number(p?.stock??p?.stockActual??0);
      const min=Number(p?.min??p?.stockMin??0);
      const max=Number(p?.stockMax??0);
      const replenish=Math.max(0,max-stock);
      const status=stock<=0?'Crítico':'Bajo';
      const currentSupplier=supplierName(p?.supplierId);
      const supplier=currentSupplier&&currentSupplier!=='Sin Proveedor'?currentSupplier:String(p?.supplierName||'Sin Proveedor');
      return {p,stock,min,max,replenish,status,supplier};
    });
    const critical=rows.filter(x=>x.stock<=0).length;
    const low=Math.max(0,rows.length-critical);
    const summary=rows.length
      ? '<div style="display:flex;gap:10px;flex-wrap:wrap;margin:0 0 15px"><span class="badge" style="padding:7px 10px">🔔 '+rows.length+' producto'+(rows.length===1?' requiere':'s requieren')+' reposición</span><span class="badge" style="padding:7px 10px">🔴 '+critical+' crítico'+(critical===1?'':'s')+'</span><span class="badge" style="padding:7px 10px">🟡 '+low+' bajo'+(low===1?'':'s')+'</span></div>'
      : '<div class="empty" style="padding:15px">No hay alertas de stock pendiente.</div>';
    const body=rows.length?rows.map(x=>{
      const name=String(x.p?.name||x.p?.description||'Producto sin nombre');
      return '<tr><td>'+esc(name)+'</td><td>'+esc(x.supplier)+'</td><td style="text-align:center;font-weight:600">'+esc(x.stock)+'</td><td style="text-align:center">'+esc(x.min)+'</td><td style="text-align:center">'+esc(x.max>0?x.max:'—')+'</td><td style="text-align:center;font-weight:700">'+esc(x.max>0?x.replenish:'—')+'</td><td><span class="badge">'+esc(x.status)+'</span></td></tr>';
    }).join(''):'<tr><td colspan="7" class="empty">No hay alertas de stock pendiente.</td></tr>';
    const html='<h2>Alertas de Stock</h2>'+summary+'<div class="card" style="box-shadow:none;background:#f8fafc;overflow-x:auto"><table class="table"><thead><tr><th>Producto</th><th>Proveedor</th><th>Stock actual</th><th>Mínimo</th><th>Máximo</th><th>Reponer</th><th>Estado</th></tr></thead><tbody>'+body+'</tbody></table></div><div class="actions" style="margin-top:15px"><button class="btn" type="button" onclick="window.closeModal()">Cerrar</button></div>';
    if(typeof W.openModal==='function')W.openModal(html);else alert(rows.length?rows.map(x=>`${x.p?.name||'Producto'} — ${x.supplier} — actual: ${x.stock} — mínimo: ${x.min} — máximo: ${x.max||'—'} — reponer: ${x.max>0?x.replenish:'—'} — ${x.status}`).join('\n'):'No hay alertas de stock pendiente.');
  }catch(e){console.warn('[VENTARA] show alerts',e)}}

  function bindProductActionButtons(){try{
    const root=document.getElementById('products');if(!root)return;
    root.querySelectorAll('button').forEach(b=>{
      if(!/nuevo artículo|nuevo articulo|editar/i.test(b.textContent||''))return;
      if(b.dataset.ventaraPhase1SupplierClick==='1')return;
      b.dataset.ventaraPhase1SupplierClick='1';
      b.addEventListener('click',()=>{try{injectFields()}catch(e){console.warn('[VENTARA] supplier button',e)} });
    });
  }catch(e){console.warn('[VENTARA] bind supplier buttons',e)}}

  function afterProductOpen(){try{injectFields()}catch(e){console.warn('[VENTARA] after open',e)}}
  function wireRoot(){try{const root=document.getElementById('products');if(!root||root.dataset.ventaraPhase1Root==='1')return;root.dataset.ventaraPhase1Root='1';root.addEventListener('click',e=>{try{
    const b=e.target?.closest?.('button');
    if(b&&/nuevo artículo|nuevo articulo|editar/i.test(b.textContent||'')){afterProductOpen()}
    bindProductActionButtons();
    setTimeout(()=>{try{injectButton();bindProductActionButtons()}catch(err){console.warn('[VENTARA] deferred product hooks',err)}},120);
  }catch(err){console.warn('[VENTARA] products listener',err)}});bindProductActionButtons()}catch(e){console.warn('[VENTARA] wire root',e)}}
  function wireNav(){try{document.querySelectorAll('.nav[data-page="products"],.nav[data-page="inventory"]').forEach(b=>{if(b.dataset.ventaraPhase1Nav==='1')return;b.dataset.ventaraPhase1Nav='1';b.addEventListener('click',()=>setTimeout(()=>{try{injectButton();bindProductActionButtons()}catch(e){console.warn('[VENTARA] nav button',e)}},250))})}catch(e){console.warn('[VENTARA] wire nav',e)}}
  function boot(){try{wireRoot();wireNav();injectButton();bindProductActionButtons();if(productModal())injectFields()}catch(e){console.warn('[VENTARA] phase1 boot',e)}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,900),{once:true});else setTimeout(boot,900);
  W.ventaraPhase1={refresh:boot,consult:showAlerts,loadSuppliersIntoDropdown:syncSupplierDropdown,getSuppliersList};
})();