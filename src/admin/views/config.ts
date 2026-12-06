// Pro dashboard "Config" tab — a VISUAL CONTROL PANEL for a non-technical owner
// (e.g. a barbershop owner). No raw numbers, no "pick 1-10": every technical
// setting is a group of 2-3 selectable cards (radio + inline SVG icon + short
// label + one-line plain-Spanish description). Text settings are plain inputs /
// textareas with clear labels (no jargon). The form POSTs to /admin/config.
import type { Env } from "../../env";
import { SETTING_KEYS } from "../../db/settings";
import { renderIdentitySection } from "./identity-config";
import {
  CONTROL_LIST,
  valueToLevel,
  type ControlDef,
} from "../control-levels";
import { layout } from "./layout";

/** Escape untrusted text before interpolating it into an HTML attribute/body. */
function esc(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!),
  );
}

// Brand accent = orange. The selected card lights up accent; the hidden radio
// drives the highlight via Tailwind's `peer` utilities.
const CARD_BASE =
  "cfgcard flex flex-col justify-between h-full border border-line bg-panel p-3.5 rounded-xl cursor-pointer transition-all duration-150 " +
  "hover:border-slate-300 hover:shadow-sm " +
  "peer-checked:border-accent peer-checked:bg-orange-50/20 peer-checked:ring-1 peer-checked:ring-accent " +
  "peer-checked:[&_.card-icon]:bg-orange-100/70 peer-checked:[&_.card-icon]:text-accent " +
  "peer-checked:[&_.card-label]:text-accent " +
  "peer-checked:[&_.card-dot]:border-accent " +
  "peer-checked:[&_.card-dot-inner]:bg-accent";

/** Render one card group (radio cards) for a level-based control. */
function renderCardGroup(control: ControlDef, settings: Record<string, string>, isLast = false): string {
  const currentLevel = valueToLevel(control.key, settings[control.key]);
  const isBinary = control.options.length === 2;
  const gridClass = isBinary
    ? "grid grid-cols-1 sm:grid-cols-2 max-w-xl gap-3"
    : "grid grid-cols-1 sm:grid-cols-3 gap-3";

  const cards = control.options
    .map((opt) => {
      const id = `${control.key}__${opt.value}`;
      const checked = opt.label === currentLevel ? "checked" : "";
      return `
        <div class="relative h-full">
          <input type="radio" id="${esc(id)}" name="${esc(control.key)}" value="${esc(opt.value)}"
                 class="peer sr-only absolute" ${checked}>
          <label for="${esc(id)}" class="${CARD_BASE}">
            <div>
              <div class="flex items-center justify-between w-full gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="card-icon w-7 h-7 rounded-lg flex items-center justify-center flex-none bg-slate-100 text-slate-500 transition-colors [&>svg]:w-4 [&>svg]:h-4">
                    ${opt.svg}
                  </span>
                  <span class="card-label font-display font-semibold text-[13px] text-slate-800 truncate">${esc(opt.label)}</span>
                </div>
                <span class="card-dot w-4 h-4 rounded-full border border-slate-300 flex items-center justify-center flex-none transition-colors">
                  <span class="card-dot-inner w-2 h-2 rounded-full bg-transparent transition-colors"></span>
                </span>
              </div>
              <p class="text-[11.5px] text-slate-500 leading-snug font-normal m-0 mt-2.5">${esc(opt.desc)}</p>
            </div>
          </label>
        </div>`;
    })
    .join("");

  return `
    <fieldset style="display:flex;flex-direction:column;gap:10px;${isLast ? "" : "padding-bottom:20px;border-bottom:1px solid #f1f5f9"}">
      <div style="display:flex;flex-direction:column;gap:2px">
        <legend class="font-display font-bold text-[13.5px] text-slate-900 m-0">${esc(control.title)}</legend>
        <span class="text-[12px] text-slate-500 font-medium">${esc(control.help)}</span>
      </div>
      <div class="${gridClass}">${cards}</div>
    </fieldset>`;
}

const INPUT_STYLE =
  "background:var(--panel2);border:1px solid var(--line);border-radius:8px;color:var(--cream);padding:9px 12px;font-size:12.5px;outline:none;width:100%;transition:border-color .15s ease,box-shadow .15s ease";

/** Render a labeled single-line text field. */
function renderTextField(opts: {
  name: string;
  label: string;
  help: string;
  value: string;
  placeholder?: string;
}): string {
  return `
    <div style="display:flex;flex-direction:column;gap:5px">
      <label for="${esc(opts.name)}" class="font-display font-semibold text-[12.5px] text-cream">${esc(opts.label)}</label>
      <p class="text-dim text-[11px] m-0">${esc(opts.help)}</p>
      <input type="text" id="${esc(opts.name)}" name="${esc(opts.name)}"
             value="${esc(opts.value)}" placeholder="${esc(opts.placeholder ?? "")}"
             style="${INPUT_STYLE}">
    </div>`;
}


