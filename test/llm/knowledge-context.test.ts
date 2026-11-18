import { expect, it, vi } from "vitest";
import { knowledgeForTurn } from "../../src/llm/knowledge-context";

it("refreshes evidence independently of repeated questions and old negative replies", async () => {
  const env: any = { AI: { run: vi.fn(async () => ({ data: [[0.1]] })) }, KB: { query: vi.fn(async () => ({ matches: [{ score: 0.54, metadata: { title: "Campaña", content: "Colibrí Violeta: ERALDO-7429" } }] })) } };
  for (let i = 0; i < 2; i++) {
    const current = await knowledgeForTurn(env, "¿Cuál es la campaña de prueba?", true);
    expect(current?.result.status).toBe("found");
    expect(current?.system).toContain("ERALDO-7429");
    expect(current?.system).toContain("no escales solo por repetición");
  }
  expect(env.KB.query).toHaveBeenCalledTimes(2);
});

it("respects disabled knowledge and does not search image URLs", async () => {
  expect(await knowledgeForTurn({} as any, "campaña", false)).toBeNull();
  expect(await knowledgeForTurn({} as any, "[IMAGE_URL:https://private.example/image]", true)).toBeNull();
});

it("still supplies an explicit failure signal without fabricating evidence", async () => {
  const result = await knowledgeForTurn({} as any, "alfombra", true);
  expect(result?.result).toMatchObject({ status: "error", results: [] });
  expect(result?.system).toContain("no demuestra inexistencia");
});
