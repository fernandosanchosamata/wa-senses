# Fase 3 — Reporte de implementación

Fecha: 9 de diciembre de 2026.
Alcance: explicar el servicio antes del precio. **No se modificaron tarifas y no se enviaron
mensajes a clientes para este reporte.** Los ejemplos provienen del replay aislado (D1 local,
canal capturado en memoria).

> El parche urgente del bucle de destinatario (`bindPendingAnswer`, `recipientStep`) vive en el
> árbol local sin commit ni despliegue y **no forma parte de esta fase**. Se mantiene porque el
> usuario lo aprobó; su reporte va aparte.

## Estado por etapa

| Etapa | Estado |
|---|---|
| Implementado | **Sí.** Código en el commit `75da5c7` (8/12 17:41 −05:00): descripción pública, orden explicación→precio, ruta de precio directo y avisos de pago/cita. |
| Probado | **Sí.** `pnpm typecheck` limpio y suite de referencia en verde: 15 archivos, 125 pruebas. |
| Validado por el usuario | **No.** Pendiente de esta revisión. |
| Desplegado | **Sí, por fecha.** El último despliegue de código (8/12 22:54 UTC) es posterior al commit de la fase. No se comparó el bundle desplegado; la verificación es por horario. El cambio de secreto del 9/12 11:41 UTC no altera el código. |

## Cambios realizados

### 1. Descripción pública aprobada de la Consulta o sesión regular

- `src/commerce/replies.ts`: `regularConsultationPurpose` define el texto público aprobado:
  «Es un espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación
  sobre los siguientes pasos».
- Se usa en lugar de las descripciones heredadas del catálogo, que mencionan categorías internas
  («profesionales más jóvenes», «Senior de especialización intermedia»).
- La modalidad, el precio, el adelanto y el saldo **siempre** vienen de la cotización del catálogo
  vigente. No hay importes ni modalidad escritos como constantes en el prompt ni en los textos.

### 2. Orden de la primera recomendación

`src/commerce/replies.ts` (rama `firstAttention` de `commercialToolReply`) arma:

1. conexión con la solicitud («Como sería tu primera atención…»),
2. servicio y finalidad,
3. modalidad registrada,
4. precio total, adelanto y saldo,
5. aviso «El adelanto no confirma la cita: el equipo coordina el día y la hora»,
6. una sola pregunta de cierre.

### 3. Ruta determinista para el precio pedido directamente

- `src/commerce/advice.ts`: `firstAttentionStep` devuelve `price_requested` cuando la persona
  pregunta cuánto cuesta, en lugar de esconder el precio detrás de otra pregunta.
- Esa ruta **no** se aplica si se pregunta por un servicio específico (pareja, familiar,
  evaluación, paquete, terapia, lenguaje, psicopedagogía, certificado, informe, niño/niña,
  adolescente) ni si ya hay una propuesta presentada.

### 4. Avisos de pago y cita

- `advanceDoesNotConfirm` se incluye en la cotización y en la aceptación.
- `acceptQuote` y `getPaymentStatus` mantienen la distinción: comprobante recibido ≠ pago
  verificado ≠ cita confirmada.

### 5. Instrucciones del prompt alineadas

`src/settings-loader.ts`:

- explicar brevemente qué es el servicio y para qué sirve **antes** de los importes, indicando la
  modalidad registrada, sin inventar duración, beneficios ni inclusiones;
- si piden el precio directamente, responderlo sin pedir permiso previo;
- no repetir la invitación a pagar en turnos posteriores ni tras resolver una duda;
- conservar la regla de que un «sí» a información o a conocer el precio no acepta una cotización.

### 6. Pruebas añadidas

- `test/commerce/replies.test.ts`: la primera recomendación explica antes de los importes, incluye
  modalidad y avisos, y no muestra categorías internas; el catálogo sin cotización no inventa
  precio ni modalidad.
- `test/commerce/dialogue.test.ts`: precio directo sin preguntas innecesarias; servicio específico
  no recibe la consulta regular; no se recotiza si ya hay propuesta.
- `test/eval/senses-replay.test.ts`: el turno 4 del replay exige explicación antes del primer
  importe y ausencia de Junior/Senior/Máster; los turnos 5 a 8 no repiten invitación a pagar.

## Ejemplos de conversación (replay aislado, salida real capturada)

### Primera atención (turnos 2 a 4)

| Turno | Usuario | Respuesta del bot |
|---|---|---|
| 2 | Me llamo Ana | «¿La atención sería para ti? 😊» |
| 3 | Si | «¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊» |
| 4 | Es la primera vez | «Perfecto. Como sería tu primera atención, una opción para comenzar es la Consulta o sesión regular, presencial.\n\nEs un espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre los siguientes pasos.\n\nTiene un valor de S/ 90.00. El adelanto es de S/ 50.00 y el saldo de S/ 40.00. El adelanto no confirma la cita: el equipo coordina el día y la hora. ¿Tienes alguna duda sobre la sesión? 😊» |

