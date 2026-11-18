import { expect, it } from "vitest";
import { renderConfig } from "../../src/admin/views/config";
import { redactSecrets } from "../../src/llm/errorDetail";
import { renderLlmSection } from "../../src/admin/views/llm-config";

it("does not prefill environment models and provides inline save/test controls", () => {
  const html = renderLlmSection({}, undefined, { LLM_PROVIDER: "google", GOOGLE_MODEL_FAST: "environment-only-model" } as any);
  expect(html).not.toContain("environment-only-model");
  expect(html).toContain('name="llm_model" required maxlength="150" value=""');
  expect(html).toContain('data-llm-save');
  expect(html).toContain('data-llm-test="primary"');
  expect(html).toContain('aria-live="polite"');
  expect(html).not.toContain('href="/admin/config/llm-test');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
  expect(() => new Function(script)).not.toThrow();
});

it("shows principal/backup text models and blank masked per-provider credential inputs", () => {
  const env: any = { BOT_TIER: "pro", BOT_NAME: "Test", BUSINESS_NAME: "Test", BOT_LANGUAGE: "es", LLM_PROVIDER: "google", GOOGLE_API_KEY: "secret-google-test" };
  const html = renderConfig(env, { llm_provider: "google", llm_api_key: "secret-legacy-test" });
  expect(html).toContain('value="google"');
  expect(html).toContain('value="openrouter"');
  expect(html).toContain('name="llm_fallback_provider"');
  expect(html).toContain('name="llm_timeout_seconds"');
  expect(html).not.toContain('name="llm_fast_model"');
  expect(html).not.toContain('name="llm_smart_model"');
  expect(html).not.toContain('list="llm-model-options"');
  for (const provider of ["google", "openrouter", "anthropic", "openai", "xai"]) {
    expect(html).toContain(`name="llm_api_key_${provider}" type="password" value=""`);
  }
  expect(html).not.toContain("secret-google-test");
  expect(html).not.toContain("secret-legacy-test");
});

it("never sends saved keys or their tails back in HTML, even after saving", () => {
  const html = renderConfig({ BOT_TIER: "pro", BOT_NAME: "Test", BUSINESS_NAME: "Test", GOOGLE_API_KEY: "environment-secret", LLM_PROVIDER: "google" } as any,
    { llm_api_key_google: "saved-secret-GG123", llm_api_key_openrouter: "saved-secret-OR456", llm_provider: "google", llm_model: "gemini-flash-lite-latest" }, true);
  expect(html).toContain("Clave guardada; vacío para conservar");
  for (const secret of ["saved-secret-GG123", "saved-secret-OR456", "GG123", "OR456", "environment-secret"]) expect(html).not.toContain(secret);
});

it("show-key checkbox only toggles a new input value, not a stored key", () => {
  const html = renderConfig({ BOT_TIER: "pro", BOT_NAME: "Test", BUSINESS_NAME: "Test" } as any, {});
  const handler = html.match(/data-show-new-key="llm_api_key_google" onchange="([^"]+)"/)![1];
  const input = { type: "password", value: "new-value" };
  const document = { getElementById: () => input };
  const toggle = new Function("document", handler);
  toggle.call({ checked: true }, document);
  expect(input).toEqual({ type: "text", value: "new-value" });
  toggle.call({ checked: false }, document);
  expect(input.type).toBe("password");
});

it("redacts common credentials and API keys in diagnostic messages", () => {
  const safe = redactSecrets('Bearer sk-private1234 https://api.example/path?key=secret-value api_key="another-secret" AQ.verylongsecretvalue1234');
  for (const value of ["sk-private1234", "secret-value", "another-secret", "verylongsecretvalue1234"]) expect(safe).not.toContain(value);
});
