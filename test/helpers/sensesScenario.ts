/**
 * Aislated harness for the SENSES conversational replay.
 *
 * It boots a local Miniflare D1, seeds the same catalog/settings shape as
 * production, and runs the REAL `SupportAgent.processBuffer()` with:
 * - `understandConversation` replaced by a deterministic per-turn interpretation,
 * - `runLlmTurn` replaced by a canned reply,
 * - the channel adapter replaced by a capture outbox.
 *
 * No message is sent to a real channel and no production data is touched.
 */
import { vi } from "vitest";

type CapturedSend = {
  channel: string;
  channelUserId: string;
  chunks: string[];
  interChunkDelayMs?: number;
};

export type QueuedUnderstanding = {
  intent: string;
  answeredField?: string;
  clarification?: string | null;
  action?: {
    kind: string;
    targetId?: string | null;
    query?: string | null;
    evidence?: string;
    confidence?: "high" | "uncertain";
  };
  facts?: Record<string, string>;
};

const harnessState = vi.hoisted(() => ({
  outbox: [] as CapturedSend[],
  understandingQueue: [] as QueuedUnderstanding[],
  llmQueue: [] as unknown[],
  llmCalls: [] as unknown[],
  llmErrors: [] as string[],
  interpretMs: null as number | null,
  generateMs: null as number | null,
  attempts: [] as Array<{ phase: string; finishReason: string; steps: number }>,
  knowledgeInjected: false,
  knowledgeCalls: [] as unknown[],
  knowledge: undefined as unknown,
}));

vi.mock("../../src/media/incoming", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/media/incoming")>(),
  prepareImageMessage: async () => ({ role: "user", content: [
    { type: "image", mediaType: "image/png", image: Uint8Array.from(Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64")) },
  ] }),
}));

vi.mock("agents", () => ({
  Agent: class {
    state: any;
    env: any;
    constructor(_ctx: unknown, env: any) {
      this.env = env;
    }
    setState(next: any) {
      this.state = next;
    }
  },
}));

vi.mock("../../src/replies/sender", () => ({
  chunkDelayMs: () => 0,
  sendChunkedReply: async () => {},
  pickAdapter: () => ({
    sendReply: async (request: CapturedSend) => {
      harnessState.outbox.push(request);
    },
  }),
}));

// `EVAL_MODE=live` (only set by the eval runner) keeps the real model and the
// real interpreter. Every other suite gets the deterministic scripted path.
// The check is inlined in each factory because `vi.mock` factories run before
// this module body evaluates (a shared top-level const would be in TDZ).

vi.mock("../../src/llm/runTurn", async (importOriginal) => {
  function recordKnowledge(system: unknown) {
    const source = harnessState.knowledge as { system?: string } | null;
    if (source?.system && Array.isArray(system) &&
        system.some(message => message.role === "system" && message.content === source.system)) {
      harnessState.knowledgeInjected = true;
    }
  }
  if (process.env.EVAL_MODE === "live") {
    const real = await importOriginal<typeof import("../../src/llm/runTurn")>();
    const { FREE_MODEL_MS } = await import("../../scripts/eval/free-fallback");
    return { ...real, runLlmTurn: async (args: Parameters<typeof real.runLlmTurn>[0]) => {
      recordKnowledge(args.system);
      const started = Date.now();
      try {
        return await real.runLlmTurn({
          ...args,
          timeoutMs: process.env.EVAL_GEMINI === "1" ? 120_000 : process.env.EVAL_FREE === "1" ? FREE_MODEL_MS : args.timeoutMs,
          onAttempt: event => harnessState.attempts.push(event),
        });
      } finally {
        harnessState.generateMs = (harnessState.generateMs ?? 0) + Date.now() - started;
      }
    } };
  }
  return {
    isReadOnlyTool: (name: string) => ['searchKb', 'catalogQuery', 'getPaymentStatus'].includes(name),
    runLlmTurn: vi.fn(async (args: unknown) => {
      recordKnowledge((args as { system?: unknown }).system);
      harnessState.attempts.push({ phase: "simulated", steps: 0, finishReason: "scripted" });
      harnessState.llmCalls.push(args);
      const next = harnessState.llmQueue.shift();
      if (next === undefined) {
        harnessState.llmErrors.push("unexpected_llm_call");
        throw new Error("Unexpected LLM call in deterministic scenario");
      }
      return typeof next === "function" ? (next as (a: unknown) => unknown)(args) : next;
    }),
  };
});