/** Independent HTMX forms reuse the existing inline save/status pattern. */
function sectionForm(id: string, content: string): string {
  const close = content.lastIndexOf('</');
  const footer = `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><button type="submit" class="bigbtn" style="background:var(--accent);color:#fff;border-radius:8px;padding:10px 16px">Guardar</button><span id="save-${id}" role="status" aria-live="polite" style="font-size:12px"></span></div>`;
  return `<form method="post" action="/admin/config" hx-post="/admin/config" hx-target="#save-${id}" hx-disabled-elt="find button[type=submit]" hx-on::before-request="this.querySelector('[role=status]').textContent='Guardando…'" hx-on::response-error="var s=this.querySelector('[role=status]');s.style.color='#b91c1c';s.textContent=event.detail.xhr.responseText" hx-on::send-error="var s=this.querySelector('[role=status]');s.style.color='#b91c1c';s.textContent='No se pudo conectar. Inténtalo de nuevo.'"><input type="hidden" name="config_section" value="${id}">${content.slice(0,close)}${footer}${content.slice(close)}</form>`;
}

/**
 * Render the Config tab. Receives the current settings overlay (Record from
 * SettingsRepo.all()). `saved` shows the "Guardado ✓" confirmation banner after
 * a redirect from POST /admin/config?saved=1.
 */
