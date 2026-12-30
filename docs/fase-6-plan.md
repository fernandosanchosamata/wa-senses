# Fase 6 — Evaluaciones y observabilidad de producción

**Fecha:** 11 de diciembre de 2026.
**Estado:** propuesta de trabajo. **Nada implementado.** No modifica reglas comerciales, prompts, catálogo ni datos.
**Base:** `main` en `3db4f3f` (la Fase 5.2 aún no está integrada).
**Relación con el plan:** desarrolla las tareas de la Fase 6 de [PLAN-IMPLEMENTACION-CONVERSACIONAL.md](./PLAN-IMPLEMENTACION-CONVERSACIONAL.md).

## Objetivo

Poder responder, con datos y sin suposiciones:

1. **¿Por qué se produjo esta respuesta?** Reconstruir un turno completo: mensaje, interpretación, hechos aceptados o rechazados, acción permitida o bloqueada, herramienta usada, estado antes/después, respuesta y entrega.
2. **¿Mejoró o empeoró?** Comparar prompt, modelo o política con la misma batería de escenarios y las mismas métricas.

La Fase 6 **no cambia el comportamiento del bot**: construye el sistema que lo mide.

## Fuera de alcance

| Tema | Fase |
|---|---|
| Entrega fiable, reintentos, deduplicación, bandeja de salida | 7 |
| Retención coherente de mensajes, metadata y memoria | 8 |
| Alertas automáticas y SLA | 9 |
| Memoria vectorial clínica, cambios de infraestructura | No propuesto |

## Principios

- **Determinista para dinero y consentimiento.** Estados, importes, propuestas, pagos, tickets y aceptaciones se validan con aserciones, nunca con un juez LLM.
- **Juez y humano para lenguaje.** Claridad, empatía y tono se evalúan con rúbrica; el fallo humano manda.
- **Nada de conversaciones productivas.** Escenarios anonimizados y datos de prueba aislados.
- **No cambiar expectativas para aprobar.** Un fallo se documenta; no se ajusta la prueba.
- **Trazabilidad sin datos sensibles.** Sin teléfonos, nombres completos, referencias de pago ni credenciales.
- **Aditivo y reversible.** Esquema nuevo, escritura best-effort, interruptor para desactivar.

## Punto de partida real

| Pieza | Estado |
|---|---|
| `pnpm eval` | Antes: 20 escenarios de **un turno** con rúbrica; juez Sonnet; umbral 0.85; **recuperaba la respuesta con `getUpdates` de Telegram**; corría contra el bot desplegado; sin aislamiento por escenario. Desde la etapa 3 apunta al runner en proceso (`eval:critical`). |
| `test/fixtures/eval-scenarios.json` | Fuente de los 20 escenarios genéricos (es/en/pt) |
| Replays SENSES (`test/eval/senses-replay.test.ts`, `senses-continuity.test.ts`, `phase-5-2-*.test.ts`) | Multiturno, orquestación real, D1 local aislado, salida capturada, **modelo e intérprete simulados** |
| `messages` | `model_used`, tokens de entrada/salida/caché, `tool_calls` por mensaje |
| `commercial_events` | Traza de decisiones comerciales de cotizaciones (tipo, motivo, estados, actor) |
| `console.log` | `[conversationUnderstanding]`, `[commercialSequence]`, `[markPresented]`: útiles, pero efímeros y no correlacionables |
| Panel `/admin` | Resumen, conversaciones, costos y consumo por herramienta |
| Suite del repo | **Base roja**: 58 fallos preexistentes en 23 archivos, idénticos en `main` (ver [reporte 5.2](./fase-5-2-reporte.md)) |

## Arquitectura propuesta

### 1. `turnId` y traza por turno

- Generar un `turnId` (`crypto.randomUUID()`) al inicio de `processBuffer()` en `src/agent.ts`.
- Propagar el identificador a: interpretación, política, catálogo, cotización, registro, respuesta y entrega.
- Persistir la traza en una tabla **nueva y aditiva**:

