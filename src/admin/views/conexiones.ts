// "Conexiones" tab — el mapa de canales del bot. Cada canal es una tarjeta con
// esquinas redondeadas: verde (#eaf7ee) para conectados y gris (#f1f5f9) para
// no conectados, webhook listo para copiar e instrucciones paso a paso.
import type { Env } from "../../env";
import { layout } from "./layout";

interface ChannelStatus {
  id: string;
  name: string;
  icon: string; // lucide icon name
  iconColor: string;
  desc: string;
  ok: boolean;
  missing: string[];
  webhookPath?: string;
  securityNote?: string;
  steps: string[];
}

function channelStatuses(env: Env): ChannelStatus[] {
  const has = (v?: string) => Boolean(v && v.trim() !== "");

  const telegramMissing = [!has(env.TELEGRAM_BOT_TOKEN) && "TELEGRAM_BOT_TOKEN"].filter(
    Boolean,
  ) as string[];
  const twilioMissing = [
    !has(env.TWILIO_ACCOUNT_SID) && "TWILIO_ACCOUNT_SID",
    !has(env.TWILIO_AUTH_TOKEN) && "TWILIO_AUTH_TOKEN",
    !has(env.TWILIO_WA_FROM) && "TWILIO_WA_FROM",
  ].filter(Boolean) as string[];
  const metaMissing = [
    !has(env.META_PAGE_ACCESS_TOKEN) && "META_PAGE_ACCESS_TOKEN",
    !has(env.META_VERIFY_TOKEN) && "META_VERIFY_TOKEN",
    !has(env.META_APP_SECRET) && "META_APP_SECRET",
  ].filter(Boolean) as string[];
  const manychatMissing = [!has(env.MANYCHAT_API_KEY) && "MANYCHAT_API_KEY"].filter(
    Boolean,
  ) as string[];
  const whatsappCloudMissing = [
    !has(env.WHATSAPP_PHONE_NUMBER_ID) && "WHATSAPP_PHONE_NUMBER_ID",
    !has(env.WHATSAPP_ACCESS_TOKEN) && "WHATSAPP_ACCESS_TOKEN",
    !has(env.WHATSAPP_VERIFY_TOKEN || env.META_VERIFY_TOKEN) && "WHATSAPP_VERIFY_TOKEN",
    !has(env.WHATSAPP_APP_SECRET || env.META_APP_SECRET) && "WHATSAPP_APP_SECRET",
  ].filter(Boolean) as string[];
  const zernioMissing = [!has(env.ZERNIO_API_KEY) && "ZERNIO_API_KEY"].filter(Boolean) as string[];

  return [
    {
      id: "zernio",
      name: "Zernio (WhatsApp · Multicanal)",
      icon: "message-square",
      iconColor: "#059669",
      desc: "WhatsApp Business y Multicanal unificado vía Zernio API.",
      ok: zernioMissing.length === 0,
      missing: zernioMissing,
      webhookPath: "/webhooks/zernio",
      steps: [
        "1. Conecta tu WhatsApp Business en el panel Zernio.",
        "2. En Settings → Webhooks añade la URL de abajo para el evento message.received.",
      ],
    },
    {
      id: "telegram",
      name: "Telegram",
      icon: "send",
      iconColor: "#0284c7",
      desc: "Bot de Telegram — gratis y el más rápido de conectar.",
      ok: telegramMissing.length === 0,
      missing: telegramMissing,
      webhookPath: "/webhooks/telegram",
      steps: [
        "1. Crea tu bot con @BotFather.",
        "2. Pega tu Token con wrangler secret put TELEGRAM_BOT_TOKEN.",
      ],
    },
    {
      id: "whatsapp",
      name: "WhatsApp (Twilio)",
      icon: "phone",
      iconColor: "#16a34a",
      desc: "WhatsApp Business vía Twilio — el canal que más venden.",
      ok: twilioMissing.length === 0,
      missing: twilioMissing,
      webhookPath: "/webhooks/twilio",
      securityNote:
        twilioMissing.length === 0 && !has(env.TWILIO_HANDOFF_CONTENT_SID)
          ? "Sin TWILIO_HANDOFF_CONTENT_SID: el aviso de handoff por WhatsApp requiere plantilla (HSM) aprobada."
          : undefined,
      steps: [
        "1. En Twilio: número WhatsApp aprobado.",
        "2. Apunta el webhook de mensajes entrantes a la URL de abajo.",
      ],
    },
    {
      id: "whatsapp-cloud",
      name: "WhatsApp (Oficial · Cloud API)",
      icon: "message-circle",
      iconColor: "#25d366",
      desc: "WhatsApp directo con Meta, sin intermediario — mejor margen.",
      ok: whatsappCloudMissing.length === 0,
      missing: whatsappCloudMissing,
      webhookPath: "/webhooks/whatsapp",
      steps: [
        "1. App de Meta → WhatsApp → Configuration.",
        "2. Apunta el webhook a la URL de abajo y guarda Phone Number ID y token.",
      ],
    },
    {
      id: "meta",
      name: "Instagram + Messenger (Meta)",
      icon: "instagram",
      iconColor: "#e1306c",
      desc: "DMs de Instagram y Messenger con la API oficial de Meta.",
      ok: metaMissing.length === 0,
      missing: metaMissing,
      webhookPath: "/webhooks/meta",
      steps: [
        "1. App de Meta → Webhooks → suscribe messages.",
        "2. Configura tu META_VERIFY_TOKEN (la firma SHA256 se valida sola).",
      ],
    },
    {
      id: "manychat",
      name: "ManyChat",
      icon: "bot",
      iconColor: "#2563eb",
      desc: "Si ya usas ManyChat, el bot puede vivir detrás de tus flujos.",
      ok: manychatMissing.length === 0,
      missing: manychatMissing,
      webhookPath: "/webhooks/manychat",
      steps: [
        "1. En ManyChat: External Request en tu flujo.",
        "2. Envía la petición hacia la URL de webhook de abajo.",
      ],
    },
  ];
}

