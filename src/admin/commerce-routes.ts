import { Hono } from 'hono';
import type { Env } from '../env';
import { adminAuth } from './auth';
import { layout } from './views/layout';
import { CommerceRepo, economicBlock, money, type Offer, type Payment } from '../commerce/repo';
import { SettingsRepo } from '../db/settings';
import type { Receipt } from '../commerce/receipts';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const inputStyle='width:100%;border:1px solid var(--line);border-radius:8px;padding:10px;background:var(--bg);color:var(--cream)';
const buttonStyle='display:inline-flex;align-items:center;gap:8px;background:var(--accent);color:white;border:0;padding:10px 16px;cursor:pointer';
const field=(key:string,label:string,value:unknown,type='text')=>`<label style="display:block">${label}<input style="${inputStyle}" name="${key}" type="${type}" value="${esc(value)}"></label>`;
const area=(key:string,label:string,value:unknown)=>`<label>${label}<textarea style="${inputStyle}" name="${key}" rows="4">${esc(value)}</textarea></label>`;
const blockNames: Record<string,string>={inactive:'Inactivo',conflicting_sources:'Contradicción pendiente',expired:'Vencido',price_missing:'Falta precio',advance_missing:'Falta adelanto',invalid_advance:'Revisar adelanto',terms_missing:'Faltan condiciones'};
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
  const rows=offers.map(o=>`<tr><td style="padding:12px">${esc(o.name)}<br><small>${esc(o.category)}</small></td><td>${o.price_minor===null?'Pendiente':esc(money(o.price_minor))}</td><td>${esc(blockNames[economicBlock(o)??'']??'Listo para cotizar')}</td><td><a href="/admin/commercial/offer/${encodeURIComponent(o.id)}">Editar</a></td></tr>`).join('');
  const body=`<h2 style="font-size:20px;font-weight:700;margin-bottom:8px">Servicios y tarifas</h2><p style="margin-bottom:20px">Consulta, precios y adelantos desde el catálogo. Los datos ausentes y contradictorios bloquean la cotización.</p>
  ${c.req.query('saved')?'<p role="status" style="color:var(--ok);margin-bottom:16px">Cambios guardados.</p>':''}
  <div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:20px"><a class="bigbtn" style="${buttonStyle}" href="/admin/commercial/offer/new">Nuevo servicio / tarifa</a><a class="ghostbtn" style="padding:10px;border:1px solid var(--line)" href="/admin/commercial/payments">Caja y coordinación</a></div>
  <p style="margin-bottom:16px">Crea y edita cada servicio desde este panel. Para tarifas distintas por categoría, crea una variante por categoría con sus sesiones, inclusiones, precio y adelanto.</p>
  <div style="overflow:auto;border:1px solid var(--line);border-radius:12px;margin-bottom:24px"><table style="width:100%;text-align:left"><thead><tr><th style="padding:12px">Servicio / variante</th><th>Precio PEN</th><th>Estado</th><th></th></tr></thead><tbody>${rows||'<tr><td colspan="4" style="padding:24px">Aún no hay servicios. Usa «Nuevo servicio / tarifa» para crear el primero.</td></tr>'}</tbody></table></div>
  <form method="post" action="/admin/commercial/settings" style="${card}"><h3 style="font-weight:600">Condiciones generales y pago</h3>
  <label><input type="checkbox" name="senses_commercial_enabled" ${settings.senses_commercial_enabled==='1'?'checked':''}> Activar flujo comercial con coordinación humana</label>
  <p>Activa cotización y aceptación con coordinación humana de la cita. Deshabilita la agenda autónoma y aplica las reglas de derivación y seguridad del flujo comercial. Configura también las instrucciones del agente.</p>
  ${area('commercial_terms','Condiciones generales de contratación',settings.commercial_terms)}
  <p>Estas condiciones sirven como plantilla para cada tarifa. Se conserva la versión aceptada en cada cotización.</p>
  ${area('commercial_payment_instructions','Instrucciones oficiales de pago: medio, destinatario y cómo identificar la operación',settings.commercial_payment_instructions)}
  ${field('commercial_payment_recipient','Nombre del destinatario esperado (para comparar con las capturas)',settings.commercial_payment_recipient)}
  ${area('senses_safety_message','Mensaje de seguridad: recursos y responsables confirmados por SENSES',settings.senses_safety_message)}
  <p>No incluyas claves, contraseñas ni promesas de atención inmediata. Las capturas y sus datos se guardan en Caja y coordinación para revisión humana.</p>
  <button class="bigbtn" style="${buttonStyle}">Guardar condiciones e instrucciones</button></form>
  <section style="${card}"><h3 style="font-weight:600">Contexto y conocimiento</h3><p>El resumen del negocio y los documentos explicativos se escriben o pegan como texto en Conocimiento. Las reglas de comportamiento se editan en Mi Agente → Flujo → Agente → Instrucciones.</p><a href="/admin/kb">Editar contexto y documentos de conocimiento</a><a href="/admin/agente">Editar instrucciones del agente</a></section>`;
  return c.html(layout({title:'Servicios y tarifas',activeTab:'commercial',body,env:c.env}));
});