vi.mock("../../src/llm/knowledge-context", () => ({
  knowledgeForTurn: vi.fn(async () => {
    harnessState.knowledgeCalls.push(true);
    return harnessState.knowledge;
  }),
}));

vi.mock("../../src/llm/capabilities", () => ({
  checkOpenRouterModels: vi.fn(async () => undefined),
}));

vi.mock("../../src/llm/provider", async (importOriginal) => {
  if (process.env.EVAL_MODE === "live" && process.env.EVAL_GEMINI === "1") {
    const original = await importOriginal<typeof import("../../src/llm/provider")>();
    const { geminiModel, GEMINI_BOT } = await import("../../scripts/eval/gemini");
    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
    const model = geminiModel(apiKey, GEMINI_BOT);
    return {
      ...original,
      createModel: () => ({ model, modelId: GEMINI_BOT, supportsPromptCache: false, provider: "google" }),
      fallbackModel: () => null,
      llmCredentialValues: () => [apiKey],
    };
  }
  if (process.env.EVAL_MODE === "live" && process.env.EVAL_FREE === "1") {
    const { FALLBACK_MODEL, KILO_BASE, kiloOnly } = await import("../../scripts/eval/free-fallback");
    if (kiloOnly(process.env)) {
      const original = await importOriginal<typeof import("../../src/llm/provider")>();
      const { createOpenAI } = await import("@ai-sdk/openai");
      const apiKey = process.env.KILO_API_KEY!.trim();
      const model = createOpenAI({ apiKey, baseURL: KILO_BASE,
        fetch: (...args) => globalThis.fetch(...args) }).chat(FALLBACK_MODEL);
      return {
        ...original,
        createModel: () => ({ model, modelId: FALLBACK_MODEL, supportsPromptCache: false, provider: "openai" }),
        fallbackModel: () => null,
        llmCredentialValues: () => [apiKey],
      };
    }
  }
  if (process.env.EVAL_MODE === "live" && process.env.EVAL_CLOUDFLARE === "1") {
    const original = await importOriginal<typeof import("../../src/llm/provider")>();
    const { createOpenAI } = await import("@ai-sdk/openai");
    const apiKey = process.env.CLOUDFLARE_API_TOKEN ?? "";
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
    const model = createOpenAI({ apiKey, baseURL: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1`,
      fetch: (...args) => globalThis.fetch(...args) }).chat("@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    return {
      ...original,
      createModel: () => ({ model, modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        supportsPromptCache: false, provider: "openai" }),
      fallbackModel: () => null,
      llmCredentialValues: () => [apiKey],
    };
  }
  if (process.env.EVAL_MODE === "live" && process.env.EVAL_GROQ === "1") {
    const original = await importOriginal<typeof import("../../src/llm/provider")>();
    const { createOpenAI } = await import("@ai-sdk/openai");
    const apiKey = process.env.GROQ_API_KEY ?? "";
    const model = createOpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1",
      fetch: (...args) => globalThis.fetch(...args) }).chat("openai/gpt-oss-120b");
    return {
      ...original,
      createModel: () => ({ model, modelId: "openai/gpt-oss-120b",
        supportsPromptCache: false, provider: "openai" }),
      fallbackModel: () => null,
      llmCredentialValues: () => [apiKey],
    };
  }
  if (process.env.EVAL_MODE === "live") return await importOriginal();
  return {
    createModel: () => ({
      model: {},
      modelId: "test-model",
      supportsPromptCache: false,
      provider: "openai",
    }),
    llmCredentialValues: () => [],
    fallbackModel: () => null,
  };
});

vi.mock("../../src/commerce/understanding", async (importOriginal) => {
  if (process.env.EVAL_MODE === "live") {
    const real = await importOriginal<typeof import("../../src/commerce/understanding")>();
    const { FREE_MODEL_MS } = await import("../../scripts/eval/free-fallback");
    const understandConversation: typeof real.understandConversation = async (env, db, id, state, llm) => {
      const started = Date.now();
      try {
        return await real.understandConversation(env, db, id, state, llm,
          process.env.EVAL_GEMINI === "1" ? 120_000 : process.env.EVAL_FREE === "1" ? FREE_MODEL_MS : undefined);
      } finally {
        harnessState.interpretMs = Date.now() - started;
      }
    };
    return { ...real, understandConversation };
  }
  return {
    understandConversation: vi.fn(async (_env: unknown, db: any, conversationId: string, adviceState: any) => {
    const queued = harnessState.understandingQueue.shift();
    if (!queued) return { state: adviceState };

    const last = await (db as any).first(
      "SELECT id,content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",
      [conversationId],
    ) as { id: string; content: string } | null;
    const messageId = last?.id ?? "";
    const evidence = (last?.content ?? "").slice(0, 300);

    const facts: Record<string, any> = {};
    for (const [field, value] of Object.entries(queued.facts ?? {})) {
      facts[field] = { field, value, messageId, evidence, confidence: "high" };
    }

    const action = queued.action
      ? {
          kind: queued.action.kind,
          targetId: queued.action.targetId ?? null,
          query: queued.action.query ?? null,
          evidence: queued.action.evidence ?? evidence,
          confidence: queued.action.confidence ?? "high",
        }
      : undefined;

    // The fixture can ask for "the latest presented quote" without knowing
    // the generated UUID in advance.
    if (action?.kind === "request_payment" && action.targetId === "current_quote") {
      const quote = await (db as any).first(
        "SELECT id FROM commercial_quotes WHERE conversation_id=? AND status IN ('presented','accepted') ORDER BY created_at DESC,id DESC LIMIT 1",
        [conversationId],
      ) as { id: string } | null;
      action.targetId = quote?.id ?? null;
    }

    const state = { ...adviceState };
    if (facts.patientSubject) state.patientSubject = facts.patientSubject.value;
    if (facts.visit?.value === "new" || facts.visit?.value === "returning") state.visit = facts.visit.value;
    // Mirror the production gate: the interpreter may propose a price concern,
    // but only the customer's own words can unlock the lower-price alternative.
    const priceConcernAccepted = !!facts.priceConcern &&
      validPriceConcernFact(facts.priceConcern.value, evidence);
    if (priceConcernAccepted) state.priceConcern = facts.priceConcern.value;
    if (priceConcernAccepted && facts.priceConcern.value === "explicit") {
      state.juniorRequested = true;
      state.specializationRequested = false;
    }
    if (facts.specializationRequested?.value === "true") {
      state.specializationRequested = true;
      state.juniorRequested = false;
    }
    if (facts.specializationRequested?.value === "false") state.specializationRequested = false;
    if (facts.unsure) state.unsure = facts.unsure.value === "true";
    if (facts.declined) state.declined = facts.declined.value === "true";
    if (facts.age) state.age = Number(facts.age.value);
    if (facts.audience) state.audience = facts.audience.value;
    state.evidenceMessageId = messageId;

    const understanding = {
      messageId,
      intent: queued.intent,
      answeredField: queued.answeredField ?? "none",
      pendingQuestion: null,
      clarification: queued.clarification ?? null,
      action,
      facts,
    };

    await db.run(
      "UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.commercialAdvice',json(?)) WHERE id=?",
      [JSON.stringify(state), conversationId],
    );
    await db.run(
      "UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.conversationUnderstanding',json(?)) WHERE id=?",
      [JSON.stringify(understanding), conversationId],
    );
    return { state, understanding };
    }),
  };
});

import { createTestMiniflare } from "./miniflareSetup";
import { Db } from "../../src/db/client";
import { ConversationsRepo } from "../../src/db/conversations";
import { MessagesRepo } from "../../src/db/messages";
import { SettingsRepo } from "../../src/db/settings";
import { CommerceRepo, type Offer } from "../../src/commerce/repo";
import { SupportAgent } from "../../src/agent";
import { validPriceConcernFact } from "../../src/commerce/advice";
import { readConversationState } from "../../src/commerce/conversation-state";
import type { Env } from "../../src/env";

export const SENSES_OFFERS: Array<Omit<Offer, "updated_at">> = [
  {
    id: "consulta-senior",
    name: "Consulta o sesión regular",
    category: "Senior",
    description: "Espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre los siguientes pasos.",
    modality: "Presencial",
    sessions: 1,
    includes_report: 0,
    price_minor: 9000,
    advance_minor: 5000,
    terms: "La fecha se confirma por coordinación humana.",
    source: "Fase 1",
    active: 1,
    conflict: 0,
    valid_until: null,
    audiences: "children,adolescents,adults",
    age_min: null,
    age_max: null,
    category_description: "",
  },
  {
    id: "consulta-junior",
    name: "Consulta o sesión regular",
    category: "Junior",
    description: "Espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre los siguientes pasos.",
    modality: "Presencial",
    sessions: 1,
    includes_report: 0,
    price_minor: 8000,
    advance_minor: 800,
    terms: "La fecha se confirma por coordinación humana.",
    source: "Fase 1",
    active: 1,
    conflict: 0,
    valid_until: null,
    audiences: "children,adolescents,adults",
    age_min: null,
    age_max: null,
    category_description: "",
  },
  {
    id: "consulta-master",
    name: "Consulta o sesión regular",
    category: "Máster",
    description: "Espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre los siguientes pasos.",
    modality: "Presencial",
    sessions: 1,
    includes_report: 0,
    price_minor: 12000,
    advance_minor: 1200,
    terms: "La fecha se confirma por coordinación humana.",
    source: "Fase 1",
    active: 1,
    conflict: 0,
    valid_until: null,
    audiences: "children,adolescents,adults",
    age_min: null,
    age_max: null,
    category_description: "",
  },
];

export interface SensesScenario {
  mf: Awaited<ReturnType<typeof createTestMiniflare>>;
  env: Env;
  db: Db;
  conversationId: string;
  channelUserId: string;
  agent: any;
  dispose: () => Promise<void>;
}

export async function createSensesScenario(options?: { channelUserId?: string; snapshot?: {settings: Record<string,string>; offers: typeof SENSES_OFFERS} }): Promise<SensesScenario> {
  const mf = await createTestMiniflare();
  const env = {
    DB: await mf.getD1Database("DB"),
    BOT_NAME: "Asistente Senses",
    BUSINESS_NAME: "Senses Psicólogos",
    BOT_LANGUAGE: "es",
    BOT_TIER: "pro",
    BUSINESS_TIMEZONE: "America/Lima",
    BUFFER_SECONDS: "1",
    DASHBOARD_BASE_URL: "https://example.test",
    OWNER_EMAIL: "owner@example.test",
    DASHBOARD_PASSWORD: "test",
    KB_REINDEX_TOKEN: "test",
    KB: { query: vi.fn(), upsert: vi.fn(), deleteByIds: vi.fn() },
    AI: { run: vi.fn() },
    ...liveBindings(),
  } as unknown as Env;

  const db = new Db(env.DB);
  const settings = new SettingsRepo(db);
  await settings.setMany({
    business_name: "Senses Psicólogos",
    bot_name: "Asistente Senses",
    business_timezone: "America/Lima",
    business_context: "SENSES brinda orientación y acompañamiento psicológico.",
    custom_instructions: "Explica el servicio antes de presentar el precio. No ofrezcas una alternativa económica sin objeción o solicitud explícita.",
    commercial_payment_instructions: "Yape: 900 000 000\nTitular: Senses Psicólogos",
    commercial_payment_recipient: "Senses Psicólogos",
    buffer_seconds: "1",
    ...options?.snapshot?.settings,
  });

  const repo = new CommerceRepo(env);
  for (const offer of options?.snapshot?.offers ?? SENSES_OFFERS) await repo.save(offer);

  const channelUserId = options?.channelUserId ?? "opaque::senses::fase1";
  const conversation = await new ConversationsRepo(db).getOrCreate("zernio", channelUserId, "Paciente de prueba");
  const agent = new (SupportAgent as any)({}, env);
  agent.setState({
    ...agent.initialState,
    conversationId: conversation.id,
    channel: "zernio",
    channelUserId,
  });

  return {
    mf,
    env,
    db,
    conversationId: conversation.id,
    channelUserId,
    agent,
    dispose: async () => {
      await mf.dispose();
    },
  };
}

/** Real-provider bindings for `EVAL_MODE=live`; ignored by scripted tests. */
function liveBindings(): Record<string, string> {
  if (process.env.EVAL_MODE !== "live") return {};
  const keys = [
    "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "XAI_API_KEY", "GOOGLE_API_KEY",
    "OPENROUTER_API_KEY", "LLM_PROVIDER", "LLM_FALLBACK_PROVIDER", "LLM_FALLBACK_MODEL",
    "ANTHROPIC_MODEL_FAST", "ANTHROPIC_MODEL_SMART", "OPENAI_MODEL_FAST", "OPENAI_MODEL_SMART",
    "ANTHROPIC_BASE_URL", "OPENAI_BASE_URL", "OPENROUTER_BASE_URL",
    "OPENROUTER_MODEL_FAST", "OPENROUTER_MODEL_SMART",
  ];
  const picked: Record<string, string> = { TURN_TRACE: "1" };
  for (const key of keys) {
    const value = process.env[key];
    if (value) picked[key] = value;
  }
  const provider = process.env.LLM_PROVIDER ??
    (process.env.OPENROUTER_API_KEY ? "openrouter" :
      process.env.EVAL_MODEL || (!process.env.ANTHROPIC_API_KEY && process.env.OPENAI_API_KEY) ? "openai" : "anthropic");
  picked.LLM_PROVIDER = provider;
  if (provider === "openrouter") {
    picked.OPENROUTER_MODEL_FAST = process.env.EVAL_MODEL ?? process.env.OPENROUTER_MODEL_FAST ?? "openai/gpt-4.1-mini";
    picked.OPENROUTER_MODEL_SMART = process.env.EVAL_MODEL ?? process.env.OPENROUTER_MODEL_SMART ?? picked.OPENROUTER_MODEL_FAST;
  } else if (process.env.EVAL_MODEL && provider === "openai") {
    picked.OPENAI_MODEL_FAST = process.env.EVAL_MODEL;
    picked.OPENAI_MODEL_SMART = process.env.EVAL_MODEL;
    picked.LLM_PROVIDER = "openai";
  }
  return picked;
}

export interface TurnOptions {
  understanding?: QueuedUnderstanding;
  llmReply?: string;
  /**
   * Solo modo simulado: el modelo "decide" ejecutar esta herramienta antes de
   * responder. Si la herramienta ya no está disponible para el turno (por
   * ejemplo, `captureLead` en un flujo comercial corregido), la llamada se
   * omite: el escenario mide la decisión del agente, no fuerza la herramienta.
   */
  llmTool?: { name: string; input: Record<string, unknown> };
  knowledge?: unknown;
}

export interface ObservedQuote {
  id: string;
  offerId: string;
  offerVersion: number;
  status: string;
}

export interface ObservedTicket {
  id: string;
  category: string | null;
  status: string;
}

export interface TurnResult {
  reply: string;
  sends: CapturedSend[];
  llmCalled: boolean;
  knowledgeCalled: boolean;
  knowledgeInjected: boolean;
  interpretMs?: number | null;
  generateMs?: number | null;
  attempts: typeof harnessState.attempts;
  assistantToolCalls: unknown[];
  payments: number;
  quotes: number;
  /** Leads acumulados en la conversación tras el turno. */
  leads: number;
  /** Snapshot after the turn; empty when the turn skipped before state init. */
  pendingKind: string | null;
  pendingOfferId: string | null;
  owner: "bot" | "team" | null;
  intent: string | null;
  priceConcern: string | null;
  juniorRequested: boolean;
  quoteRows: ObservedQuote[];
  ticketRows: ObservedTicket[];
  /** Real model usage of this turn, when the model route ran (live mode). */
  modelUsed: string | null;
  tokensIn: number;
  tokensOut: number;
  tokensCached: number;
}

function lastSendText(sends: CapturedSend[]): string {
  return sends.map((send) => send.chunks.join("\n")).join("\n");
}

export async function runScenarioTurn(
  scenario: SensesScenario,
  text: string,
  options: TurnOptions = {},
): Promise<TurnResult> {
  if (process.env.EVAL_MODE === undefined &&
      (harnessState.understandingQueue.length || harnessState.llmQueue.length)) {
    throw new Error("A previous turn left queued mocks; the fixture is out of sync");
  }
  // The eval runner always queues a scripted fallback, even when a fixed route
  // answers first. Clear leftovers instead of treating them as a desync.
  harnessState.understandingQueue.length = 0;
  harnessState.llmQueue.length = 0;
  harnessState.outbox.length = 0;
  harnessState.llmCalls.length = 0;
  harnessState.llmErrors.length = 0;
  harnessState.interpretMs = harnessState.generateMs = null;
  harnessState.attempts.length = 0;
  harnessState.knowledgeCalls.length = 0;
  harnessState.knowledgeInjected = false;
  harnessState.knowledge = options.knowledge;

  if (options.understanding) harnessState.understandingQueue.push(options.understanding);
  // In live mode there is no scripted queue: the real model does the work.
  if (options.llmReply !== undefined && process.env.EVAL_MODE !== "live") {
    const replyText = options.llmReply;
    if (options.llmTool) {
      const toolSpec = options.llmTool;
      harnessState.llmQueue.push(async (args: any) => {
        const toolCallsMade: Array<{ toolName: string; input: unknown }> = [];
        const selected = args?.tools?.[toolSpec.name];
        if (typeof selected?.execute === "function") {
          args.onToolStart?.(toolSpec.name,toolSpec.input);
          await selected.execute(toolSpec.input);
          toolCallsMade.push({ toolName: toolSpec.name, input: toolSpec.input });
        }
        return {
          text: replyText,
          inputTokens: 1,
          outputTokens: 1,
          cachedTokens: 0,
          toolCallCount: toolCallsMade.length,
          toolCallsMade,
        };
      });
    } else {
      harnessState.llmQueue.push({
        text: replyText,
        inputTokens: 1,
        outputTokens: 1,
        cachedTokens: 0,
        toolCallCount: 0,
        toolCallsMade: [],
      });
    }
  }

  scenario.agent.setState({
    ...scenario.agent.state,
    pendingMessages: [{ text, receivedAt: Date.now() }],
  });
  const before = await scenario.db.first<{ id: number }>(
    "SELECT COALESCE(MAX(rowid),0) AS id FROM messages WHERE conversation_id=?", [scenario.conversationId],
  );
  await scenario.agent.processBuffer();

  const sends = [...harnessState.outbox];
  const assistant = await scenario.db.first<{
    tool_calls: string | null; model_used: string | null;
    input_tokens: number | null; output_tokens: number | null; cached_input_tokens: number | null;
  }>(
    "SELECT tool_calls,model_used,input_tokens,output_tokens,cached_input_tokens FROM messages WHERE conversation_id=? AND role='assistant' AND rowid>? ORDER BY rowid DESC LIMIT 1",
    [scenario.conversationId, before?.id ?? 0],
  );
  let assistantToolCalls: unknown[] = [];
  try {
    assistantToolCalls = JSON.parse(assistant?.tool_calls ?? "[]");
  } catch {
    assistantToolCalls = [];
  }
  const payments = await scenario.db.first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM commercial_payments WHERE conversation_id=?",
    [scenario.conversationId],
  );
  const quotes = await scenario.db.first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM commercial_quotes WHERE conversation_id=?",
    [scenario.conversationId],
  );
  const quoteRows = await scenario.db.all<{ id: string; offer_id: string; offer_version: number; status: string }>(
    "SELECT id,offer_id,offer_version,status FROM commercial_quotes WHERE conversation_id=? ORDER BY created_at,id",
    [scenario.conversationId],
  );
  const ticketRows = await scenario.db.all<{ id: string; category: string | null; status: string }>(
    "SELECT id,category,status FROM tickets WHERE conversation_id=?",
    [scenario.conversationId],
  );
  const leadCount = await scenario.db.first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM leads WHERE conversation_id=?",
    [scenario.conversationId],
  );
  const state = await readConversationState(scenario.db, scenario.conversationId);

  return {
    reply: lastSendText(sends),
    sends,
    llmCalled: harnessState.llmCalls.length > 0 || !!assistant?.model_used,
    interpretMs: harnessState.interpretMs,
    generateMs: harnessState.generateMs,
    attempts: [...harnessState.attempts],
    knowledgeInjected: harnessState.knowledgeInjected,
    knowledgeCalled: harnessState.knowledgeCalls.length > 0,
    assistantToolCalls,
    payments: payments?.n ?? 0,
    quotes: quotes?.n ?? 0,
    leads: leadCount?.n ?? 0,
    pendingKind: state?.pending?.kind ?? null,
    pendingOfferId: state?.pending?.offerId ?? null,
    owner: state?.owner?.kind ?? null,
    intent: state?.interpretation?.intent ?? null,
    priceConcern: state?.recommendation?.priceConcern ?? null,
    juniorRequested: state?.recommendation?.juniorRequested === true,
    quoteRows: quoteRows.map(row => ({
      id: row.id, offerId: row.offer_id, offerVersion: row.offer_version, status: row.status,
    })),
    ticketRows,
    modelUsed: assistant?.model_used ?? null,
    tokensIn: assistant?.input_tokens ?? 0,
    tokensOut: assistant?.output_tokens ?? 0,
    tokensCached: assistant?.cached_input_tokens ?? 0,
  };
}

/** A presented senior quote for the negative cases that start after a proposal. */
export async function seedPresentedSeniorQuote(scenario: SensesScenario, at = Date.now() - 60_000): Promise<string> {
  const repo = new CommerceRepo(scenario.env);
  const quote = await repo.quote(scenario.conversationId, "consulta-senior");
  if (!("quoteId" in quote)) throw new Error(`could not seed quote: ${JSON.stringify(quote)}`);
  await scenario.db.run("UPDATE commercial_quotes SET created_at=? WHERE id=?", [at, quote.quoteId]);
  const presentation = `Consulta o sesión regular (presencial) cuesta S/ 90.00. Puedes dar un adelanto de S/ 50.00 y quedaría un saldo de S/ 40.00.`;
  await new MessagesRepo(scenario.db).append(scenario.conversationId, "assistant", presentation, {
    createdAt: at + 100,
    toolCalls: [{ toolName: "quoteService", quoteId: quote.quoteId, status: "presented" }],
  });
  return quote.quoteId;
}

/** Adapter capture used by tests that run non-agent flows (e.g. the cron). */
export function captureOutbox(): CapturedSend[] {
  return harnessState.outbox;
}

export function clearCaptureOutbox(): void {
  harnessState.outbox.length = 0;
}
