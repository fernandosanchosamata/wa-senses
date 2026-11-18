#!/usr/bin/env node
// Read-only: never send messages, write remote data, or print secret values.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const remote = process.argv.includes('--remote');
const toml = readFileSync('wrangler.toml', 'utf8');
const value = key => toml.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, 'm'))?.[1] ?? '';
let failures = 0;
function report(state, label, detail = '') {
  const styles = { ok: '\x1b[32m✓', fail: '\x1b[31m✗', pending: '\x1b[90m○' };
  if (state === 'fail') failures++;
  console.log(`${styles[state]} ${label}\x1b[0m${detail ? ` — ${detail}` : ''}`);
}
const check = (condition, label, detail = '') => report(condition ? 'ok' : 'fail', label, condition ? '' : detail);
const cli = 'node_modules/wrangler/bin/wrangler.js';
function wrangler(args) {
  return spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8', timeout: 30000, env: { ...process.env, CI: 'true' },
  });
}
console.log('Senses: verde = verificado; rojo = falta/falla; gris = pendiente/no comprobado.');
check(Number(process.versions.node.split('.')[0]) >= 22, 'Node >= 22', 'Instalar Node compatible con Wrangler.');
const installed = existsSync(cli);
check(installed, 'Dependencias instaladas', 'pnpm install --frozen-lockfile');
check(value('name') === 'wa-sensespsicologos', 'Worker Senses');
check(value('database_name') === 'senses_bot_db', 'Nombre D1 Senses');
check(value('index_name') === 'senses_bot_kb', 'Nombre Vectorize Senses');
const id = value('database_id');
const freshId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id) && id !== 'd10874ed-a9cf-4868-afbe-9e6657311b82';
check(freshId, 'UUID D1 nuevo configurado', 'Crear D1 nueva y copiar su UUID; un UUID distinto no prueba que esté vacía.');
const base = value('DASHBOARD_BASE_URL');
const validBase = /^https:\/\/wa-sensespsicologos\.[a-z0-9-]+\.workers\.dev$/.test(base);
check(validBase, 'URL propia del Worker', 'Completar subdominio en wrangler.toml.');
check(!/^(?!#).*6ad0e26189d4b73baaf2fdcb/m.test(toml), 'Sin cuenta Zernio heredada');
const member = readFileSync('member/config.local.ts', 'utf8');
check(!/Mi Negocio Ejemplo|Monterrey|Barba|minegocio\.example/.test(member), 'Sin datos de negocio de ejemplo');
const git = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
check(git.status === 0, 'Repositorio Git inicializado', 'Crear repositorio propio de Senses antes de conectar GitHub.');
report('pending', 'GitHub → Cloudflare Builds', 'Verificar conexión, rama y último despliegue en Cloudflare.');
if (remote && installed) {
  // whoami text is deliberately not parsed: success alone does not prove login.
  const auth = wrangler(['whoami']);
  report('pending', 'Cuenta Cloudflare de destino', auth.status === 0 ? 'Confirmar identidad y cuenta con pnpm exec wrangler whoami.' : 'Login, permisos o conexión pendientes.');
  for (const [label, args, enabled] of [
    ['D1 remota accesible', ['d1', 'info', 'senses_bot_db'], freshId],
    ['Vectorize remoto accesible', ['vectorize', 'get', 'senses_bot_kb'], true],
  ]) {
    if (!enabled) { report('pending', label, 'Completar configuración primero.'); continue; }
    const result = wrangler(args);
    report(result.status === 0 ? 'ok' : 'pending', label, result.status === 0 ? 'Falta comprobar contenido y configuración.' : 'No verificable: recurso, permisos o conexión pendientes.');
  }
  const result = wrangler(['secret', 'list']);
  let secrets;
  try { secrets = JSON.parse(result.stdout); } catch { /* do not guess success */ }
  const providerKey = { google: 'GOOGLE_API_KEY', anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', xai: 'XAI_API_KEY', openrouter: 'OPENROUTER_API_KEY' }[value('LLM_PROVIDER')];
  for (const name of ['DASHBOARD_PASSWORD', 'KB_REINDEX_TOKEN', providerKey].filter(Boolean)) {
    if (!Array.isArray(secrets) || result.status !== 0) report('pending', `Secret ${name}`, 'No se pudo consultar.');
    else check(secrets.some(s => s.name === name), `Secret ${name}`, 'Crear secret remoto para este flujo.');
  }
  if (validBase) {
    for (const [route, expected] of [['/health', 200], ['/admin', 401]]) {
      try {
        const res = await fetch(`${base}${route}`, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
        const body = route === '/health' ? await res.text() : '';
        check(res.status === expected && (route !== '/health' || body.trim() === 'ok'), `${route}: HTTP ${expected}`, `Respuesta HTTP ${res.status}; revisar despliegue/protección.`);
      } catch { report('pending', route, 'Sin respuesta verificable.'); }
    }
  }
} else report('pending', 'Comprobaciones remotas', 'Ejecutar pnpm check:status --remote después de login/configuración.');
for (const label of ['Esquema D1 y tablas operativas vacías antes de pruebas', 'Modelo IA: llamada real con credenciales propias', 'Zernio: firma, cuenta propia y mensaje real', 'Identidad, conocimiento y destinatarios verificados', 'Typecheck, tests y dry run']) report('pending', label, 'Verificación independiente requerida.');
console.log(`\n${failures} fallo(s). Los pendientes grises también requieren revisión antes de producción.`);
process.exitCode = failures ? 1 : 0;
