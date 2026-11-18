import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { catalog } from "../../member/config.local";
import { searchKnowledge } from "./searchKb";

export function catalogQueryTool(env: Env) {
  return tool({
    description:
      "Busca productos por nombre, descripción o SKU. Si el catálogo estructurado no encuentra coincidencias, consulta automáticamente el conocimiento del panel. Lee también knowledge.results: matches vacío no significa que el negocio no venda el producto.",
    inputSchema: z.object({
      query: z.string().min(1),
    }),
    execute: async ({ query }) => {
      const q = query.toLowerCase().trim();
      const matches = catalog
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.description?.toLowerCase().includes(q) ?? false) ||
            (p.sku?.toLowerCase() === q),
        )
        .slice(0, 5);
      if (matches.length) return { status: "found" as const, source: "catalog" as const, matches };
      const knowledge = await searchKnowledge(env, query);
      return { status: knowledge.status, source: "knowledge" as const, matches, knowledge,
        message: "Lee los documentos recuperados. Sin coincidencias o con error, no confirmes ni niegues disponibilidad o precio; pide una aclaración o ayuda humana." };
    },
  });
}
