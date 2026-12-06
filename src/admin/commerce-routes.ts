import { Hono } from 'hono';
import type { Env } from '../env';
import { adminAuth } from './auth';
import { layout } from './views/layout';
import { CommerceRepo, type Offer, type Payment } from '../commerce/repo';
import { SettingsRepo } from '../db/settings';
import type { Receipt } from '../commerce/receipts';
import { refreshCommercialSummary } from '../commerce/lead-summary';
import { commerceStyles, catalog, offerEditor, offerButton } from './views/commerce';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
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
  const repo=new CommerceRepo(c.env),offers=await repo.list();
  const body=commerceStyles+`<div class="commerce">
  <div class="commerce-header"><div><h2>Servicios y tarifas</h2><p>Administra el catálogo de servicios, precios y adelantos.</p></div><div class="commerce-actions">${offerButton('new','+ Nuevo servicio / tarifa',true)}</div></div>
  ${catalog(offers,!!c.req.query('saved'))}
  </div>`;
  return c.html(layout({title:'Servicios y tarifas',activeTab:'commercial',body,env:c.env}));
});

commerceAdmin.get('/offer/:id',async c=>{
  const repo=new CommerceRepo(c.env),id=c.req.param('id'),o=id==='new'?null:await repo.get(id);
  if(id!=='new'&&!o)return c.text('Oferta no encontrada',404);
  const general=null;
  const modal=c.req.header('HX-Request')==='true';
  const body=offerEditor(o,general,modal);
  return c.html(modal?body:layout({title:'Editar servicio / tarifa',activeTab:'commercial',body,env:c.env}));
});
commerceAdmin.post('/save',async c=>{
  const f=await c.req.formData(),name=value(f,'name');if(!name||name.length>200)return c.text('Nombre requerido (máximo 200 caracteres)',400);
  const repo=new CommerceRepo(c.env),modality=value(f,'modality');
  if(!['','Presencial','Virtual','Ambas'].includes(modality)){
    const previous=value(f,'id')?await repo.get(value(f,'id')):null;
    if(!previous||previous.modality!==modality)return c.text('Modalidad no válida. Selecciona Presencial, Virtual, Ambas o Por definir.',400);
  }
  const sessions=value(f,'sessions'),until=value(f,'valid_until');
  if(sessions&&(!/^\d+$/.test(sessions)||Number(sessions)<1||Number(sessions)>1000))throw new Error('Número de sesiones inválido');
  const expiry=until?Date.parse(until+'T23:59:59Z'):null;
  if(expiry!==null&&!Number.isFinite(expiry))throw new Error('Fecha no válida');
  const offer:Omit<Offer,'updated_at'>={id:value(f,'id')||crypto.randomUUID(),name,category:value(f,'category').slice(0,200),description:value(f,'description').slice(0,12000),modality:value(f,'modality').slice(0,300),sessions:sessions?Number(sessions):null,includes_report:f.has('includes_report')?1:0,price_minor:amount(value(f,'price')),advance_minor:amount(value(f,'advance')),terms:'',source:value(f,'source').slice(0,2000),active:f.has('active')?1:0,conflict:f.has('conflict')?1:0,valid_until:expiry};
  offer.audiences=f.getAll('audiences').map(String).join(',');
  offer.age_min=value(f,'age_min')===''?null:Number(value(f,'age_min'));
  offer.age_max=value(f,'age_max')===''?null:Number(value(f,'age_max'));
  offer.category_description='';
  await repo.save(offer);
  if(c.req.header('HX-Request')==='true')return c.html(catalog(await repo.list(),true)+'<div id="modal-root" hx-swap-oob="innerHTML"></div>');
  return c.redirect('/admin/commercial?saved=1');
});
commerceAdmin.post('/settings',async c=>{
  const f=await c.req.formData();await new SettingsRepo(new CommerceRepo(c.env).db).setMany({...Object.fromEntries(['commercial_payment_instructions','senses_safety_message','commercial_payment_recipient'].map(k=>[k,value(f,k).slice(0,12000)]))});
  if(c.req.header('HX-Request')==='true')return c.html('<span>✓ Instrucciones guardadas.</span>');
  return c.redirect('/admin/config?saved=1#payments');
});

// Legacy bookmarks now open the pipeline; there is no separate payment/agenda screen.
commerceAdmin.get('/payments',c=>c.redirect('/admin/pipeline'));
commerceAdmin.get('/receipt/:id/image',async c=>{
  const repo=new CommerceRepo(c.env),r=await repo.db.first<Receipt>('SELECT * FROM payment_receipts WHERE id=?',[c.req.param('id')]);
  if(!r)return c.text('Comprobante no encontrado',404);
  const parts=await repo.db.all<{bytes:number[]}>('SELECT bytes FROM payment_receipt_images WHERE receipt_id=? ORDER BY part',[r.id]);
  const bytes=new Uint8Array(r.byte_size);let offset=0;
  for(const part of parts){const chunk=new Uint8Array(part.bytes);bytes.set(chunk,offset);offset+=chunk.byteLength;}
  if(offset!==r.byte_size)return c.text('No se pudo recuperar la captura completa',500);
  return new Response(bytes,{headers:{'Content-Type':r.media_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"}});
});
commerceAdmin.post('/associate',async c=>{
  const f=await c.req.formData(),repo=new CommerceRepo(c.env);
  const receipt=await repo.db.first<Receipt>('SELECT * FROM payment_receipts WHERE id=?',[value(f,'receipt_id')]);
  const payment=await repo.db.first<Payment>("SELECT * FROM commercial_payments WHERE id=? AND status='pending'",[value(f,'payment_id')]);
  if(!receipt||!payment||receipt.conversation_id!==payment.conversation_id||receipt.payment_id)return c.text('Comprobante o solicitud no disponibles para asociar',400);
  await repo.db.run('UPDATE payment_receipts SET payment_id=? WHERE id=? AND payment_id IS NULL',[payment.id,receipt.id]);
  await refreshCommercialSummary(repo.db,receipt.conversation_id);
  return c.redirect('/admin/pipeline');
});
commerceAdmin.post('/verify',async c=>{
  const f=await c.req.formData();if(!f.has('checked'))return c.text('Confirma la comprobación financiera',400);
  const id=value(f,'id');
  await new CommerceRepo(c.env).verify(id,value(f,'reference').slice(0,200)||null,value(f,'actor').slice(0,100));
  return c.redirect('/admin/pipeline?confirm='+encodeURIComponent(id));
});
commerceAdmin.post('/coordinate',async c=>{
  const f=await c.req.formData(),id=value(f,'id'),professional=value(f,'professional'),at=value(f,'appointment_at'),zone=value(f,'zone');
  if(!f.has('checked')||!professional||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)||!Number.isFinite(Date.parse(at+'Z')))return c.text('Faltan datos confirmados de agenda',400);
  try{new Intl.DateTimeFormat('es',{timeZone:zone}).format();}catch{return c.text('Zona horaria inválida',400);}
  const repo=new CommerceRepo(c.env);const p=await repo.db.first<Payment>("SELECT * FROM commercial_payments WHERE id=? AND status='verified'",[id]);if(!p)return c.text('Pago no verificado',400);
  await repo.db.run("UPDATE commercial_coordination SET status='appointment_confirmed',professional=?,appointment_at=?,appointment_zone=?,updated_at=? WHERE payment_id=?",[professional.slice(0,200),at,zone,Date.now(),id]);
  await refreshCommercialSummary(repo.db,p.conversation_id);
  return c.redirect('/admin/pipeline');
});
