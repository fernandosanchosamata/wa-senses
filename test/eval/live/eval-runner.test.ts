/**
 * Eval en proceso (Fase 6, etapa 3).
 *
 * Este archivo NO corre en `pnpm test`: vive fuera del `include` de Vitest y se
 * lanza con `pnpm eval:critical` o `pnpm eval:live`. Usa el harness aislado de
 * SENSES (D1 Miniflare + salida capturada), así que no toca canales ni datos
 * productivos.
 *
 * - `EVAL_MODE=critical` (default): intérprete y modelo simulados, gratis.
 * - `EVAL_MODE=live`: modelo real + juez opcional + tope duro de gasto.
 */
import { describe, it, expect } from "vitest";
import { runEvalBatch } from "../../../scripts/eval/runner";

const mode = process.env.EVAL_MODE === "live" ? "live" : "critical";

describe(`eval ${mode}`, () => {
  it(`corre la batería SENSES y publica el reporte (${mode})`, async () => {
    const { gate } = await runEvalBatch({ mode, runId: process.env.EVAL_RUN_ID });
    expect(gate.reasons).toEqual([]);
  }, 900_000);
});