```sql
CREATE TABLE IF NOT EXISTS turn_traces (
  turn_id          TEXT PRIMARY KEY,
  conversation_id  TEXT NOT NULL,
  message_id       TEXT,
  episode_id       TEXT,
  channel          TEXT,
  revision_before  INTEGER,
  revision_after   INTEGER,
  status           TEXT NOT NULL,   -- completed | blocked | failed
  outcome          TEXT,            -- reply | quote | payment | handoff | silent | error
  started_at       INTEGER NOT NULL,
  duration_ms      INTEGER,
  model_interpret  TEXT,
  model_generate   TEXT,
  tokens_in        INTEGER,
  tokens_out       INTEGER,
  tokens_cached    INTEGER,
  error            TEXT,
  trace            TEXT NOT NULL    -- JSON redactado por etapas
);
CREATE INDEX IF NOT EXISTS idx_turn_traces_conv ON turn_traces(conversation_id, started_at);
CREATE INDEX IF NOT EXISTS idx_turn_traces_start ON turn_traces(started_at);
```

Forma del `trace` (ejemplo, no contrato definitivo):

```json
{
  "ingest": { "channel": "whatsapp", "textLength": 48, "attachments": 0 },
  "interpret": {
    "model": "…", "durationMs": 820, "tokens": { "in": 900, "out": 120 },
    "intent": "care_request", "answeredField": "visit", "confidence": "high",
    "factsAccepted": ["patientSubject"],
    "factsRejected": [{ "field": "priceConcern", "reason": "literal_text_not_explicit" }]
  },
  "policy": {
    "plan": "quote", "reason": "first_attention", "allowed": true,
    "blocked": [{ "action": "request_payment", "reason": "explicit_acceptance_required" }]
  },
  "catalog": { "query": "terapia individual", "offers": ["package-senior"], "status": "ok" },
  "quote": { "quoteId": "…", "offerId": "consulta-senior", "offerVersion": 1730000000000, "priceMinor": 9000, "status": "presented" },
  "registration": { "pending": "patientSurname", "reused": ["patientGivenName"] },
  "reply": { "route": "fixed", "chars": 312, "chunks": 1 },
  "delivery": { "status": "queued" },
  "redaction": { "policy": "v1", "fieldsRemoved": ["phone", "names", "paymentReference"] }
}
```

Reglas de implementación:

- La escritura de la traza **nunca puede romper el turno** (`try/catch` y registro de error).
- `waitUntil` o escritura al final del turno para no sumar latencia al cliente.
- Retención inicial: **30 días** (decidido; se formaliza en Fase 8).
- Interruptor `turn_trace_enabled` con muestreo (`1.0` al inicio).
- Redacción centralizada y testeada: teléfonos, correos, nombres propios, referencias de pago, tokens/keys.

### 2. Puntos de instrumentación

| Etapa | Archivo | Qué registra |
|---|---|---|
| Ingesta | `src/agent.ts` | canal, tipo de mensaje, adjuntos, pausa/guardia |
| Interpretación | `src/commerce/understanding.ts` | modelo, latencia, tokens, intención, hechos aceptados y **rechazados con motivo** |
| Política | `src/commerce/conversation-policy.ts`, `acceptance.ts` | plan, motivo, permitido/bloqueado |
| Catálogo | `src/tools/catalogQuery.ts`, `catalog-context.ts` | consulta, ofertas, versión, estado (ok/ausente/vencido) |
| Cotización | `src/commerce/repo.ts` | quoteId, oferta y versión, importes, `commercial_events` |
| Registro | `src/commerce/registration.ts` | campo pendiente, datos reutilizados |
| Continuidad | `src/commerce/returning.ts` | elección sesión/llamada, teléfono, ticket |
| Respuesta | `src/agent.ts` | ruta (fija/modelo), model, tokens, latencia, longitud |
| Entrega | `src/replies/sender.ts` | `queued` en Fase 6; enviado/fallido/incierto en Fase 7 |

### 3. Métricas

Definiciones operativas (las consultas se cierran junto con la tabla):

