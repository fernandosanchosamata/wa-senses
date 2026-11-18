import { egressFetch } from "../http/egress";

export async function checkOpenRouterModels(ids: string[], requireImages = false): Promise<void> {
  if (!ids.length) return;
  const response = await egressFetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("No se pudo verificar el catálogo de OpenRouter");
  const catalog = await response.json() as { data?: { id: string; supported_parameters?: string[]; architecture?: { input_modalities?: string[] } }[] };
  for (const id of new Set(ids)) {
    const entry = catalog.data?.find(m => m.id === id);
    if (!entry) throw new Error(`OpenRouter: modelo no disponible en catálogo (${id})`);
    if (!entry.supported_parameters?.includes("tools")) throw new Error(`OpenRouter: el modelo no anuncia soporte para herramientas (${id})`);
    if (requireImages && !entry.architecture?.input_modalities?.includes("image")) throw new Error(`OpenRouter: el modelo no admite imágenes (${id})`);
  }
}
