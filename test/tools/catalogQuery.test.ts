import { describe, it, expect, vi } from "vitest";

// Mock the member config import
vi.mock("../../member/config.local", () => ({
  catalog: [
    { name: "Concha", price: 25, description: "Pan dulce clásico" },
    { name: "Pan de muerto", price: 45, description: "Solo en temporada" },
  ],
}));

import { catalogQueryTool } from "../../src/tools/catalogQuery";

describe("catalogQueryTool", () => {
  it("automatically retrieves panel knowledge when a product is absent from the file catalog", async () => {
    const env: any = { AI: { run: vi.fn(async () => ({ data: [[0.2]] })) }, KB: { query: vi.fn(async () => ({ matches: [{ score: 0.61, metadata: { title: "Productos", content: "Alfombra: S/15. Rodillera: S/55." } }] })) } };
    const result = await catalogQueryTool(env).execute!({ query: "alfombra" }, {} as any);
    expect(result).toMatchObject({ status: "found", source: "knowledge", matches: [], knowledge: { results: [{ content: "Alfombra: S/15. Rodillera: S/55." }] } });
    expect(env.KB.query).toHaveBeenCalledWith([0.2], { topK: 5, returnMetadata: "all" });
  });

  it("reports no evidence separately from search failure", async () => {
    const env: any = { AI: { run: async () => ({ data: [[0.2]] }) }, KB: { query: vi.fn(async () => ({ matches: [] })) } };
    expect(await catalogQueryTool(env).execute!({ query: "desconocido" }, {} as any)).toMatchObject({ status: "not_found", source: "knowledge" });
    env.KB.query.mockRejectedValue(new Error("provider secret"));
    const result = await catalogQueryTool(env).execute!({ query: "desconocido" }, {} as any);
    expect(result).toMatchObject({ status: "error", knowledge: { error: "transient" } });
    expect(JSON.stringify(result)).not.toContain("provider secret");
  });
  it("returns matching products by fuzzy name", async () => {
    const tool = catalogQueryTool({} as any);
    const result = (await tool.execute!({ query: "concha" }, {} as any)) as {
      matches: { name: string; price: number; description?: string; sku?: string }[];
    };
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].name).toBe("Concha");
  });

  it("returns empty matches when nothing matches", async () => {
    const tool = catalogQueryTool({} as any);
    const result = (await tool.execute!({ query: "xyzabc" }, {} as any)) as {
      matches: { name: string; price: number; description?: string; sku?: string }[];
    };
    expect(result.matches).toHaveLength(0);
  });
});
