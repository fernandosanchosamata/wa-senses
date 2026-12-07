import {appointmentDateFields,appointmentDateFrom} from "./views/appointment-date";
import { Hono } from 'hono';
import type { Env } from '../env';
import { Db } from '../db/client';
import { adminAuth } from './auth';
import { layout } from './views/layout';
import { loadPipeline,pipelineStages,type PipelineCard } from '../commerce/pipeline';
import {conversationWindow,windowStatus,windowLabel,appointmentDraft} from '../commerce/window';
import {refreshCommercialSummary} from '../commerce/lead-summary';

const esc=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const button='display:inline-block;padding:8px 10px;border:1px solid var(--line);border-radius:7px;font-size:12px;color:var(--cream);background:var(--panel2)';
interface PendingPayment { id:string;conversation_id:string;snapshot:string }
interface CardContext {last_user_at:number|null;channel:string;metadata:string|null}
function card(item:PipelineCard,payments:PendingPayment[],context?:CardContext,autoOpen?:string):string {
 const name=item.display_name?.trim();
 const client=name&&!/^[a-f\d]{20,}$/i.test(name)&&!name.includes('::')?name:'Cliente sin nombre';
 const window=windowStatus(context?.last_user_at??null),draft=appointmentDraft(context?.metadata);
 const dialogId='appointment-'+encodeURIComponent(item.id);
 return `<article class="pipeline-card${item.stage==='confirmed'?' pipeline-card-confirmed':''}"><strong>${esc(client)}</strong><h3>${esc(item.service)}${item.category?` · ${esc(item.category)}`:''}</h3>
 ${item.receipt_id?`${item.stage!=='confirmed'?`<a href="/admin/commercial/receipt/${encodeURIComponent(item.receipt_id)}/image" target="_blank" rel="noopener">Abrir comprobante</a>`:''}<p>${item.payment_status==='verified'?'Abono verificado por '+esc(item.verified_by):'Comprobante recibido; pago sin verificar'}</p>`:''}
 ${item.reviewer?`<small>Revisión iniciada por ${esc(item.reviewer)}</small>`:''}
 ${context?.channel==='zernio'?`<small style="color:${item.stage==='confirmed'?(window.open?'#365d43':'#991b1b'):(window.open?'var(--muted)':'var(--bad)')}">${esc(windowLabel(window))}</small>`:''}
 ${item.stage==='confirmed'?`<p>${esc(item.professional)}<br>${esc(item.appointment_at?.replace('T',' '))} · ${esc(item.appointment_zone)}</p>`:''}
 <div class="pipeline-actions"><a style="${button}" href="/admin/conversations?c=${encodeURIComponent(item.conversation_id)}">Ver conversación</a></div>
 ${item.stage==='paid'&&item.receipt_id&&!item.reviewer?`<form method="post" action="/admin/pipeline/review"><input type="hidden" name="receipt_id" value="${esc(item.receipt_id)}"><label>Responsable de la revisión<input name="actor" maxlength="100" required placeholder="Nombre del responsable"></label><button class="pipeline-review-pulse" style="${button}" type="submit">Iniciar verificación de pago</button></form>`:''}
 ${item.stage==='verification'&&item.receipt_id&&!item.payment_id?`<form method="post" action="/admin/commercial/associate"><input type="hidden" name="receipt_id" value="${esc(item.receipt_id)}"><label>Asociar a una solicitud pendiente<select name="payment_id" required><option value="">Selecciona el servicio</option>${payments.filter(p=>p.conversation_id===item.conversation_id).map(p=>{let name='Servicio';try{name=JSON.parse(p.snapshot).name;}catch{}return `<option value="${esc(p.id)}">${esc(name)}</option>`;}).join('')}</select></label><button style="${button}">Asociar comprobante</button></form>`:''}
 ${item.stage==='verification'&&item.payment_id&&item.payment_status!=='verified'&&item.reviewer?`<form method="post" action="/admin/commercial/verify"><input type="hidden" name="id" value="${esc(item.payment_id)}"><input type="hidden" name="actor" value="${esc(item.reviewer)}"><label><input type="checkbox" name="checked" required onchange="if(this.checked)this.form.requestSubmit()"> Confirmo que revisé el ingreso real del dinero.</label></form>`:''}
 ${item.stage==='verification'&&item.payment_id&&item.payment_status==='verified'?`<button style="${button}" type="button" data-dialog="${esc(dialogId)}" onclick="document.getElementById(this.dataset.dialog).showModal()">Confirmar cita</button><dialog id="${esc(dialogId)}" ${autoOpen===item.payment_id&&window.open?'data-auto-open':''} style="margin:auto;padding:24px;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--cream);max-width:430px"><h3>Fecha y hora de la cita</h3><p>Registra el horario coordinado fuera del CRM. ${window.open?'Después podrás revisar y enviar el mensaje desde la conversación.':'La ventana de WhatsApp terminó. La cita quedará confirmada en el CRM, pero no se enviará ningún mensaje al cliente. Debes comunicarle la fecha y hora por llamada u otro medio disponible.'}</p><form method="post" action="/admin/pipeline/confirm"><input type="hidden" name="payment_id" value="${esc(item.payment_id)}">${appointmentDateFields()}<label>Hora<input type="time" name="time" required></label><button style="${button}">${window.open?'Guardar y preparar mensaje':'Confirmar cita sin enviar mensaje'}</button><button style="${button}" type="button" onclick="this.closest('dialog').close()">Cancelar</button></form></dialog>`:''}
 ${item.stage==='confirmed'&&draft?.paymentId===item.payment_id&&!draft.sentAt?`<p>${window.open?'Mensaje de confirmación pendiente de envío.':'Cita confirmada en el CRM sin enviar mensaje. Contacta al cliente por llamada u otro medio disponible.'}</p><a style="${button}" href="/admin/conversations?${new URLSearchParams({c:item.conversation_id,draft:item.payment_id!})}">Abrir mensaje preparado</a>`:''}
 </article>`;
}
export const pipelineAdmin=new Hono<{Bindings:Env}>();
pipelineAdmin.use('*',(c,next)=>adminAuth(c.env)(c,next));
pipelineAdmin.use('*',async(c,next)=>{
 if(c.req.method!=='GET'){const origin=c.req.header('Origin');if(origin&&origin!==new URL(c.req.url).origin)return c.text('Origen no permitido',403);}
 await next();
});
pipelineAdmin.get('/',async c=>{
 const search=(c.req.query('q')??'').trim().slice(0,100);
 const page=Math.max(0,Math.min(100000,parseInt(c.req.query('page')??'0',10)||0));
 const {cards,hasMore}=await loadPipeline(new Db(c.env.DB),search,page);
 const conversationIds=[...new Set(cards.map(card=>card.conversation_id))];
 const contexts=conversationIds.length?await new Db(c.env.DB).all<CardContext&{id:string}>(`SELECT c.id,c.channel,c.metadata,(SELECT MAX(created_at) FROM messages WHERE conversation_id=c.id AND role='user') AS last_user_at FROM conversations c WHERE c.id IN (${conversationIds.map(()=>'?').join(',')})`,conversationIds):[];
 const ids=[...new Set(cards.filter(card=>card.receipt_id&&!card.payment_id).map(card=>card.conversation_id))];
 const payments=ids.length?await new Db(c.env.DB).all<PendingPayment>(`SELECT p.id,p.conversation_id,q.snapshot FROM commercial_payments p JOIN commercial_quotes q ON q.id=p.quote_id WHERE p.status='pending' AND p.conversation_id IN (${ids.map(()=>'?').join(',')})`,ids):[];
 const url=(p:number)=>`/admin/pipeline?${new URLSearchParams({q:search,page:String(p)})}`;
 const body=`<style>
 .pipeline-head{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:22px}.pipeline-head h2{font-size:22px;font-weight:700}.pipeline-head p{color:var(--muted);margin-top:6px}
 .pipeline-board{display:grid;grid-template-columns:repeat(5,minmax(250px,1fr));gap:14px;overflow-x:auto;padding-bottom:20px}.pipeline-column{background:var(--panel2);border:1px solid var(--line);border-radius:12px;padding:12px;min-height:350px}.pipeline-column>h3{font-size:14px;font-weight:700}.pipeline-column>p{font-size:11px;color:var(--muted);margin:8px 0 16px}
 .pipeline-card{display:flex;flex-direction:column;gap:10px;padding:14px;margin-bottom:12px;background:var(--panel);border:1px solid var(--line);border-radius:10px;font-size:12px}.pipeline-card h3{font-weight:600}.pipeline-card small{color:var(--dim)}.pipeline-card a{color:var(--accent)}.pipeline-card summary{cursor:pointer}.pipeline-next{border-left:2px solid var(--accent);padding-left:8px}.pipeline-actions{display:flex;gap:7px;flex-wrap:wrap}.pipeline-card form{display:grid;gap:8px}.pipeline-card input,.pipeline-head input{display:block;width:100%;background:var(--bg);color:var(--cream);border:1px solid var(--line);border-radius:6px;padding:8px;margin-top:5px}
 .pipeline-card input[type=checkbox]{display:inline;width:auto;margin:0 5px 0 0}.pipeline-card select{width:100%;padding:8px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--cream)}
 .pipeline-card-confirmed{background:#dcfce7;border-color:#86cba0;color:#14532d}.pipeline-card-confirmed small{color:#365d43}.pipeline-card-confirmed a:not([style]){color:#166534}
 @keyframes review-pulse{0%,100%{box-shadow:0 0 0 0 rgba(249,115,22,.12)}50%{box-shadow:0 0 0 5px rgba(249,115,22,.32)}}.pipeline-review-pulse{animation:review-pulse 1.8s ease-in-out infinite;border-color:var(--accent)!important;font-weight:600}@media(prefers-reduced-motion:reduce){.pipeline-review-pulse{animation:none}}
 </style><div class="pipeline-head"><div><h2>Pipeline de clientes</h2><p>Una tarjeta por propuesta de servicio. Las etapas se calculan con la conversación, el comprobante y las acciones del equipo.</p></div><form method="get"><label>Buscar cliente<input name="q" value="${esc(search)}" placeholder="Nombre o teléfono"></label><button style="${button}">Buscar</button></form><a style="${button}" href="${url(page)}">Actualizar</a></div>
 <div class="pipeline-board">${pipelineStages.map(s=>{const entries=cards.filter(c=>c.stage===s.id);return `<section class="pipeline-column"><h3>${s.label} · ${entries.length}</h3><p>${s.description}</p>${entries.map(entry=>card(entry,payments,contexts.find(c=>c.id===entry.conversation_id),c.req.query('confirm'))).join('')||'<p>Sin clientes en esta etapa.</p>'}</section>`;}).join('')}</div><script>document.querySelector('dialog[data-auto-open]')?.showModal();</script>
 <p style="color:var(--muted);font-size:12px">Pagado significa comprobante recibido. Para iniciar la verificación, registra el nombre del responsable. El equipo valida el dinero y confirma la cita manualmente. Se muestran hasta 100 conversaciones por página.</p><div class="pipeline-actions">${page?`<a style="${button}" href="${url(page-1)}">Anterior</a>`:''}${hasMore?`<a style="${button}" href="${url(page+1)}">Siguiente</a>`:''}</div>`;
 return c.html(layout({title:'Pipeline de clientes',activeTab:'pipeline',env:c.env,body}));
});
pipelineAdmin.post('/review',async c=>{
 const f=await c.req.formData(),id=String(f.get('receipt_id')??''),actor=String(f.get('actor')??'').trim().slice(0,100);
 if(!actor)return c.text('Indica el responsable de la revisión',400);
 const db=new Db(c.env.DB);
 if(!await db.first('SELECT id FROM payment_receipts WHERE id=?',[id]))return c.text('Comprobante no encontrado',404);
 await db.run('INSERT OR IGNORE INTO commercial_receipt_reviews(receipt_id,actor,started_at) VALUES(?,?,?)',[id,actor,Date.now()]);
 return c.redirect('/admin/pipeline');
});
pipelineAdmin.post('/confirm',async c=>{
 const f=await c.req.formData(),id=String(f.get('payment_id')??''),date=appointmentDateFrom(f),time=String(f.get('time')??'');
 const at=`${date}T${time}`;
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)||!Number.isFinite(Date.parse(at+'Z'))||new Date(at+'Z').toISOString().slice(0,16)!==at)return c.text('Selecciona una fecha y hora válidas.',400);
 const db=new Db(c.env.DB),payment=await db.first<{id:string;conversation_id:string}>("SELECT id,conversation_id FROM commercial_payments WHERE id=? AND status='verified'",[id]);
 if(!payment)return c.text('Primero debe verificarse el pago.',400);
 const zone=c.env.BUSINESS_TIMEZONE||'America/Lima';
 const day=new Intl.DateTimeFormat('es-PE',{dateStyle:'full',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
 const text=`¡Tu cita quedó confirmada! 😊\nTe esperamos el ${day} a las ${time} h. Si tienes alguna duda, puedes escribirnos por aquí. 💙`;
 const draft={paymentId:id,text,createdAt:Date.now()};
 await db.d1.batch([
  db.d1.prepare("INSERT INTO commercial_coordination(payment_id,conversation_id,status,appointment_at,appointment_zone,updated_at) VALUES(?,?,'appointment_confirmed',?,?,?) ON CONFLICT(payment_id) DO UPDATE SET status='appointment_confirmed',appointment_at=excluded.appointment_at,appointment_zone=excluded.appointment_zone,updated_at=excluded.updated_at").bind(id,payment.conversation_id,at,zone,Date.now()),
  db.d1.prepare("UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.appointmentConfirmationDraft',json(?)) WHERE id=?").bind(JSON.stringify(draft),payment.conversation_id),
 ]);
 await refreshCommercialSummary(db,payment.conversation_id);
 const window=await conversationWindow(db,payment.conversation_id);
 if(!window.open)return c.redirect('/admin/pipeline');
 return c.redirect('/admin/conversations?'+new URLSearchParams({c:payment.conversation_id,draft:id}));
});
