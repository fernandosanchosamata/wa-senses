import type { Env } from '../env';
import { Db } from '../db/client';
import { conversationWindow } from '../commerce/window';
import { dispatchNotice,conversationLink } from './dispatch';
import { loadNoticeConfig } from './settings';

/** Once per customer window, not once per cron or per payment. No WhatsApp send. */
export async function notifyWindowDeadlines(env:Env,now=Date.now()) {
  const db=new Db(env.DB),config=await loadNoticeConfig(env);
  const rows=await db.all<{id:string;last_user_at:number}>(`
    SELECT c.id,(SELECT MAX(created_at) FROM messages WHERE conversation_id=c.id AND role='user') AS last_user_at
    FROM conversations c WHERE c.channel='zernio'
    AND EXISTS(SELECT 1 FROM payment_receipts r LEFT JOIN commercial_payments p ON p.id=r.payment_id
      LEFT JOIN commercial_coordination co ON co.payment_id=p.id
      WHERE r.conversation_id=c.id AND (p.id IS NULL OR p.status!='verified' OR co.status IS NULL OR co.status!='appointment_confirmed'
        OR (json_extract(CASE WHEN json_valid(c.metadata) THEN c.metadata ELSE '{}' END,'$.appointmentConfirmationDraft.paymentId')=p.id
          AND json_extract(CASE WHEN json_valid(c.metadata) THEN c.metadata ELSE '{}' END,'$.appointmentConfirmationDraft.sentAt') IS NULL)))
    AND last_user_at<=? AND last_user_at>? ORDER BY last_user_at LIMIT 50`,[now-22*60*60_000,now-24*60*60_000]);
  for(const row of rows){
    const current=await conversationWindow(db,row.id);
    if(!current.open||current.lastUserAt!==row.last_user_at)continue;
    const id=`window-deadline:${row.id}:${row.last_user_at}`;
    const text=`Quedan aproximadamente ${Math.ceil(current.remainingMs/60_000)} minutos para que cierre la ventana de WhatsApp de una conversación con comprobante recibido.\nRevisa el ingreso del dinero y, si corresponde, confirma la fecha y hora de la cita y envía el mensaje desde el CRM antes del cierre.\nSi la ventana vence, será necesaria una plantilla aprobada para escribir desde el CRM.\n${conversationLink(env,row.id)}\nPipeline: ${new URL('/admin/pipeline',env.DASHBOARD_BASE_URL).toString()}`;
    await dispatchNotice(env,{id,kind:'window',conversation_id:row.id,ticket_id:null,lead_id:null,pause_applied_at:null,created_at:now},text,`[${env.BUSINESS_NAME}] Ventana de WhatsApp próxima a vencer`,{...config,telegram:false,twilioTemplate:'',pauseMinutes:0});
  }
}
