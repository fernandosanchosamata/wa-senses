# Fase 5.1 — Sujeto del paciente y repetición de tarifa

**Fecha:** 10 de diciembre de 2026
**Origen:** conversación real con +51918575991 (10 de diciembre, 15:24–15:32 UTC).
**Objetivo:** que el bot identifique desde el primer mensaje quién recibirá la atención, dirija la cotización a esa persona y repita el precio ya presentado sin bloquearlo.

## Estado

| Aspecto | Estado |
|---|---|
| Implementado | Sí |
| Probado | Sí (`pnpm typecheck` + suite de referencia) |
| Validado por el usuario | Pendiente |
| Desplegado | Sí, versión `2f5d3c8e-934f-42f7-9493-75f81586a199` |

## Qué falló en la conversación real

| Turno | Cliente | Respuesta anterior |
|---|---|---|
| 2 | «soy pedro, **mi hijo tiene problemas en el colegio** y no sé a dónde llevarlo» | «¿La atención sería para ti?» |
| 3 | «como ya dije **mi hijo** tiene el problema» | «Para confirmar: ¿la atención es para ti o para otra persona?» |
| 4 | «**para mi hijo**, lo vuelvo a repetir» | Recién ahí avanza a la pregunta de visita |
| 5 | «la primera consulta» | Cotiza, pero dice «**tu** primera atención» y «lo que **te** preocupa» |
| 7 | «sí, ¿cuánto cuesta?» | «Necesito consultar o confirmar la tarifa vigente…» aunque el precio ya se había dicho |

Causas identificadas:

1. El intérprete semántico extrajo `relationship: hijo`, pero no lo tradujo a `patientSubject`.
2. El respaldo determinista solo reconocía la frase exacta «para mi hijo».
3. La cotización usaba textos fijos en segunda persona.
4. Una pregunta de precio posterior a la cotización se clasificaba como pago y el guardia de importes reemplazaba la respuesta.

## Cambios implementados

### 1. `src/commerce/advice.ts`

- `subjectIn()` ahora reconoce:
  - «para mi hijo/hija/pareja/madre/padre/hermano/hermana»;
  - «mi hijo tiene…», «mi hija necesita…», «a mi hijo le pasa…», «no sé a dónde llevarlo»;
  - variantes con typos frecuentes: `ijo`, `hja`, `nino`, `nina`, `nene`, `nena`;
  - «soy la mamá/padre de un niño…» como paciente `other`, nunca como `madre`/`padre`;
  - evita confundir «mi madre es psicóloga» o «mi pareja y yo…» con el paciente.
- `bindPendingAnswer()` tolera «mi hijo, lo vuelvo a repetir» y «mi ijo» al responder la pregunta de destinatario.
- `firstAttentionStep()`:
  - fija el paciente detectado antes de preguntar el destinatario;
  - no trata «no sé a dónde llevarlo» como una pregunta informativa;
  - si ya existe una cotización presentada y preguntan el precio, devuelve `price_repeat` para repetir esa cotización, sin crear otra.

### 2. `src/commerce/understanding.ts`

- El prompt del intérprete ahora indica:
  - si el cliente presenta el problema de un familiar, el paciente es ese familiar;
  - «soy la madre/padre de…» describe el vínculo, no al paciente;
  - los typos no cambian el significado;
  - «¿cuánto cuesta?» es información, no `request_payment`.
- Puente determinista: si el intérprete no devuelve `patientSubject`, se aplica `subjectIn()` sobre el mensaje literal del cliente. Esto cubre también fallos del modelo.

### 3. `src/commerce/replies.ts` y `src/commerce/conversation-response.ts`

- Nuevo `patientReference(subject)` para redactar según el paciente:
  - `hijo` → «la primera atención de tu hijo», «lo que le preocupa a tu hijo»;
  - `hija`, `pareja`, `madre`, `padre`, `hermano`, `hermana` con la misma concordancia;
  - `other` → «la persona que recibirá la atención»;
  - `self` o sin dato → «tu primera atención», «lo que te preocupa».
- La cotización inicial, la alternativa económica y la reanudación de propuesta usan esa referencia.

### 4. `src/agent.ts`

- Se pasa `patientSubject` a las respuestas de cotización.
- Los importes de la cotización vigente y no vencida se consideran autoritativos en el turno, para que el guardia no bloquee una repetición legítima del precio.

## Pruebas y resultados

```powershell
pnpm typecheck
pnpm exec vitest run test/commerce test/llm/runTurn.test.ts test/llm/knowledge-context.test.ts test/tools/searchKb.test.ts test/tools/handoffHuman.test.ts test/scripts/eval-bot-live.test.ts test/eval/eval-scenarios.test.ts test/eval/senses-replay.test.ts
```

| Métrica | Resultado |
|---|---:|
| Archivos | 19 |
| Archivos que pasan | 19 |
| Pruebas | 188 |
| Fallan | 0 |

Suites nuevas o ampliadas:

- `test/commerce/phase-5-1.test.ts` (18 pruebas): sujeto del paciente, typos, contacto/paciente, cotización personalizada y repetición de precio.
- `test/eval/senses-replay.test.ts`: replay de la conversación real con cuatro turnos (bienvenida, primer mensaje sobre el hijo, primera consulta y repetición de precio).
- `test/commerce/dialogue.test.ts`: la expectativa de «no volver a cotizar» se actualizó a «repetir la propuesta presentada sin crear otra», con verificación de que sigue habiendo una sola cotización.

## Ejemplo del recorrido corregido

| Cliente | Respuesta esperada |
|---|---|
| «soy pedro, mi hijo tiene problemas en el colegio y no sé a dónde llevarlo» | «¿Tu hijo ya ha recibido atención en SENSES o sería su primera consulta?» |
| «la primera consulta» | Cotización con «la primera atención de tu hijo» y «lo que le preocupa a tu hijo», S/ 90 / S/ 50 / S/ 40 |
| «sí, ¿cuánto cuesta?» | Repite S/ 90 / S/ 50 / S/ 40; no aparece «Necesito consultar o confirmar la tarifa vigente» |

## Despliegue

- **Autorizado por el usuario:** sí, el 10 de diciembre de 2026 para que pueda probarlo.
- **Version ID:** `2f5d3c8e-934f-42f7-9493-75f81586a199`.
- **Worker:** `wa-sensespsicologos`.
- **Health:** `ok` en `https://wa-sensespsicologos.fernandosanchosamata.workers.dev/health`.
- Sin migración: la fase no cambia el esquema de D1.
- No se enviaron mensajes a clientes ni se modificaron conversaciones productivas.

## Lo que no se cambió

- Tarifas, catálogo, adelantos ni reglas de aceptación y pago.
- Esquema de D1 y migraciones.

## Pendientes y límites conocidos

- El prompt del intérprete depende del modelo; el puente determinista cubre los casos principales y las pruebas nuevas.
- Casos poco frecuentes (hermanastros, «mi niño» con frases muy indirectas, terapia de pareja) quedan a cargo del intérprete; si aparecen en producción, se agregan como escenarios.
- La repetición de precio reutiliza la cotización vigente; si la propuesta venció, se genera una nueva con la tarifa actual.

## Autorización

Implementación y pruebas completas. **Pendiente:** validación explícita del usuario y autorización de despliegue.
