// Pro dashboard "Config" tab — a VISUAL CONTROL PANEL for a non-technical owner
// (e.g. a barbershop owner). No raw numbers, no "pick 1-10": every technical
// setting is a group of 2-3 selectable cards (radio + inline SVG icon + short
// label + one-line plain-Spanish description). Text settings are plain inputs /
// textareas with clear labels (no jargon). The form POSTs to /admin/config.
import type { Env } from "../../env";
import { SETTING_KEYS } from "../../db/settings";
import { renderBusinessContext } from "../../businessContext";
import { renderLlmSection } from "./llm-config";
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

/** Render a labeled multi-line textarea. */
function renderTextArea(opts: {
  name: string;
  label: string;
  help: string;
  value: string;
  placeholder?: string;
  rows?: number;
}): string {
  return `
    <div style="display:flex;flex-direction:column;gap:5px">
      <label for="${esc(opts.name)}" class="font-display font-semibold text-[12.5px] text-cream">${esc(opts.label)}</label>
      <p class="text-dim text-[11px] m-0">${esc(opts.help)}</p>
      <textarea id="${esc(opts.name)}" name="${esc(opts.name)}" rows="${opts.rows ?? 4}"
                placeholder="${esc(opts.placeholder ?? "")}"
                style="${INPUT_STYLE};resize:vertical">${esc(opts.value)}</textarea>
    </div>`;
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

  // Este campo escribe la MISMA llave que "Prompt del agente" de Mi Agente →
  // Flujo, donde el textarea viene precargado con el prompt efectivo. Aquí llega
  // vacío, así que hay que decir de frente que lo que se escriba sustituye al
  // prompt completo — no se suma a él.
  const hasPromptOverride = (settings[SETTING_KEYS.systemPromptOverride] ?? "").trim() !== "";

  const savedBanner = saved
    ? `<div style="display:inline-flex;align-items:center;gap:8px;border:1px solid #86efac;background:#eaf7ee;color:#166534;border-radius:10px;padding:10px 16px;font-size:13px;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,0.02)">
         <i data-lucide="check" width="16" height="16" style="color:#16a34a"></i> Configuración guardada correctamente
       </div>`
    : "";

  const body = `
    <form method="POST" action="/admin/config" style="display:flex;flex-direction:column;gap:24px">
      ${savedBanner}

      <div style="display:flex;flex-direction:column;gap:3px">
        <h2 style="font-family:'Inter',sans-serif;font-weight:700;font-size:18px;color:#0f172a;letter-spacing:-.02em;margin:0">
          Panel de configuración · ${esc(env.BUSINESS_NAME)}
        </h2>
        <p style="font-size:13px;color:#64748b;margin:0;font-weight:500">
          Ajuste cómo se comporta su bot. Los cambios se guardan al presionar el botón de abajo.
        </p>
      </div>

      <!-- Card-based controls (tono, velocidad, estilo, cerebro, estado) -->
      ${renderIdentitySection(env, settings)}
      <section class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:18px">
        <div style="max-width:620px"><h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Avisos al equipo</h3><p class="text-slate-500 text-[12px]" style="margin:6px 0 0">Elige quién recibe los avisos de interesados, por correo o Telegram, y cómo continúa el bot.</p></div>
        <a href="/admin/notifications" class="ghostbtn" style="display:inline-flex;align-items:center;gap:8px;border:1px solid var(--linelit);background:var(--panel);color:var(--muted);padding:10px 16px;font-size:12.5px;font-weight:600;text-decoration:none"><i data-lucide="bell" width="16" height="16"></i> Configurar avisos</a>
      </section>
      <div class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:20px;box-shadow:0 1px 3px rgba(0,0,0,0.02)">
        <div style="display:flex;flex-direction:column;gap:3px;border-bottom:1px solid #f1f5f9;padding-bottom:14px">
          <h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Comportamiento del Asistente</h3>
          <p class="text-slate-500 text-[12px] m-0">Define la personalidad, ritmo y respuesta de tu bot en todos los canales.</p>
        </div>
        ${cardGroups}
      </div>

      <!-- Modelo de IA (BYO provider/key/model) -->
      ${renderLlmSection(settings, llmTest, env)}

      <!-- Free-text settings -->
      <div class="bg-panel border border-line" style="border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:20px;box-shadow:0 1px 3px rgba(0,0,0,0.02)">
        <div style="display:flex;flex-direction:column;gap:3px;border-bottom:1px solid #f1f5f9;padding-bottom:14px">
          <h3 class="font-display font-bold text-[14.5px] text-slate-900 m-0">Ajustes generales e información</h3>
          <p class="text-slate-500 text-[12px] m-0">Datos del negocio, personalidad y palabras clave de escalado humano.</p>
        </div>

        ${renderTextArea({
          name: SETTING_KEYS.businessContext,
          label: "Información del negocio",
          help: "Horarios, servicios, precios, ubicación. El bot responde con esto. Editable en vivo — se aplica al guardar, sin re-desplegar.",
          value: settings[SETTING_KEYS.businessContext] || renderBusinessContext(),
          placeholder: "Ej. Abrimos lunes a sábado de 9 a 7. Corte $150, barba $100. Estamos en Av. Reforma 123.",
          rows: 6,
        })}

        ${renderTextArea({
          name: SETTING_KEYS.systemPromptOverride,
          label: "Prompt del agente (avanzado)",
          help: hasPromptOverride
            ? "Modo manual: este texto sustituye el prompt base automático. El contexto del turno se sigue agregando. Para revisar la base o volver al automático: Mi Agente → Flujo → Agente."
            : "Este campo sustituye el prompt base automático: identidad, información del negocio y reglas de esa base. No agrega instrucciones. La recuperación de conocimiento y el historial del turno siguen funcionando. Déjelo vacío para conservar el automático. Para instrucciones adicionales vaya a Mi Agente → Flujo → Agente → Instrucciones.",
          value: settings[SETTING_KEYS.systemPromptOverride] ?? "",
          placeholder:
            "Vacío = base automática. El conocimiento, la memoria y el historial se agregan al preparar cada respuesta.",
          rows: 4,
        })}

        ${renderTextField({
          name: SETTING_KEYS.escalationKeywords,
          label: "Palabras que piden un humano",
          help: "Orientan al modelo para detectar solicitudes de atención humana; no disparan un aviso automático por coincidencia de palabras. Sepárelas con comas.",
          value: settings[SETTING_KEYS.escalationKeywords] ?? "",
          placeholder: "queja, reembolso, hablar con alguien",
        })}
      </div>

      <div>
        <button type="submit" class="bigbtn font-display font-bold text-[13px] cursor-pointer"
                style="background:var(--accent);border:1px solid var(--accent);border-radius:8px;color:#ffffff;box-shadow:0 1px 2px rgba(0,0,0,0.04);padding:12px 24px;display:inline-flex;align-items:center;gap:8px">
          <i data-lucide="check" width="16" height="16"></i> Guardar cambios
        </button>
      </div>
    </form>`;

  return layout({ title: "Config", activeTab: "config", body, env });
}
