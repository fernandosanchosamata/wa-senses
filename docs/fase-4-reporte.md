# Fase 4 — Reporte de implementación

Fecha: 9 de diciembre de 2026.
Alcance: aceptación contextual y continuidad del registro. **No se modificaron tarifas y no se
enviaron mensajes a clientes para este reporte.** Los ejemplos provienen del replay aislado (D1
local, canal capturado en memoria) y de pruebas unitarias.

## Estado por etapa

| Etapa | Estado |
|---|---|
| Implementado | **Sí.** Cambios locales en `src/commerce/acceptance.ts`, `repo.ts`, `registration.ts`, `agent.ts`, `settings-loader.ts`, esquema y migración. |
| Probado | **Sí.** `pnpm typecheck` limpio y suite de referencia en verde: 17 archivos, 145 pruebas. |
| Validado por el usuario | **Sí.** Aprobación explícita el 9 de diciembre de 2026, tras revisión por otro agente; autorizó continuar con la Fase 5. |
| Desplegado | **Sí.** Migración aplicada en D1 remota y `pnpm run deploy` ejecutado el 9 de diciembre de 2026. Version ID `d8f9572a-0741-42cc-a6f9-a8602ff8a92c`; `/health` responde `ok`. |

## Problema que corrige

En el incidente, la aceptación se evaluaba principalmente por texto y por un «sí» que podía estar
respondiendo otra pregunta (dudas, destinatario, teléfono o información). Además, la presentación
de la propuesta se verificaba buscando números en los mensajes y no quedaba un registro
estructurado de qué propuesta e importes se mostraron. Esta fase separa esas decisiones y deja
trazabilidad de los bloqueos.

## Cambios realizados

### 1. Separar información, elección, aceptación y solicitud de pago

`src/commerce/acceptance.ts`:

- `pendingQuestionKind(assistantText)` clasifica la **última pregunta** del bot: `doubts`,
  `recipient`, `visit`, `contact`, `choice`, `catalog`, `information`, `acceptance` o `none`.
  Solo mira la última oración interrogativa, no todo el texto anterior.
- `acceptanceIntent(text)` distingue aceptación explícita, «sí» corto y ninguna.
- `acceptanceAllowedByPending(...)`: un «sí» corto solo acepta si la pregunta pendiente era de
  continuación/contratación o si el mensaje anterior no hacía ninguna pregunta (la propuesta).
- `contextualAcceptanceAllowed(...)` aplica la misma regla a la evidencia del intérprete.
- Se reconocen aceptaciones explícitas como «estoy de acuerdo», «acepto», «me quedo con esa»,
  «está bien ese» o «¿cómo pago?». Una pregunta como «¿está bien ese?» **no** se toma como
  aceptación.
- `isExplicitAcceptance` ya no acepta un «sí» suelto.

`src/settings-loader.ts` refuerza la instrucción al modelo: un «sí» que responde a dudas,
destinatario, primera consulta, teléfono o información no acepta una cotización.

### 2. Vincular la respuesta a la propuesta concreta

`src/commerce/repo.ts`:

- La aceptación exige que la cotización sea la **última propuesta** de la conversación
  (`quote_changed` si fue reemplazada).
- La cotización conserva `presented_message_id` y `presented_at`; `markPresented()` registra el
  mensaje exacto del bot que mostró servicio, total, adelanto y saldo.
- `accept()` usa ese registro para validar la presentación. Las cotizaciones antiguas sin registro
  conservan la verificación heredada por texto, para no romper conversaciones en curso.
- `quote()` reutiliza la propuesta vigente de la misma oferta y versión: no se recotiza tras
  resolver dudas. Solo se crea otra si cambió la tarifa, venció o no se presentó.
- Una propuesta vencida, reemplazada o con tarifa modificada no puede aceptarse.

### 3. Registro estructurado y trazabilidad de bloqueos

- Nueva tabla `commercial_events` (`src/db/schema.sql` y migración): guarda `type`,
  `reason`, `previous_status`, `next_status`, `quote_id` y fecha. **No guarda datos de pago.**
