import type { Env } from "../env";
import { Db } from "../db/client";
import { SettingsRepo } from "../db/settings";
export const NOTICE_KEYS = { email: "notice_email_enabled", to: "notice_email_to", from: "notice_email_from", telegram: "notice_telegram_enabled", chat: "notice_telegram_chat", scope: "notice_scope", pause: "commercial_pause_minutes" } as const;
export interface NoticeConfig { email: boolean; to: string; from: string; telegram: boolean; chat: string; scope: "commercial" | "all"; pauseMinutes: number; twilioTemplate: string }
export const MAX_NOTICE_RECIPIENTS=50;
export function noticeRecipients(raw:string):string[] {
  return [...new Set(raw.split(/[,;\n]/).map(value=>value.trim().toLowerCase()).filter(Boolean))];
}
export function noticeConfig(env: Env, settings: Record<string,string>): NoticeConfig {
  return {
    email: settings[NOTICE_KEYS.email] === undefined ? !!(env.RESEND_API_KEY && env.OWNER_EMAIL) : settings[NOTICE_KEYS.email] === "1",
    to: noticeRecipients(settings[NOTICE_KEYS.to] ?? env.OWNER_EMAIL ?? "").join(','),
    from: settings[NOTICE_KEYS.from] ?? env.RESEND_FROM ?? "onboarding@resend.dev",
    telegram: settings[NOTICE_KEYS.telegram] === undefined ? !!(env.TELEGRAM_BOT_TOKEN && env.OWNER_TELEGRAM_CHAT_ID) : settings[NOTICE_KEYS.telegram] === "1",
    chat: settings[NOTICE_KEYS.chat] ?? env.OWNER_TELEGRAM_CHAT_ID ?? "",
    scope: settings[NOTICE_KEYS.scope] === "all" ? "all" : "commercial",
    pauseMinutes: settings[NOTICE_KEYS.pause] === "60" ? 60 : 0,
    twilioTemplate: settings.twilio_handoff_content_sid || env.TWILIO_HANDOFF_CONTENT_SID || "",
  };
}
export async function loadNoticeConfig(env: Env) { return noticeConfig(env, await new SettingsRepo(new Db(env.DB)).all()); }
const email = /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/;
export function planNoticeSave(form: FormData): Record<string,string> {
  const get = (key: string) => String(form.get(key) || "").trim();
  const recipients=form.getAll(NOTICE_KEYS.to).map(value=>String(value).trim().toLowerCase()).filter(Boolean);
  if(recipients.length>MAX_NOTICE_RECIPIENTS)throw new Error(`Puedes agregar hasta ${MAX_NOTICE_RECIPIENTS} destinatarios.`);
  if(new Set(recipients).size!==recipients.length)throw new Error('Hay correos repetidos. Cada destinatario debe aparecer una sola vez.');
  const to=recipients.join(','),from = get(NOTICE_KEYS.from), chat = get(NOTICE_KEYS.chat);
  if (recipients.some(value=>!email.test(value)||value.length>254) || (from && (!email.test(from) || from.length > 254))) throw new Error("Revisa los destinatarios y el remitente: deben ser direcciones de correo válidas.");
  if (chat && !/^-?\d{1,20}$/.test(chat)) throw new Error("El chat ID de Telegram debe ser numérico; los grupos pueden comenzar con signo menos.");
  const emailEnabled = get(NOTICE_KEYS.email) === "1", telegramEnabled = get(NOTICE_KEYS.telegram) === "1";
  if (emailEnabled && (!to || !from)) throw new Error("Completa destinatario y remitente para habilitar correo.");
  if (telegramEnabled && !chat) throw new Error("Completa el chat ID para habilitar Telegram.");
  const scope = get(NOTICE_KEYS.scope), pause = get(NOTICE_KEYS.pause);
  if (!["commercial","all"].includes(scope) || !["0","60"].includes(pause)) throw new Error("Selecciona un alcance y una política de pausa válidos.");
  return { [NOTICE_KEYS.email]: emailEnabled ? "1":"0", [NOTICE_KEYS.telegram]: telegramEnabled ? "1":"0", [NOTICE_KEYS.to]: to, [NOTICE_KEYS.from]: from, [NOTICE_KEYS.chat]: chat, [NOTICE_KEYS.scope]: scope, [NOTICE_KEYS.pause]: pause };
}
