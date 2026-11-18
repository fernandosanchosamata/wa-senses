import { afterEach, describe, expect, it, vi } from "vitest";
import { parseZernioEvent, zernioAdapter } from "../../src/channels/zernio";

afterEach(() => vi.unstubAllGlobals());
describe("Zernio media and replies", () => {
  it("never defaults to an account from the previous installation", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await zernioAdapter.sendReply({ channel: "zernio", channelUserId: "c", chunks: ["Hola"] }, { ZERNIO_API_KEY: "test" } as any);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty("accountId");
  });
  it("keeps multiple images from a single webhook", () => {
    const message = parseZernioEvent({ conversation: { id: "c" }, message: { attachments: [
      { type: "image", url: "https://x/a" }, { type: "image", url: "https://x/b" },
    ] } }, {} as any);
    expect(message?.imageUrls).toEqual(["https://x/a", "https://x/b"]);
  });
  it("recognizes video-only messages, including attachments without a URL", () => {
    expect(parseZernioEvent({ conversation: { id: "c" }, message: { attachments: [{ type: "video" }] } }, {} as any)?.unsupportedVideo).toBe(true);
  });
  it("rejects empty outbound text without contacting Zernio", async () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    await expect(zernioAdapter.sendReply({ channel: "zernio", channelUserId: "c", chunks: [" "] }, { ZERNIO_API_KEY: "test" } as any)).rejects.toThrow("empty reply");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("surfaces delivery rejection instead of claiming success", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 400 })));
    await expect(zernioAdapter.sendReply({ channel: "zernio", channelUserId: "c", chunks: ["Hola"] }, { ZERNIO_API_KEY: "test" } as any)).rejects.toThrow("HTTP 400");
  });
});