function esc(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!),
  );
}

export function renderConexiones(env: Env): string {
  const channels = channelStatuses(env).filter(ch=>ch.id==='zernio');
  const connected = channels.filter((ch) => ch.ok).length;
  const base = (env.DASHBOARD_BASE_URL ?? "").replace(/\/$/, "");

  const cards = channels
    .map((ch) => {
      const fullWebhookUrl = ch.webhookPath && base ? base + ch.webhookPath : (ch.webhookPath || "");

      if (ch.ok) {
        // --- TARJETA CONECTADA (VERDE) ---
        return `
        <div style="background:#eaf7ee;border:1px solid #a3e6b1;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:12px;box-shadow:0 1px 3px rgba(0,0,0,0.03);position:relative">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
            <div style="display:flex;align-items:center;gap:10px">
              <div style="width:28px;height:28px;border-radius:50%;background:#dcfce7;border:1px solid #86efac;display:inline-flex;align-items:center;justify-content:center;color:#16a34a;flex:none">
                <i data-lucide="check" width="16" height="16" style="stroke-width:2.5"></i>
              </div>
              <div>
                <div style="font-family:'Inter',sans-serif;font-weight:700;font-size:14.5px;color:#0f172a;letter-spacing:-.01em">${esc(ch.name)}</div>
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;flex:none">
              <span style="font-size:10px;font-weight:700;letter-spacing:.05em;color:#166534;background:#bbf7d0;border:1px solid #86efac;border-radius:9999px;padding:3px 10px;display:inline-flex;align-items:center;gap:5px">
                <span style="width:6px;height:6px;border-radius:50%;background:#16a34a"></span> CONECTADO
              </span>
              <span style="font-size:11px;font-weight:600;color:#15803d">¡ya estás en línea!</span>
            </div>
          </div>

          <p style="margin:0;font-size:12.5px;color:#334155;line-height:1.5;font-weight:500">${esc(ch.desc)}</p>

          ${fullWebhookUrl
            ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #bbf7d0;border-radius:8px;padding:8px 12px">
                   <span style="font-family:'JetBrains Mono',monospace;font-size:11px;color:#334155;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(fullWebhookUrl)}">${esc(fullWebhookUrl)}</span>
                   <button type="button" title="Copiar enlace" style="background:none;border:none;color:#15803d;cursor:pointer;padding:2px 4px;display:flex;align-items:center"
                           onclick="navigator.clipboard.writeText('${esc(fullWebhookUrl)}');this.style.color='#16a34a'">
                     <i data-lucide="copy" width="14" height="14"></i>
                   </button>
                 </div>`
            : ""
          }

          <div style="display:flex;justify-content:flex-end;margin-top:auto;padding-top:4px">
            <button type="button" style="background:#ffffff;border:1px solid #86efac;border-radius:8px;color:#166534;font-family:'Inter',sans-serif;font-weight:600;font-size:12px;padding:7px 16px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 1px 2px rgba(0,0,0,0.03);transition:all .15s ease"
                    onclick="navigator.clipboard.writeText('${esc(fullWebhookUrl)}');this.innerHTML='<i data-lucide=\\'check\\' width=\\'13\\' height=\\'13\\'></i> Copiado ✓';if(window.lucide)window.lucide.createIcons();">
              <i data-lucide="copy" width="13" height="13"></i> Copiar Enlace
            </button>
          </div>
        </div>`;
      }

      // --- TARJETA POR CONECTAR (LIGERAMENTE GRIS) ---
      const stepsHtml = ch.steps
        .map((step) => `<div style="font-size:12px;color:#334155;line-height:1.45">${esc(step)}</div>`)
        .join("");

      const missingHtml =
        ch.missing.length > 0
          ? `<div style="font-size:11.5px;color:#b91c1c;font-weight:600;margin-top:2px">
               Falta secret: <span style="font-family:'JetBrains Mono',monospace;background:#fee2e2;padding:1px 6px;border-radius:4px;color:#991b1b">${ch.missing.map(esc).join(", ")}</span>
             </div>`
          : "";

      const securityHtml = ch.securityNote
        ? `<div style="font-size:11px;color:#b45309;background:#fef3c7;border:1px solid #fde68a;padding:5px 8px;border-radius:6px;margin-top:2px">⚠ ${esc(ch.securityNote)}</div>`
        : "";

      return `
      <div style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:12px;box-shadow:0 1px 3px rgba(0,0,0,0.02);position:relative">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
          <div style="display:flex;align-items:center;gap:10px">
            <div style="width:28px;height:28px;border-radius:50%;background:#ffffff;border:1px solid #cbd5e1;display:inline-flex;align-items:center;justify-content:center;color:${ch.iconColor};flex:none">
              <i data-lucide="${ch.icon}" width="15" height="15"></i>
            </div>
            <div>
              <div style="font-family:'Inter',sans-serif;font-weight:700;font-size:14.5px;color:#0f172a;letter-spacing:-.01em">${esc(ch.name)}</div>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;flex:none">
            <span style="font-size:10px;font-weight:700;letter-spacing:.05em;color:#475569;background:#e2e8f0;border:1px solid #cbd5e1;border-radius:9999px;padding:3px 10px;display:inline-flex;align-items:center;gap:5px">
              POR CONECTAR
            </span>
          </div>
        </div>

        <div>
          <span style="font-size:11.5px;font-weight:600;color:#92400e;text-decoration:underline">Configurar</span>
        </div>

        <div style="display:flex;flex-direction:column;gap:4px">
          ${stepsHtml}
          ${missingHtml}
          ${securityHtml}
        </div>

        ${fullWebhookUrl
          ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px">
                 <span style="font-family:'JetBrains Mono',monospace;font-size:11px;color:#475569;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(fullWebhookUrl)}">${esc(fullWebhookUrl)}</span>
                 <button type="button" title="Copiar enlace" style="background:none;border:none;color:#475569;cursor:pointer;padding:2px 4px;display:flex;align-items:center"
                         onclick="navigator.clipboard.writeText('${esc(fullWebhookUrl)}');this.style.color='#0f172a'">
                   <i data-lucide="copy" width="14" height="14"></i>
                 </button>
               </div>`
          : ""
        }

        <div style="margin-top:auto;padding-top:4px">
          <button type="button" style="width:100%;background:#e2e8f0;border:1px solid #cbd5e1;border-radius:8px;color:#334155;font-family:'Inter',sans-serif;font-weight:700;font-size:12.5px;padding:9px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;transition:all .15s ease"
                  onclick="navigator.clipboard.writeText('${esc(fullWebhookUrl)}');this.textContent='¡Enlace Copiado! ✓'">
            ¡Empezar Conexión!
          </button>
        </div>
      </div>`;
    })
    .join("");

  const body = `
    <div style="display:flex;flex-direction:column;gap:24px">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;padding-bottom:16px;border-bottom:1px solid #e2e8f0">
        <div>
          <h2 style="font-family:'Inter',sans-serif;font-weight:800;font-size:20px;color:#0f172a;margin:0 0 4px;letter-spacing:-.02em">Conexiones</h2>
          <p style="font-size:13px;color:#475569;margin:0;font-weight:500">
            Canales conectados: <strong style="color:#0f172a">${connected} de ${channels.length}</strong>. Las conexiones activas se muestran en verde y las pendientes en gris.
          </p>
        </div>
        <div style="display:inline-flex;align-items:center;gap:8px;background:${connected > 0 ? '#eaf7ee' : '#f1f5f9'};border:1px solid ${connected > 0 ? '#86efac' : '#cbd5e1'};padding:7px 16px;border-radius:9999px;font-size:12px;font-weight:700;color:${connected > 0 ? '#166534' : '#475569'}">
          <span style="width:7px;height:7px;border-radius:50%;background:${connected > 0 ? '#16a34a' : '#94a3b8'}"></span>
          ${connected > 0 ? `${connected} CANAL${connected > 1 ? 'ES' : ''} ACTIVO${connected > 1 ? 'S' : ''}` : 'SIN CANALES ACTIVOS'}
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(350px,1fr));gap:20px">
        ${cards}
      </div>
    </div>`;

  return layout({ title: "Conexiones", activeTab: "conexiones", body, env });
}

/** Resumen corto para el badge de salud del Resumen. */
export function connectionsSummary(env: Env): { connected: number; total: number } {
  const channels = channelStatuses(env).filter(ch=>ch.id==='zernio');
  return { connected: channels.filter((ch) => ch.ok).length, total: channels.length };
}
