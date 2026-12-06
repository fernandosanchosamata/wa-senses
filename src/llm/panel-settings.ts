import type { Env } from "../env";

/** Retired panel endpoint: operational credentials must never be persisted in D1. */
export async function planLlmPanelSave(_form: FormData, _current: Record<string, string>, _env: Env): Promise<Record<string, string>> {
  throw new Error("La IA se configura durante la instalacion, fuera del panel.");
}
