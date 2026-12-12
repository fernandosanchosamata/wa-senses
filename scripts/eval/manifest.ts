import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { EvalManifest } from "./report";

/**
 * Manifiesto de una corrida: qué se ejecutó y con qué insumos.
 *
 * Los hashes son de *fuente* (prompt, política comercial y batería), no del
 * texto renderizado: cambian cuando cambia el código que los produce, que es lo
 * que interesa para comparar dos corridas.
 */

const REPO_ROOT = process.cwd();

export function sha256(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 16);
}

function hashFile(relative: string): string {
  try {
    return sha256(readFileSync(path.resolve(REPO_ROOT, relative)));
  } catch {
    return "missing";
  }
}

function hashDir(relative: string): string {
  const root = path.resolve(REPO_ROOT, relative);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir).sort()) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else files.push(full);
    }
  };
  try {
    walk(root);
  } catch {
    return "missing";
  }
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(path.relative(root, file).replace(/\\/g, "/"));
    hash.update(readFileSync(file));
  }
  return hash.digest("hex").slice(0, 16);
}

function git(args: string[]): string {
  try {
    return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

export function buildManifest(input: {
  models: { provider: string; interpret: string; generate: string; judge: string | null };
  catalog: unknown;
}): EvalManifest {
  let appVersion = "0.0.0";
  try {
    appVersion = JSON.parse(readFileSync(path.resolve(REPO_ROOT, "package.json"), "utf8")).version ?? appVersion;
  } catch { /* keep default */ }

  const commit = git(["rev-parse", "--short", "HEAD"]) || "unknown";
  const dirty = git(["status", "--porcelain"]) !== "";

  return {
    version: 1,
    commit,
    dirty,
    promptHash: sha256(
      hashFile("src/agent.ts") +
      hashFile("scripts/eval-bot-live.ts") +
      hashFile("src/system-prompt.ts") +
      hashFile("src/settings-loader.ts") +
      hashFile("src/businessContext.ts"),
    ),
    policyVersion: hashDir("src/commerce"),
    catalogHash: sha256(JSON.stringify(input.catalog)),
    scenariosHash: sha256(
      hashFile("scripts/eval/senses-scenarios.ts") +
      hashFile("scripts/eval/knowledge.ts") +
      hashFile("scripts/eval/diagnostics.ts") +
      (input.models.provider === "gemini" ? hashFile("scripts/eval/gemini.ts") : "") +
      hashFile("test/fixtures/eval-scenarios.json"),
    ),
    models: input.models,
    appVersion,
  };
}
