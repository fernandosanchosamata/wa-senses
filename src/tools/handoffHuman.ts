import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { isPro } from "../config";
import { loadNoticeConfig, noticeConfig, type NoticeConfig } from "../notifications/settings";
import { dispatchNotice, conversationLink } from "../notifications/dispatch";
import { ContactCollectionRepo } from "../contacts/repo";
import { commercialHandoff } from "../notifications/commercial";

interface HandoffNotice { reason: string; summary: string; ticketId: string }
export function handoffNotifyStatus(env: Env, config?: NoticeConfig): {ok:boolean;channels:string[]} {
  const cfg = config || noticeConfig(env,{}), channels: string[] = [];
  if (cfg.email && env.RESEND_API_KEY && cfg.to && cfg.from) channels.push("Email");
  if (cfg.telegram && env.TELEGRAM_BOT_TOKEN && cfg.chat) channels.push("Telegram");
  if (isPro(env) && env.OWNER_WA_NUMBER && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WA_FROM && cfg.twilioTemplate) channels.push("WhatsApp");
  return {ok:channels.length>0,channels};
}

/** Watchdog notices are operational, independent of commercial/support scope. */
export async function notifyOwner(env: Env, notice: HandoffNotice) {
  const now = Date.now(), eventId = notice.ticketId === "watchdog" ? `health:${Math.floor(now/(6*60*60_000))}` : `support:${notice.ticketId}`;
  const ticket = notice.ticketId === "watchdog" ? null : await new Db(env.DB).first<{conversation_id:string|null}>("SELECT conversation_id FROM tickets WHERE id=?",[notice.ticketId]);
  const text = notice.ticketId === "watchdog" ? `Alerta operativa: ${notice.summary}\n${conversationLink(env,null)}` : `Solicitud de atención humana. Revisa el ticket en el panel.\n${conversationLink(env,ticket?.conversation_id || null)}`;
  return dispatchNotice(env,{id:eventId,kind:notice.ticketId === "watchdog" ? "health":"support",conversation_id:ticket?.conversation_id || null,ticket_id:ticket ? notice.ticketId : null,lead_id:null,pause_applied_at:null,created_at:now},text,`[${env.BUSINESS_NAME}] ${notice.ticketId === "watchdog" ? "Alerta operativa":"Atención humana solicitada"}`);
}

export function handoffHumanTool(env: Env, getConversationId: () => string | null) {
  return tool({
    description:"Crea o reutiliza un ticket de atención humana. Los avisos dependen del alcance configurado; puede quedar solo en el panel. No pausa el bot ni confirma lectura o disponibilidad del asesor.",
    inputSchema:z.object({reason:z.string(),summary:z.string().max(300),category:z.enum(["billing","product","complaint","other","safety"]).default("other")}),
    execute:async ({reason,summary,category}) => {
      const db = new Db(env.DB), convId = getConversationId();
      if (convId && ["product","other"].includes(category)) {
        const collection = await new ContactCollectionRepo(db).get(convId);
        const existing = collection.leadId ? await db.first<{status:string}>("SELECT status FROM tickets WHERE id=?",[`commercial:${collection.leadId}`]) : null;
        if (collection.leadId && collection.leadSaved && collection.consentVersion === 2 && collection.mode === "ready" && existing?.status !== "resolved") {
          try { return {leadId:collection.leadId,...(await commercialHandoff(env,convId,collection.leadId))}; }
          catch { /* A separate human ticket still remains available on failure. */ }
        }
      }
      const open = convId ? await db.first<{id:string}>("SELECT id FROM tickets WHERE conversation_id=? AND status!='resolved' AND category=? ORDER BY created_at DESC LIMIT 1",[convId,category]) : null;
      let ticketId = open?.id;
      if (!ticketId) {
        const previous = convId ? await db.first<{id:string}>("SELECT id FROM tickets WHERE conversation_id=? AND status='resolved' AND category!='commercial' ORDER BY resolved_at DESC LIMIT 1",[convId]) : null;
        const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(`${convId || crypto.randomUUID()}:${category}:${previous?.id || "first"}`));
        ticketId = "support:" + Array.from(new Uint8Array(bytes)).map(b=>b.toString(16).padStart(2,"0")).join("");
        await db.run("INSERT OR IGNORE INTO tickets(id,conversation_id,category,summary,transcript,created_at) VALUES (?,?,?,?, '', ?)",[ticketId,convId,category,`[${reason}] ${summary}`,Date.now()]);
      }
      if (convId) await db.run("UPDATE conversations SET open_ticket_id=? WHERE id=?",[ticketId,convId]);
      try {
        const result = await notifyOwner(env,{reason,summary,ticketId});
        return {ticketId,...result,message:result.accepted ? "Ticket creado; aviso aceptado por el proveedor. Sin confirmación de lectura." : "Ticket disponible en el panel; no se confirmó un aviso externo."};
      } catch { return {ticketId,accepted:false,message:"Ticket creado; no se pudo preparar el aviso."}; }
    },
  });
}