| Métrica | Definición | Fuente |
|---|---|---|
| M1 Repetición de pregunta | Mismo `pending.kind` preguntado dos turnos seguidos sin cambio de estado | `turn_traces` |
| M2 Duda sin responder | Turno informativo sin fuente usada o cuya respuesta no aborda la pregunta (determinista + muestra con juez) | traza + juez |
| M3 Alternativa económica indebida | Cotización de menor precio presentada sin `priceConcern` explícito aceptado | traza + `commercial_events` |
| M4 Errores de aceptación | Pagos bloqueados por motivo (sin aceptación explícita, propuesta vencida, otra propuesta) y pagos creados sin propuesta vigente (debe ser 0) | traza + `commercial_payments` |
| M5 Duplicados | 2+ cotizaciones de la misma oferta sin cambio de tarifa; 2+ tickets abiertos; 2+ pagos por propuesta | tablas comerciales |
| M6 Recuperación | Tras un bloqueo, el siguiente turno avanza o explica qué falta | `turn_traces` |
| M7 Latencia | p50/p95 por etapa y por ruta (fija vs modelo) | traza |
| M8 Costo | Tokens y costo por turno, conversación y día; rutas fijas que evitaron una llamada | `messages`, `pricing.ts`, traza |
| M9 Entrega | `queued`/enviado/fallido/incierto | Fase 7 |

Regla de lectura: **menos derivaciones no equivale a mejor calidad**. Se reportan junto con repeticiones, dudas sin responder y aceptaciones fallidas.

### 4. Runner de escenarios

Dos modos, con propósitos distintos:

**A. En proceso (principal, apto para CI).**
- Igual que el harness actual de SENSES: `SupportAgent.processBuffer()` real, D1 Miniflare aislado, adaptador de salida capturado en memoria.
- **Modelo real** para interpretación y generación, con claves de un entorno de pruebas y tope de gasto.
- Identidad, catálogo y estado únicos por escenario; base recreada por escenario.
- Sin canales productivos.

**B. Live: contra el bot desplegado en un entorno de pruebas.**
- Objetivo: comprobar la **capa de despliegue**, no la lógica otra vez. Lo que puede fallar aquí y no en proceso: secrets y variables mal puestas, ajustes guardados en D1 (prompt manual, catálogo y tarifas reales), parseo del payload del canal, proveedor/modelo real, cold start, latencia real, límites del proveedor y cron/DO.
- **Nunca contra producción.** Se usa un Worker de *staging* (`wrangler.toml` con entorno propio, base D1 propia y número/chat de prueba). Si no hay staging, se usa un chat de prueba autorizado y se borra la conversación al final.
- Se **elimina `getUpdates`**: la respuesta se captura por un endpoint de pruebas autenticado, por la bandeja de salida (Fase 7) o por un canal de prueba propio. El runner actual envía un update falso a `/webhooks/telegram` y luego lee `getUpdates`, que solo devuelve mensajes **entrantes** al bot; no sirve para leer sus respuestas.
- Un chat/identidad de prueba por escenario, sin asesor real de guardia, sin notificaciones al dueño y sin tickets reales.
- Aserciones deterministas sobre la base de staging (cotización, pago, ticket) y juez solo para redacción.
- Limpieza posterior y manifiesto de versión igual que en modo A.

Qué demuestra el modo live: que **lo que se probó es lo que se desplegó**. Qué no demuestra: calidad conversacional general ni entrega real (Fase 7).

Escenarios iniciales:

- E1–E20 de la Fase 5.2 (atención externa, terapia conocida, pregunta específica, solicitud humana, continuador).
- Incidente 1: 12 turnos anonimizados.
- Incidente 2: conversación del 10 de diciembre (hijo y precio).
- Negativos: «no me parece caro», «lo pensaré», silencio, «sí» a información/destinatario/teléfono, «¿hay algo más económico?».

Cada escenario declara:

1. `asserts` deterministas: estado, herramientas, consentimiento, importes, repeticiones, tickets, pagos.
2. `rubric` opcional para el juez: claridad, empatía, no prometer disponibilidad.
3. `repeats` cuando dependa del modelo.

Umbrales propuestos (a confirmar):

| Tipo | Umbral |
|---|---|
| Consentimiento, pagos, importes, duplicados | **100 %** determinista; un fallo bloquea |
| Interpretación (intención/hechos) | ≥ 95 % en 3 repeticiones |
| Claridad/empatía (juez) | ≥ 85 %; revisión humana de los fallos |
| Latencia p95 de turno | Sin regresión > 20 % frente a la línea base |

Costo estimado (con las tarifas de `src/pricing.ts`, sin contar caché):

