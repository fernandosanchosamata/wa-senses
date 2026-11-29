import { Hono } from 'hono';
import type { Env } from '../env';
import { adminAuth } from './auth';
import { layout } from './views/layout';
import { CommerceRepo, money, type Offer, type Payment } from '../commerce/repo';
import { SettingsRepo } from '../db/settings';
import type { Receipt } from '../commerce/receipts';
import { commerceStyles, catalog, offerEditor, offerButton, asyncError, field as commerceField, area as commerceArea } from './views/commerce';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const inputStyle='width:100%;border:1px solid var(--line);border-radius:8px;padding:10px;background:var(--bg);color:var(--cream)';
const buttonStyle='display:inline-flex;align-items:center;gap:8px;background:var(--accent);color:white;border:0;padding:10px 16px;cursor:pointer';
const field=(key:string,label:string,value:unknown,type='text')=>`<label style="display:block">${label}<input style="${inputStyle}" name="${key}" type="${type}" value="${esc(value)}"></label>`;
const card='border:1px solid var(--line);border-radius:14px;padding:22px;margin-bottom:20px;display:flex;flex-direction:column;gap:12px';
const value=(form:FormData,key:string)=>String(form.get(key)??'').trim();
const amount=(s:string):number|null=>{
  if(!s) return null;
  if(!/^\d{1,7}([.,]\d{1,2})?$/.test(s)) throw new Error('Importe inválido: usa soles, con hasta dos decimales y sin separadores de miles');
  return Math.round(Number(s.replace(',','.'))*100);
};

export const commerceAdmin = new Hono<{Bindings:Env}>();
// Financial screens always require authentication, even if a general demo
// dashboard is configured as public. No financial operation is a model tool.
commerceAdmin.use('*',(c,next)=>adminAuth(c.env)(c,next));
commerceAdmin.use('*',async(c,next)=>{
  if(c.req.method!=='GET') {const origin=c.req.header('Origin');if(origin && origin!==new URL(c.req.url).origin)return c.text('Origen no permitido',403);}
  await next();
});
commerceAdmin.onError((error,c)=>c.text(error instanceof Error && /Importe|Adelanto|Precio|Pago|pago|referencia|responsable|sesiones|Fecha|oferta/.test(error.message) ? error.message : 'No se pudo completar la gestión. Revisa los datos y que se haya aplicado el esquema de base de datos.',400));

commerceAdmin.get('/',async c=>{
  const repo=new CommerceRepo(c.env),offers=await repo.list(),settings=await new SettingsRepo(repo.db).all();
  const body=commerceStyles+`<div class="commerce">
  <div class="commerce-header"><div><h2>Servicios y tarifas</h2><p>Administra tu catálogo, condiciones de contratación e instrucciones de pago.</p></div><div class="commerce-actions">${offerButton('new','+ Nuevo servicio / tarifa',true)}<a class="ghostbtn commerce-button" href="/admin/commercial/payments">Caja y coordinación</a></div></div>
  ${catalog(offers,!!c.req.query('saved'))}
  <section class="commerce-card"><div class="commerce-card-heading"><h3>Condiciones generales y pago</h3><p>Define las indicaciones que acompañan el proceso comercial.</p></div>
  <form class="commerce-card-body" method="post" action="/admin/commercial/settings" hx-post="/admin/commercial/settings" hx-target="#commercial-settings-status" hx-swap="innerHTML" hx-disabled-elt="find button[type=submit]" ${asyncError}>
  <div><label class="commerce-check"><input type="checkbox" name="senses_commercial_enabled" ${settings.senses_commercial_enabled==='1'?'checked':''}> Activar flujo comercial con coordinación humana</label><p style="margin-top:8px">Activa cotización y aceptación con coordinación humana de la cita. Deshabilita la agenda autónoma y aplica las reglas de derivación y seguridad. Configura también las instrucciones del agente.</p></div>
  ${commerceArea('commercial_terms','Condiciones generales de contratación',settings.commercial_terms)}
  <p>Sirven como plantilla para cada tarifa. Cada cotización conserva la versión aceptada.</p>
  ${commerceArea('commercial_payment_instructions','Instrucciones oficiales de pago',settings.commercial_payment_instructions)}
  ${commerceField('commercial_payment_recipient','Nombre del destinatario esperado',settings.commercial_payment_recipient)}
  <p>Indica el nombre que debe aparecer en las capturas de pago.</p>
  ${commerceArea('senses_safety_message','Mensaje de seguridad',settings.senses_safety_message)}
  <p>Utiliza recursos y responsables confirmados por SENSES. Las capturas se guardan en Caja y coordinación para revisión humana.</p>
  <div id="commercial-settings-status" data-error class="commerce-notice" role="status" aria-live="polite"></div>
  <div><button type="submit" class="bigbtn commerce-button primary">Guardar condiciones e instrucciones</button></div></form></section>
  <section class="commerce-card"><div class="commerce-card-body"><div><h3>Contexto y conocimiento</h3><p>Completa la información del negocio y las reglas del asistente en sus respectivos módulos.</p></div><div class="commerce-actions"><a class="ghostbtn commerce-button" href="/admin/kb">Editar contexto y conocimiento</a><a class="ghostbtn commerce-button" href="/admin/agente">Editar instrucciones del agente</a></div></div></section></div>`;
  return c.html(layout({title:'Servicios y tarifas',activeTab:'commercial',body,env:c.env}));
});

