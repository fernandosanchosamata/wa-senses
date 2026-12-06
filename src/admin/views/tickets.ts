import type { Env } from "../../env";
import { Db } from "../../db/client";
import { TicketsRepo, type Ticket } from "../../db/tickets";
import { InsightsRepo } from "../../db/insights";
import { layout } from "./layout";
import { fmtDateTime } from "../format";
import { businessTimeZone } from "../../time/resolveDate";
import { validPhone } from "../../commerce/registration";
const esc = (s:string) => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");

const STATUS_PILL: Record<string, string> = {
  open: "var(--bad)",
  in_progress: "var(--info)",
};

export async function renderTickets(env: Env): Promise<string> {
  const repo = new TicketsRepo(new Db(env.DB));
  const open = await repo.listOpen();

  const list = open
    .map((t) => {
      const date = fmtDateTime(t.created_at, { timeZone: businessTimeZone(env) });
      const pillColor = STATUS_PILL[t.status] ?? "var(--muted)";
      return `<div class="tkcard bg-panel border border-line" style="padding:16px 18px;margin-bottom:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <span style="font-size:9px;letter-spacing:.05em;text-transform:uppercase;color:${pillColor};border:1px solid ${pillColor};padding:1px 6px;flex:none">${t.status.toUpperCase()}</span>
            <span class="font-display font-semibold text-[13px] text-cream truncate">${esc(t.category === "commercial" ? "Interés comercial" : t.category === "continuation" ? "Continuador · call center" : t.category)}</span>
          </div>
          <span class="text-dim text-[11px]" style="flex:none">${date}</span>
        </div>
        <p class="text-muted text-[12.5px] leading-relaxed" style="margin:0 0 12px">${esc(t.summary)}</p>
        <button type="button" class="bigbtn" style="display:inline-flex;align-items:center;gap:8px;background:var(--accent);border:1px solid var(--accent);color:#fff;padding:10px 16px;font-size:12.5px;cursor:pointer" hx-get="/admin/tickets/${encodeURIComponent(t.id)}/dialog" hx-target="#modal-root"><i data-lucide="clipboard-check" width="16" height="16"></i> Atender y resolver</button>
      </div>`;
    })
    .join("");

  const body =
    open.length === 0
      ? `<div class="bg-panel border border-line" style="padding:40px 18px;text-align:center">
           <p class="text-dim text-[12.5px]">No hay tickets abiertos.</p>
         </div>`
      : `<p class="text-muted" style="margin-bottom:16px">Casos excepcionales que requieren atención humana. Los pagos y las citas se gestionan en el pipeline.</p>${list}`;

  return layout({ title: "Tickets", activeTab: "tickets", body, env });
}

export async function renderTicketContext(env:Env,ticket:Ticket,message=''):Promise<string> {
  const db=new Db(env.DB);
  const insight=ticket.conversation_id?await new InsightsRepo(db).getByConversation(ticket.conversation_id):null;
  const conv=ticket.conversation_id?await db.first<{last_message_at:number}>('SELECT last_message_at FROM conversations WHERE id=?',[ticket.conversation_id]):null;
  const url=`/admin/tickets/${encodeURIComponent(ticket.id)}/summary`;
  return `<h3 style="font-weight:600;margin-bottom:8px">Situación excepcional</h3><p style="white-space:pre-wrap">${esc(ticket.summary)}</p>
    ${message?`<p role="status" style="margin:12px 0">${esc(message)}</p>`:''}
    ${insight?.summary?`<h3 style="font-weight:600;margin-top:18px">Contexto de la conversación</h3><p class="text-dim" style="font-size:12px">Análisis del ${esc(fmtDateTime(insight.analyzed_at,{timeZone:businessTimeZone(env)}))}${conv&&conv.last_message_at>insight.analyzed_at?' · Hay mensajes posteriores pendientes de analizar.':''}</p><p style="white-space:pre-wrap">${esc(insight.summary)}</p>`:
      `<p class="text-muted" style="margin:12px 0">No existe un análisis de esta conversación.</p>${ticket.conversation_id?`<button class="chip" type="button" hx-post="${url}" hx-target="#ticket-context" hx-disabled-elt="this" hx-indicator="#ticket-analyzing">Generar resumen</button><span id="ticket-analyzing" class="htmx-indicator" role="status"> Generando resumen…</span>`:''}`}`;
}

