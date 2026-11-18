import { afterEach, expect, it, vi } from "vitest";
import { checkOpenRouterModels } from "../../src/llm/capabilities";
afterEach(() => vi.unstubAllGlobals());

it("accepts a catalogued free model with tools and images", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [{ id: "v/m:free", supported_parameters: ["tools"], architecture: { input_modalities: ["text", "image"] } }] })));
  await expect(checkOpenRouterModels(["v/m:free"], true)).resolves.toBeUndefined();
});
it("rejects unavailable model variants instead of pretending they are free", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [{ id: "v/m", supported_parameters: ["tools"] }] })));
  await expect(checkOpenRouterModels(["v/m:free"])).rejects.toThrow("no disponible");
});
it("rejects text-only fallback models when images are attached", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [{ id: "v/m", supported_parameters: ["tools"], architecture: { input_modalities: ["text"] } }] })));
  await expect(checkOpenRouterModels(["v/m"], true)).rejects.toThrow("no admite imágenes");
});
it("rejects models without tool support", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [{ id: "v/m", supported_parameters: [] }] })));
  await expect(checkOpenRouterModels(["v/m"])).rejects.toThrow("herramientas");
});