| Pieza | Modelo | Tokens aprox. | Costo |
|---|---|---|---|
| Interpretación | `gpt-4.1-mini` | 1.5k in / 200 out | ~USD 0.0009 por turno |
| Generación | `gpt-4.1-mini` | 2.5k in / 250 out | ~USD 0.0014 por turno |
| Juez | `claude-haiku-4-5` | 1.2k in / 120 out | ~USD 0.0014 por escenario |
| Juez | `claude-sonnet-4-5` | 1.2k in / 120 out | ~USD 0.0054 por escenario |

Una corrida típica (20 escenarios de un turno + 2 replays de 12 turnos) sale en **USD 0.10–0.15 con juez Haiku** y **USD 0.20–0.25 con Sonnet**. Con tope de USD 1 semanal entran 4 corridas con Haiku sin problema; Sonnet queda para la revisión mensual. Son estimaciones: el uso real puede variar hasta el doble según longitud de prompts y respuestas.

### 5. Versionado y CI

Cada corrida guarda un manifiesto:

- commit (`git sha`), hash del prompt de sistema, versión de política, modelo de interpretación, modelo de generación, hash del catálogo usado y hash de los fixtures.

Jobs:

| Job | Cuándo | Red | Contenido |
|---|---|---|---|
| `test` | Cada cambio | No | Suite existente |
| `eval:critical` | Cada PR | No | Escenarios deterministas de SENSES + controles de consentimiento/precio |
| `eval:live` | Antes de cada cambio de prompt/modelo/catálogo y en la frecuencia que se elija | Sí (modelo real) | Entorno de pruebas desplegado + modelo real + juez, con tope de gasto |

Reglas:

- `eval:critical` debe estar en verde para integrar.
- **`eval:critical` no gasta:** corre sin red, con modelo e intérprete simulados. El único job que consume tokens es `eval:live`, y por eso es el único con tope.
- `eval:live` publica comparación contra la corrida anterior; un cambio de prompt/modelo requiere revisión humana del diff de resultados.
- No se incluyen en el gate los 23 archivos con fallos preexistentes; se arreglan aparte.
- **Presupuesto OpenRouter:** desde el 12 dic 2026, por decisión del usuario, **USD 1 por corrida** y **USD 2 por semana** (ventana móvil de 7 días); rige el saldo más restrictivo. Los límites de OpenRouter no se aplican a otros proveedores.
- **Juez económico por defecto:** Haiku (`claude-haiku-4-5`) para el chequeo semanal; Sonnet solo en una revisión mensual o ante un cambio de prompt. El juez es el rubro más caro de una corrida.
- Cada corrida registra su costo real (tabla `eval_runs` o archivo local si se ejecuta por CLI) y lo compara con la anterior; si una corrida se acerca al 80 % del tope, avisa antes de la siguiente.

### 6. Entregables por etapa

**Etapa 1 — Trazas (base para todo).**
- [x] `turnId` propagado y tabla `turn_traces` aditiva.
- [x] Instrumentación de interpretación, política, catálogo, cotización, respuesta.
- [x] Redacción centralizada + pruebas de que no aparecen teléfonos, nombres, referencias ni claves.
- [x] Escritura best-effort y desactivable.
- **Criterio:** reconstruir el incidente original turno por turno solo con la traza.

**Estado al 11 dic 2026 (etapa 1 implementada):**

| Pieza | Dónde | Estado |
|---|---|---|
| Tabla `turn_traces` + índices | `src/db/schema.sql` | Lista (aditiva) |
| Módulo de traza, redacción y muestreo | `src/observability/turn-trace.ts` | Listo |
| Envoltorio del turno (cierra incluso con error) | `src/agent.ts` (`processBuffer`) | Listo |
| Etapas registradas | ingesta, config, interpretación (con aceptados/rechazados), estado, política, secuencia, catálogo, cotización, aceptación, registro, respuesta | Listo |
| Interruptores | `TURN_TRACE=off`, `TURN_TRACE_SAMPLE=0..1` | Listo |
| Pruebas | `test/observability/turn-trace.test.ts` (7), `agent-trace.test.ts` (3) | 10/10 |
| Sin regresiones | 5.2 + replay + continuidad (31), agent/index/budget (15) | 46/46 |

Decisiones de implementación tomadas:

