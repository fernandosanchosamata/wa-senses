import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { CommerceRepo } from "../commerce/repo";

export function catalogQueryTool(env: Env) {
  return tool({
    description:
      "Consulta servicios activos y tarifas en el catálogo estructurado D1. Los precios nunca proceden de RAG. Usa los IDs devueltos para cotizar. Un campo null o block requiere confirmación, no inventes su valor. Sin coincidencias no afirmes inexistencia: solicita aclaración o revisión humana.",
    inputSchema: z.object({
      query: z.string().min(1),
    }),
    execute: async ({ query }) => {
      try {
        const matches = await new CommerceRepo(env).search(query);
        return {status:matches.length ? 'found' : 'not_found',source:'catalog',matches};
      } catch {
        return {status:'error',source:'catalog',matches:[],message:'No se pudo consultar el catálogo. No cotices desde documentos o memoria; solicita revisión.'};
      }
    },
  });
}
