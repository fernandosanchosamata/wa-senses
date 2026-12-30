import { Db } from "./client";

// Canonical setting keys. Every value is stored as TEXT; the loader parses.
// Empty/absent => default (see settings-loader.ts).
export const SETTING_KEYS = {
  systemPromptOverride: "system_prompt_override",
  // Reglas del dueño que se SUMAN al prompt generado; NO lo reemplazan (eso es
  // system_prompt_override). Es el campo seguro para "siempre ofrece agendar
  // cita" sin perder el contexto del negocio, el playbook ni el KB.
  customInstructions: "custom_instructions",
  businessContext: "business_context",
  hours: "business_hours_v1",
  botName: "bot_name",
  businessName: "business_name",
  businessTimeZone: "business_timezone",
  tone: "tone",
  bufferSeconds: "buffer_seconds",
  maxChunks: "max_chunks",
  interChunkDelayMs: "inter_chunk_delay_ms",
  escalationKeywords: "escalation_keywords",
  modelOverride: "model_override", // auto | haiku | sonnet
  botPaused: "bot_paused", // 0 | 1
  disabledTools: "disabled_tools", // comma-separated tool names turned off from the dashboard
  temperature: "temperature", // LLM sampling temperature 0-1; empty = provider default
  monthlyBudget: "monthly_budget", // USD cap for monthly AI spend; empty = no cap
  learnedLessons: "learned_lessons", // JSON array of rules distilled from owner takeovers
  twilioHandoffContentSid: "twilio_handoff_content_sid", // HSM del aviso de handoff (fallback del secret)
  autonomyLevel: "autonomy_level", // flywheel: manual (default) | copilot (auto-aplica lo seguro de noche)
  // BYO-LLM (dashboard "Modelo de IA"): the owner plugs their own provider,
  // API key and/or concrete model. Empty = the instance's env defaults.
  llmProvider: "llm_provider", // "" (auto) | anthropic | openai
  llmApiKey: "llm_api_key", // legacy; never read or written by the application
  llmModel: "llm_model", // concrete model id; empty = auto tiers (fast⇄smart)
  llmFastModel: "llm_fast_model",
  llmSmartModel: "llm_smart_model",
  llmFallbackProvider: "llm_fallback_provider",
  llmFallbackModel: "llm_fallback_model",
  llmTimeoutMs: "llm_timeout_ms",
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

/** Legacy credential names for cleanup only. Storage in D1 is forbidden. */
export const LLM_API_KEY_SETTINGS = {
  google: "llm_api_key_google",
  openrouter: "llm_api_key_openrouter",
  anthropic: "llm_api_key_anthropic",
  openai: "llm_api_key_openai",
  xai: "llm_api_key_xai",
} as const;

interface SettingRow {
  key: string;
  value: string;
}

export class SettingsRepo {
  constructor(private readonly db: Db) {}

  async get(key: string): Promise<string | null> {
    const row = await this.db.first<SettingRow>(
      "SELECT value FROM settings WHERE key = ?",
      [key],
    );
    return row?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    if (key.startsWith("llm_")) throw new Error("LLM configuration must use Worker variables and secrets");
    await this.db.run(
      `INSERT INTO settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, Date.now()],
    );
  }

  async setMany(values: Record<string, string>): Promise<void> {
    const entries = Object.entries(values);
    if (entries.some(([key]) => key.startsWith("llm_"))) throw new Error("LLM configuration must use Worker variables and secrets");
    if (!entries.length) return;
    const now = Date.now();
    await this.db.d1.batch(entries.map(([key, value]) => this.db.d1.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
    ).bind(key, value, now)));
  }

  async all(): Promise<Record<string, string>> {
    const rows = await this.db.all<SettingRow>(
      "SELECT key, value FROM settings WHERE substr(key, 1, 4) <> 'llm_'",
    );
    const out: Record<string, string> = {};
    for (const row of rows) {
      out[row.key] = row.value;
    }
    return out;
  }
}
