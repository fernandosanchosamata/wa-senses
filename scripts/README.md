# Scripts del proyecto

No hay que ejecutarlos todos ni repetirlos en cada despliegue.

| Archivo | Comando | Uso y efectos |
|---|---|---|
| [check-status.mjs](./check-status.mjs) | `pnpm check:status` | Comprueba entorno y configuración local. No modifica recursos. |
| [check-status.mjs](./check-status.mjs) | `pnpm check:status --remote` | También consulta Cloudflare y HTTP. No envía mensajes. Gris = pendiente; verde no certifica todas las integraciones. |
| [deploy-check.ts](./deploy-check.ts) | `pnpm deploy-check` | Consulta nombres de secretos remotos y valida requisitos. Se ejecuta automáticamente antes de `pnpm run deploy`. No crea secretos. |
| [generate-fixtures.ts](./generate-fixtures.ts) | `pnpm kb:reindex` | Lee `member/kb/` y sobrescribe el manifiesto local `kb-fixtures.json`. **No reindexa Vectorize por sí solo.** |
| [zernio-routing-check.ps1](./zernio-routing-check.ps1) | `powershell -NoProfile -File .\scripts\zernio-routing-check.ps1` | Pide la clave oculta; consulta cuentas y filtros. Guarda un reporte sin claves en `.wrangler/zernio-routing.json`. |
| [zernio-routing-check.ps1](./zernio-routing-check.ps1) | Añadir `-ApplySandboxFilter` al comando anterior | **Modifica el filtro del webhook de Senses** y lo verifica. Tiene IDs específicos de esta instalación: no usar para otro bot sin adaptarlo. No hace falta repetirlo si el filtro ya está correcto. |
| [eval-bot-live.ts](./eval-bot-live.ts) | `pnpm eval` | Evaluador heredado: envía mensajes de prueba al webhook Telegram, consulta Telegram y usa Anthropic como juez. Requiere sus claves y puede consumir saldo. No está adaptado ni validado de extremo a extremo para el flujo Zernio/OpenRouter de Senses. |
| [eval-scenarios.ts](./eval-scenarios.ts) | No se ejecuta manualmente | Carga y tipa escenarios de `test/fixtures/eval-scenarios.json` para el evaluador y las pruebas. |
| [kb-fixtures.json](./kb-fixtures.json) | No es un script | Manifiesto de conocimiento importado al compilar el Worker. Lo genera `pnpm kb:reindex`; se incluye en Git. |

`pnpm doctor`, `pnpm status` y `pnpm check:status` llaman al mismo checklist. El checklist actual no carga `.dev.vars`; las comprobaciones remotas usan la sesión/token de Wrangler.

El checklist y el predeploy leen el proveedor de `wrangler.toml`, no los ajustes de IA guardados en D1 desde el panel. Pueden indicar que falta una clave Google aunque el panel use OpenRouter. La prueba del modelo en el panel valida esa configuración efectiva.

## Conocimiento y KB_REINDEX_TOKEN

- Protege `POST /kb/reindex`, mediante la cabecera `X-Reindex-Token`.
- No lo genera Cloudflare ni el comando `pnpm kb:reindex`.
- En Senses lo generó el agente y lo cargó como secreto durante el primer despliegue. Hay copia en el archivo local ignorado `.dashboard-credentials.local`.
- Para otro bot, generar un token propio y guardarlo en su Worker como secreto `KB_REINDEX_TOKEN`.
- La carga y edición de conocimiento desde el panel usa sus propias rutas autenticadas; no necesita que el usuario introduzca este token.
- Para conocimiento desde archivos: generar manifiesto → desplegar → llamar a `POST /kb/reindex` con el token. Ver [plan de despliegue](../docs/plan-deploy-desde-cero.md#8-configurar-panel-y-conocimiento).

## Comandos habituales

```powershell
pnpm check:status
pnpm check:status --remote
pnpm typecheck
pnpm test
pnpm run deploy
```

`typecheck` y `test` validan el proyecto. `deploy` publica el código. Los scripts no crean automáticamente API keys de Zernio u OpenRouter.

Guía de instalación: [tutorial desde cero](../docs/tutorial-deploy-bot.md).
