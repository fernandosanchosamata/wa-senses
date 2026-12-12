import { defineConfig, configDefaults } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Configuración del eval en proceso (Fase 6, etapa 3).
 *
 * Separada de `vitest.config.ts` a propósito: `pnpm test` no debe ejecutar la
 * batería (que crea un D1 por escenario y escribe reportes). Solo
 * `pnpm eval:critical` / `pnpm eval:live` la lanzan, vía
 * `scripts/eval/run.ts`.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "cloudflare:workers": path.resolve(HERE, "test/stubs/cloudflare-workers.ts"),
      "cloudflare:email": path.resolve(HERE, "test/stubs/cloudflare-email.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["test/eval/live/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "**/._*"],
    pool: "forks",
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 900_000,
    hookTimeout: 60_000,
  },
});
