import type { ChannelAdapter, IncomingMessage, OutgoingReply } from "./shared";
import type { Env } from "../env";
import { egressFetch } from "../http/egress";
import { requireOpenWhatsAppWindow } from '../commerce/window';

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyZernioSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string,
): Promise<boolean> {
  if (!secret) return true;
  if (!signatureHeader) return false;
  const cleanSig = signatureHeader.replace(/^sha256=/i, "").trim().toLowerCase();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const expected = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return timingSafeEqual(expected, cleanSig);
}

export function parseZernioEvent(body: any, _env: Env): IncomingMessage | null {
  const data = body.data || body;
  const conversationId =
    body.conversation?.id ||
    body.message?.conversationId ||
    data.conversationId ||
    data.message?.conversationId ||
    data.sender?.id ||
    body.message?.sender?.id ||
    "";

  if (!conversationId) return null;

  const accountId =
    body.account?.id ||
    body.account?.accountId ||
    data.account?.id ||
    data.account?.accountId ||
    "";

  // ChannelUserId: encode conversationId and optional accountId (conversationId::accountId)
  const channelUserId = accountId ? `${conversationId}::${accountId}` : String(conversationId);

  const text =
    body.message?.text ||
    data.message?.text ||
    data.content?.text ||
    data.text ||
    (typeof body.text === "string" ? body.text : "") ||
    "";

  const displayName =
    body.message?.sender?.name ||
    body.conversation?.participantUsername ||
    data.sender?.name ||
    data.sender?.username ||
    data.sender?.displayName ||
    undefined;

  let audioUrl: string | undefined;
  let imageUrl: string | undefined;
  const imageUrls: string[] = [];
  let unsupportedVideo = false;

  const attachments =
    body.message?.attachments ||
    data.message?.attachments ||
    data.attachments ||
    data.content?.attachments ||
    [];

  if (Array.isArray(attachments)) {
    for (const att of attachments) {
      const url = att?.url || att?.payload?.url;
      const type = String(att?.type || "").toLowerCase();
      if (type.includes("video") || /\.(mp4|mov|webm|3gp)(\?|#|$)/i.test(url || "")) unsupportedVideo = true;
      if (url) {
        if (type.includes("audio") || type.includes("voice") || /\.(mp3|m4a|ogg|wav|aac|amr|opus)(\?|#|$)/i.test(url)) {
          audioUrl = url;
        } else if (type.includes("image") || /\.(jpe?g|png|webp|gif|heic)(\?|#|$)/i.test(url)) {
          imageUrl = url;
          imageUrls.push(url);
        }
      }
    }
  }

  // Si no hay texto ni media, ignorar
  if (!text && !audioUrl && !imageUrl && !unsupportedVideo) return null;

  return {
    channel: "zernio",
    channelUserId,
    displayName,
    senderPhone: typeof (body.message?.sender?.phoneNumber ?? data.message?.sender?.phoneNumber ?? data.sender?.phoneNumber)==='string'
      ? (body.message?.sender?.phoneNumber ?? data.message?.sender?.phoneNumber ?? data.sender?.phoneNumber) : undefined,
    text,
    audioUrl,
    imageUrl,
    imageUrls,
    unsupportedVideo,
    receivedAt: Date.now(),
    rawPayload: body,
  };
}

export const zernioAdapter: ChannelAdapter = {
  async parseIncoming(request: Request, env: Env): Promise<IncomingMessage> {
    const raw = await request.text();
    const sigHeader =
      request.headers.get("x-zernio-signature") ||
      request.headers.get("x-signature") ||
      request.headers.get("x-hub-signature-256");

    if (env.ZERNIO_WEBHOOK_SECRET) {
      const valid = await verifyZernioSignature(raw, sigHeader, env.ZERNIO_WEBHOOK_SECRET);
      if (!valid) {
        throw new Error("zernio: firma de webhook no válida");
      }
    }

    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new Error("zernio: JSON no válido");
    }

    const event = body.event || body.type;
    if (event && event !== "message.received" && event !== "message_received" && event !== "new_message") {
      throw new Error(`zernio: ignora evento no-mensaje (${event})`);
    }

    const msg = parseZernioEvent(body, env);
    if (!msg) {
      throw new Error("zernio: webhook sin contenido procesable");
    }

    return msg;
  },

  async sendReply(reply: OutgoingReply, env: Env): Promise<void> {
    const apiKey = env.ZERNIO_API_KEY;
    if (!apiKey) {
      throw new Error("Zernio: falta ZERNIO_API_KEY.");
    }

    const baseUrl = (env.ZERNIO_API_BASE_URL || "https://zernio.com/api").replace(/\/$/, "");
    let conversationId = reply.channelUserId;
    let accountId = env.ZERNIO_ACCOUNT_ID || "";

    if (conversationId.includes("::")) {
      const parts = conversationId.split("::");
      conversationId = parts[0];
      if (parts[1]) accountId = parts[1];
    }

    const url = `${baseUrl}/v1/inbox/conversations/${encodeURIComponent(conversationId)}/messages`;

    for (let i = 0; i < reply.chunks.length; i++) {
      if (!reply.chunks[i].trim()) throw new Error("Zernio: refusing to send an empty reply");
      const delay = i === 0 ? 0 : reply.interChunkDelayMs ?? 1000;
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));

      await requireOpenWhatsAppWindow(env,reply.channel,reply.channelUserId);
      const payload: Record<string, any> = {
        message: reply.chunks[i],
        text: reply.chunks[i],
      };
      if (accountId) {
        payload.accountId = accountId;
      }

      const res = await egressFetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        console.error('[zernio.send]',{conversationId,part:i+1,total:reply.chunks.length,status:res.status,accepted:false});
        await res.body?.cancel();
        throw new Error(`Zernio rejected reply: HTTP ${res.status}`);
      }
      console.log('[zernio.send]',{conversationId,part:i+1,total:reply.chunks.length,status:res.status,accepted:true,characters:reply.chunks[i].length});
      await res.body?.cancel();
    }
  },
};
