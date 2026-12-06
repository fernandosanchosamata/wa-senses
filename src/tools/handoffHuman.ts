import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { Db } from "../db/client";
import { isPro } from "../config";
import { loadNoticeConfig, noticeConfig, type NoticeConfig } from "../notifications/settings";
import { dispatchNotice, conversationLink } from "../notifications/dispatch";
import { TicketsRepo } from "../db/tickets";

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
    description:"Registra únicamente una situación excepcional que requiere atención humana: reclamos, cancelaciones, reprogramaciones, incidencias de pago, seguridad o solicitudes explícitas de una persona. No crear tickets por consultas de catálogo, interés comercial, recibir un comprobante, verificar un pago o confirmar una cita: eso se gestiona en el pipeline. Reutiliza el único ticket abierto de la conversación. No confirma disponibilidad ni lectura del equipo.",
    inputSchema:z.object({reason:z.string(),summary:z.string().max(300),category:z.enum(["billing","product","complaint","other","safety"]).default("other")}),
    execute:async ({reason,summary,category}) => {
      const db = new Db(env.DB), convId = getConversationId();
      if(!convId)return {accepted:false,error:'conversation_required',message:'Se requiere la conversación actual para registrar la excepción.'};
      const ticketId=await new TicketsRepo(db).create({conversationId:convId,category,summary:`[${reason}] ${summary}`,transcript:''});
      try {
        const result = await notifyOwner(env,{reason,summary,ticketId});
        return {ticketId,...result,message:result.accepted ? "Ticket creado; aviso aceptado por el proveedor. Sin confirmación de lectura." : "Ticket disponible en el panel; no se confirmó un aviso externo."};
      } catch { return {ticketId,accepted:false,message:"Ticket creado; no se pudo preparar el aviso."}; }
    },
  });
}
