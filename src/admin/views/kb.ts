// Tab "Conocimiento" — la KB editable desde el dashboard (F4).
//
// El dueño escribe documentos (horarios, políticas, FAQ, promos) y quedan
// indexados en Vectorize AL GUARDAR: el bot los usa vía searchKb desde el
// siguiente mensaje. Los fragmentos precargados del repo conviven con estos.
import type { Env } from "../../env";
import { Db } from "../../db/client";
import { KbDocsRepo, FIXTURE_CHUNKS, MAX_DOC_CHARS, chunkContent, type KbDoc } from "../../kb/docs";
import { layout } from "./layout";
import { SettingsRepo, SETTING_KEYS } from "../../db/settings";
import { hoursEditor } from "./hours";
import { renderBusinessContext } from "../../businessContext";

function esc(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!),
  );
}

function ago(ms: number): string {
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

/** Callout banner. `tone` picks the token: ok=verde (éxito), bad=rojo (error), neutral=gris (info). */
function banner(tone: "ok" | "bad" | "neutral", text: string): string {
  const color = tone === "ok" ? "var(--ok)" : tone === "bad" ? "var(--bad)" : "var(--dim)";
  const bg = tone === "ok" ? "rgba(127,183,126,.1)" : tone === "bad" ? "rgba(217,122,106,.1)" : "var(--panel2)";
  return `<div style="border:1px solid ${color};background:${bg};color:${tone === "neutral" ? "var(--muted)" : color};padding:10px 14px;font-size:12.5px;margin-bottom:16px">${text}</div>`;
}

export async function renderKbList(
  env: Env,
  flash?: { saved?: boolean; contextSaved?: boolean; hoursSaved?: boolean; deleted?: boolean; reindexed?: string },
): Promise<string> {
  const docs = await new KbDocsRepo(new Db(env.DB)).list();
  const settings = await new SettingsRepo(new Db(env.DB)).all();
  const businessContext = settings[SETTING_KEYS.businessContext]?.trim() || renderBusinessContext();

  const bannerHtml = flash?.saved
    ? banner("ok", "✓ Guardado e indexado — el bot ya puede usarlo.")
    : flash?.contextSaved
      ? banner("ok", "✓ Perfil del negocio guardado.")
      : flash?.deleted
        ? banner("neutral", "Documento eliminado (también del índice del bot).")
        : flash?.reindexed
          ? banner("ok", `✓ Reindexado: ${esc(flash.reindexed)} fragmentos actualizados.`)
          : "";

  const rows = docs.length
    ? docs
        .map((d) => {
          const chunks = chunkContent(d.content).length;
          return `
      <div class="kbrow" style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:16px 20px;border-top:1px solid var(--line);transition:background .12s ease">
        <div style="min-width:0;flex:1">
          <a href="/admin/kb/${encodeURIComponent(d.id)}/edit" hx-get="/admin/kb/${encodeURIComponent(d.id)}/edit" hx-target="#modal-root" hx-select="unset" hx-swap="innerHTML" class="font-display font-semibold text-[13px] text-cream" style="display:block">${esc(d.title)}</a>
          <div class="text-dim text-[11.5px]" style="margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.content.replace(/\s+/g, " ").slice(0, 90))}</div>
        </div>
        <div class="text-dim text-[10.5px]" style="text-align:right;white-space:nowrap;flex:none">
          <div>${d.content.length.toLocaleString("es-MX")} caracteres · ${chunks} ${chunks === 1 ? "fragmento" : "fragmentos"}</div>
          <div>${ago(d.updated_at)}</div>
        </div>
        <a href="/admin/kb/${encodeURIComponent(d.id)}/edit" hx-get="/admin/kb/${encodeURIComponent(d.id)}/edit" hx-target="#modal-root" hx-select="unset" hx-swap="innerHTML" class="kbedit" style="border:1px solid var(--line);border-radius:8px;color:var(--muted);padding:7px 14px;font-size:12px;white-space:nowrap;transition:all .12s ease;flex:none">Editar</a>
      </div>`;
        })
        .join("")
    : `<div class="text-dim text-[12.5px]" style="padding:32px 20px;text-align:center">
         Aún no tienes documentos. Usa «Nuevo documento» para explicar tus servicios o responder preguntas frecuentes. Los precios se administran en Servicios y tarifas.
       </div>`;

  const body = `
    ${bannerHtml}
    <div style="margin-bottom:24px">
      <div>
        <h2 class="font-display font-semibold text-[15px] text-cream">📚 Conocimiento del bot</h2>
        <p class="text-muted text-[12.5px]" style="margin-top:2px">El resumen esencial y los documentos que tu bot consulta para responder.</p>
      </div>
    </div>

    <form id="business-context" method="POST" action="/admin/kb/context" hx-post="/admin/kb/context" hx-target="#context-save-status" hx-swap="innerHTML" hx-disabled-elt="find button" hx-on::before-request="document.getElementById('context-save-status').textContent='Guardando…'" hx-on::after-request="if(!event.detail.successful){document.getElementById('context-save-status').innerHTML='&lt;span style=&quot;color:#b91c1c&quot;&gt;No se pudo guardar. Revisa la conexión e inténtalo otra vez.&lt;/span&gt;'}" class="bg-panel border border-line" style="border-radius:14px;margin-bottom:24px;padding:24px;display:flex;flex-direction:column;gap:12px;box-shadow:0 1px 3px rgba(0,0,0,.02)">
      <label for="business_context" class="font-display font-semibold text-[14px] text-cream">Perfil del negocio</label>
      <p id="context-help" class="text-muted text-[12.5px]" style="line-height:1.7">Escribe un resumen breve del negocio: a qué se dedica, sus servicios principales, ubicación y modalidad (presencial u online). Configura los turnos en <a href="#hours">Horarios de atención</a>. También puedes incluir a quién atiende y cómo solicitar una cita.</p>
      <p class="text-dim text-[12px]" style="line-height:1.7">Este resumen acompaña cada respuesta del bot con el prompt automático. Mantén aquí la información común y estable; guarda precios y adelantos en Servicios y tarifas, y explicaciones y preguntas frecuentes en los documentos de abajo.</p>
      ${settings[SETTING_KEYS.systemPromptOverride]?.trim() ? banner("neutral", "Tienes un prompt manual activo: este perfil se guarda, pero solo se incorpora automáticamente al volver al prompt automático en Mi Agente.") : ""}
      <textarea id="business_context" name="business_context" rows="6" aria-describedby="context-help" placeholder="Ej. Somos un centro de psicología para adultos y parejas. Atendemos presencialmente en [dirección] y online. Las citas se solicitan por este chat." style="background:var(--bg);border:1px solid var(--line);border-radius:8px;color:var(--cream);padding:12px 14px;font-size:13px;line-height:1.7;resize:vertical;width:100%;box-sizing:border-box">${esc(businessContext)}</textarea>
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding-top:4px">
        <button type="submit" class="bigbtn" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;background:var(--accent);border:1px solid var(--accent);color:#fff;padding:11px 18px;font-size:12.5px;cursor:pointer">
          <i data-lucide="save" width="16" height="16"></i> Guardar perfil del negocio
        </button>
        <span class="text-dim text-[11.5px]">Los cambios se aplican al guardar.</span>
      </div>
      <div id="context-save-status" role="status" aria-live="polite"></div>
    </form>

    ${hoursEditor(settings[SETTING_KEYS.hours],businessContext,esc,flash?.hoursSaved)}
    <section id="kb-documents" hx-get="/admin/kb" hx-trigger="kb-updated from:body" hx-select="#kb-documents" hx-target="this" hx-swap="outerHTML" class="bg-panel border border-line" style="border-radius:14px;margin-bottom:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.02)">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;padding:20px">
        <div style="flex:1;min-width:200px">
          <h3 class="font-display font-semibold text-[14px] text-cream">Documentos del negocio</h3>
          <p class="text-dim text-[12px]" style="margin-top:5px;line-height:1.7">Agrega un documento por tema. El bot consulta la información relevante según la pregunta del cliente.</p>
        </div>
        <a href="/admin/kb/new" hx-get="/admin/kb/new" hx-target="#modal-root" hx-select="unset" hx-swap="innerHTML" class="bigbtn" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;background:var(--accent);border:1px solid var(--accent);color:#fff;padding:11px 18px;font-size:12.5px;white-space:nowrap">
          <i data-lucide="plus" width="16" height="16"></i> Nuevo documento
        </a>
      </div>
      ${rows}
    </section>

    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px" class="text-dim text-[11.5px]">
      <span>Además, tu bot trae <b class="text-cream">${FIXTURE_CHUNKS.length}</b> fragmentos precargados del repo.</span>
      <form method="POST" action="/admin/kb/reindex" style="margin-left:auto">
        <button class="ghostbtn cursor-pointer" style="display:flex;align-items:center;gap:8px;background:var(--panel);border:1px solid var(--line);color:var(--muted);padding:8px 14px;font-size:11.5px;transition:all .12s ease">
          <i data-lucide="refresh-cw" width="13" height="13"></i> Reindexar todo
        </button>
      </form>
    </div>`;

  return layout({ title: "Conocimiento", activeTab: "kb", body, env });
}

export function renderKbEditor(doc: KbDoc | null, env: Env, modal = false, saved = false, error = ''): string {
  const isNew = doc === null;
  const body = `
    ${modal ? '' : `<div style="margin-bottom:16px">
      <a href="/admin/kb" style="font-size:12.5px;display:inline-flex;align-items:center;gap:6px">
        <i data-lucide="arrow-left" width="14" height="14"></i> Volver a Conocimiento
      </a>
    </div>`}
    <form method="POST" action="/admin/kb/save" ${modal ? `hx-post="/admin/kb/save" hx-target="#modal-root" hx-swap="innerHTML" hx-select="unset" hx-disabled-elt="find button" hx-on::response-error="document.getElementById('kb-editor-error').textContent=event.detail.xhr.responseText" hx-on::send-error="document.getElementById('kb-editor-error').textContent='No se pudo conectar. Los cambios siguen aquí; inténtalo de nuevo.'"` : ''} class="bg-panel border border-line" style="padding:22px;display:flex;flex-direction:column;gap:18px;border-radius:14px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><h2 id="kb-editor-title" class="font-display font-semibold text-[15px] text-cream">${isNew ? "＋ Nuevo documento" : "Editar documento"}</h2>${modal ? `<button type="button" class="ghostbtn" onclick="document.getElementById('modal-root').innerHTML=''">Cerrar</button>` : ''}</div>
      ${saved ? banner('ok','✓ Guardado e indexado correctamente.') : ''}
      <div id="kb-editor-error" role="alert" style="color:var(--bad);font-size:12px">${esc(error)}</div>
      ${isNew ? "" : `<input type="hidden" name="id" value="${esc(doc.id)}">`}

      <div style="display:flex;flex-direction:column;gap:6px">
        <label for="title" class="font-display font-semibold text-[12.5px] text-cream">Título</label>
        <p class="text-dim text-[11px]">Un nombre claro del tema (el bot lo ve como contexto).</p>
        <input type="text" id="title" name="title" required maxlength="200"
               value="${esc(doc?.title ?? "")}" placeholder="Ej. Horarios y ubicación"
               style="background:var(--bg);border:1px solid var(--line);color:var(--cream);padding:10px 12px;font-size:12.5px;outline:none">
      </div>

      <div style="display:flex;flex-direction:column;gap:6px">
        <label for="content" class="font-display font-semibold text-[12.5px] text-cream">Contenido</label>
        <p class="text-dim text-[11px]">Organiza el texto con títulos, párrafos y preguntas frecuentes. No necesitas símbolos de formato como # o asteriscos. Máximo ${MAX_DOC_CHARS.toLocaleString("es-MX")} caracteres. Administra precios y adelantos en Servicios y tarifas.</p>
        <textarea id="content" name="content" rows="14" required maxlength="${MAX_DOC_CHARS}"
                  placeholder="Ej. Abrimos de lunes a sábado de 9am a 7pm. Los domingos cerramos. Estamos en Av. Reforma 123, a dos cuadras del metro…"
                  style="background:var(--bg);border:1px solid var(--line);color:var(--cream);padding:10px 12px;font-size:12.5px;outline:none;resize:vertical">${esc(doc?.content ?? "")}</textarea>
      </div>

      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px">
        <button type="submit" class="bigbtn font-display font-bold text-[12.5px] cursor-pointer"
                style="background:var(--accent);border:1px solid var(--accent);color:#1a1206;box-shadow:4px 4px 0 var(--linelit);padding:11px 20px">Guardar e indexar</button>
        ${isNew ? "" : `
        <details style="margin-left:auto">
          <summary class="text-bad text-[12px]" style="cursor:pointer;list-style:none">Eliminar documento…</summary>
          <span style="display:inline-flex;align-items:center;gap:10px;margin-top:8px">
            <span class="text-dim text-[11px]">¿Seguro? El bot dejará de saber esto.</span>
            <button type="submit" formaction="/admin/kb/${encodeURIComponent(doc.id)}/delete" ${modal ? `hx-post="/admin/kb/${encodeURIComponent(doc.id)}/delete" hx-target="#modal-root" hx-select="unset" hx-swap="innerHTML"` : ''} formnovalidate
                    style="background:transparent;border:1px solid var(--bad);color:var(--bad);padding:6px 12px;font-size:11px;cursor:pointer">Sí, eliminar</button>
          </span>
        </details>`}
      </div>
    </form>`;

  if (!modal) return layout({ title: isNew ? "Nuevo documento" : "Editar documento", activeTab: "kb", body, env });
  return `<div class="modal-backdrop" onclick="if(event.target===this)this.remove()"><div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="kb-editor-title" tabindex="-1" style="width:100%;max-width:900px;max-height:90vh;overflow:auto;color:var(--cream)">${body}</div></div><script>(function(){var modal=document.getElementById('kb-editor-title').closest('[role="dialog"]');var previous=document.activeElement;modal.focus();modal.addEventListener('keydown',function(e){if(e.key!=='Tab')return;var items=Array.from(modal.querySelectorAll('a,button,input,textarea,summary')).filter(function(el){return !el.disabled&&el.getClientRects().length});var first=items[0],last=items[items.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===modal)){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}});var observer=new MutationObserver(function(){if(!modal.isConnected){observer.disconnect();if(previous&&previous.isConnected)previous.focus()}});observer.observe(document.getElementById('modal-root'),{childList:true,subtree:true})})();</script>`;
}
