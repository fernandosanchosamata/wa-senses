# Fase 1 — Reporte de implementación

Fecha: 8 de diciembre de 2026.
Alcance: base de pruebas y reglas del negocio. **No se modificó código de producción, no se desplegó y no se envió ningún mensaje real.**

> Actualización posterior: la Fase 2 corrigió dos de las regresiones conversacionales aquí
> documentadas. El estado vigente está en `docs/fase-1-regresiones-conocidas.md` y
> `docs/fase-2-reporte.md`.

## Estado por etapa

| Etapa | Estado |
|---|---|
| Implementado | Sí: fixture del replay, casos negativos, corrección de fixtures/expectativas, separación reglas/tono y adaptador de salida capturable. |
| Probado | Sí: suite seleccionada y replay en verde, con 6 regresiones conocidas marcadas como fallo esperado. |
| Validado por el usuario | **Sí.** Aprobada el 8 de diciembre de 2026; autorizó continuar con la Fase 2. |
| Desplegado | **No.** No hubo despliegue ni cambio en producción. |

## Cambios realizados

### 1. Estado inicial registrado

`docs/fase-1-estado-inicial.md`: commit `8393ca0`, árbol limpio, typecheck correcto y línea base
de 11 archivos / 88 pruebas / 71 pasan / 17 fallan.

### 2. Replay anonimizado de 12 turnos

- `test/fixtures/senses-incident-replay.json`: los 12 intercambios con la interpretación por turno,
  las respuestas/acciones esperadas y una nota de reconstrucción (la conversación original ya había
  sido eliminada). Incluye variaciones y casos negativos.
- `test/helpers/sensesScenario.ts`: arnés aislado. Levanta Miniflare con D1 local, siembra el catálogo
  y los ajustes de SENSES, ejecuta el `SupportAgent.processBuffer()` real y captura los envíos en
  memoria. No usa canales reales ni datos productivos.
- `test/eval/senses-replay.test.ts`: ejecuta la secuencia completa una vez y evalúa reglas/estado y,
  por separado, claridad/tono.

### 3. Fixtures y expectativas alineadas

En `test/commerce/commerce.test.ts`:

- La oferta base ahora se llama «Consulta o sesión regular» y usa la categoría interna `Senior`,
  como el catálogo real. Antes el fixture cotizaba una oferta que la política vigente bloqueaba.
- Las pruebas que cotizan preparan el estado comercial previo (`visit: new`) en lugar de esperar que
  la cotización funcione sin contexto.
- La aceptación adjunta la evidencia estructurada de `quoteService` y presenta nombre, total,
  adelanto y saldo.
- La verificación humana adjunta comprobante y revisión de caja, tal como exige el flujo actual.
- Expectativas desactualizadas corregidas: categorías internas ocultas, modo comercial permanente,
  interpretación financiera del comprobante delegada al equipo, texto real del acuse de recibo y
  cola de revisión en `/pipeline`.

En `test/commerce/replies.test.ts`: el catálogo usa vocabulario para el cliente y el acuse de recibo
valida «quedó guardado / revise el pago» en lugar de una frase literal retirada.

### 4. Regresiones conocidas

`docs/fase-1-regresiones-conocidas.md`: 6 defectos detectados y no corregidos (3 de redacción
comercial y 3 de conversación). Se marcan con `it.fails`; no se cambió ninguna expectativa para
aprobarlos.

## Pruebas y resultados

### Suite de referencia del diagnóstico (11 archivos) + replay

```powershell
pnpm exec vitest run test/commerce test/llm/runTurn.test.ts test/llm/knowledge-context.test.ts test/tools/searchKb.test.ts test/tools/handoffHuman.test.ts test/scripts/eval-bot-live.test.ts test/eval/eval-scenarios.test.ts test/eval/senses-replay.test.ts
```

| Métrica | Antes (11 archivos) | Ahora (12 archivos) |
|---|---:|---:|
| Archivos | 11 | 12 |
| Archivos que pasan | 9 | 12 |
| Archivos que fallan | 2 | 0 |
| Pruebas | 88 | 96 |
| Pasan | 71 | 90 |
| Fallan | 17 | 0 |
| Fallos esperados (regresión conocida) | 0 | 6 |

