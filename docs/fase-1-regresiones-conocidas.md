# Regresiones conocidas

Fecha de creación: 8 de diciembre de 2026.
Última actualización: 8 de diciembre de 2026 (cierre de la Fase 2).

Estos defectos se **detectaron** en la base de pruebas de la Fase 1. La Fase 2 corrigió dos de
los tres defectos conversacionales; el resto sigue identificado y **no se oculta** cambiando
expectativas. Las pruebas que siguen abiertas usan `it.fails`: la suite queda verde solo mientras
el defecto exista y, al corregirlo, la prueba falla para obligar a actualizarla.

## Corregidas en la Fase 2

| # | Prueba | Qué se corrigió |
|---|---|---|
| 1 | `test/eval/senses-replay.test.ts` — turnos 5 y 6 | Una pregunta concreta ya no se intercepta con `ask_doubt`; se responde con conocimiento y sin repetir «¿Qué te gustaría aclarar?». |
| 2 | `test/eval/senses-replay.test.ts` — turno 8 | Un «si» ambiguo ya no se acepta como objeción de precio; la alternativa económica solo se ofrece con una solicitud explícita. |

También se eliminó la invitación a «menor precio» de los mensajes de bloqueo comercial y del
seguimiento por silencio. Ver `docs/fase-2-reporte.md`.

## Defectos de redacción comercial (Fase 3)

| # | Prueba | Qué falta | Riesgo |
|---|---|---|---|
| 1 | `test/commerce/replies.test.ts` — `quoteService` | La cotización no advierte que el pago **no confirma la cita**. | El cliente puede interpretar que pagar asegura el horario. |
| 2 | `test/commerce/replies.test.ts` — `acceptQuote` pendiente | Al entregar los datos de pago no indica que quedan **pendientes de verificación**. | Se puede leer como pago ya validado. |
| 3 | `test/commerce/replies.test.ts` — `acceptQuote` con Yape | No repite que el pago **no confirma la cita**. | La aceptación no distingue pago, verificación y cita. |

## Defecto de conversación pendiente (Fase 3)

| # | Turno | Qué ocurre hoy | Qué debe ocurrir |
|---|---|---|---|
| 4 | 4 | El bot presenta «Consulta o sesión regular (presencial) cuesta S/ 90.00…» sin explicar antes qué es la sesión ni para qué sirve. | Conectar la solicitud, explicar el servicio y la modalidad, y recién después mostrar importes. |

## Cómo se reproduce

```powershell
pnpm exec vitest run test/commerce/replies.test.ts test/eval/senses-replay.test.ts
```

Resultado esperado: **suite verde con 4 pruebas marcadas como fallo esperado** (3 de redacción
comercial y 1 de explicación previa al precio). Los detalles del replay están en
`test/fixtures/senses-incident-replay.json` y `docs/fase-2-reporte.md`.