commerceAdmin.get('/offer/:id',async c=>{
  const repo=new CommerceRepo(c.env),id=c.req.param('id'),o=id==='new'?null:await repo.get(id);
  if(id!=='new'&&!o)return c.text('Oferta no encontrada',404);
  const general=await new SettingsRepo(repo.db).get('commercial_terms');
  const body=`<a href="/admin/commercial">← Servicios y tarifas</a><form method="post" action="/admin/commercial/save" style="${card};margin-top:16px">
  <h2 style="font-size:18px;font-weight:600">${o?'Editar servicio / tarifa':'Nueva oferta'}</h2><input type="hidden" name="id" value="${esc(o?.id??'')}">
  ${field('name','Nombre del servicio o variante',o?.name)}${field('category','Categoría profesional / condición de acceso',o?.category)}
  ${area('description','Descripción e inclusiones',o?.description)}${field('modality','Modalidad y sede disponibles',o?.modality)}
  ${field('sessions','Sesiones incluidas (vacío si depende del servicio)',o?.sessions,'number')}
  <label><input type="checkbox" name="includes_report" ${o?.includes_report?'checked':''}> Incluye informe</label>
  ${field('price','Precio total en soles (vacío = pendiente)',o?.price_minor==null?'':(o.price_minor/100).toFixed(2))}
  ${field('advance','Adelanto en soles (vacío = pendiente)',o?.advance_minor==null?'':(o.advance_minor/100).toFixed(2))}
  ${area('terms','Condiciones de esta oferta: contratación, programación y límites',o?.terms||general)}
  ${area('source','Fuente, páginas y resolución de discrepancias',o?.source)}
  ${field('valid_until','Fin de vigencia (opcional; fecha UTC)',o?.valid_until?new Date(o.valid_until).toISOString().slice(0,10):'','date')}
  <label><input type="checkbox" name="active" ${o?.active?'checked':''}> Servicio activo para consultas</label>
  <label><input type="checkbox" name="conflict" ${o?.conflict?'checked':''}> Contradicción pendiente: bloquear importe y cotización</label>
  <p>Para cotizar: oferta activa, vigente, sin contradicción, con precio, adelanto y condiciones completos. No actives una tarifa de convenio o solidaria como oferta general sin delimitar su acceso.</p>
  <button class="bigbtn" style="${buttonStyle}">Guardar oferta</button></form>`;
  return c.html(layout({title:'Editar oferta',activeTab:'commercial',body,env:c.env}));
});
commerceAdmin.post('/save',async c=>{
  const f=await c.req.formData(),name=value(f,'name');if(!name||name.length>200)return c.text('Nombre requerido (máximo 200 caracteres)',400);
  const sessions=value(f,'sessions'),until=value(f,'valid_until');
  if(sessions&&(!/^\d+$/.test(sessions)||Number(sessions)<1||Number(sessions)>1000))throw new Error('Número de sesiones inválido');
  const expiry=until?Date.parse(until+'T23:59:59Z'):null;
  if(expiry!==null&&!Number.isFinite(expiry))throw new Error('Fecha no válida');
  const offer:Omit<Offer,'updated_at'>={id:value(f,'id')||crypto.randomUUID(),name,category:value(f,'category').slice(0,200),description:value(f,'description').slice(0,12000),modality:value(f,'modality').slice(0,300),sessions:sessions?Number(sessions):null,includes_report:f.has('includes_report')?1:0,price_minor:amount(value(f,'price')),advance_minor:amount(value(f,'advance')),terms:value(f,'terms').slice(0,12000),source:value(f,'source').slice(0,2000),active:f.has('active')?1:0,conflict:f.has('conflict')?1:0,valid_until:expiry};
  await new CommerceRepo(c.env).save(offer);return c.redirect('/admin/commercial?saved=1');
});
commerceAdmin.post('/settings',async c=>{
  const f=await c.req.formData();await new SettingsRepo(new CommerceRepo(c.env).db).setMany({...Object.fromEntries(['commercial_terms','commercial_payment_instructions','senses_safety_message','commercial_payment_recipient'].map(k=>[k,value(f,k).slice(0,12000)])),senses_commercial_enabled:f.has('senses_commercial_enabled')?'1':'0'});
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
