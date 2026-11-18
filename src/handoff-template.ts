/** Twilio templates for owner handoff notifications. */
import type { Env } from "./env";

export const HANDOFF_TEMPLATE_NAME = "handoff_aviso_dueno_v2";

/**
 * Crea la plantilla HSM del aviso de handoff y la somete a aprobación de
 * WhatsApp (categoría UTILITY — notificación operativa, aprueba rápido).
 * Contrato de variables = notifyOwner: {{1}} motivo, {{2}} resumen, {{3}} link.
 */
export async function createHandoffTemplate(
  env: Env,
): Promise<{ sid: string; approval: string; name: string; body: string } | { error: string }> {
  const acct = env.TWILIO_ACCOUNT_SID;
  const tok = env.TWILIO_AUTH_TOKEN;
  if (!acct || !tok) return { error: "Twilio no configurado (SID/token)" };
  const auth = `Basic ${btoa(`${acct}:${tok}`)}`;

  // OJO Meta: la plantilla NO puede empezar ni terminar con una variable
  // (rechazo subCode 2388299) — por eso la línea de cierre estática.
  const body =
    "🔔 Tu bot te necesita con un cliente.\n\nMotivo: {{1}}\n\nResumen: {{2}}\n\nAtiende la conversación aquí: {{3}}\n\n— Aviso automático de tu bot.";
  const createRes = await fetch("https://content.twilio.com/v1/Content", {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      friendly_name: HANDOFF_TEMPLATE_NAME,
      language: "es_MX",
      variables: {
        "1": "el cliente pidió hablar con una persona",
        "2": "María pagó y no recibió su acceso",
        "3": "https://example.com/admin/conversations",
      },
      types: { "twilio/text": { body } },
    }),
  });
  const created = (await createRes.json()) as { sid?: string };
  if (!createRes.ok || !created.sid) {
    return { error: `create ${createRes.status}: ${JSON.stringify(created).slice(0, 180)}` };
  }

  const apprRes = await fetch(
    `https://content.twilio.com/v1/Content/${created.sid}/ApprovalRequests/whatsapp`,
    {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({ name: HANDOFF_TEMPLATE_NAME, category: "UTILITY" }),
    },
  );
  const appr = (await apprRes.json()) as { status?: string };
  // name+body en la respuesta = confirmación de QUÉ versión del código creó la
  // plantilla (un setup que corre antes de que propague un deploy crea la vieja).
  return { sid: created.sid, approval: appr.status ?? `error ${apprRes.status}`, name: HANDOFF_TEMPLATE_NAME, body };
}

/** Estado de aprobación de una plantilla (approved | pending | rejected…). */
export async function contentApprovalStatus(
  env: Env,
  sid: string,
): Promise<{ status: string; rejectionReason?: string } | { error: string }> {
  const acct = env.TWILIO_ACCOUNT_SID;
  const tok = env.TWILIO_AUTH_TOKEN;
  if (!acct || !tok) return { error: "Twilio no configurado (SID/token)" };
  const res = await fetch(`https://content.twilio.com/v1/Content/${sid}/ApprovalRequests`, {
    headers: { Authorization: `Basic ${btoa(`${acct}:${tok}`)}` },
  });
  if (!res.ok) return { error: `status ${res.status}` };
  const data = (await res.json()) as {
    whatsapp?: { status?: string; rejection_reason?: string };
  };
  return {
    status: data.whatsapp?.status ?? "unknown",
    rejectionReason: data.whatsapp?.rejection_reason || undefined,
  };
}
