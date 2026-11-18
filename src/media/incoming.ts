import type { ModelMessage } from "ai";
import type { Env } from "../env";
import { downloadMedia, isZernioMediaUrl } from "./download";
import { unmaskTelegramToken } from "../telegramFiles";

export const VIDEO_UNSUPPORTED_REPLY = "Por ahora no puedo revisar videos. Puedes enviarme una foto o explicarme por texto qué necesitas.";

/** Ignore empty historical replies and keep protected/expired media links out of text prompts. */
export function historyText(text: string): string {
  return text.replace(/\[IMAGE_URL: .+?\]/g, "(imagen enviada anteriormente)").trim();
}

export async function prepareImageMessage(content: string, env: Env): Promise<ModelMessage> {
  const urls = [...content.matchAll(/\[IMAGE_URL: (.+?)\]/g)].map(m => m[1]);
  let text = content.replace(/\n?\[IMAGE_URL: .+?\]/g, "").trim();
  const parts: Array<{ type: "image"; image: URL | Uint8Array; mediaType?: string }> = [];
  // Sequential bounded downloads avoid buffering an unbounded batch in Worker memory.
  for (const maskedUrl of urls.slice(0, 4)) {
    try {
      const url = new URL(unmaskTelegramToken(maskedUrl, env.TELEGRAM_BOT_TOKEN));
      if (isZernioMediaUrl(url, env)) {
        const media = await downloadMedia(url.href, env, 5 * 1024 * 1024);
        if (!media.mediaType.startsWith("image/")) throw new Error("Expected image media type");
        parts.push({ type: "image", image: media.bytes, mediaType: media.mediaType });
      } else {
        parts.push({ type: "image", image: url });
      }
    } catch {
      console.warn("[media] image unavailable; continuing with text");
      text += "\nNo se pudo descargar una imagen. Pide al cliente que la reenvíe; no inventes su contenido.";
    }
  }
  if (urls.length > 4) text += "\nSolo se revisan hasta 4 imágenes por grupo. Pide enviar las restantes en otro mensaje.";
  return parts.length
    ? { role: "user", content: [...parts, ...(text ? [{ type: "text" as const, text }] : [])] }
    : { role: "user", content: text };
}
