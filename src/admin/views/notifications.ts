import type { Env } from "../../env";
import type { NoticeConfig } from "../../notifications/settings";
import { NOTICE_KEYS as K } from "../../notifications/settings";
import { layout } from "./layout";
import { fmtDateTime } from "../format";
import { businessTimeZone } from "../../time/resolveDate";
export interface NoticeRow { event_id:string; kind:string; channel:string; status:string; error:string|null; updated_at:number; conversation_id:string|null }
const esc = (s:string) => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
export function renderNotifications(env:Env,cfg:NoticeConfig,rows:NoticeRow[],message="") {
  const input = "background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:10px;width:100%;color:var(--cream)";
  const states:Record<string,string> = { pending:"Pendiente",sending:"En proceso; si persiste, verificar proveedor",sent:"Aceptado por el proveedor (sin lectura confirmada)",failed:"Rechazado por el proveedor",unknown:"Resultado desconocido: verificar antes de repetir",not_configured:"Sin canal configurado",skipped:"Omitido por alcance configurado" };
  const list = rows.map(row=>`<div class="bg-panel border border-line" style="padding:14px;border-radius:10px"><b>${esc(row.kind)} · ${esc(row.channel)}</b><p>${esc(states[row.status] || row.status)}</p><p class="text-dim">${esc(row.error || "")} · ${esc(fmtDateTime(row.updated_at,{timeZone:businessTimeZone(env)}))}</p>${row.conversation_id ? `<a href="/admin/conversations?c=${encodeURIComponent(row.conversation_id)}">Ver conversación</a>`:""}${["failed","not_configured","skipped"].includes(row.status) && ["commercial","support"].includes(row.kind) ? `<form method="post" action="/admin/notifications/retry/${encodeURIComponent(row.event_id)}"><button class="ghostbtn">Reintentar avisos pendientes de esta solicitud</button></form>`:""}</div>`).join("");
  return layout({title:"Avisos al equipo",activeTab:"config",env,body:`<div id="notice-settings" style="display:grid;gap:20px;max-width:950px">
    <style>
    #notice-settings{font-size:12.5px;line-height:1.6}#notice-settings h2{font-size:18px;font-weight:700;letter-spacing:-.02em;margin:0}#notice-settings h3{font-size:14.5px;font-weight:700;margin:0 0 6px}#notice-settings p{margin:0;color:var(--dim)}
    #notice-settings label{display:grid;gap:6px;font-weight:600}#notice-settings label:has(input[type=checkbox]){display:flex;align-items:center;gap:9px}#notice-settings input[type=checkbox]{accent-color:var(--accent);width:16px;height:16px}
    #notice-settings input,#notice-settings select{font-size:12.5px;font-weight:500;min-width:0}#notice-settings fieldset{margin:0;border:0;border-bottom:1px solid var(--line);padding:0 0 22px;display:grid;gap:14px;min-width:0}#notice-settings legend{font-size:14.5px;font-weight:700;padding:0 0 14px}
    #notice-settings .ghostbtn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 16px;border:1px solid var(--linelit);background:var(--panel);color:var(--muted);font-size:12.5px;font-weight:600;cursor:pointer;text-decoration:none;width:fit-content}
    #notice-settings .notice-save{background:var(--accent);border-color:var(--accent);color:white;font-weight:700;padding:11px 18px}#notice-settings .notice-save:hover{background:var(--accent);color:white;filter:brightness(.95)}#notice-settings code{overflow-wrap:anywhere}#notice-settings [role=status]{padding:12px 16px;border:1px solid var(--line);border-radius:10px;background:var(--accent-soft);color:var(--cream)}
    </style>
    <a href="/admin/config" style="color:var(--dim);font-size:12px;text-decoration:none">← Configuración</a>
    <div><h2>Avisos al equipo</h2><p>Configura los destinatarios y la atención de interesados.</p></div>${message ? `<p role="status">${esc(message)}</p>`:""}
    <p>Un interesado confirmado genera lead y ticket. Los avisos se envían por los canales habilitados. Aceptado no significa entregado o leído.</p>
    <form method="post" action="/admin/notifications/settings" class="bg-panel border border-line" style="padding:22px;border-radius:12px;display:grid;gap:14px">
    <fieldset><legend>Cuándo avisar y cómo continuar</legend>
    <label>Alcance<select name="${K.scope}" style="${input}"><option value="commercial" ${cfg.scope==="commercial"?"selected":""}>Solo interesados comerciales confirmados</option><option value="all" ${cfg.scope==="all"?"selected":""}>También solicitudes de atención humana</option></select></label>
    <label>Tras un aviso comercial aceptado<select name="${K.pause}" style="${input}"><option value="0" ${!cfg.pauseMinutes?"selected":""}>Seguir respondiendo hasta que intervenga el asesor</option><option value="60" ${cfg.pauseMinutes?"selected":""}>Pausar la conversación una hora</option></select></label>
    </fieldset><fieldset><legend>Correo mediante Resend</legend><label><input type="checkbox" name="${K.email}" value="1" ${cfg.email?"checked":""}> Habilitar avisos por correo</label>
    <label>Correo del dueño o asesor<input type="email" name="${K.to}" value="${esc(cfg.to)}" style="${input}" placeholder="asesor@tudominio.com"></label>
    <label>Correo remitente<input type="email" name="${K.from}" value="${esc(cfg.from)}" style="${input}" placeholder="avisos@tudominio.com"></label>
    <p class="text-dim">Clave de Resend: ${env.RESEND_API_KEY?"configurada como secreto (no se muestra)":"pendiente"}. Para guardarla: <code>pnpm exec wrangler secret put RESEND_API_KEY</code>.</p>
    <p class="text-dim">Verifica el dominio del remitente en Resend para producción. onboarding@resend.dev solo sirve para pruebas al correo de tu cuenta de Resend. No se necesita un buzón en Cloudflare. <a href="https://resend.com/domains" target="_blank" rel="noopener">Configurar dominio en Resend</a>.</p>
    </fieldset><fieldset><legend>Telegram</legend><label><input type="checkbox" name="${K.telegram}" value="1" ${cfg.telegram?"checked":""}> Habilitar avisos por Telegram</label>
    <label>Chat ID del dueño o asesor<input name="${K.chat}" value="${esc(cfg.chat)}" style="${input}"></label>
    <p class="text-dim">Token: ${env.TELEGRAM_BOT_TOKEN?"configurado como secreto":"pendiente"}. Crea un bot con BotFather, inicia el chat y guarda <code>TELEGRAM_BOT_TOKEN</code> mediante Wrangler. Aquí se guarda el chat ID, no el token. Los avisos incluyen un enlace para atender desde el panel, no un puente para responder al cliente desde Telegram.</p>
    </fieldset><button type="submit" class="ghostbtn notice-save"><i data-lucide="check" width="16" height="16"></i> Guardar configuración de avisos</button></form>
    <p>Los canales se habilitan por separado. Sin un aviso aceptado no se aplica la pausa automática. Los tickets de otros motivos siguen en el panel aunque el alcance sea solo comercial. Las alertas operativas usan los canales habilitados independientemente de ese alcance. WhatsApp por Twilio, si ya estaba configurado con plantilla, mantiene compatibilidad.</p>
    <form method="post" action="/admin/notifications/test" class="bg-panel border border-line" style="padding:22px;border-radius:14px;display:grid;gap:14px"><div><h3>Probar los avisos</h3><p>Esta acción sí envía un mensaje de prueba a los destinos configurados; como máximo una prueba por minuto.</p></div><button type="submit" class="ghostbtn"><i data-lucide="send" width="16" height="16"></i> Enviar prueba a los destinos configurados</button></form>
    <h3>Últimos avisos</h3>${list || '<p class="text-dim">No hay intentos registrados.</p>'}</div>`});
}