- `accept()` registra `acceptance_blocked` con el motivo (`explicit_acceptance_required`,
  `quote_changed`, `quote_not_available`, `audience_pending`, `payment_instructions_missing`, …)
  y `quote_accepted` con el estado anterior y posterior.
- El registro de eventos es tolerante a fallos: si la migración aún no se aplicó, la aceptación
  sigue funcionando con las verificaciones heredadas.

### 4. Registro administrativo: reutilizar, corregir y separar paciente/contacto

`src/commerce/registration.ts`:

- Se eliminó el corte que impedía continuar cuando el registro ya estaba completo.
- `correctionFrom()` permite corregir nombre del paciente, apellido, nombre de contacto o teléfono
  después de completado el registro, con frases como «en realidad…», «corrección: …»,
  «mi nombre correcto es…», «mi nuevo número es…».
- Al cambiar de paciente (`patientSubject`), se limpian nombre, nombre de pila y parentesco del
  paciente anterior; se conserva el contacto del cliente y se vuelve a pedir el nombre correcto.
- Una negativa a dar datos («no quiero dar mis datos», «mejor después») queda registrada como
  `declined` y no se vuelve a preguntar en ese turno.
- Los datos confirmados del mismo `quoteId` se reutilizan; no se mezclan con otro lead.

### 5. Distinciones de pago y cita

Se mantiene y se prueba que **comprobante recibido ≠ pago verificado ≠ cita confirmada**: la
aceptación crea un pago `pending`, no verifica nada y los textos de registro no prometen cita.

## Ejemplos de conversación (replay aislado, salida real capturada)

### Turno 4 — propuesta presentada (importes del catálogo)

> Perfecto. Como sería tu primera atención, una opción para comenzar es la Consulta o sesión
> regular, presencial.
>
> Es un espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación
> sobre los siguientes pasos.
>
> Tiene un valor de S/ 90.00. El adelanto es de S/ 50.00 y el saldo de S/ 40.00. El adelanto no
> confirma la cita: el equipo coordina el día y la hora. ¿Tienes alguna duda sobre la sesión? 😊

### Turno 9 — alternativa económica solicitada

> Entiendo, buscas una opción más económica 💙. Revisé nuestras tarifas y encontré esta
> alternativa: Consulta o sesión regular (presencial) por S/ 80.00. También puede servir como
> primera atención. Puedes dar un adelanto de S/ 8.00 y el saldo sería S/ 72.00. El adelanto no
> confirma la cita: el equipo coordina el día y la hora.

### Turno 10 — aceptación explícita («Esta bien ese»)

> Te comparto las instrucciones oficiales para hacer el adelanto. Adelanto: S/ 8.00.
> Yape: 900 000 000
> Titular: Senses Psicólogos
>
> El pago queda pendiente de verificación y no confirma la cita por sí solo.
>
> Ana, ¿me compartes tu apellido para completar tus datos? 😊

### Turnos 11 y 12 — registro y cierre

> **Bot:** ¿Podemos contactarte por este mismo WhatsApp para coordinar la cita? 😊
> **Usuario:** Si
> **Bot:** ¡Gracias! 💙 Tus datos quedaron completos. Cuando realices el adelanto, envía el
> comprobante por este chat para que el equipo lo revise.

### Caso negativo — «Sí» respondiendo a una duda

Con la propuesta presentada y la pregunta «¿Tienes alguna duda sobre la sesión? 😊», un «Sí»:

- no crea pago,
- no libera instrucciones de pago,
- deja el evento `acceptance_blocked` con motivo `explicit_acceptance_required`,
- permite que el bot pregunte la duda o pida una confirmación explícita del servicio y el costo.

## Verificación de las tareas de la fase

