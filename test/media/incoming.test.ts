import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadMedia } from "../../src/media/download";
import { historyText, prepareImageMessage } from "../../src/media/incoming";
import { transcribeAudio } from "../../src/media/transcribe";

const env: any = { ZERNIO_API_KEY: "test-secret", AI: { run: vi.fn(async () => ({ text: "hola" })) } };
const url = "https://zernio.com/api/v1/whatsapp/media/123?accountId=abc";
afterEach(() => vi.unstubAllGlobals());

describe("authenticated incoming media", () => {
  it("downloads every image with auth and passes bytes, not protected links, to vision", async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2]), { headers: { "Content-Type": "image/jpeg" } }));
    vi.stubGlobal("fetch", fetchMock);
    const message = await prepareImageMessage(`Mira\n[IMAGE_URL: ${url}]\n[IMAGE_URL: ${url.replace("123", "456")}]`, env);
    const parts = message.content as any[];
    expect(parts.filter(p => p.type === "image")).toHaveLength(2);
    expect(parts[0].image).toEqual(new Uint8Array([1, 2]));
    expect(fetchMock.mock.calls).toHaveLength(2);
    expect(new Headers((fetchMock.mock.calls[0] as any)[1].headers).get("Authorization")).toBe("Bearer test-secret");
    expect(JSON.stringify(message)).not.toContain("test-secret");
    expect(JSON.stringify(message)).not.toContain("whatsapp/media");
  });

  it("does not leak credentials to a CDN redirect", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: "https://cdn.example.com/a.jpg" } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1])));
    vi.stubGlobal("fetch", fetchMock);
    await downloadMedia(url, env, 100);
    expect(new Headers(fetchMock.mock.calls[1][1].headers).has("Authorization")).toBe(false);
  });

  it("does not authenticate lookalike origins or paths", async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1])));
    vi.stubGlobal("fetch", fetchMock);
    await downloadMedia("https://zernio.com.evil.example/api/v1/whatsapp/media/123", env, 100);
    await downloadMedia("https://zernio.com/other", env, 100);
    for (const call of fetchMock.mock.calls as any[]) expect(new Headers(call[1].headers).has("Authorization")).toBe(false);
  });

  it("turns inaccessible images into an honest request to resend", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));
    const message = await prepareImageMessage(`[IMAGE_URL: ${url}]`, env);
    expect(message.content).toContain("reenvíe");
    expect(message.content).not.toContain(url);
  });

  it("enforces the byte limit even without Content-Length", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(101))));
    await expect(downloadMedia(url, env, 100)).rejects.toThrow("too large");
  });

  it("authenticates audio before passing it to hosted Whisper", async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
    vi.stubGlobal("fetch", fetchMock);
    expect((await transcribeAudio(url, env)).text).toBe("hola");
    expect(new Headers((fetchMock.mock.calls[0] as any)[1].headers).get("Authorization")).toBe("Bearer test-secret");
    expect(env.AI.run).toHaveBeenCalledWith("@cf/openai/whisper-large-v3-turbo", { audio: "AQID" });
  });

  it("removes protected image links from old history", () => {
    expect(historyText(`[IMAGE_URL: ${url}]`)).toBe("(imagen enviada anteriormente)");
  });
});
