import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planLlmPanelSave } from "../../src/llm/panel-settings";
import { llmOverridesFrom } from "../../src/settings-loader";

const env: any = { LLM_PROVIDER: "google", GOOGLE_API_KEY: "env-google" };
const current = { llm_provider: "google", llm_model: "gemini-flash-lite-latest", llm_api_key_google: "d1-google", llm_api_key_openrouter: "d1-router" };
function form(values: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key,value] of Object.entries({ llm_provider: "google", llm_model: "gemini-flash-lite-latest", llm_fallback_provider: "none", ...values })) data.set(key,value);
  return data;
}
beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [{ id: "vendor/model:free", supported_parameters: ["tools"], architecture: { input_modalities: ["text", "image"] } }] }))));
afterEach(() => vi.unstubAllGlobals());

describe("D1 credential and model save plan", () => {
  it("stores independent keys and does not modify blank credential fields", async () => {
    const updates = await planLlmPanelSave(form({ llm_api_key_google: "", llm_api_key_openrouter: "new-router", llm_api_key_anthropic: "new-anthropic" }), current, env);
    expect(updates.llm_api_key_google).toBeUndefined();
    expect(updates.llm_api_key_openrouter).toBe("new-router");
    expect(updates.llm_api_key_anthropic).toBe("new-anthropic");
  });
  it("loads primary and backup keys from D1 without an OpenRouter environment secret", async () => {
    const updates = await planLlmPanelSave(form({ llm_fallback_provider: "openrouter", llm_fallback_model: "vendor/model:free" }), current, env);
    const loaded = llmOverridesFrom({ ...current, ...updates });
    expect(loaded.apiKeys).toMatchObject({ google: "d1-google", openrouter: "d1-router" });
    expect(loaded.fallbackModel).toBe("vendor/model:free");
  });
  it("preserves other credentials while switching the principal to OpenRouter", async () => {
    const updates = await planLlmPanelSave(form({ llm_provider: "openrouter", llm_model: "vendor/model:free" }), current, env);
    expect(updates.llm_api_key_google).toBeUndefined();
    expect(updates.llm_provider).toBe("openrouter");
    expect(updates.llm_fast_model).toBe("");
    expect(updates.llm_smart_model).toBe("");
  });
  it("clears only the selected stored key and allows environment credentials", async () => {
    const updates = await planLlmPanelSave(form({ llm_api_key_google_clear: "1" }), current, env);
    expect(updates.llm_api_key_google).toBe("");
    expect(updates.llm_api_key_openrouter).toBeUndefined();
  });
  it("rejects replace-and-delete ambiguity and control characters", async () => {
    await expect(planLlmPanelSave(form({ llm_api_key_google: "new", llm_api_key_google_clear: "1" }), current, env)).rejects.toThrow("no ambas");
    await expect(planLlmPanelSave(form({ llm_api_key_google: "new\nkey" }), current, env)).rejects.toThrow("formato");
  });
  it("rejects missing models and unavailable backup credentials before writing", async () => {
    await expect(planLlmPanelSave(form({ llm_model: "" }), current, env)).rejects.toThrow("modelo principal");
    await expect(planLlmPanelSave(form({ llm_fallback_provider: "xai", llm_fallback_model: "grok-any" }), current, env)).rejects.toThrow("API key");
  });
  it("binds a legacy key to its original provider when switching providers", async () => {
    const old = { llm_provider: "google", llm_model: "gemini-flash-lite-latest", llm_api_key: "legacy-google" };
    const updates = await planLlmPanelSave(form({ llm_provider: "openrouter", llm_model: "vendor/model:free", llm_api_key_openrouter: "new-router" }), old, env);
    expect(updates.llm_api_key_google).toBe("legacy-google");
    expect(updates.llm_api_key_openrouter).toBe("new-router");
    expect(updates.llm_api_key).toBe("");
  });
  it("refuses mismatched provider and model instead of changing provider implicitly", async () => {
    await expect(planLlmPanelSave(form({ llm_provider: "openai", llm_model: "gemini-flash-lite-latest" }), current, env)).rejects.toThrow("no corresponde");
  });
});