| Tarea | Evidencia |
|---|---|
| Separar información / elección / aceptación / pago | `pendingQuestionKind`, `acceptanceIntent`; pruebas de dudas, destinatario, visita, teléfono e información. |
| Vincular respuestas cortas a la pregunta y propuesta | `fallbackAcceptance`/`contextualAcceptanceAllowed` + `quote_changed` si la propuesta fue reemplazada. |
| Propuesta vigente sin recotizar | `quote()` reutiliza la propuesta presentada; prueba de dudas posteriores sin nueva cotización. |
| Registro estructurado de propuesta e importes | `presented_message_id`, `presented_at` y `markPresented()`. |
| Estado anterior/posterior y motivo de bloqueos | `commercial_events` con `acceptance_blocked` y `quote_accepted`. |
| Reutilizar datos y permitir correcciones | `registration.test.ts`: reutilización, corrección de nombre, apellido y teléfono. |
| Separar paciente y contacto | Prueba de cambio de paciente: limpia paciente/parentesco y conserva el contacto. |
| Comprobante ≠ pago verificado ≠ cita confirmada | Pruebas de comercio existentes + turnos 10–12 del replay. |

## Pruebas y resultados

```powershell
pnpm typecheck
pnpm exec vitest run test/commerce test/llm/runTurn.test.ts test/llm/knowledge-context.test.ts test/tools/searchKb.test.ts test/tools/handoffHuman.test.ts test/scripts/eval-bot-live.test.ts test/eval/eval-scenarios.test.ts test/eval/senses-replay.test.ts
```

| Métrica | Resultado |
|---|---:|
| Archivos | 17 |
| Archivos que pasan | 17 |
| Pruebas | 145 |
| Fallan | 0 |

Nuevas suites:

- `test/commerce/acceptance.test.ts` (13 pruebas): clasificación de la pregunta pendiente,
  aceptación explícita, «sí» que no acepta, propuesta vencida/reemplazada/modificada, registro
  estructurado de presentación y eventos de bloqueo.
- `test/commerce/registration.test.ts` (7 pruebas): reutilización, correcciones, cambio de
  paciente y negativa a dar datos.

La suite completa (`pnpm test`) sigue mostrando fallos antiguos fuera de este alcance (admin,
panel LLM, canales, contactos, follow-up genérico y override de prompt). No provienen de esta
fase y no se ocultaron; el detalle está en `docs/fase-1-estado-inicial.md`.

## Migración y despliegue

La fase agrega dos columnas a `commercial_quotes` y la tabla `commercial_events`:

```powershell
pnpm exec wrangler d1 execute senses_bot_db --file=src/db/migrations/20261209-acceptance-tracking.sql --remote
pnpm run deploy
```

- **Aplicada** el 9 de diciembre de 2026 en `senses_bot_db` (4 consultas, 6 filas escritas). Se
  verificaron las columnas `presented_message_id`/`presented_at` y la tabla `commercial_events`.
- **Desplegado** el 9 de diciembre de 2026 con Version ID
  `d8f9572a-0741-42cc-a6f9-a8602ff8a92c`; `/health` responde `ok`.
- La migración debe aplicarse **una sola vez** (los `ALTER TABLE` no son idempotentes).
- Sin la migración, el código sigue aceptando con las verificaciones heredadas, pero no registra
  `presented_message_id` ni eventos.

## Para validar la Fase 4

- [X] «Sí» después de información, destinatario, dudas o teléfono no acepta una cotización.
- [X] Una aceptación válida conserva servicio e importes correctos y entrega únicamente instrucciones oficiales.
- [X] Una propuesta reemplazada, vencida o modificada no puede aceptarse como si siguiera vigente.
- [X] No se repiten datos resueltos y las correcciones actualizan al sujeto correcto.
- [X] Revisaste el recorrido completo hasta pago pendiente y **validas esta fase**.

**Validación:** aprobada explícitamente por el usuario el 9 de diciembre de 2026. Autorizó continuar con la Fase 5.

## Pendientes fuera de la Fase 4

- Fase 4 validada; implementación de la Fase 5 autorizada por el usuario.
- Limpieza de los 4 Durable Objects con estado: **pausada**, sin autorización.
- Fase 5: estado unificado y política conversacional.
