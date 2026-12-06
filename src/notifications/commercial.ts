import type { Env } from "../env";
import { Db } from "../db/client";
import { ContactCollectionRepo } from "../contacts/repo";
import { dispatchNotice, conversationLink } from "./dispatch";

export async function commercialHandoff(env: Env, conversationId: string, leadId: string) {
  const db = new Db(env.DB);
  const state = await new ContactCollectionRepo(db).get(conversationId);
  if (state.leadId !== leadId || !state.leadSaved || !state.consent || state.consentVersion !== 2 || state.mode !== "ready") throw new Error("Interés comercial no confirmado o falta autorización de aviso");
  const lead = await db.first<{name:string;contact:string;intent:string}>("SELECT name,contact,intent FROM leads WHERE id=? AND conversation_id=? AND status IN ('new','contacted')",[leadId,conversationId]);
  if (!lead) throw new Error("Lead no encontrado");
  const eventId = `commercial:${leadId}`;
  const now = Date.now();
  const text = [`Interesado confirmado — ${env.BUSINESS_NAME}`,`Nombre: ${lead.name}`,`Contacto preferido: ${lead.contact}`,`Servicio solicitado: ${lead.intent}`,`Destinatario: ${state.fields.recipient?.value || ""}`,state.fields.institution ? `Institución: ${state.fields.institution.value}` : "",conversationLink(env,conversationId)].filter(Boolean).join("\n");
  const delivery = await dispatchNotice(env,{id:eventId,kind:"commercial",conversation_id:conversationId,ticket_id:null,lead_id:leadId,pause_applied_at:null,created_at:now},text,`[${env.BUSINESS_NAME}] Interés comercial confirmado`);
  return { ticketId:null, ...delivery };
}

export function commercialReply(result: {accepted:boolean;pausedUntil:number|null}) {
  const status = result.accepted ? "Tu interés quedó registrado y se envió un aviso al equipo. No hay confirmación de lectura." : "Tu interés quedó registrado para revisión en el panel. No pude confirmar el envío de un aviso al equipo.";
  return status + (result.pausedUntil && result.pausedUntil > Date.now() ? " Dejaré esta conversación en pausa para que te atienda nuestro equipo." : " Puedes seguir consultando mientras el equipo revisa tu solicitud.");
}
