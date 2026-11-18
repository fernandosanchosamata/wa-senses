import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
const send = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("agents", () => ({ Agent: class {
  state: any; env: any;
  constructor(_ctx: unknown, env: any) { this.env = env; }
  setState(state: any) { this.state = state; }
} }));
vi.mock("../../src/replies/sender", () => ({ pickAdapter: () => ({ sendReply: send }) }));
vi.mock("../../src/llm/runTurn", () => ({ runLlmTurn: vi.fn(async () => { throw new Error("Unexpected LLM call in collection"); }) }));
import { runLlmTurn } from "../../src/llm/runTurn";
import { SupportAgent } from "../../src/agent";
import { createTestMiniflare } from "../helpers/miniflareSetup";
import { Db } from "../../src/db/client";
import { ConversationsRepo } from "../../src/db/conversations";
import { LeadsRepo } from "../../src/db/leads";
let mf: Awaited<ReturnType<typeof createTestMiniflare>>, env: any, id: string, agent: any;
beforeAll(async () => { mf = await createTestMiniflare(); env = { DB: await mf.getD1Database("DB"), ANTHROPIC_API_KEY: "not-a-real-key", BOT_LANGUAGE: "es", BOT_TIER: "pro", BOT_NAME: "SENSES", BUSINESS_NAME: "Senses", BUFFER_SECONDS: "12" }; });
afterAll(async () => mf?.dispose());
beforeEach(async () => {
  send.mockClear(); vi.mocked(runLlmTurn).mockClear();
  await env.DB.exec("DELETE FROM messages; DELETE FROM leads; DELETE FROM conversations;");
  id = (await new ConversationsRepo(new Db(env.DB)).getOrCreate("zernio", "opaque::account", "Fernando")).id;
  agent = new (SupportAgent as any)({}, env);
  agent.setState({ ...agent.initialState, conversationId: id, channel: "zernio", channelUserId: "opaque::account" });
});
async function message(text: string) {
  agent.setState({ ...agent.state, pendingMessages: [{ text, receivedAt: Date.now() }] });
  await agent.processBuffer();
  return (send.mock.calls.at(-1) as any)[0].chunks.join(" ") as string;
}

it("completes collection without an LLM, reuses corrected data and saves one lead", async () => {
  const first = await message("Quiero contratar orientación vocacional para mi hija");
  expect(first).toBe("¿Te registro como Fernando?");
  expect(first.match(/¿/g)).toHaveLength(1);
  expect(await message("Me llamo Ana")).toContain("este mismo WhatsApp");
  expect(await message("por este WhatsApp")).toContain("Confirmas que registremos");
  expect(await message("sí")).toContain("quedó registrado");
  expect(runLlmTurn).not.toHaveBeenCalled();
  const leads = await new LeadsRepo(new Db(env.DB)).list(10);
  expect(leads).toHaveLength(1);
  expect(leads[0]).toMatchObject({ name: "Ana", contact: "WhatsApp de esta conversación", channel_user_id: "opaque::account" });
});

it("general interest only asks service and refusal does not create a lead", async () => {
  expect(await message("escuché la charla pasada y estoy interesado")).toBe("¿Sobre qué servicio o programa te gustaría recibir información?");
  expect(await message("No quiero compartir mis datos")).toContain("sin continuar");
  expect(await new LeadsRepo(new Db(env.DB)).list(10)).toHaveLength(0);
  expect(runLlmTurn).not.toHaveBeenCalled();
});

it("does not retry a failed send by producing a second response with the LLM", async () => {
  send.mockRejectedValueOnce(new Error("delivery failed"));
  await expect(message("Quiero contratar orientación vocacional")).rejects.toThrow("delivery failed");
  expect(send).toHaveBeenCalledTimes(1);
  expect(runLlmTurn).not.toHaveBeenCalled();
});

it("does not send a claimed success when the model ignored a rejected capture", async () => {
  vi.mocked(runLlmTurn).mockImplementationOnce(async args => {
    const result = await args.tools.captureLead.execute({ name: "Fernando", contact: "999000111", intent: "servicios" });
    expect(result.error).toBe("contact_details_pending");
    return { text: "Ya he registrado tu interés", inputTokens: 1, outputTokens: 1, cachedTokens: 0, toolCallCount: 1, toolCallsMade: [{ toolName: "captureLead", input: {} }] };
  });
  const reply = await message("hola");
  expect(reply).toContain("Aún no he registrado");
  expect(reply).not.toContain("Ya he registrado");
  expect(await new LeadsRepo(new Db(env.DB)).list(10)).toHaveLength(0);
});
