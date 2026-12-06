import type { Env } from "../../env";
import { identityFrom } from "../../identity";
const esc = (s: string) => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
export function renderIdentitySection(env: Env, settings: Record<string,string>): string {
  const identity = identityFrom(settings, env);
  const style = "background:var(--panel2);border:1px solid var(--line);border-radius:8px;color:var(--cream);padding:10px 12px;width:100%";
  return `<section id="identity-settings" class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:grid;gap:14px">
    <h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0" style="border-bottom:1px solid var(--line);padding-bottom:14px">Identidad del negocio</h3>
    <style>#identity-settings label{display:grid;gap:6px;font-size:12.5px;font-weight:600}#identity-settings input{font-size:12.5px;font-weight:500}#identity-settings [data-identity-status]{font-size:12px;margin:0}#identity-settings button:disabled{opacity:.6;cursor:wait}</style>
    <label>Nombre del negocio<input name="business_name" value="${esc(identity.businessName === "Negocio sin configurar" ? "" : identity.businessName)}" required maxlength="120" style="${style}" placeholder="Ej. Senses Psicólogos S.A.C."></label>
    <label>Nombre del bot<input name="bot_name" value="${esc(identity.botName)}" required maxlength="120" style="${style}"></label>
    <label>Zona horaria<input name="business_timezone" value="${esc(identity.timeZone)}" required maxlength="100" list="business-timezones" style="${style}" placeholder="America/Lima"></label>
    <datalist id="business-timezones"><option value="America/Lima"><option value="America/Bogota"><option value="America/Mexico_City"><option value="America/Costa_Rica"><option value="Europe/Madrid"><option value="UTC"></datalist>
    <p class="text-dim text-[12px]">Se aplica al guardar, sin desplegar. Si Cal.com tiene una zona propia configurada, conserva esa zona para las reservas. Un prompt manual conserva el texto escrito: estos cambios no lo reescriben.</p>
    <p class="text-dim text-[12px]">Guarda estos datos con el botón de esta sección.</p>
  </section>`;
}