export function renderConfig(
  env: Env,
  settings: Record<string, string>,
  saved = false,
  llmTest?: string,
): string {
  const cardGroups = CONTROL_LIST.filter(c => c.key !== SETTING_KEYS.modelOverride).map((c, idx) =>
    renderCardGroup(c, settings, idx === CONTROL_LIST.length - 1),
  ).join("");

  const savedBanner = saved
    ? `<div style="display:inline-flex;align-items:center;gap:8px;border:1px solid #86efac;background:#eaf7ee;color:#166534;border-radius:10px;padding:10px 16px;font-size:13px;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,0.02)">
         <i data-lucide="check" width="16" height="16" style="color:#16a34a"></i> Configuración guardada correctamente
       </div>`
    : "";

  let body = `
    <div style="display:flex;flex-direction:column;gap:24px">
      ${savedBanner}

      <div style="display:flex;flex-direction:column;gap:3px">
        <h2 style="font-family:'Inter',sans-serif;font-weight:700;font-size:18px;color:#0f172a;letter-spacing:-.02em;margin:0">
          Panel de configuración · ${esc(env.BUSINESS_NAME)}
        </h2>
        <p style="font-size:13px;color:#64748b;margin:0;font-weight:500">
          Cada sección se guarda por separado, sin recargar la página.
        </p>
      </div>

      <!-- Card-based controls (tono, velocidad, estilo, cerebro, estado) -->
      ${renderIdentitySection(env, settings)}
      <section id="payments" class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:16px">
        <h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Pagos</h3>
        <p class="text-dim text-[12px]">Datos oficiales comunes a todos los servicios. El asistente los entrega después de la aceptación de la propuesta. Los precios y adelantos se editan en Servicios y tarifas.</p>
        <label for="commercial_payment_instructions" class="font-display font-semibold text-[12.5px] text-cream">Instrucciones oficiales de pago</label>
        <textarea id="commercial_payment_instructions" name="commercial_payment_instructions" rows="6" maxlength="12000" style="${INPUT_STYLE};resize:vertical">${esc(settings.commercial_payment_instructions??'')}</textarea>
        ${renderTextField({name:'commercial_payment_recipient',label:'Nombre del destinatario esperado',help:'Titular que el equipo debe revisar en los comprobantes. La validación del pago es manual.',value:settings.commercial_payment_recipient??''})}
      </section>
      <section id="emergency-response" class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:16px">
        <h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Atención ante emergencias</h3>
        <label for="senses_safety_message" class="font-display font-semibold text-[12.5px] text-cream">Información adicional ante emergencias (opcional)</label>
        <textarea id="senses_safety_message" name="senses_safety_message" rows="4" maxlength="12000" style="${INPUT_STYLE};resize:vertical">${esc(settings.senses_safety_message??'')}</textarea>
        <p class="text-dim text-[12px]">El asistente ya tiene una respuesta definida para emergencias. Si lo necesitas, puedes añadir contactos de emergencia u otros recursos de ayuda confirmados por SENSES. Esta información se incluirá como complemento. Puedes dejar este campo vacío.</p>
      </section>
      <section class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;flex-direction:column;align-items:flex-start;gap:18px">
        <div style="max-width:620px"><h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Avisos al equipo</h3><p class="text-slate-500 text-[12px]" style="margin:6px 0 0">Elige quién recibe los avisos de interesados, por correo o Telegram, y cómo continúa el bot.</p></div>
        <a href="/admin/notifications" hx-get="/admin/notifications" hx-target="#modal-root" class="ghostbtn" style="display:inline-flex;align-items:center;gap:8px;border:1px solid var(--linelit);background:var(--panel);color:var(--muted);padding:10px 16px;font-size:12.5px;font-weight:600;text-decoration:none"><i data-lucide="bell" width="16" height="16"></i> Configurar avisos</a>
      </section>
      <section id="assistant-behavior" class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:20px;box-shadow:0 1px 3px rgba(0,0,0,0.02)">
        <div style="display:flex;flex-direction:column;gap:3px;border-bottom:1px solid #f1f5f9;padding-bottom:14px">
          <h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Comportamiento del Asistente</h3>
          <p class="text-slate-500 text-[12px] m-0">Define la personalidad, ritmo y respuesta de tu bot en todos los canales.</p>
        </div>
        ${cardGroups}
      </section>

      <!-- Free-text settings -->
      <section id="attention-preferences" class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:16px">
        <h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Preferencias de atención</h3>
        <style>.preference-help{position:relative;display:inline-flex}.preference-help [role=tooltip]{display:none;position:absolute;z-index:10;top:100%;right:0;width:min(320px,75vw);padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--cream);font-size:12px;font-weight:400;box-shadow:0 4px 16px #0002}.preference-help:hover [role=tooltip],.preference-help:focus-within [role=tooltip]{display:block}</style>
        <div style="display:flex;align-items:center;gap:8px"><label for="custom_instructions" class="font-display font-semibold text-[12.5px] text-cream">Indicaciones del negocio para el asistente</label><span class="preference-help"><button type="button" class="ghostbtn" aria-label="Ayuda sobre las indicaciones del negocio" aria-describedby="attention-help" style="padding:4px;color:var(--muted)"><i data-lucide="info" width="16" height="16"></i></button><span id="attention-help" role="tooltip">Puedes modificar o añadir indicaciones sobre cómo deseas que el asistente atienda a tus clientes. Son preferencias adicionales: no sustituyen las reglas de seguridad, los precios ni el proceso de pagos y citas del sistema.</span></span></div>
        <textarea id="custom_instructions" name="custom_instructions" rows="5" maxlength="12000" aria-describedby="attention-help" placeholder="Ejemplo: Mantener un trato cordial y formal. Explicar las opciones sin presionar al cliente." style="${INPUT_STYLE};resize:vertical">${esc(settings[SETTING_KEYS.customInstructions]??'')}</textarea>
        <p class="text-dim text-[12px]">Opcional. Puedes actualizar estas indicaciones o agregar otras cuando lo necesites.</p>
        ${settings[SETTING_KEYS.systemPromptOverride]?.trim()?'<p style="color:#b45309">Estas indicaciones no se aplican con la configuración técnica actual. Solicita su revisión al administrador.</p>':''}
      </section>
      <section id="general-settings" class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:20px;box-shadow:0 1px 3px rgba(0,0,0,0.02)">
        <div style="display:flex;flex-direction:column;gap:3px;border-bottom:1px solid #f1f5f9;padding-bottom:14px">
          <h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Ajustes generales</h3>
        </div>


        ${renderTextField({
          name: SETTING_KEYS.escalationKeywords,
          label: "Palabras que piden un humano",
          help: "Orientan al modelo para detectar solicitudes de atención humana; no disparan un aviso automático por coincidencia de palabras. Sepárelas con comas.",
          value: settings[SETTING_KEYS.escalationKeywords] ?? "",
          placeholder: "queja, reembolso, hablar con alguien",
        })}
      </section>

    </div>`;

  const sections:Record<string,string>={'identity-settings':'identity',payments:'payments','emergency-response':'safety','assistant-behavior':'behavior','attention-preferences':'preferences','general-settings':'general'};
  body=body.replace(/<section[\s\S]*?<\/section>/g,content=>{
    const elementId=content.match(/^<section\b[^>]*\bid="([^"]+)"/)?.[1]??'';
    return sections[elementId]?sectionForm(sections[elementId],content):content;
  });
  return layout({ title: "Config", activeTab: "config", body, env });
}