- La traza guarda **estructura, no contenido**: los campos de texto se sustituyen por su longitud y se enmascaran teléfonos, correos, referencias de pago y claves. Los importes y los ids (UUID) se conservan.
- El cierre de la traza va en un `finally`, así ningún `return` temprano pierde el registro; un fallo al escribir solo emite `console.warn`.
- `finish()` toma la última respuesta enviada de `messages` (longitud y herramienta) para deducir el desenlace, sin duplicar estado.
- La entrega real (`queued`/`enviado`/`fallido`) queda para la Fase 7, que añadirá la bandeja de salida.

Pendiente de esta etapa: validar el criterio reconstruyendo el incidente completo con trazas reales de la batería (requiere un volcado de trazas por corrida, que llega con el runner de la etapa 3).

**Etapa 2 — Métricas.**
- [x] Consultas SQL de M1–M8.
- [x] Métricas de **producción** (tráfico real) en el panel (tarjeta en Resumen; esta instancia no tiene pestaña de Costos).
- [x] Resultados de **eval** por consola y en un JSON versionado; no van al panel. (Entregado con el runner de la etapa 3.)
- [x] Línea base con datos de prueba.
- **Criterio:** las métricas detectan repeticiones y alternativas indebidas en un escenario sembrado.

**Estado al 11 dic 2026 (etapa 2 implementada):**

| Métrica | Cómo se calcula | Fuente |
|---|---|---|
| M1 Repetición | Mismo `pending.kind` en dos turnos completados seguidos de una conversación | `turn_traces` |
| M2 Duda sin fuente | Turno `information` resuelto por el modelo sin conocimiento recuperado ni catálogo encontrado (las rutas fijas ya tienen fuente) | `turn_traces` |
| M3 Alternativa indebida | Cotización no-Senior en conversación trazada sin `priceConcern` aceptado y sin pedido explícito de esa oferta | trazas + `commercial_quotes` |
| M4 Errores de aceptación | Aceptación solicitada y no concedida, agrupada por motivo; pagos sin propuesta | trazas + `commercial_payments` |
| M5 Duplicados | Misma oferta y versión cotizada 2+ veces; 2+ comprobantes por pago. Tickets abiertos y pagos por propuesta son centinelas: los índices únicos los impiden | tablas comerciales |
| M6 Recuperación | Tras una aceptación bloqueada, un turno posterior volvió a responder | `turn_traces` |
| M7 Latencia | p50/p95 global y por ruta (fija vs modelo) | `turn_traces` |
| M8 Costo | Tokens de entrada/salida y costo IA acumulado del mes | `turn_traces` + `budget.ts` |

Notas de lectura:

- La tarjeta vive en **Resumen** (`/admin/overview`) y solo refleja tráfico real. Si la tabla `turn_traces` todavía no existe, se muestra un aviso neutro; nunca rompe el panel.
- Las métricas son **señales, no veredictos**: M2 no prueba que la respuesta fuera mala y M3 puede incluir un pedido legítimo de otra categoría si el intérprete no registró `targetId`.
- Los resultados de eval siguen fuera del panel: consola y JSON versionado (entregados en la etapa 3).
- Pruebas: `test/observability/metrics.test.ts` (8) cubre métricas puras, D1 real, ventana temporal y esquema ausente; el total de observabilidad queda en 20/20.

**Etapa 3 - Runner y escenarios.**
- [x] Modo en proceso con modelo real y D1 aislado (`eval:live`).
- [x] Eliminar `getUpdates` del modo desplegado (se eliminó el camino de red; ver límites).
- [x] Escenarios SENSES con asserts deterministas y rúbricas.
- [x] Informe por corrida en JSON + resumen legible.
- [x] Manifiesto de versión por corrida (adelantado desde la etapa 4: la comparación lo necesita).
- **Criterio:** misma batería y comparación implementadas; la comparación real de los dos modelos queda pendiente de la primera corrida live autorizada.

**Estado al 12 dic 2026 (etapa 3 implementada):**

