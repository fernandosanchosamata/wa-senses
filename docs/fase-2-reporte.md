# Fase 2 — Reporte de implementación

Fecha: 8 de diciembre de 2026.
Alcance: dudas, repeticiones y alternativas económicas. **No se desplegó, no se enviaron mensajes reales y no se modificaron tarifas.**

## Estado por etapa

| Etapa | Estado |
|---|---|
| Implementado | Sí: preguntas concretas fuera de `ask_doubt`, corte del bucle, validación semántica del precio y alternativa económica solo con solicitud explícita. |
| Probado | Sí: suite comercial y replay en verde, con 4 regresiones conocidas (3 de redacción y 1 de explicación previa al precio). |
| Validado por el usuario | **Sí.** Aprobada el 8 de diciembre de 2026; autorizó continuar con la Fase 3. |
| Desplegado | **No.** Sin despliegue ni cambios en producción. |

## Cambios realizados

### 1. Preguntas concretas vs. duda genérica

- `src/commerce/advice.ts`: nuevas funciones `isConcreteQuestion()` y
  `validPriceConcernFact()`, además del texto único `askDoubtPrompt`.
- `src/agent.ts`: la rama `ask_doubt` solo envía «¿Qué te gustaría aclarar?» cuando el mensaje
  no contiene una pregunta concreta y el bot no acaba de hacer esa misma pregunta. Si hay una
  pregunta o ya se repitió el aviso, el turno continúa al resolver informativo con conocimiento.
- `src/commerce/understanding.ts`: si el intérprete marca `ask_doubt` pero el mensaje contiene una
  pregunta concreta, la acción se degrada a `none` antes de guardarla.

### 2. Fin del bucle de aclaraciones

- La repetición se detecta comparando el último mensaje del bot con `askDoubtPrompt`.
- Las respuestas de «no tengo dudas» ya no invitan automáticamente a pagar; usan un cierre neutral
  (`doubtsClearedPrompt`).

### 3. Alternativa económica solo con evidencia real

- `validPriceConcernFact()` exige que la objeción explícita o la indecisión estén respaldadas por
  las palabras del cliente. Un «si» etiquetado por error como `priceConcern: explicit` ya no activa
  la tarifa de menor precio.
- `firstAttentionStep()` aplica la misma validación antes de cambiar a la categoría interna Junior.
- `src/commerce/understanding.ts` descarta el hecho `priceConcern` cuando su evidencia no lo
  respalda.
- `explicitPriceConcern()` ahora reconoce negaciones como «no me parece nada caro» y solicitudes
  como «opción económica» o «precio más bajo», sin confundir una indecisión con una objeción.

### 4. Mensajes de bloqueo y seguimiento sin invitación a rebaja

- `src/commerce/advice.ts`: los mensajes de `first_consultation_required` ya no mencionan «menor
  precio», «menor costo» ni alternativas económicas.
- `src/commerce/followup.ts`: el seguimiento por silencio ya no selecciona ni menciona la tarifa
  Junior. Solo recuerda que se puede aclarar una duda.
- `src/settings-loader.ts`: regla explícita para no ofrecer una alternativa económica por silencio,
  indecisión, «lo pensaré», «no me parece caro» o una duda informativa, y para no repetir precio,
  bienvenida o invitación a pagar después de resolver una duda.

### 5. Pruebas añadidas

- `test/commerce/dialogue.test.ts`: preguntas concretas, negaciones, indecisión, silencio,
  solicitud explícita, validación del hecho de precio y bloqueo comercial neutral.
- `test/commerce/understanding.test.ts`: el intérprete descarta una objeción no respaldada, acepta
  una respaldada y no convierte una pregunta concreta en `ask_doubt`.
- `test/commerce/followup.test.ts`: un seguimiento tras 18 h de silencio no ofrece una tarifa menor.
- `test/eval/senses-replay.test.ts`: los turnos 5, 6 y 8 ahora son comprobaciones normales; se añadió
  una prueba de que la pregunta genérica «tengo una duda» se hace una sola vez.
