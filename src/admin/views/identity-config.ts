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
    <div><button type="button" class="bigbtn" style="background:var(--accent);border:1px solid var(--accent);border-radius:8px;color:#fff;padding:11px 18px;display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:700;cursor:pointer" data-save-identity><i data-lucide="check" width="16" height="16"></i> Guardar identidad</button></div>
    <p role="status" aria-live="polite" data-identity-status></p>
    <script>(()=>{const root=document.getElementById('identity-settings');const button=root.querySelector('[data-save-identity]');button.addEventListener('click',async()=>{
      const status=root.querySelector('[data-identity-status]');const fields=root.querySelectorAll('input[name]');for(const el of fields){if(!el.reportValidity())return;}
      const body=new FormData();fields.forEach(el=>body.append(el.name,el.value));button.disabled=true;status.textContent='Guardando…';
      try{const response=await fetch('/admin/config/identity',{method:'POST',headers:{Accept:'application/json'},body});const result=await response.json();if(!response.ok)throw new Error(result.error||'No se pudo guardar.');status.textContent='Identidad guardada. Actualizando el panel…';window.location.reload();}
      catch(error){status.textContent=error.message;button.disabled=false;}
    });})();</script>
  </section>`;
}
