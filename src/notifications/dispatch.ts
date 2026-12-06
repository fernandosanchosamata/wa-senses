import type { Env } from "../env";
import { Db } from "../db/client";
import { isPro } from "../config";
import { loadNoticeConfig, noticeRecipients, type NoticeConfig } from "./settings";
import { NoticeStore, type NoticeEvent, type NoticeJob } from "./store";

export function conversationLink(env: Env, conversationId: string | null) {
  try {
    const url = new URL(conversationId ? "/admin/conversations" : "/admin/tickets", env.DASHBOARD_BASE_URL);
    if (!["http:","https:"].includes(url.protocol)) return "";
    if (conversationId) url.searchParams.set("c", conversationId);
    return url.toString();
  } catch { return ""; }
}

export async function noticeJobs(env: Env, config: NoticeConfig, text: string, subject: string, reason: string, ticketUrl: string) {
  const jobs: { channel: NoticeJob["channel"]; payload: unknown }[] = [];
  const recipients=noticeRecipients(config.to);
  if (config.email && env.RESEND_API_KEY && recipients.length && config.from) jobs.push({ channel: "email", payload: { from: config.from, to: recipients.length===1?recipients[0]:recipients, subject, text } });
  if (config.telegram && env.TELEGRAM_BOT_TOKEN && config.chat) jobs.push({ channel: "telegram", payload: { chat_id: config.chat, text: text.slice(0,3900) } });
  const sid = config.twilioTemplate;
  if (isPro(env) && sid && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WA_FROM && env.OWNER_WA_NUMBER) jobs.push({ channel: "whatsapp", payload: { From: `whatsapp:${env.TWILIO_WA_FROM}`, To: `whatsapp:${env.OWNER_WA_NUMBER}`, ContentSid: sid, ContentVariables: JSON.stringify({ "1": reason, "2": subject.slice(0,150), "3": ticketUrl }) } });
  return jobs;
}

export async function dispatchNotice(env: Env, event: NoticeEvent, text: string, subject: string, config?: NoticeConfig) {
  const loaded = config || await loadNoticeConfig(env);
  // Human handoffs always use Resend; without its secret they stay in the CRM.
  const cfg=event.kind==='support'?{...loaded,email:!!env.RESEND_API_KEY,telegram:false,twilioTemplate:''}:loaded;
  const store = new NoticeStore(new Db(env.DB));
  const jobs = await noticeJobs(env,cfg,text,subject,event.kind,conversationLink(env,event.conversation_id));
  await store.enqueue(event,jobs);
  const current = await store.jobs(event.id);
  for (const job of current) {
    if (job.status !== "pending") continue;
    if(event.kind==='support'&&job.channel!=='email'){
      await store.finish(job.id,'skipped',null,'Derivación registrada en el CRM; requiere Resend y destinatarios configurados.');continue;
    }
    if (job.channel === "email" && (!cfg.email || !env.RESEND_API_KEY) || job.channel === "telegram" && (!cfg.telegram || !env.TELEGRAM_BOT_TOKEN)) {
      await store.finish(job.id,"not_configured",null,"Canal deshabilitado o falta su secreto"); continue;
    }
    if (!await store.claim(job.id)) continue;
    try {
      const payload = JSON.parse(job.payload);
      const signal = AbortSignal.timeout(10_000);
      let response: Response;
      if (job.channel === "email") response = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type":"application/json", "Idempotency-Key": `${job.id}/${job.attempts + 1}` }, body: job.payload, signal });
      else if (job.channel === "telegram") response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method:"POST", headers:{"Content-Type":"application/json"}, body:job.payload, signal });
      else if (job.channel === "whatsapp") response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, { method:"POST", headers:{ Authorization:`Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`, "Content-Type":"application/x-www-form-urlencoded" }, body:new URLSearchParams(payload), signal });
      else continue;
      if (!response.ok) {
        await store.finish(job.id,response.status >= 500 ? "unknown":"failed",null,`HTTP ${response.status}`);
        continue;
      }
      const result: any = await response.json();
      const providerId = job.channel === "telegram" ? result.ok && result.result?.message_id : job.channel === "whatsapp" ? result.sid : result.id;
      if (providerId) await store.finish(job.id,"sent",String(providerId),null);
      else await store.finish(job.id,job.channel === "telegram" && result.ok === false ? "failed":"unknown",null,"Proveedor sin confirmación válida");
    } catch {
      // Timeout/network/response ambiguity: do not resend blindly, especially on Telegram.
      await store.finish(job.id,"unknown",null,"No se pudo confirmar el resultado del envío");
    }
  }
  const outcomes = await store.jobs(event.id);
  let pausedUntil: number | null = null;
  if (event.kind === "commercial" && event.conversation_id && cfg.pauseMinutes && outcomes.some(job => job.status === "sent")) {
    const now = Date.now(), until = now + cfg.pauseMinutes * 60_000;
    await store.db.d1.batch([
      store.db.d1.prepare("UPDATE conversations SET paused_until=MAX(COALESCE(paused_until,0),?) WHERE id=? AND EXISTS(SELECT 1 FROM notification_events WHERE id=? AND pause_applied_at IS NULL)").bind(until,event.conversation_id,event.id),
      store.db.d1.prepare("UPDATE notification_events SET pause_applied_at=? WHERE id=? AND pause_applied_at IS NULL").bind(now,event.id),
    ]);
    const row = await store.db.first<{paused_until: number|null}>("SELECT paused_until FROM conversations WHERE id=?",[event.conversation_id]);
    pausedUntil = row?.paused_until ?? null;
  }
  return { outcomes: outcomes.map(job => ({ id:job.id,channel:job.channel,status:job.status })), accepted: outcomes.some(job => job.status === "sent"&&(event.kind!=='support'||job.channel==='email')), pausedUntil };
}
