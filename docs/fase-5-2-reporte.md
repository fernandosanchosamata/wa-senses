# Fase 5.2 — Verificación y entrega (segundo intento)

**Fecha:** 11 de diciembre de 2026.
**Base:** rama `5.2-implementado-nuevamente-2do-try`, creada desde `main` en `3db4f3f`, con los cambios de 5.2.A–C **sin commit**. El worktree del primer intento (`agents/necesito-que-abordemos-…`) se usó solo como referencia; no se aplicó su diff completo.
**Alcance de este documento:** cerrar 5.2.D (verificación y entrega). No incluye despliegue, migraciones ni cambios de tarifas.

## Estado

| Aspecto | Estado |
|---|---|
| Implementado (5.2.A–C) | Sí |
| Probado | Sí, con las limitaciones de este documento |
| Validado por el usuario | **Sí** (11 dic 2026) |
| Desplegado desde este worktree | **No** |
| Integrado a `main` | **No** |

Producción, verificada al cierre: Worker `wa-sensespsicologos`, versión activa **`446e810e-c1ee-4d7d-92f2-858b296a1c11`** (11 dic, 19:55 UTC) y `/health` → HTTP 200 `ok`. Esa versión **no salió de este worktree**; la última versión documentada en el handoff (`7a9a0927-…`, 5.2.A+B) ya es histórica. No se desplegó 5.2.C y no se integró nada a `main`.

## Entorno reproducible

- Windows, Node `v24.22.1`, pnpm `12.15.0`.
- `node_modules` de este worktree era un *junction* al worktree de referencia. Se retiró el enlace (sin tocar el worktree enlazado) y se ejecutó `pnpm install --frozen-lockfile` real: **6m 41s**, sin cambios en `package.json` ni en `pnpm-lock.yaml`.
- Versiones efectivas: Vitest `4.1.7`, Miniflare `4.20260526.0`, Wrangler `4.95.0`, TypeScript `5.9.3` (coinciden con el lockfile).

## Resultados de verificación

| Comprobación | Comando | Resultado |
|---|---|---|
| TypeScript | `pnpm typecheck` | **exit 0**, sin errores |
| Suites 5.2 + replay + continuidad + eval | `pnpm vitest run test/commerce/phase-5-2-a.test.ts test/eval/phase-5-2-b.test.ts test/eval/phase-5-2-c.test.ts test/eval/senses-continuity.test.ts test/eval/senses-replay.test.ts test/eval/eval-scenarios.test.ts` | **39/39**, 6 archivos, 108 s |
| Recorridos de aceptación 5.2.D | `pnpm vitest run test/eval/phase-5-2-d.test.ts` | **4/4**, 41 s |
| Suite completa | `pnpm test` | **858 pruebas: 799 ok, 58 fallidas, 1 omitida** (23 de 109 archivos con fallos). Duración 597.9 s |

La suite completa **sí terminó** en este entorno (la revisión anterior no había podido completarla). No está en verde. Para separar la base de la fase se ejecutó la misma suite en `main` en `3db4f3f`, sin ningún cambio de 5.2:

| | Este worktree (5.2.A–C) | `main` 3db4f3f |
|---|---|---|
| Archivos | 109 | 106 |
| Pruebas | 858 | 846 |
| Aprobadas | 799 | 787 |
| Fallidas | 58 | 58 |
| Omitidas | 1 | 1 |
| Archivos con fallos | 23 | 23 |

Los 23 archivos con fallos y el número de fallos por archivo son **los mismos** en ambos árboles. La diferencia es de 3 archivos y 12 pruebas aprobadas, que corresponden a las suites de 5.2 (las tres nuevas de A/B/C y las ampliaciones de continuidad/replay). Por lo tanto, **ningún fallo se origina en 5.2**.

## Cobertura de la Fase 5.2

Los cinco escenarios de negocio, los dos incidentes y los controles que pide 5.2.D:

| Escenario | Dónde se verifica | Resultado |
|---|---|---|
| Atención previa externa (no es continuador de SENSES) | `phase-5-2-b` #1; `phase-5-2-d` R2 | Ok |
| Terapia conocida / servicio específico | `phase-5-2-b` #1–#3; R2 | Ok |
| Pregunta concreta e informativa sin presión | `senses-replay` turnos 5–8; `phase-5-2-d` R3 | Ok |
| Solicitud humana explícita | `phase-5-2-c` #3 (incluye toma del caso por el equipo); R4 | Ok |
| Continuador sin historial en el bot | `phase-5-2-c` #1 y #2; R4 | Ok |
| Incidente 1: 12 turnos anonimizados | `senses-replay` + `test/fixtures/senses-incident-replay.json` | Ok |
| Incidente 2: conversación del 10 dic (hijo y precio) | `senses-replay` (bloque «paciente y precio») | Ok |
| Precio ausente/vencido, sin sustituir categoría | `phase-5-2-b` #2; R2 | Ok |
| Reintentos (precio repetido, llamada repetida) | R1 y R4; `senses-continuity` (bucle de avisos) | Ok |
| Paciente distinto (dos hijos) | `senses-continuity` (hermanos); R4 | Ok |
| Interrupciones y retorno al flujo | `senses-continuity` (duda intermedia); R3 | Ok |
| Consentimiento: «sí» informativo/ambigua ≠ pago | `phase-5-2-a` (unidad); R3 y R4; `senses-replay` | Ok |

La nueva suite `test/eval/phase-5-2-d.test.ts` agrupa los cinco recorridos en un solo comando y captura la respuesta realmente enviada. Para volcar las transcripciones usadas abajo:

```
SENSES_52D_OUT=docs/fase-5-2-transcripciones.json pnpm exec vitest run test/eval/phase-5-2-d.test.ts
```

## Ejemplos capturados

Transcripciones completas en [fase-5-2-transcripciones.json](./fase-5-2-transcripciones.json). Extractos:

**R1 — saludo agrupado, hijo y precio repetido (sin recotizar).**

| Cliente | Respuesta |
|---|---|
| «hola / buenos tardes» | Bienvenida fija con emojis (`👋✨`). |
| «soy pedro, mi hijo tiene problemas en el colegio…» | «¿Tu hijo ya ha recibido atención en SENSES o sería su primera consulta? 😊» |
| «la primera consulta» | Explica la Consulta o sesión regular para el hijo y recién presenta S/ 90.00, adelanto S/ 50.00, saldo S/ 40.00. |
| «y ¿cuánto cuesta?» | Repite los mismos importes; **no** crea otra cotización ni responde «necesito confirmar la tarifa». |
| «hola» | «retomemos la Consulta o sesión regular…»; no reinicia ni vuelve a saludar. |

**R2 — atención externa y tarifa no disponible.**

- «Me atendí en otro centro y quiero retomar terapia individual para mí» → presenta el paquete compatible (6 sesiones, presencial, S/ 450.00) sin cotizar todavía y sin mencionar categorías internas.
- «La primera» → explica el paquete y pide confirmar alcance; «Sí» → cotiza S/ 450.00 con adelanto y saldo; **no** autoriza pago.
- Sin paquete compatible: «No encontré coincidencias…». Con tarifa vencida: «Precio: pendiente de confirmar…», sin inventar importes ni sustituir por Junior.

**R3 — información sin presión, con propuesta vigente.**

| Cliente | Respuesta |
|---|---|
| «¿Qué me van a preguntar?» | Responde la duda con el modelo; no repite precio ni recotiza. |
| «Entiendo» | Reconocimiento breve; no reabre el cierre. |
| «¿cuánto cuesta?» | Repite S/ 90.00 de la propuesta vigente; sin nueva cotización. |
| «sí» suelto | No acepta ni entrega datos de pago. |

**R4 — continuador: sesión o llamada.**