Comercio: 35 pruebas, 32 pasan, 3 fallos esperados. Replay: 8 pruebas, 5 pasan, 3 fallos esperados.

`pnpm typecheck`: sin errores.

### Suite completa

La suite completa (`pnpm test`, 98 archivos) muestra 23 archivos y 58 pruebas que ya fallaban fuera
del alcance del diagnóstico (admin, LLM panel, canales, contactos, follow-up, etc.). **No se
introdujeron cambios en `src/`**, por lo que esas fallas no provienen de la Fase 1. No se
investigaron ni se ocultaron en este reporte; quedan fuera del alcance acordado.

## Ejemplo de conversación capturado por el replay

Reconstrucción con nombre y motivo genéricos. Los importes salen del catálogo de prueba
(90 / 50 / 40 y 80 / 8 / 72).

| Turno | Usuario | Respuesta capturada |
|---|---|---|
| 1 | hola | Bienvenida; pide nombre y consulta. |
| 2 | Me llamo Ana | «¿La atención sería para ti? 😊» |
| 3 | Si | «¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊» |
| 4 | Es la primera vez | «Consulta o sesión regular (presencial) cuesta S/ 90.00 💙. Puedes dar un adelanto de S/ 50.00 y quedaría un saldo de S/ 40.00. ¿Tienes alguna duda? 😊» **(defecto: sin explicación previa)** |
| 5 | ¿A por qué esa sesión? | «Claro 😊. ¿Qué te gustaría aclarar?» **(defecto: no responde)** |
| 6 | ¿Qué me van a preguntar? | «Claro 😊. ¿Qué te gustaría aclarar?» **(defecto: repite)** |
| 7 | ¿Qué me van a preguntar en la sesión? | «En la sesión podrás conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre cómo continuar. No necesitas preparar nada especial ni responder un cuestionario.» |
| 8 | Si | «Entiendo, buscas una opción más económica 💙… S/ 80.00… S/ 8.00… S/ 72.00.» **(defecto: alternativa no solicitada)** |
| 9 | menor precio | La misma alternativa real del catálogo (80 / 8 / 72). |
| 10 | Esta bien ese | Instrucciones de pago (adelanto S/ 8.00) + «Ana, ¿me compartes tu apellido para completar tus datos? 😊» |
| 11 | Torres | «¿Podemos contactarte por este mismo WhatsApp para coordinar la cita? 😊» |
| 12 | Si | «¡Gracias! 💙 Tus datos quedaron completos. Cuando realices el adelanto, envía el comprobante por este chat para que el equipo lo revise.» |

Controles verificados: no hay pago antes del turno 10; hay exactamente un pago pendiente; no se
afirma pago verificado ni cita confirmada; el turno informativo no vuelve a cotizar.

## Lo que el replay detecta

1. **Repetición de preguntas:** los turnos 5 y 6 producen exactamente el mismo texto.
2. **Falta de explicación antes del precio:** el turno 4 empieza con el importe.
3. **Alternativas económicas no solicitadas:** el turno 8 ofrece S/ 80 tras un «si» ambiguo.
4. **Casos negativos que no deben activar rebaja:** «no me parece caro», «lo pensaré» y silencio;
   «¿hay algo más económico?» sí la permite.
5. **Un «sí» a información, destinatario o teléfono no acepta una cotización.**

## Para validar la Fase 1

Revisar y confirmar:

- [X] Las reglas e importes del replay coinciden con el negocio: 90 / 50 / 40 y alternativa 80 / 8 / 72.
- [X] Los ejemplos de conversación de arriba reflejan el comportamiento esperado.
- [X] Las 6 regresiones conocidas quedan identificadas y no se ocultaron.
- [X] Se aprueba pasar a la Fase 2 (dudas, repeticiones y alternativas económicas).

## Pendientes fuera de la Fase 1

- Limpieza de los 4 Durable Objects con estado: **pausada**, sin decisión del usuario.
- El bot de producción sigue pausado (`bot_paused = "1"`).
- Ninguna fase posterior se inició.