Antes de la fase, el turno 4 presentaba el importe sin explicar qué era el servicio ni la
modalidad. Ahora la explicación aparece antes del primer «S/».

### Precio pedido directamente

Entrada: «¿Cuánto cuesta?» con primera atención ya identificada → ruta `price_requested`, que
presenta la cotización vigente sin intercalar preguntas. Entrada: «¿Cuánto cuesta la terapia de
pareja?» → no se impone la consulta regular; sigue el camino informativo del servicio solicitado.

### Aviso al aceptar (turno 10 del replay)

> «Te comparto las instrucciones oficiales para hacer el adelanto. Adelanto: S/ 8.00. … El pago
> queda pendiente de verificación y no confirma la cita por sí solo.»

## Verificación de las tareas de la fase

| Tarea | Evidencia |
|---|---|
| Descripción pública aprobada, sin categorías internas | `regularConsultationPurpose` en `replies.ts`; prueba que prohíbe Junior/Senior/Máster. |
| Explicación en la respuesta automática, no solo en el prompt | Rama `firstAttention` de `commercialToolReply`; turno 4 del replay con `llm: false`. |
| Orden conexión → servicio → modalidad → importes → cierre | Prueba que compara la posición de la explicación con el primer importe. |
| Importes y condiciones desde el catálogo | La cotización usa `quoteService`; ninguna constante de precio en `replies.ts` ni en `settings-loader.ts`. |
| Precio directo sin ocultarlo | Prueba `price_requested` en `dialogue.test.ts`. |
| No imponer la consulta regular a otro servicio | Prueba con «terapia de pareja»; `recommend()` excluye servicios nombrados. |
| Cierres sin invitación repetida a pagar | Instrucciones del prompt y turnos 5–8 del replay con 0 pagos creados. |

## Pruebas y resultados

```powershell
pnpm typecheck
pnpm exec vitest run test/commerce test/llm/runTurn.test.ts test/llm/knowledge-context.test.ts test/tools/searchKb.test.ts test/tools/handoffHuman.test.ts test/scripts/eval-bot-live.test.ts test/eval/eval-scenarios.test.ts test/eval/senses-replay.test.ts
```

| Métrica | Resultado |
|---|---:|
| Archivos | 15 |
| Archivos que pasan | 15 |
| Pruebas | 125 |
| Fallan | 0 |

La suite completa (`pnpm test`) sigue mostrando fallos antiguos fuera de este alcance (admin,
panel LLM, canales, contactos, follow-up genérico y override de prompt). No provienen de esta
fase y no se ocultaron; el detalle está en `docs/fase-1-estado-inicial.md`.

## Casos negativos verificados

| Caso | Resultado |
|---|---|
| Textos públicos de la primera recomendación | Sin Junior/Senior/Máster, sin duración inventada ni beneficios no respaldados. |
| Catálogo sin cotización disponible | Responde que hace falta una propuesta actualizada; no inventa precio ni modalidad. |
| Pregunta por un servicio específico | No se sustituye por la consulta regular. |
| Primera recomendación | No incluye alternativa económica; el turno 9 solo la muestra porque la pidió. |
| Turnos informativos posteriores | No repiten bienvenida, precio ni invitación a pagar; no se crea pago antes del turno 10. |
| Aceptación | Un solo pago pendiente; no se afirma pago verificado ni cita confirmada. |

## Para validar la Fase 3

- [X] En una primera atención se entiende qué servicio se ofrece y para qué sirve antes de leer el importe.
- [X] No aparecen Junior/Senior/Máster, duración inventada ni beneficios no respaldados.
- [X] Un catálogo cambiado o no disponible produce una respuesta correcta, sin inventar precio ni modalidad.
- [X] Apruebas el estilo, la extensión y la explicación, y **validas esta fase**.

**Validación:** aprobada por el usuario el 9 de diciembre de 2026, con autorización para continuar
con la Fase 4.

## Pendientes fuera de la Fase 3

- Parche urgente local del bucle de destinatario: implementado y probado, **sin commit ni despliegue**.
- Fase 4: aceptación contextual y continuidad del registro.
- Limpieza de los 4 Durable Objects con estado: **pausada**, sin autorización.
- No hay una autorización de despliegue separada para el parche urgente.

## Cierre y autorización de despliegue

- [X] Cambios concretos revisados y pruebas relevantes aprobadas.
- [X] Ejemplos de conversación revisados por el usuario.
- [X] Fase validada explícitamente por el usuario.
- [X] Alcance de despliegue y forma de reversión definidos.
- [ ] Despliegue autorizado por el usuario, si corresponde.
- [ ] Despliegue realizado y verificado, si fue autorizado.
- [X] Pendientes documentados antes de comenzar la siguiente fase.

**Fase:** 3 — Explicar el servicio antes del precio
**Fecha:** 9 de diciembre de 2026
**Resultado:** Validada por el usuario. El código ya estaba incluido en el despliegue del 8 de diciembre; no requiere un despliegue adicional.
