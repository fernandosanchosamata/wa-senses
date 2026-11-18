import type { Env } from "./env";
import { Db } from "./db/client";
import { SettingsRepo, SETTING_KEYS } from "./db/settings";

export interface BusinessIdentity { businessName: string; botName: string; timeZone: string }
export function validTimeZone(value: string): boolean {
  try { new Intl.DateTimeFormat("es", { timeZone: value }).format(); return !!value; } catch { return false; }
}
export function identityFrom(settings: Record<string, string>, env: Pick<Env, "BUSINESS_NAME" | "BOT_NAME" | "BUSINESS_TIMEZONE" | "CALCOM_TIMEZONE">): BusinessIdentity {
  const pick = (key: string) => settings[key]?.trim();
  const zone = pick(SETTING_KEYS.businessTimeZone) || env.BUSINESS_TIMEZONE?.trim() || env.CALCOM_TIMEZONE?.trim() || "UTC";
  return {
    businessName: pick(SETTING_KEYS.businessName) || env.BUSINESS_NAME?.trim() || "Negocio sin configurar",
    botName: pick(SETTING_KEYS.botName) || env.BOT_NAME?.trim() || "Asistente",
    timeZone: validTimeZone(zone) ? zone : "UTC",
  };
}
export function withIdentity(env: Env, identity: BusinessIdentity): Env {
  return { ...env, BUSINESS_NAME: identity.businessName, BOT_NAME: identity.botName, BUSINESS_TIMEZONE: identity.timeZone };
}
export async function loadIdentityEnv(env: Env): Promise<Env> {
  const settings = await new SettingsRepo(new Db(env.DB)).all();
  return withIdentity(env, identityFrom(settings, env));
}
/** Validate every submitted identity field before any caller performs writes. */
export function planIdentitySave(form: FormData): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, label] of [[SETTING_KEYS.businessName, "nombre del negocio"], [SETTING_KEYS.botName, "nombre del bot"]]) {
    if (!form.has(key)) continue;
    const value = String(form.get(key) || "").trim();
    if (!value || value.length > 120 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error(`Revisa el ${label}: debe tener entre 1 y 120 caracteres, sin saltos de línea.`);
    result[key] = value;
  }
  if (form.has(SETTING_KEYS.businessTimeZone)) {
    const zone = String(form.get(SETTING_KEYS.businessTimeZone) || "").trim();
    if (zone.length > 100 || !validTimeZone(zone)) throw new Error("Selecciona una zona horaria válida, por ejemplo America/Lima.");
    result[SETTING_KEYS.businessTimeZone] = zone;
  }
  return result;
}
