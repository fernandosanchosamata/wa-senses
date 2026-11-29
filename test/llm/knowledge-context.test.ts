import { expect, it, vi } from "vitest";
import { knowledgeForTurn, knowledgeQuery } from "../../src/llm/knowledge-context";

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

it('retrieves the customer topic for a short follow-up without reinforcing assistant mistakes', async () => {
  const history = [
    {role:'user',content:'Es para mi hijo de 9 años; en el colegio dicen que se distrae.'},
    {role:'assistant',content:'Toda evaluación exige orientación previa y es presencial.'},
    {role:'owner',content:'Dato interno que no debe guiar la búsqueda'},
    {role:'user',content:'explícame'},
  ];
  const env:any={AI:{run:vi.fn(async()=>({data:[[0.1]]}))},KB:{query:vi.fn(async()=>({matches:[]}))}};
  const result=await knowledgeForTurn(env,'explícame',true,history);
  expect(result?.query).toContain('mi hijo de 9 años');
  expect(result?.query).toContain('Consulta actual: explícame');
  expect(result?.query).not.toContain('orientación previa');
  expect(result?.query).not.toContain('Dato interno');
  expect(env.AI.run).toHaveBeenCalledWith('@cf/baai/bge-m3',{text:result?.query});
});

it('keeps explicit new topics independent and strips media URLs from contextual retrieval',()=>{
  const history=[{role:'user',content:'Evaluación infantil [IMAGE_URL:https://private.example/image]'}];
  expect(knowledgeQuery('¿Ofrecen terapia de pareja?',history)).toBe('¿Ofrecen terapia de pareja?');
  expect(knowledgeQuery('¿Cuánto cuesta?',history)).toContain('Evaluación infantil');
  expect(knowledgeQuery('¿Cuánto cuesta?',history)).not.toContain('private.example');
  expect(knowledgeQuery('[IMAGE_URL:https://private.example/image]',history)).toBe('');
  expect(knowledgeQuery('Explícame')).toBe('Explícame');
});