commerceAdmin.get('/offer/:id',async c=>{
  const repo=new CommerceRepo(c.env),id=c.req.param('id'),o=id==='new'?null:await repo.get(id);
  if(id!=='new'&&!o)return c.text('Oferta no encontrada',404);
  const general=await new SettingsRepo(repo.db).get('commercial_terms');
  const modal=c.req.header('HX-Request')==='true';
  const body=offerEditor(o,general,modal);
  return c.html(modal?body:layout({title:'Editar servicio / tarifa',activeTab:'commercial',body,env:c.env}));
});
commerceAdmin.post('/save',async c=>{
  const f=await c.req.formData(),name=value(f,'name');if(!name||name.length>200)return c.text('Nombre requerido (máximo 200 caracteres)',400);
  const sessions=value(f,'sessions'),until=value(f,'valid_until');
  if(sessions&&(!/^\d+$/.test(sessions)||Number(sessions)<1||Number(sessions)>1000))throw new Error('Número de sesiones inválido');
  const expiry=until?Date.parse(until+'T23:59:59Z'):null;
  if(expiry!==null&&!Number.isFinite(expiry))throw new Error('Fecha no válida');
  const offer:Omit<Offer,'updated_at'>={id:value(f,'id')||crypto.randomUUID(),name,category:value(f,'category').slice(0,200),description:value(f,'description').slice(0,12000),modality:value(f,'modality').slice(0,300),sessions:sessions?Number(sessions):null,includes_report:f.has('includes_report')?1:0,price_minor:amount(value(f,'price')),advance_minor:amount(value(f,'advance')),terms:value(f,'terms').slice(0,12000),source:value(f,'source').slice(0,2000),active:f.has('active')?1:0,conflict:f.has('conflict')?1:0,valid_until:expiry};
  const repo=new CommerceRepo(c.env);
  await repo.save(offer);
  if(c.req.header('HX-Request')==='true')return c.html(catalog(await repo.list(),true)+'<div id="modal-root" hx-swap-oob="innerHTML"></div>');
  return c.redirect('/admin/commercial?saved=1');
});
commerceAdmin.post('/settings',async c=>{
  const f=await c.req.formData();await new SettingsRepo(new CommerceRepo(c.env).db).setMany({...Object.fromEntries(['commercial_terms','commercial_payment_instructions','senses_safety_message','commercial_payment_recipient'].map(k=>[k,value(f,k).slice(0,12000)])),senses_commercial_enabled:f.has('senses_commercial_enabled')?'1':'0'});
  if(c.req.header('HX-Request')==='true')return c.html('<span>✓ Condiciones e instrucciones guardadas.</span>');
  return c.redirect('/admin/commercial?saved=1');
});