- «Ya me atendí en SENSES y quiero retomar para mí» → reconoce el regreso, informa la Consulta o sesión regular (S/ 90.00) y ofrece la llamada opcional; no crea ticket al ofrecerla.
- «Sí» → pide aclarar entre sesión y llamada. «No quiero una llamada» → sigue por la sesión. «Sí estoy de acuerdo» → entrega solo las instrucciones oficiales de Yape y registra el pago como pendiente.
- «La llamada» → pide el número faltante; «Cancelar la llamada» → no registra nada; pedirla de nuevo y dar el teléfono registra **una** solicitud; repetirla responde «ya está registrada» sin duplicar el ticket.
- Cambio a «mi otro hijo» → vuelve a preguntar atención previa y bloquea la propuesta anterior.
- Ticket tomado por el equipo (`in_progress`) → el bot no responde en el flujo ordinario (respuesta vacía, sin pagos).

## Fallos de la suite completa: preexistentes

Los 23 archivos con fallos se agrupan en áreas ajenas a 5.2 (panel, credenciales, follow-up, insights, canales, contactos, herramientas genéricas). La lista y los conteos coinciden con `main`; esta muestra se comprobó además por separado en ambos árboles:

| Archivo | Fallos en este worktree | Fallos en `main` |
|---|---|---|
| `test/agent.media.test.ts` | 7 | 7 |
| `test/admin/routes.test.ts` | 3 | 3 |
| `test/admin.llm-settings.test.ts` | 6 | 6 |
| `test/settings-loader.test.ts` | 2 | 2 |
| `test/llm/panel-settings.test.ts` | 8 | 8 |
| `test/contacts/agent.test.ts` | 4 | 4 |
| `test/tools/catalogQuery.test.ts` | 1 | 1 |
| `test/tools/captureLead.test.ts` | 1 | 1 |

Causas observadas y fuera del alcance de 5.2:

- Varias pruebas hablan con `api.anthropic.com` en lugar de simular la respuesta (`invalid x-api-key`), lo que las hace dependientes de la red y de credenciales.
- Otras usan un `env.DB` falso sin `prepare` (`this.d1.prepare is not a function`).
- Las pruebas de panel comparan HTML y difieren del render actual.

No se corrigieron: cambiar esas pruebas o su entorno excede 5.2 y el plan prohíbe alterar expectativas para aprobar. Quedan registrados como base roja previa.

## Limitaciones de esta verificación

- El intérprete semántico y el modelo están **simulados** con respuestas declaradas por turno; no se evaluó calidad con un modelo real (corresponde a Fase 6).
- No se enviaron mensajes por canales productivos ni se usaron conversaciones reales; el adaptador de salida captura en memoria.
- Cada escenario usa D1 local aislado (Miniflare); no se probaron reinicios de workerd ni entrega real de mensajes (Fase 7).
- La suite completa es sensible a red y credenciales del equipo: el resultado puede variar entre máquinas.
- Los conteos de pruebas se solapan entre comandos; no deben sumarse.

## Pendientes

1. ~~Validación funcional del usuario~~ — **validada el 11 de diciembre de 2026**.
2. Despliegue de 5.2.C para pruebas, si el usuario lo autoriza (paso separado; no ejecutado).
3. Decisión de commit e integración a `main` (no realizada).
4. Base de pruebas del repo en rojo por causas ajenas a 5.2; conviene abordarla aparte.
5. Evaluación con modelo real y trazas de producción: Fase 6.

## Autorización de entrega

- [x] Cambios revisados y pruebas relevantes ejecutadas.
- [x] Ejemplos de conversación capturados y adjuntos.
- [x] Fase validada explícitamente por el usuario.
- [ ] Despliegue autorizado.
- [ ] Despliegue realizado.
- [x] Pendientes documentados.

**Fase:** 5.2.D **Fecha:** 11 de diciembre de 2026 **Resultado:** verificación ejecutada con dependencias del lockfile y **fase validada por el usuario**; pendientes el despliegue de 5.2.C y la integración a `main`, ambos sujetos a autorización.