export async function renderTicketDialog(env:Env,ticket:Ticket):Promise<string> {
  const db=new Db(env.DB);
  const conv=ticket.conversation_id?await db.first<{channel:string;channel_user_id:string;metadata:string|null}>('SELECT channel,channel_user_id,metadata FROM conversations WHERE id=?',[ticket.conversation_id]):null;
  const lead=ticket.conversation_id?await db.first<{contact:string|null}>('SELECT contact FROM leads WHERE conversation_id=? AND contact IS NOT NULL ORDER BY updated_at DESC LIMIT 1',[ticket.conversation_id]):null;
  let phone:string|undefined;
  try{phone=validPhone(JSON.parse(conv?.metadata??'{}').senderPhone);}catch{/* No phone available in metadata. */}
  phone=phone??validPhone(lead?.contact)??(['whatsapp','meta','twilio'].includes(conv?.channel??'')?validPhone(conv?.channel_user_id):undefined);
  const digits=phone?.replace(/\D/g,'');
  const actionStyle='display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 14px;border:1px solid var(--linelit);font-size:12.5px;font-weight:600;text-decoration:none';
  const convLink=ticket.conversation_id?`<a class="bigbtn" style="${actionStyle};background:var(--accent);border-color:var(--accent);color:#fff" href="/admin/conversations?c=${encodeURIComponent(ticket.conversation_id)}" target="_blank" rel="noopener"><i data-lucide="messages-square" width="16" height="16"></i> Atender en el CRM</a>`:'';
  const contactActions=digits?`<a class="ghostbtn" style="${actionStyle}" href="https://wa.me/${digits}" target="_blank" rel="noopener"><i data-lucide="message-circle" width="16" height="16"></i> Abrir WhatsApp</a><a class="ghostbtn" style="${actionStyle}" href="tel:+${digits}"><i data-lucide="phone" width="16" height="16"></i> Llamar al cliente</a>`:'';
  return `<div class="modal-backdrop" onclick="if(event.target===this)this.remove()"><div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="ticket-title" tabindex="-1" style="padding:24px;width:100%;max-width:640px;max-height:85vh;overflow:auto;color:var(--cream)">
    <div style="display:flex;justify-content:space-between;gap:16px"><h2 id="ticket-title" style="font-size:20px;font-weight:700">Atender y resolver ticket</h2><button class="ghostbtn" style="${actionStyle}" type="button" aria-label="Cerrar" onclick="document.getElementById('modal-root').innerHTML=''">Cerrar</button></div>
    <p style="margin:16px 0">Revisa el caso y elige cómo contactar al cliente: por el CRM, WhatsApp Business o una llamada. Cuando hayas atendido su solicitud, registra tu nombre y marca el ticket como resuelto.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">${convLink}${contactActions}</div>
    ${!digits?'<p class="text-dim" style="font-size:12px;margin-top:8px">No hay un teléfono disponible para abrir WhatsApp o iniciar una llamada. Puedes atender desde la conversación del CRM.</p>':''}
    <section id="ticket-context" style="margin:20px 0;padding:16px;border:1px solid var(--line);border-radius:8px">${await renderTicketContext(env,ticket)}</section>
    <form method="post" action="/admin/tickets/${encodeURIComponent(ticket.id)}/resolve" style="display:grid;gap:12px"><label>Responsable<input name="resolved_by" maxlength="100" placeholder="Nombre de quien resuelve" required style="display:block;width:100%;padding:9px;background:var(--bg);border:1px solid var(--line);color:var(--cream)"></label><label><input type="checkbox" name="contacted" value="yes" required> Confirmo que contacté al cliente y atendí esta situación.</label><button class="bigbtn" style="${actionStyle};background:var(--ok);border-color:var(--ok);color:#fff;justify-self:start" type="submit"><i data-lucide="check" width="16" height="16"></i> Marcar como resuelto</button></form><p class="text-dim" style="font-size:11px;margin-top:12px">Resolver no envía mensajes ni reanuda el bot si está pausado.</p>
    </div></div><script>(function(){var modal=document.getElementById('ticket-title').closest('[role="dialog"]');var previous=document.activeElement;modal.focus();modal.addEventListener('keydown',function(e){if(e.key!=='Tab')return;var items=Array.from(modal.querySelectorAll('a,button,input')).filter(function(el){return !el.disabled&&el.getClientRects().length});var first=items[0],last=items[items.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===modal)){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}});var observer=new MutationObserver(function(){if(!modal.isConnected){observer.disconnect();if(previous&&previous.isConnected)previous.focus()}});observer.observe(document.getElementById('modal-root'),{childList:true,subtree:true})})();</script>`;
}
