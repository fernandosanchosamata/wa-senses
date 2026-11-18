import type { Env } from "../env";
import { SETTING_KEYS, LLM_API_KEY_SETTINGS } from "../db/settings";
import { llmOverridesFrom } from "../settings-loader";
import { createModel, fallbackModel, isLlmProvider } from "./provider";
import { checkOpenRouterModels } from "./capabilities";

const validModelId = /^[a-zA-Z0-9_./:@+-]{1,150}$/;

/** Validate before writing; the caller commits the complete plan atomically. */
export async function planLlmPanelSave(form: FormData, current: Record<string, string>, env: Env): Promise<Record<string, string>> {
  const updates: Record<string, string> = {};
  const next = { ...current };
  const set = (key: string, value: string) => { next[key] = value; updates[key] = value; };

  // Bind a legacy shared key to its old provider before changing selections.
  if (current[SETTING_KEYS.llmApiKey]?.trim()) {
    const old = createModel(env, "fast", llmOverridesFrom(current)).provider;
    const key = LLM_API_KEY_SETTINGS[old];
    if (!current[key]?.trim()) set(key, current[SETTING_KEYS.llmApiKey]);
    set(SETTING_KEYS.llmApiKey, "");
  }
  for (const [provider, key] of Object.entries(LLM_API_KEY_SETTINGS)) {
    const value = String(form.get(key) ?? "").trim();
    if (value && form.get(`${key}_clear`) === "1") throw new Error(`Elige reemplazar o quitar la clave de ${provider}, no ambas opciones.`);
    if (value.length > 4096 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error(`La clave de ${provider} contiene un formato no válido.`);
    if (value) set(key, value);
    else if (form.get(`${key}_clear`) === "1") set(key, "");
  }
  if (form.has(SETTING_KEYS.llmProvider)) {
    const provider = String(form.get(SETTING_KEYS.llmProvider) ?? "").trim();
    const model = String(form.get(SETTING_KEYS.llmModel) ?? "").trim();
    const backup = String(form.get(SETTING_KEYS.llmFallbackProvider) ?? "none").trim();
    const backupModel = String(form.get(SETTING_KEYS.llmFallbackModel) ?? "").trim();
    if (!isLlmProvider(provider)) throw new Error("Selecciona el proveedor principal.");
    if (!validModelId.test(model)) throw new Error("Escribe el identificador del modelo principal.");
    if (backup !== "none" && !isLlmProvider(backup)) throw new Error("Selecciona un proveedor de respaldo válido.");
    if (backup !== "none" && !validModelId.test(backupModel)) throw new Error("Escribe el identificador del modelo de respaldo.");
    set(SETTING_KEYS.llmProvider, provider);
    set(SETTING_KEYS.llmModel, model);
    set(SETTING_KEYS.llmFallbackProvider, backup);
    set(SETTING_KEYS.llmFallbackModel, backup === "none" ? "" : backupModel);
    // Explicit models replace the old tier controls on future saves.
    set(SETTING_KEYS.llmFastModel, "");
    set(SETTING_KEYS.llmSmartModel, "");
    set(SETTING_KEYS.modelOverride, "auto");
  }
  if (form.has("llm_timeout_seconds")) {
    const seconds = Number(form.get("llm_timeout_seconds"));
    if (!Number.isFinite(seconds) || seconds < 5 || seconds > 120) throw new Error("El tiempo máximo debe estar entre 5 y 120 segundos.");
    set(SETTING_KEYS.llmTimeoutMs, String(seconds * 1000));
  }
  const overrides = llmOverridesFrom(next);
  const primary = createModel(env, "fast", overrides);
  if (form.has(SETTING_KEYS.llmProvider) && primary.provider !== overrides.provider) throw new Error("El modelo principal no corresponde al proveedor seleccionado.");
  const backup = overrides.fallbackProvider !== "none" ? fallbackModel(env, "fast", primary.provider, overrides) : null;
  if (overrides.fallbackProvider !== "none" && !backup) throw new Error("Falta la API key del proveedor de respaldo.");
  if (backup && backup.provider !== overrides.fallbackProvider) throw new Error("El modelo de respaldo no corresponde al proveedor seleccionado.");
  await checkOpenRouterModels([primary, backup].filter(model => model?.provider === "openrouter").map(model => model!.modelId));
  return updates;
}
