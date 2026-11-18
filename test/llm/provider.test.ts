import { describe, it, expect, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  lastAnthropic: undefined as Record<string, unknown> | undefined,
  lastOpenAI: undefined as Record<string, unknown> | undefined,
}));

// Mock both providers so createModel returns predictable model objects without
// importing the real SDK client internals.
vi.mock("@ai-sdk/anthropic", () => ({
  createAnthropic: (opts: Record<string, unknown>) => {
    mocks.lastAnthropic = opts;
    return (modelId: string) => ({ p: "anthropic", modelId });
  },
}));
vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: (opts: Record<string, unknown>) => {
    mocks.lastOpenAI = opts;
    const chat = (modelId: string) => ({ p: "openai", modelId, api: "chat" });
    const fn = (modelId: string) => ({ p: "openai", modelId, api: "responses" });
    (fn as any).chat = chat;
    return fn;
  },
}));

import { resolveProvider, modelIdFor, createModel, fallbackModel } from "../../src/llm/provider";
import { egressFetch } from "../../src/http/egress";
import type { Env } from "../../src/env";

function env(over: Partial<Env> = {}): Env {
  return { ANTHROPIC_API_KEY: "sk-ant", ...over } as Env;
}

describe("resolveProvider", () => {
  it("uses Google natively, even for legacy Gemini environment configuration", () => {
    const r = createModel(env({ LLM_PROVIDER: "openai", OPENAI_BASE_URL: "https://generativelanguage.googleapis.com/v1beta/openai", OPENAI_API_KEY: "google-test" }), "fast");
    expect(r.provider).toBe("google");
    expect(r.model.provider).toContain("google");
  });
  it("keeps Google credentials and endpoint separate from OpenAI", () => {
    const native = createModel(env({ LLM_PROVIDER: "google", GOOGLE_API_KEY: "google-test", OPENAI_BASE_URL: "https://generativelanguage.googleapis.com/v1beta/openai" }), "fast");
    expect(native.provider).toBe("google");
    createModel(env({ OPENAI_API_KEY: "openai-test", OPENAI_BASE_URL: "https://generativelanguage.googleapis.com/v1beta/openai" }), "fast", { provider: "openai", model: "gpt-4o-mini" });
    expect(mocks.lastOpenAI?.baseURL).toBeUndefined();
    expect(mocks.lastOpenAI?.apiKey).toBe("openai-test");
  });
  it("accepts OpenRouter custom free model identifiers and explicit fallback", () => {
    const e = env({ OPENROUTER_API_KEY: "router-test" });
    const r = fallbackModel(e, "fast", "google", { fallbackProvider: "openrouter", fallbackModel: "vendor/model:free" });
    expect(r?.provider).toBe("openrouter");
    expect(r?.modelId).toBe("vendor/model:free");
    expect(fallbackModel(e, "fast", "google", { fallbackProvider: "none" })).toBeNull();
  });
  it("does not silently use another provider when a selected secret is missing", () => {
    expect(() => createModel(env(), "fast", { provider: "openrouter", model: "vendor/model:free" })).toThrow("openrouter");
  });
  it("selects the configured fast and smart model identifiers", () => {
    const e = env({ GOOGLE_API_KEY: "google-test" });
    expect(createModel(e, "smart", { provider: "google", fastModel: "gemini-fast", smartModel: "gemini-smart" }).modelId).toBe("gemini-smart");
  });
  it("defaults to anthropic", () => {
    expect(resolveProvider(env())).toBe("anthropic");
  });
  it("honors LLM_PROVIDER=openai", () => {
    expect(resolveProvider(env({ LLM_PROVIDER: "openai", OPENAI_API_KEY: "sk-oa" }))).toBe("openai");
  });
  it("honors LLM_PROVIDER=anthropic even with an openai key present", () => {
    expect(resolveProvider(env({ LLM_PROVIDER: "anthropic", OPENAI_API_KEY: "sk-oa" }))).toBe("anthropic");
  });
  it("auto-selects openai when only the openai key is set", () => {
    expect(resolveProvider({ OPENAI_API_KEY: "sk-oa" } as Env)).toBe("openai");
  });
});

