import type { Env } from "../env";
import { egressFetch, sanitizeHeaderValue } from "../http/egress";

export function isZernioMediaUrl(url: URL, env: Env): boolean {
  const base = new URL(env.ZERNIO_API_BASE_URL || "https://zernio.com/api");
  return url.protocol === "https:" && url.origin === base.origin &&
    url.pathname.startsWith(`${base.pathname.replace(/\/$/, "")}/v1/whatsapp/media/`);
}

/** Bounded server-side download. Credentials are sent only to Zernio's media endpoint. */
export async function downloadMedia(url: string, env: Env, maxBytes: number): Promise<{ bytes: Uint8Array; mediaType: string }> {
  let target = new URL(url);
  const signal = AbortSignal.timeout(30_000);
  let response: Response | undefined;
  for (let redirects = 0; redirects <= 3; redirects++) {
    if (target.protocol !== "https:") throw new Error("Media requires HTTPS");
    const headers: Record<string, string> = {};
    if (isZernioMediaUrl(target, env)) {
      if (!env.ZERNIO_API_KEY) throw new Error("Missing Zernio media credentials");
      headers.Authorization = `Bearer ${sanitizeHeaderValue(env.ZERNIO_API_KEY)}`;
    }
    response = await egressFetch(target.href, { headers, redirect: "manual", signal });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location || redirects === 3) throw new Error("Media redirect failed");
    target = new URL(location, target);
  }
  if (!response?.ok) throw new Error(`Media download failed: ${response?.status}`);
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new Error("Media file too large");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty media body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("Media file too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  if (!size) throw new Error("Empty media file");
  return { bytes, mediaType: (response.headers.get("content-type") || "application/octet-stream").split(";")[0] };
}
