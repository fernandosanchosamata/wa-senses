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

type QueuedUnderstanding = {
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
  knowledgeCalls: [] as unknown[],
  knowledge: undefined as unknown,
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

vi.mock("../../src/llm/runTurn", () => ({
  isReadOnlyTool: (name: string) => ['searchKb', 'catalogQuery', 'getPaymentStatus'].includes(name),
  runLlmTurn: vi.fn(async (args: unknown) => {
    harnessState.llmCalls.push(args);
    const next = harnessState.llmQueue.shift();
    if (next === undefined) {
      harnessState.llmErrors.push("unexpected_llm_call");
      throw new Error("Unexpected LLM call in deterministic scenario");
    }
    return typeof next === "function" ? (next as (a: unknown) => unknown)(args) : next;
  }),
}));

vi.mock("../../src/llm/knowledge-context", () => ({
  knowledgeForTurn: vi.fn(async () => {
    harnessState.knowledgeCalls.push(true);
    return harnessState.knowledge;
  }),
}));

vi.mock("../../src/llm/capabilities", () => ({
  checkOpenRouterModels: vi.fn(async () => undefined),
}));

vi.mock("../../src/llm/provider", () => ({
  createModel: () => ({
    model: {},
    modelId: "test-model",
    supportsPromptCache: false,
    provider: "openai",
  }),
  llmCredentialValues: () => [],
  fallbackModel: () => null,
}));

vi.mock("../../src/commerce/understanding", () => ({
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
}));

import { createTestMiniflare } from "./miniflareSetup";
import { Db } from "../../src/db/client";
import { ConversationsRepo } from "../../src/db/conversations";
import { MessagesRepo } from "../../src/db/messages";
import { SettingsRepo } from "../../src/db/settings";
import { CommerceRepo, type Offer } from "../../src/commerce/repo";
import { SupportAgent } from "../../src/agent";
import { validPriceConcernFact } from "../../src/commerce/advice";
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

export async function createSensesScenario(options?: { channelUserId?: string }): Promise<SensesScenario> {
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
  });

  const repo = new CommerceRepo(env);
  for (const offer of SENSES_OFFERS) await repo.save(offer);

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

export interface TurnOptions {
  understanding?: QueuedUnderstanding;
  llmReply?: string;
  knowledge?: unknown;
}

export interface TurnResult {
  reply: string;
  sends: CapturedSend[];
  llmCalled: boolean;
  knowledgeCalled: boolean;
  assistantToolCalls: unknown[];
  payments: number;
  quotes: number;
}

function lastSendText(sends: CapturedSend[]): string {
  return sends.map((send) => send.chunks.join("\n")).join("\n");
}

export async function runScenarioTurn(
  scenario: SensesScenario,
  text: string,
  options: TurnOptions = {},
): Promise<TurnResult> {
  if (harnessState.understandingQueue.length || harnessState.llmQueue.length) {
    throw new Error("A previous turn left queued mocks; the fixture is out of sync");
  }
  harnessState.outbox.length = 0;
  harnessState.llmCalls.length = 0;
  harnessState.llmErrors.length = 0;
  harnessState.knowledgeCalls.length = 0;
  harnessState.knowledge = options.knowledge;

  if (options.understanding) harnessState.understandingQueue.push(options.understanding);
  if (options.llmReply !== undefined) {
    harnessState.llmQueue.push({
      text: options.llmReply,
      inputTokens: 1,
      outputTokens: 1,
      cachedTokens: 0,
      toolCallCount: 0,
      toolCallsMade: [],
    });
  }

  scenario.agent.setState({
    ...scenario.agent.state,
    pendingMessages: [{ text, receivedAt: Date.now() }],
  });
  await scenario.agent.processBuffer();

  const sends = [...harnessState.outbox];
  const assistant = await scenario.db.first<{ tool_calls: string | null }>(
    "SELECT tool_calls FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",
    [scenario.conversationId],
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

  return {
    reply: lastSendText(sends),
    sends,
    llmCalled: harnessState.llmCalls.length > 0,
    knowledgeCalled: harnessState.knowledgeCalls.length > 0,
    assistantToolCalls,
    payments: payments?.n ?? 0,
    quotes: quotes?.n ?? 0,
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
