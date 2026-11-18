import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";

export interface SearchKbResult {
  title: string;
  content: string;
  score: number;
}

export async function searchKnowledge(env: Env, query: string) {
  try {
    const embedding = await env.AI.run("@cf/baai/bge-m3", { text: query });
    const vec = (embedding as { data?: number[][] }).data?.[0];
    if (!Array.isArray(vec)) throw new Error("embedding shape unexpected");
    const matches = await env.KB.query(vec, { topK: 5, returnMetadata: "all" });
    const results: SearchKbResult[] = (matches.matches ?? []).flatMap(m => {
      const content = m.metadata?.content;
      if (typeof content !== "string" || !content.trim()) return [];
      return [{ title: typeof m.metadata?.title === "string" ? m.metadata.title : "", content, score: m.score ?? 0 }];
    });
    if (matches.matches?.length && !results.length) throw new Error("knowledge matches missing content");
    return { status: results.length ? "found" as const : "not_found" as const, results };
  } catch {
    // Do not expose provider responses or credentials through tool results.
    return { status: "error" as const, error: "transient" as const, message: "No se pudo consultar el conocimiento. No implica que el producto no exista.", results: [] as SearchKbResult[] };
  }
}

export function searchKbTool(env: Env) {
  return tool({
    description:
      "Consulta el conocimiento del panel sobre productos, precios y datos del negocio. Lee el contenido recuperado y comprueba su relevancia; el score no es una certeza de disponibilidad. Sin coincidencias o con error no puedes afirmar que un producto no se vende.",
    inputSchema: z.object({
      query: z.string().min(2).describe("Pregunta o tema a buscar"),
    }),
    execute: async ({ query }) => searchKnowledge(env, query),
  });
}