- `test/fixtures/senses-incident-replay.json`: se añadieron las respuestas informativas y el caso
  ambiguo del turno 8.

## Pruebas y resultados

```powershell
pnpm exec vitest run test/commerce test/eval/senses-replay.test.ts
```

| Métrica | Resultado |
|---|---:|
| Archivos | 9 |
| Archivos que pasan | 9 |
| Pruebas | 54 |
| Pasan | 50 |
| Fallan | 0 |
| Fallos esperados (regresión conocida) | 4 |

Los 4 fallos esperados son: 3 avisos de redacción comercial (Fase 3) y 1 explicación del servicio
antes del precio (Fase 3). `pnpm typecheck` termina sin errores.

### Suite completa

`pnpm test` sigue mostrando fallos antiguos fuera de este alcance (admin, panel LLM, canales,
contactos, follow-up genérico y configuración de prompt). No provienen de la Fase 2 y no se
ocultaron. El detalle de la línea base está en `docs/fase-1-estado-inicial.md`.

## Ejemplos de conversación (replay aislado)

| Turno | Usuario | Antes (Fase 1) | Ahora (Fase 2) |
|---|---|---|---|
| 5 | ¿A por qué esa sesión? | «Claro 😊. ¿Qué te gustaría aclarar?» | «La sesión regular es un espacio para conversar sobre lo que te preocupa y recibir orientación sobre los siguientes pasos. No es un interrogatorio…» |
| 6 | ¿Qué me van a preguntar? | Repetía exactamente lo mismo. | «En la primera sesión podrás conversar con el psicólogo, que te escuchará y te hará preguntas para entender qué necesitas…» |
| 8 | Si | Ofrecía S/ 80 sin solicitud. | «No hay problema. Si más adelante tienes una duda concreta sobre la sesión, puedo aclarártela sin compromiso.» |
| 9 | menor precio | S/ 80, adelanto S/ 8, saldo S/ 72. | Igual: la solicitud explícita sí permite consultar la alternativa real. |

Controles conservados: no hay pago antes del turno 10; solo se crea un pago pendiente; no se
afirma pago verificado ni cita confirmada; el turno informativo no vuelve a cotizar.

## Casos negativos verificados

| Caso | Resultado |
|---|---|
| «No me parece caro» | No activa objeción ni tarifa menor. |
| «No me parece nada caro» / «para nada caro» | No activa objeción. |
| «Lo pensaré» / «necesito pensarlo» | Queda como indecisión; no activa Junior. |
| Silencio del seguimiento | Solo recuerda la duda; no menciona precio ni alternativa. |
| «¿Qué incluye la sesión?» | Es información; no activa alternativa. |
| «¿Hay algo más económico?» | Sí permite consultar la alternativa autorizada. |
| «Si» mal etiquetado como objeción | El hecho se descarta y no se cotiza S/ 80. |
| «Si» a información, destinatario o teléfono | No autoriza pago (se conserva la prueba de Fase 1). |

## Para validar la Fase 2

- [X] Los turnos 5 y 6 responden la duda concreta sin repetir «¿Qué te gustaría aclarar?».
- [X] El turno 8 ya no ofrece S/ 80 tras un «si» ambiguo.
- [X] «Lo pensaré», silencio y «no me parece caro» no activan una alternativa; «¿hay algo más económico?» sí.
- [X] Se aprueba pasar a la Fase 3 (explicar el servicio antes del precio).

## Pendientes fuera de la Fase 2

- Fase 3: explicar el servicio antes del precio y completar los avisos de pago/cita.
- Fase 4: aceptación contextual y continuidad del registro.
- Limpieza de los 4 Durable Objects: **pausada**, sin decisión del usuario.
- El bot de producción sigue pausado (`bot_paused = "1"`).
- No hay despliegue autorizado ni realizado.
