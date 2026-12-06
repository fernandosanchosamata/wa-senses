import type { Env } from "../env";
import { Db } from "../db/client";
import { loadNoticeConfig,noticeRecipients } from "./settings";
import { NoticeStore, type NoticeEvent } from "./store";
import { commercialHandoff } from "./commercial";
import { notifyOwner } from "../tools/handoffHuman";

/** Only explicit rejections or unsent events are retryable; unknown/sending are not. */
export async function retryNotice(env: Env, eventId: string) {
  const store = new NoticeStore(new Db(env.DB)), cfg = await loadNoticeConfig(env);
  const event = await store.db.first<NoticeEvent>("SELECT * FROM notification_events WHERE id=?",[eventId]);
  if (!event || !["commercial","support"].includes(event.kind)) throw new Error("Este evento no admite reintento desde el panel.");
  const jobs = await store.jobs(eventId);
  if (jobs.some(job => ["unknown","sending"].includes(job.status))) throw new Error("Hay un resultado desconocido o un envío en proceso. Verifica el proveedor antes de repetirlo.");
  if (event.kind === "commercial" && event.lead_id && event.conversation_id) {
    const { ContactCollectionRepo } = await import("../contacts/repo");
    const state = await new ContactCollectionRepo(store.db).get(event.conversation_id);
    if (state.mode !== "ready" || !state.consent || state.consentVersion !== 2 || state.leadId !== event.lead_id) throw new Error("Ya no hay autorización vigente para este aviso.");
  }
  const updates: D1PreparedStatement[] = [];
  for (const job of jobs.filter(job => ["failed","not_configured","skipped"].includes(job.status) && job.channel !== "unconfigured")) {
    if(event.kind==='support'&&job.channel!=='email')continue;
    const payload = JSON.parse(job.payload);
    if (job.channel === "email") {
      if ((event.kind!=='support'&&!cfg.email) || !env.RESEND_API_KEY || !cfg.to || !cfg.from) throw new Error("Completa la configuración de correo antes de reintentar.");
      const recipients=noticeRecipients(cfg.to);
      payload.to = recipients.length===1?recipients[0]:recipients; payload.from = cfg.from;
    } else if (job.channel === "telegram") {
      if (!cfg.telegram || !env.TELEGRAM_BOT_TOKEN || !cfg.chat) throw new Error("Completa Telegram antes de reintentar.");
      payload.chat_id = cfg.chat;
    }
    updates.push(store.db.d1.prepare("UPDATE notification_jobs SET status='pending',error=NULL,payload=?,updated_at=? WHERE id=? AND status IN ('failed','not_configured','skipped')").bind(JSON.stringify(payload),Date.now(),job.id));
  }
  if (updates.length) await store.db.d1.batch(updates);
  if (event.kind === "commercial" && event.lead_id && event.conversation_id) return commercialHandoff(env,event.conversation_id,event.lead_id);
  if (!event.ticket_id) throw new Error("Ticket no disponible.");
  return notifyOwner(env,{reason:"atención humana",summary:"Revisa el panel",ticketId:event.ticket_id});
}