| Pieza | Archivo | Qué hace |
|---|---|---|
| Runner | `scripts/eval/runner.ts` | Orquesta la batería por escenario con D1 aislado y salida capturada. Modo `critical` (simulado) y `live` (modelo real). |
| Batería | `scripts/eval/senses-scenarios.ts` | 9 escenarios con `asserts` deterministas y `rubric` opcional; reutilizable en ambos modos. |
| Presupuesto | `scripts/eval/budget.ts` | OpenRouter: tope por corrida (USD 1) y semanal (USD 5, ventana móvil de 7 días), libro local, aborto con resultados parciales. |
| Reporte | `scripts/eval/report.ts` | JSON `version: 1` + resumen de consola + comparación con la corrida anterior. |
| Manifiesto | `scripts/eval/manifest.ts` | Commit, estado sucio, hashes de prompt/política/catálogo/batería y modelos. |
| Juez | `scripts/eval/judge.ts` | Haiku por defecto; Sonnet solo con `EVAL_JUDGE=strong`; nunca decide dinero. |
| Lanzador | `scripts/eval/run.ts` + `vitest.eval.config.ts` | `pnpm eval:critical` / `pnpm eval:live`, sin depender del shell. La batería **no** corre en `pnpm test`. |

Decisiones de la etapa:
- **`eval:critical` es el gate por defecto.** No usa red, no gasta y corre la orquestación real con intérprete/modelo simulados.
- **`eval:live` es el único que gasta.** Exige una clave de modelo y topes válidos; sin ellos no arranca. Avisa con resultados parciales si aborta.
- **Comparar dos modelos o prompts.** Con `OPENROUTER_API_KEY` y `LLM_PROVIDER=openrouter`, ejecutar en PowerShell `$env:EVAL_MODEL='openai/gpt-4.1-mini'; pnpm eval:live` y después `$env:EVAL_MODEL='openai/gpt-5.4-mini'; pnpm eval:live`. La segunda corrida compara contra `eval-results/latest-live.json`. Cada corrida respeta el tope semanal compartido.
- **Presupuesto live.** Se permiten endpoints directos de OpenRouter, OpenAI y Anthropic con modelos presupuestados. OpenRouter recibe límites de precio por proveedor y no acepta extras o fallbacks de modelo no presupuestados. Antes de cada solicitud, incluidos juez y reintentos, se persiste una reserva conservadora basada en el tamaño del cuerpo y el límite de salida. El ledger conserva las reservas aun si falta la respuesta; el JSON muestra por separado una estimación a partir del uso disponible, no la factura. Un bloqueo local impide dos corridas live simultáneas con el mismo ledger.
- **Dinero y consentimiento solo con asserts.** El juez evalúa claridad/empatía. Cuando el proveedor es OpenRouter, utiliza esa misma clave para Haiku; con otros proveedores requiere `ANTHROPIC_API_KEY`. Se omite con `EVAL_JUDGE=off`.
- **OpenRouter:** si solo está definida `OPENROUTER_API_KEY`, se selecciona automáticamente y usa `openai/gpt-4.1-mini` por defecto. Las corridas reales realizadas hasta ahora quedaron parciales por presupuesto.
- **Ruta vigente para las correcciones de la etapa 3.** `pnpm eval:free` usa OpenRouter primero: `liquid/lfm-3-1.7b:free` y juez `nvidia/nemotron-3-ultra-550b-a55b:free`. Requiere `KILO_API_KEY`. Sin `OPENROUTER_API_KEY`, o al ejecutar `pnpm eval:kilo`, el intérprete, el generador y el juez usan directamente Kilo con `recursive/flint-v1.1:free`. Con ambas claves, el modo automático omite OpenRouter durante el resto del lote tras HTTP 401, 402, 403, 408, 429, 5xx, error de conexión o cinco segundos sin cabeceras. Conserva el límite global del turno y rechaza otros modelos y extras pagos. Los eventos de respaldo constan en `freeFallbacks`; una respuesta que falle después de comenzar el streaming no puede cambiar de proveedor. La batería completa actualiza `latest-free.json`. Para ejecutar un lote, añadir los identificadores separados por espacios, por ejemplo `pnpm eval:kilo pregunta-especifica no-me-parece-caro`. Cada lote conserva su JSON por ejecución y guarda avances tras cada escenario. Sirve para explorar, no para validar el modelo de producción. Solo datos sintéticos o anonimizados: los proveedores gratuitos pueden conservar información.
- **Plazos de evaluación gratuita.** En `eval:kilo` y `eval:free`, intérprete, generador y juez disponen de hasta 300 segundos cada uno. El generador comparte su plazo con los reintentos. El límite del lote reserva dos etapas por turno y un juicio por escenario, más 30 segundos locales por escenario, con un mínimo de 15 minutos. Conviene ejecutar lotes pequeños. Los informes guardan `diagnostics.interpretMs`, `diagnostics.generateMs` y `judge.durationMs`. Los plazos de producción se mantienen.
- **Google AI Studio para B1.** Usar únicamente datos sintéticos o anonimizados y una clave de un proyecto identificado como Free Tier en [AI Studio](https://aistudio.google.com/api-keys). El indicador local `GEMINI_FREE_TIER_CONFIRMED=1` registra la confirmación del operador. No consulta ni cambia la facturación del proyecto. La clave se lee de `GEMINI_API_KEY`. El comando `pnpm eval:gemini pregunta-especifica` ejecuta un caso. Sin argumentos ejecuta la batería. El adaptador nativo de Google (`@ai-sdk/google`, `generateContent` y `streamGenerateContent`) utiliza `gemini-3.1-flash-lite` para interpretación y generación y `gemini-3.5-flash-lite` como juez. No hay respaldo cruzado con otros proveedores. El informe completo se guarda en `eval-results/latest-gemini.json` y los lotes en su JSON individual.
- **Cuotas Gemini.** Según las cifras de la cuenta del 12 de diciembre, cada modelo admite 15 solicitudes por minuto, 250 000 tokens de entrada por minuto y 500 solicitudes al día. El registro local `gemini-quota.json` reserva solicitudes por modelo antes de enviarlas y estima la entrada por bytes con margen. No conoce el uso de otros clientes del proyecto. Ante HTTP 429 se detiene el lote. Verificar [cuotas](https://aistudio.google.com/rate-limit) y [tarifas](https://ai.google.dev/gemini-api/docs/pricing) si cambian el proyecto o el modelo.
- **Juez Groq opcional:** `EVAL_JUDGE=groq` y `GROQ_API_KEY` seleccionan `openai/gpt-oss-120b` en Groq para `eval:live`. Esta modalidad conserva el proveedor configurado para el bot y reserva presupuesto para cada llamada del juez; puede generar cargos según la cuenta Groq. No modifica `eval:free`.
- **Batería solo Groq:** `pnpm eval:groq` utiliza `openai/gpt-oss-120b` para intérprete, generación y juez, sin cambiar el proveedor de producción. Bloquea llamadas externas a otros proveedores y guarda `latest-groq.json`. La facturación depende del plan de Groq: no se presupone que la cuenta sea gratuita. La primera corrida real fue parcial al alcanzar el antiguo límite compartido y experimentó errores 429 de tokens por minuto.
- **Batería histórica de Cloudflare (fuera del plan activo).** `pnpm eval:cloudflare` utiliza `@cf/meta/llama-3.3-70b-instruct-fp8-fast` para intérprete, generación y juez a través de Workers AI REST, con `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_TOKEN`. Bloquea otras cuentas, modelos y proveedores. La estimación conservadora no sustituye la medición de neuronas compartida con otros usos de la cuenta.
- **Evaluación Cloudflare de las 13:24 UTC:** 12 dic 2026, 6/9 y 5/7 críticos aprobados según juez del mismo modelo. Señaló fallos en pregunta concreta, negación de objeción y replay. Una ejecución previa tuvo errores 400 de formato y motivó adaptar los mensajes; los resultados requieren revisión humana, en particular porque el informe no conserva todas las respuestas ni los errores de cada turno.
- **La comparación no declara "mejor/peor" por promedio.** Lista regresiones y mejoras por escenario y avisa si cambió el modelo, el prompt, el catálogo o la batería.
- **`getUpdates` se eliminó.** El modo en proceso captura la salida por el adaptador en memoria. El *smoke* contra un entorno desplegado queda deshabilitado hasta que la Fase 7 entregue la bandeja de salida o un endpoint de pruebas autenticado; no se inventó un canal alternativo.
- **La batería inicial es de 9 escenarios** (2 incidentes, atención externa, handoff, duda, aceptación, 3 negativos). Los 20 fixtures es/en/pt de `test/fixtures/eval-scenarios.json` siguen validados por su prueba y se usarán como base del modo live de un turno cuando exista entorno de pruebas.

Verificación (12 dic 2026):
- `pnpm eval:critical`: **9/9 aprobados, 7/7 críticos, umbral 85%**, en ~41 s, sin red. Reporte en `eval-results/<runId>.json` (ignorado por git; `version: 1`).
- `pnpm typecheck`: exit 0.
- Suites relacionadas (observabilidad, eval/regresión, agent, stub, budget, index, runner puro): **109/109**.
- Las primeras pruebas de OpenRouter fueron parciales por presupuesto. Las dos corridas completas de Cloudflare permitieron identificar fallos recurrentes.
- Límites conocidos: en modo live la recuperación de conocimiento (`knowledgeForTurn`) sigue simulada en el harness; el modo desplegado no está disponible hasta la Fase 7; el dump de trazas por corrida no se exporta todavía al reporte.

**Correcciones de la etapa 3.** El [plan principal](../PLAN-IMPLEMENTACION-CONVERSACIONAL.md#correcciones-de-la-etapa-3) concentra las tareas y criterios de avance. El informe actualizado conserva los diálogos de prueba de los turnos finalizados. Los informes históricos siguen incompletos. El bloque A verificó la captura local con 13 escenarios y añadió diagnósticos por turno. La recuperación automática sigue controlada por datos de prueba, con casos con y sin resultados. En B se comprobará la generación real.

**Etapa 4 opcional al final del piloto.** El versionado ya está implementado. El despliegue directo con Wrangler es independiente de la integración de CI.
- [ ] Valorar un job de `eval:critical` por PR y `eval:live` bajo demanda.
- [ ] Plantilla de PR con tabla comparativa.
- [x] Manifiesto de versión por corrida (adelantado a la etapa 3).
- **Criterio:** un cambio de prompt se acepta o rechaza con evidencia reproducible.

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Costo y latencia de trazar todo | Escritura al final, best-effort, muestreo configurable |
| Datos sensibles en trazas | Redacción centralizada y pruebas específicas; retención definida en Fase 8 |
| Juez LLM decidiendo sobre dinero | Prohibido por diseño: dinero solo con asertos |
| No determinismo del modelo | Temperatura 0, 3 repeticiones, umbrales; nunca una sola corrida |
| Base de tests roja | Gate acotado a `eval:critical`; deuda separada |
| `getUpdates` pierde mensajes | Captura directa en proceso; el modo desplegado queda deshabilitado hasta la bandeja de salida de la Fase 7 |
| Romper producción | Esquema aditivo, interruptor, sin cambios de reglas comerciales |

## Criterios de aceptación de la fase

- [ ] Es posible reconstruir por qué se produjo cada respuesta del escenario original.
- [ ] Los casos críticos pasan sin depender de un promedio que oculte fallos de consentimiento o precios.
- [ ] Los cambios de prompt/modelo pueden compararse con la misma batería.
- [ ] El usuario revisó el reporte de evaluación y **validó la fase**.

## Decisiones del usuario

**Tomadas:**

1. **Trazas:** tabla D1 nueva (`turn_traces`), aditiva.
2. **Retención:** 30 días al inicio.
3. **Presupuesto OpenRouter:** **USD 1 por corrida** y **USD 2 por semana** (ventana móvil de 7 días). Al llegar al tope, la corrida aborta.
4. **Comparación de modelos:** **una sola alternativa**. Candidata natural: el *fallback* ya configurado (`LLM_FALLBACK_MODEL = openai/gpt-5.4-mini`) frente al modelo actual (`openai/gpt-4.1-mini`).
5. **Frecuencia live:** **semanal**, más una corrida antes de cada cambio de prompt/modelo/catálogo.
6. **Dónde se ven los resultados:** los eval son herramienta de desarrollo → **consola y JSON versionado**. El panel queda para métricas de **producción** (tráfico real, costos, conversaciones), no para corridas de eval.

No quedan decisiones abiertas.

## Estimación preliminar

| Etapa | Esfuerzo |
|---|---|
| 1. Trazas | 1–2 días |
| 2. Métricas | 1 día |
| 3. Runner + escenarios | 2–3 días |
| 4. CI + versionado | 1 día |

Son estimaciones de trabajo técnico, no compromisos de fecha. No incluyen la corrección de la base roja del repo.
