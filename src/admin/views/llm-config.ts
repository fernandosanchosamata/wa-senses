import type { Env } from "../../env";
import { SETTING_KEYS, LLM_API_KEY_SETTINGS } from "../../db/settings";
import { llmOverridesFrom } from "../../settings-loader";

const style = "background:var(--panel2);border:1px solid var(--line);border-radius:8px;color:var(--cream);padding:12px 15px;min-height:46px;font-size:14px;width:100%;box-sizing:border-box";
const labels = { google: "Google Gemini", openrouter: "OpenRouter", anthropic: "Anthropic", openai: "OpenAI", xai: "xAI" };
const esc = (s: string) => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");

export function renderLlmSection(settings: Record<string,string>, _llmTest?: string, _env?: Env): string {
  const ov = llmOverridesFrom(settings);
  const options = (selected: string) => Object.entries(labels).map(([id,label]) => `<option value="${id}" ${id === selected ? "selected" : ""}>${label}</option>`).join("");
  const credentials = Object.entries(LLM_API_KEY_SETTINGS).map(([provider,key]) => `<div data-credential="${provider}" hidden>
    <label>API key de ${labels[provider as keyof typeof labels]}<input id="${key}" name="${key}" type="password" value="" autocomplete="new-password" maxlength="4096" style="${style}" placeholder="${settings[key] ? "Clave guardada; vacío para conservar" : "Pega tu API key"}"></label>
    <label><input type="checkbox" data-show-new-key="${key}" onchange="document.getElementById('${key}').type=this.checked?'text':'password'"> Mostrar API key nueva</label>
  </div>`).join("");
  return `<section id="llm-settings" class="bg-panel border border-line" style="border-radius:14px;overflow:hidden">
    <style>
    #llm-settings .llm-header{display:flex;align-items:center;gap:16px;padding:24px;border-bottom:1px solid var(--line)}
    #llm-settings .llm-icon{display:grid;place-items:center;width:44px;height:44px;border-radius:11px;background:var(--accent-soft);color:var(--accent);flex-shrink:0}
    #llm-settings h3{font-size:18px;font-weight:700;margin:0 0 4px}
    #llm-settings .llm-header p{margin:0;color:var(--muted);font-size:14px}
    #llm-settings .llm-body{padding:20px 24px 0}
    #llm-settings .llm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 32px;margin-bottom:24px}
    #llm-settings label{display:block;font-size:14px;font-weight:600}
    #llm-settings label>input:not([type=checkbox]),#llm-settings label>select{display:block;margin-top:8px}
    #llm-settings [data-credential]{margin-bottom:20px}
    #llm-settings [data-credential]>label+label{display:flex;align-items:center;gap:8px;margin-top:10px;font-weight:500}
    #llm-settings input[type=checkbox]{accent-color:var(--accent);width:15px;height:15px}
    #llm-settings input:focus,#llm-settings select:focus{outline:2px solid var(--accent);outline-offset:2px}
    #llm-settings details{border-top:1px solid var(--line);margin-top:24px;padding:20px 0}
    #llm-settings summary{cursor:pointer;font-size:14px;font-weight:600}
    #llm-settings details label{margin-top:18px;max-width:380px}
    #llm-settings .llm-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:12px;padding:20px 24px;border-top:1px solid var(--line)}
    #llm-settings .llm-actions button{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:44px;padding:10px 18px;border:1px solid var(--line);border-radius:10px;background:var(--panel);font-size:14px;font-weight:600;cursor:pointer}
    #llm-settings .llm-actions [data-llm-save]{background:var(--accent);color:white;border-color:var(--accent)}
    #llm-settings button:disabled{opacity:.5;cursor:wait}
    #llm-settings [data-llm-status]{margin:0;padding:0 24px 20px;font-size:13px;color:var(--muted)}
    #llm-settings [data-llm-status]:empty{display:none}
    @media(max-width:640px){#llm-settings .llm-grid{grid-template-columns:1fr;gap:20px}#llm-settings .llm-header{padding:20px}#llm-settings .llm-body{padding:20px 20px 0}#llm-settings .llm-actions{padding:20px}#llm-settings .llm-actions button{flex:1 1 100%}}
    </style>
    <div class="llm-header"><span class="llm-icon" aria-hidden="true"><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 10 6-10 6L2 8z"/><path d="m2 12 10 6 10-6M2 16l10 6 10-6"/></svg></span><div><h3 class="font-display">Modelo de IA</h3><p>Selecciona el proveedor, modelo y credenciales para tu agente.</p></div></div>
    <div class="llm-body"><div class="llm-grid">
    <label>Proveedor principal<select name="${SETTING_KEYS.llmProvider}" required style="${style}"><option value="">Selecciona un proveedor</option>${options(ov.provider || "")}</select></label>
    <label>Modelo principal<input type="text" name="${SETTING_KEYS.llmModel}" required maxlength="150" value="${esc(ov.model || "")}" placeholder="ID exacto; en OpenRouter: autor/modelo" style="${style}"></label>
    <label>Proveedor de respaldo<select name="${SETTING_KEYS.llmFallbackProvider}" style="${style}"><option value="none">Sin respaldo</option>${options(ov.fallbackProvider || "none")}</select></label>
    <label data-backup-model>Modelo de respaldo<input type="text" name="${SETTING_KEYS.llmFallbackModel}" maxlength="150" value="${esc(ov.fallbackModel || "")}" placeholder="ID exacto del modelo" style="${style}"></label>
    </div>
    ${credentials}
    <p class="text-dim text-[12px]">Cada proveedor conserva su clave en D1. Una clave vacía conserva la guardada; el checkbox muestra solo lo que ingreses ahora.</p>
    <details><summary>Opciones avanzadas</summary><label>Tiempo máximo por proveedor (segundos)<input type="number" name="llm_timeout_seconds" min="5" max="120" value="${(ov.timeoutMs || 20000)/1000}" style="${style}"></label></details>
    </div>
    <div class="llm-actions"><button type="button" class="ghostbtn" data-llm-test="primary"><span aria-hidden="true">&#8635;</span> Probar principal</button><button type="button" class="ghostbtn" data-llm-test="fallback"><span aria-hidden="true">&#8635;</span> Probar respaldo</button><button type="button" data-llm-save><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2Z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/></svg>Guardar configuraci&#243;n</button></div>
    <p role="status" aria-live="polite" data-llm-status></p>
    <script>(()=>{
      const root=document.getElementById('llm-settings');
      const primary=root.querySelector('[name="llm_provider"]'), backup=root.querySelector('[name="llm_fallback_provider"]');
      const status=root.querySelector('[data-llm-status]');
      let dirty=false;
      function update(){root.querySelectorAll('[data-credential]').forEach(el=>{el.hidden=el.dataset.credential!==primary.value&&el.dataset.credential!==backup.value;});root.querySelector('[data-backup-model]').hidden=backup.value==='none';root.querySelector('[data-llm-test="fallback"]').disabled=backup.value==='none';}
      root.addEventListener('input',()=>{dirty=true;});root.addEventListener('change',()=>{dirty=true;update();});update();
      async function action(button,save){
        if(!save&&dirty){status.textContent='Guarda los cambios antes de probar el modelo.';return;}
        const buttons=root.querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
        status.textContent=save?'Guardando…':'Consultando al modelo: ¿Cuánto es 1 + 1?';
        try{
          let response;
          if(save){
            const fields=root.querySelectorAll('input[name],select[name]');
            for(const el of fields){if(!el.reportValidity())throw new Error('Completa los campos requeridos.');}
            const form=new FormData();fields.forEach(el=>{if(el.type!=='checkbox'||el.checked)form.append(el.name,el.value);});
            response=await fetch('/admin/config',{method:'POST',headers:{Accept:'application/json'},body:form});
          }else{response=await fetch('/admin/config/llm-test?target='+button.dataset.llmTest,{headers:{Accept:'application/json'}});}
          const result=await response.json();if(!response.ok||!result.ok)throw new Error(result.error||'No se pudo completar la operación.');
          if(save){dirty=false;root.querySelectorAll('[data-credential] input[type="password"],[data-credential] input[type="text"]').forEach(el=>{if(el.value)el.placeholder='Clave guardada; vacío para conservar';el.value='';el.type='password';});root.querySelectorAll('[data-show-new-key]').forEach(el=>el.checked=false);status.textContent='Configuración guardada. El bot usará '+primary.value+'/'+root.querySelector('[name="llm_model"]').value+'.';}
          else{status.textContent='El modelo '+result.provider+'/'+result.model+' ha respondido correctamente con la respuesta: '+result.response;}
        }catch(error){status.textContent=error.message||'No se pudo completar la operación.';}
        finally{buttons.forEach(b=>b.disabled=false);update();}
      }
      root.querySelector('[data-llm-save]').addEventListener('click',event=>action(event.currentTarget,true));
      root.querySelectorAll('[data-llm-test]').forEach(button=>button.addEventListener('click',()=>action(button,false)));
    })();</script>
  </section>`;
}