describe("modelIdFor", () => {
  it("anthropic tier defaults", () => {
    expect(modelIdFor(env(), "anthropic", "fast")).toBe("claude-haiku-4-5-20251001");
    expect(modelIdFor(env(), "anthropic", "smart")).toBe("claude-sonnet-4-5-20250929");
  });
  it("openai tier defaults", () => {
    expect(modelIdFor(env(), "openai", "fast")).toBe("gpt-4o-mini");
    expect(modelIdFor(env(), "openai", "smart")).toBe("gpt-4o");
  });
  it("env overrides win", () => {
    expect(modelIdFor(env({ OPENAI_MODEL_SMART: "gpt-5" }), "openai", "smart")).toBe("gpt-5");
    expect(modelIdFor(env({ ANTHROPIC_MODEL_FAST: "claude-x" }), "anthropic", "fast")).toBe("claude-x");
  });
});

describe("createModel", () => {
  it("prefers the D1 key belonging to the selected provider over the environment", () => {
    createModel(env({ OPENAI_API_KEY: "env-openai" }), "fast", { provider: "openai", model: "gpt-4o-mini", apiKeys: { openai: "d1-openai", google: "d1-google" } });
    expect(mocks.lastOpenAI?.apiKey).toBe("d1-openai");
  });
  it("keeps fallback credentials independent of the primary and legacy key", () => {
    const result = fallbackModel(env(), "fast", "google", { apiKey: "legacy-google", apiKeys: { openai: "d1-backup" }, fallbackProvider: "openai", fallbackModel: "gpt-4o-mini" });
    expect(result?.provider).toBe("openai");
    expect(mocks.lastOpenAI?.apiKey).toBe("d1-backup");
  });
  it("does not reuse the primary key when the backup has no credential", () => {
    expect(fallbackModel({} as Env, "fast", "google", { apiKey: "google-only", apiKeys: { google: "d1-google" }, fallbackProvider: "openai", fallbackModel: "gpt-4o-mini" })).toBeNull();
  });
  it("anthropic supports prompt cache", () => {
    const r = createModel(env(), "fast");
    expect(r.provider).toBe("anthropic");
    expect(r.supportsPromptCache).toBe(true);
    expect(r.modelId).toBe("claude-haiku-4-5-20251001");
  });
  it("openai does NOT support prompt cache", () => {
    const r = createModel(env({ LLM_PROVIDER: "openai", OPENAI_API_KEY: "sk-oa" }), "smart");
    expect(r.provider).toBe("openai");
    expect(r.supportsPromptCache).toBe(false);
    expect(r.modelId).toBe("gpt-4o");
  });
  it("usa Chat Completions (openai.chat), no la Responses API default", () => {
    const r = createModel(env({ LLM_PROVIDER: "openai", OPENAI_API_KEY: "sk-oa" }), "smart");
    expect(r.model).toEqual({ p: "openai", modelId: "gpt-4o", api: "chat" });
  });

  it("limpia CR/LF de la API key (secret pegado en Git Bash de Windows)", () => {
    createModel(env({ ANTHROPIC_API_KEY: "sk-ant-real\r\n" }), "fast");
    expect(mocks.lastAnthropic?.apiKey).toBe("sk-ant-real");
  });

  it("pasa fetch de egress + ANTHROPIC_BASE_URL + token de AI Gateway", () => {
    createModel(
      env({
        ANTHROPIC_BASE_URL: "https://gateway.ai.cloudflare.com/v1/acc/gw/anthropic/",
        CF_AIG_TOKEN: "tok-aig\r",
      }),
      "fast",
    );
    expect(mocks.lastAnthropic?.fetch).toBe(egressFetch);
    expect(mocks.lastAnthropic?.baseURL).toBe(
      "https://gateway.ai.cloudflare.com/v1/acc/gw/anthropic",
    );
    expect(mocks.lastAnthropic?.headers).toEqual({
      "cf-aig-authorization": "Bearer tok-aig",
    });
  });
});