commerceAdmin.get('/payments',async c=>{
  const repo=new CommerceRepo(c.env);
  const receipts=await repo.db.all<Receipt>('SELECT * FROM payment_receipts ORDER BY created_at DESC LIMIT 100');
  const receiptCards=receipts.map(r=>`<section style="${card}"><h3 style="font-weight:600">Comprobante pendiente de revisión</h3><a href="/admin/conversations/${encodeURIComponent(r.conversation_id)}">Ver conversación</a><a href="/admin/commercial/receipt/${encodeURIComponent(r.id)}/image" target="_blank" rel="noopener">Abrir captura guardada</a><p>Monto: ${r.amount_minor===null?'No legible':esc(money(r.amount_minor))} · Moneda: ${esc(r.currency||'No legible')}</p><p>Destino: ${esc(r.recipient||'No legible')} · Fecha: ${esc(r.paid_date||'No legible')} · Hora: ${esc(r.paid_time||'No legible')}</p><p>Operación: ${esc(r.operation||'No legible')} · Medio: ${esc(r.method||'No legible')}</p><p>Solicitud asociada: ${esc(r.payment_id||'Sin solicitud pendiente')}</p><p>Datos extraídos por IA, sin verificar. Compara con la imagen antes de confirmar el pago.</p>${(JSON.parse(r.issues) as string[]).map(i=>`<p style="color:var(--bad)">${esc(i)}</p>`).join('')}</section>`).join('');
  const payments=await repo.db.all<Payment & {snapshot:string}>('SELECT p.*,q.snapshot FROM commercial_payments p JOIN commercial_quotes q ON q.id=p.quote_id ORDER BY p.created_at DESC LIMIT 100');
  let rows='';
  for(const p of payments){const snap=JSON.parse(p.snapshot) as {name:string;category:string;priceMinor:number;balanceMinor:number};
    const coordination=await repo.db.first<{status:string;professional:string|null;appointment_at:string|null;appointment_zone:string|null}>('SELECT * FROM commercial_coordination WHERE payment_id=?',[p.id]);
    rows+=`<section style="${card}"><h3 style="font-weight:600">${esc(snap.name)} · ${esc(snap.category)}</h3><a href="/admin/conversations/${encodeURIComponent(p.conversation_id)}">Ver conversación</a><p>Total ${esc(money(snap.priceMinor))} · Adelanto ${esc(money(p.amount_minor))} · Saldo ${esc(money(snap.balanceMinor))}</p><p>Pago: ${esc(p.status)} · ${esc(p.id)}</p>
    ${p.status!=='verified'?`<form method="post" action="/admin/commercial/verify" style="display:grid;gap:10px"><input type="hidden" name="id" value="${esc(p.id)}">${field('reference','Referencia financiera comprobada por Caja','')}${field('actor','Nombre del responsable que verificó la transacción','')}<label><input type="checkbox" name="checked" required> He revisado el comprobante, importe, moneda, destinatario, fecha y operación, y confirmo el pago bajo mi responsabilidad.</label><button class="bigbtn" style="${buttonStyle}">Verificar adelanto y crear coordinación</button></form>`:`<p>Referencia ${esc(p.reference)} · Verificó ${esc(p.verified_by)}</p><p>Coordinación: ${esc(coordination?.status??'pending')} ${esc(coordination?.professional)} ${esc(coordination?.appointment_at)} ${esc(coordination?.appointment_zone)}</p>
    <form method="post" action="/admin/commercial/coordinate" style="display:grid;gap:10px"><input type="hidden" name="id" value="${esc(p.id)}">${field('professional','Profesional confirmado en agenda',coordination?.professional)}${field('appointment_at','Fecha y hora acordadas',coordination?.appointment_at,'datetime-local')}${field('zone','Zona horaria de la cita',coordination?.appointment_zone||'America/Lima')}<label><input type="checkbox" name="checked" required> La cita ya fue registrada en la agenda oficial y aceptada por el usuario.</label><button class="bigbtn" style="${buttonStyle}">Registrar cita confirmada</button></form>`}</section>`;
  }
  return c.html(layout({title:'Caja y coordinación',activeTab:'commercial',env:c.env,body:`<a href="/admin/commercial">← Servicios y tarifas</a><h2 style="font-size:20px;font-weight:700;margin:16px 0">Caja y coordinación humana</h2><p style="margin-bottom:16px">Un pago verificado crea una tarea; no confirma automáticamente una cita. Cambios, cancelaciones, devoluciones y fraccionamientos se gestionan por el equipo humano.</p><h3 style="font-weight:600;margin-bottom:12px">Comprobantes recibidos</h3>${receiptCards||'<p style="margin-bottom:20px">Aún no hay comprobantes guardados.</p>'}<h3 style="font-weight:600;margin-bottom:12px">Solicitudes de pago</h3>${rows||'<p>Aún no hay solicitudes de pago.</p>'}`}));
});
commerceAdmin.get('/receipt/:id/image',async c=>{
  const repo=new CommerceRepo(c.env),r=await repo.db.first<Receipt>('SELECT * FROM payment_receipts WHERE id=?',[c.req.param('id')]);
  if(!r)return c.text('Comprobante no encontrado',404);
  const parts=await repo.db.all<{bytes:number[]}>('SELECT bytes FROM payment_receipt_images WHERE receipt_id=? ORDER BY part',[r.id]);
  const bytes=new Uint8Array(r.byte_size);let offset=0;
  for(const part of parts){const chunk=new Uint8Array(part.bytes);bytes.set(chunk,offset);offset+=chunk.byteLength;}
  if(offset!==r.byte_size)return c.text('No se pudo recuperar la captura completa',500);
  return new Response(bytes,{headers:{'Content-Type':r.media_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"}});
});
commerceAdmin.post('/verify',async c=>{
  const f=await c.req.formData();if(!f.has('checked'))return c.text('Confirma la comprobación financiera',400);
  await new CommerceRepo(c.env).verify(value(f,'id'),value(f,'reference').slice(0,200),value(f,'actor').slice(0,100));
  return c.redirect('/admin/commercial/payments');
});
commerceAdmin.post('/coordinate',async c=>{
  const f=await c.req.formData(),id=value(f,'id'),professional=value(f,'professional'),at=value(f,'appointment_at'),zone=value(f,'zone');
  if(!f.has('checked')||!professional||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)||!Number.isFinite(Date.parse(at+'Z')))return c.text('Faltan datos confirmados de agenda',400);
  try{new Intl.DateTimeFormat('es',{timeZone:zone}).format();}catch{return c.text('Zona horaria inválida',400);}
  const repo=new CommerceRepo(c.env);const p=await repo.db.first<Payment>("SELECT * FROM commercial_payments WHERE id=? AND status='verified'",[id]);if(!p)return c.text('Pago no verificado',400);
  await repo.db.run("UPDATE commercial_coordination SET status='appointment_confirmed',professional=?,appointment_at=?,appointment_zone=?,updated_at=? WHERE payment_id=?",[professional.slice(0,200),at,zone,Date.now(),id]);
  return c.redirect('/admin/commercial/payments');
});
