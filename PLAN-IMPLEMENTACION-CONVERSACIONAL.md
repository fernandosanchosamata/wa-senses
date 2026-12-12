# Plan de implementación conversacional — SENSES

**Instrucción: marca con una X cada tarea terminada, cambiando `[ ]` por `[X]`. No marques una fase como validada hasta que el usuario haya revisado sus resultados y confirmado su aprobación.**

Fecha: 8 de diciembre de 2026. Basado en el [diagnóstico técnico](./DIAGNOSTICO-ARQUITECTURA-CONVERSACIONAL.md).

## Forma de trabajo

- Ejecutar una fase a la vez, en el orden indicado.
- Al terminar cada fase, entregar: cambios realizados, pruebas y resultados, ejemplos de conversación y pendientes.
- Detener el avance entre fases para permitir la validación del usuario. Registrar abajo su aprobación y observaciones.
- No confundir “implementado”, “probado”, “validado por el usuario” y “desplegado”: son pasos distintos.
- Realizar pruebas con datos aislados y salida capturada; no enviar mensajes a clientes ni ejecutar pruebas sobre conversaciones productivas.
- Presentar los cambios y resultados antes de cualquier despliegue; coordinar su autorización por separado. Las correcciones urgentes pueden desplegarse por fase, no es necesario esperar a completar todo el plan.
- No eliminar datos, modificar tarifas ni descartar cambios existentes como parte de este plan.

## Fase 1 — Base de pruebas y reglas del negocio

**Prioridad: imprescindible. Objetivo: contar con una referencia fiable antes de corregir el comportamiento.**

- [X] Registrar el estado inicial del código y los resultados actuales de las pruebas, sin descartar cambios previos.
- [X] Convertir la conversación del incidente en un escenario anonimizado de 12 intercambios, con respuestas/acciones esperadas por turno.
- [X] Añadir casos negativos: “no me parece caro”, “lo pensaré”, silencio, pregunta concreta y “sí” como respuesta a información, destinatario o teléfono.
- [X] Corregir fixtures y expectativas desactualizadas de las pruebas comerciales, manteniendo los controles de precios, aceptación, pagos y citas.
- [X] Separar las pruebas que verifican reglas/estados de las que evalúan claridad y tono; evitar exigir frases exactas cuando no sean necesarias.
- [X] Preparar un adaptador de salida capturable y datos de prueba aislados para los siguientes escenarios.

### Validación de la fase

- [X] Las pruebas existentes afectadas quedan alineadas con las reglas vigentes; los defectos aún pendientes aparecen como regresiones identificadas, sin ocultarlos ni cambiar expectativas para aprobarlos.
- [X] El escenario del incidente detecta la repetición de preguntas, la falta de explicación y la introducción de alternativas no solicitadas.
- [X] El usuario revisó las reglas y ejemplos esperados y **validó esta fase**.

**Fecha de validación:** 8 de diciembre de 2026 **Observaciones:** El usuario aprobó la Fase 1 y autorizó continuar con la Fase 2.

## Fase 2 — Corregir dudas, repeticiones y alternativas económicas

**Prioridad: crítica. Objetivo: resolver los fallos observados sin esperar una reestructuración completa.**

- [X] Distinguir “tengo una duda” de una pregunta ya formulada, como “¿por qué esa sesión?” o “¿qué me van a preguntar?”.
- [X] Impedir que `ask_doubt` intercepte una pregunta concreta; enviarla al resolver informativo con su contexto y fuentes.
- [X] Detectar la repetición de una misma pregunta del bot cuando el usuario ya respondió o explicó su duda; reparar la conversación sin reiniciarla.
- [X] No repetir precio, bienvenida o invitación a pagar después de cada explicación.
- [X] Exigir objeción económica explícita o solicitud explícita pertinente para recomendar una alternativa de menor precio.
- [X] Quitar las invitaciones a menor precio de mensajes de error y bloqueos comerciales.
- [X] Impedir ofertas económicas por silencio, indecisión o fallback de categoría; mantener la prohibición actual de seguimiento promocional.
- [X] Conservar la consulta legítima de alternativas cuando el usuario la solicite; no inventar descuentos ni inferir presupuesto.

### Validación de la fase

- [X] Los turnos “¿por qué esa sesión?” y “¿qué me van a preguntar?” reciben respuestas directas, sin pedir nuevamente cuál es la duda.
- [X] “Lo pensaré”, silencio y “no me parece caro” no activan una alternativa económica; “¿hay algo más económico?” sí permite consultarla.
- [X] Los escenarios de regresión de esta fase pasan y no se debilitan las validaciones económicas.
- [X] El usuario probó los ejemplos y **validó esta fase**.

**Fecha de validación:** 8 de diciembre de 2026 **Observaciones:** El usuario aprobó la Fase 2 y autorizó continuar con la Fase 3.

## Fase 3 — Explicar el servicio antes del precio

**Prioridad: alta y necesaria. Objetivo: mejorar la comprensión y confianza en la recomendación.**

- [X] Definir y revisar una descripción pública aprobada de la Consulta o sesión regular: finalidad, modalidad e inclusiones confirmadas, sin categorías internas ni promesas clínicas.
- [X] Incorporar esa explicación breve en la respuesta automática de primera recomendación; no depender únicamente de instrucciones al LLM.
- [X] Presentar en orden: conexión con la solicitud → servicio y finalidad → modalidad → precio, adelanto y saldo → cierre contextual opcional.
- [X] Mantener todos los importes y condiciones variables vinculados al catálogo vigente, sin copiarlos como constantes al prompt.
- [X] Responder de manera breve a quien pide directamente el precio, sin ocultarlo detrás de preguntas innecesarias.
- [X] No imponer la consulta regular a quien solicita otra prestación específica habilitada; no presentarla como indicación clínica obligatoria.
- [X] Revisar las instrucciones contradictorias de cierres para que no se ofrezca el pago repetidamente.

### Validación de la fase

- [X] En una primera atención, el usuario entiende qué servicio se ofrece y para qué sirve antes de leer el importe.
- [X] No aparecen Junior/Senior/Máster, duración inventada ni beneficios no respaldados.
- [X] Catálogo cambiado o no disponible produce una respuesta correcta, sin inventar precio ni modalidad.
- [X] El usuario aprobó el estilo, extensión y explicación y **validó esta fase**.

**Fecha de validación:** 9 de diciembre de 2026 **Observaciones:** El usuario validó la Fase 3 y autorizó continuar con la Fase 4. Reporte en `docs/fase-3-reporte.md`; implementación en el commit `75da5c7`, ya incluida en el despliegue del 8 de diciembre.

## Fase 4 — Aceptación contextual y continuidad del registro

**Prioridad: crítica antes de ampliar el cierre autónomo. Objetivo: que información, aceptación y pago no se confundan.**

- [X] Separar intención de recibir información, elección de servicio, aceptación de propuesta y solicitud de datos de pago.
- [X] Vincular las respuestas cortas a la pregunta pendiente y a la propuesta concreta; un “sí” a información no autoriza pago.
- [X] Mantener la propuesta vigente después de resolver dudas; no recotizar salvo cambio, vencimiento o presentación incompleta.
- [X] Registrar de forma estructurada qué propuesta e importes fueron presentados, evitando validar su presentación solo mediante búsqueda de números en texto.
- [X] Registrar el estado anterior/posterior y motivo de bloqueos comerciales para explicar incidentes como el intento de aceptación fallido.
- [X] Reutilizar datos administrativos confirmados y permitir correcciones incluso cuando el registro ya esté completo.
- [X] Mantener separados paciente y contacto; probar cambio de paciente y negativa a dar datos.
- [X] Preservar la distinción entre comprobante recibido, pago verificado y cita confirmada.

### Validación de la fase

- [X] “Sí” después de información, destinatario, dudas o teléfono no acepta una cotización.
- [X] Una aceptación válida conserva servicio e importes correctos y entrega únicamente instrucciones oficiales.
- [X] Una propuesta reemplazada, vencida o modificada no puede aceptarse como si siguiera vigente.
- [X] No se repiden datos resueltos y las correcciones actualizan al sujeto correcto.
- [X] El usuario revisó el recorrido completo hasta pago pendiente y **validó esta fase**.

**Fecha de validación:** 9 de diciembre de 2026 **Observaciones:** El usuario aprobó explícitamente la Fase 4 tras la revisión de otro agente y autorizó continuar con la Fase 5.

## Fase 5 — Estado unificado y política conversacional

**Prioridad: necesaria para estabilizar y mantener el sistema. Objetivo: reducir decisiones contradictorias entre componentes.**

- [X] Definir un estado conversacional versionado: episodio, paciente/contacto, datos confirmados, pregunta pendiente, propuesta vigente y responsable de atención.
- [X] Identificar preguntas pendientes por tipo y propósito, no solo por su texto redactado.
- [X] Centralizar transiciones y reglas de acción; el intérprete propone hechos/intenciones, pero no concede autorización comercial.
- [X] Integrar progresivamente los estados de interpretación, recomendación y registro, sin duplicar la verdad de pagos y citas.
- [X] Definir invalidaciones al cambiar de paciente, servicio o propuesta, incluyendo dos pacientes con el mismo parentesco.
- [X] Añadir control de revisión y orden de eventos para evitar sobrescrituras y transiciones duplicadas.
- [X] Migrar metadata existente de forma compatible y probar conversaciones que ya estaban en curso.
- [X] Separar responsabilidades del orquestador en interpretación, política, ejecución y planificación de respuesta.

### Validación de la fase

- [X] Todos los escenarios de fases anteriores conservan su comportamiento.
- [X] Saludar no reinicia el flujo; cambiar de paciente no reutiliza datos incorrectos.
- [X] Reiniciar el agente conserva el estado y permite continuar sin repetir preguntas resueltas.
- [X] El usuario revisó continuidad, interrupciones y correcciones y **validó esta fase**.

**Fecha de validación:** 10 de diciembre de 2026. **Observaciones:** Implementación y pruebas documentadas en el [reporte de Fase 5](./docs/fase-5-reporte.md). Despliegue autorizado para pruebas y realizado el 10 de diciembre de 2026; versión `3b009508-a37a-4156-80ca-de0edf0a7bcf`, health correcto. El usuario aprobó el cierre de la Fase 5 y autorizó integrar a `main` y publicar en GitHub. Fase 5 completa; no se inició la Fase 6.

## Fase 5.1 — Sujeto del paciente y repetición de tarifa

**Prioridad: correctiva. Origen: conversación real con +51918575991 del 10 de diciembre de 2026.**

- [X] Detectar al paciente por parentesco posesivo («mi hijo tiene…», «mi hija necesita…»), con tolerancia a typos y sin confundir al contacto con el paciente.
- [X] Traducir `relationship` a `patientSubject` en el intérprete y añadir un puente determinista sobre el mensaje literal.
- [X] Personalizar la cotización y la explicación del servicio según el paciente.
- [X] Repetir la cotización vigente cuando preguntan el precio después de presentarla, sin crear otra ni bloquear el importe.
- [X] Evitar que una pregunta de precio se clasifique como `request_payment`.
- [X] Añadir pruebas de sujeto, typos, contacto/paciente, cotización personalizada y repetición de precio.
- [X] Añadir un replay de la conversación real a la suite de evaluación.

### Validación de la fase

- [ ] El primer mensaje sobre el hijo avanza a la pregunta de visita, no a la de destinatario.
- [ ] La cotización se dirige al paciente.
- [ ] La repetición de precio responde con los importes vigentes y sin el mensaje de «necesito confirmar».
- [ ] `pnpm typecheck` limpio y suite de referencia en verde.
- [ ] El usuario revisó el recorrido corregido y **validó esta fase**.

**Fecha de validación:** __________ **Observaciones:** Implementación y pruebas documentadas en el [reporte de Fase 5.1](./docs/fase-5-1-reporte.md). Desplegada el 10 de diciembre de 2026 con versión `2f5d3c8e-934f-42f7-9493-75f81586a199`; `/health` responde `ok`. Pendiente la validación del usuario.

## Fase 5.2 — Segunda implementación por subfases

**Base:** rama nueva desde `main` en `3db4f3f`. El primer intento se conserva en su worktree como referencia; no se incorpora íntegramente. No se modifica producción como parte de estas tareas.

### 5.2.A — Recuperar el comportamiento existente

- [X] Reproducir de forma anonimizada los dos incidentes con estado y mensajes aislados: saludo agrupado, reconocimiento del hijo, respuesta contextual sobre atención previa, aceptación repetida y pregunta de horarios.
- [X] Corregir las rutas identificadas de desincronización entre mensaje recibido y contexto de aceptación. No utilizar una respuesta del asistente posterior a la recepción como evidencia del consentimiento.
- [X] Corregir saludos agrupados y variantes; conservar la bienvenida y emojis existentes sin reiniciar conversaciones.
- [X] Reconocer al paciente por referencias explícitas como «mi hijo se porta mal»; conservar el sujeto a través de interrupciones y respuestas cortas.
- [X] Interpretar la atención previa en el contexto de la pregunta sobre SENSES, sin repetirla ante una respuesta suficiente. La clasificación completa de atención externa queda para 5.2.B.
- [X] Evitar cierres de pago tras agradecimientos o preguntas informativas y retirar la instrucción de repetir una frase ante un bloqueo.
- [X] Ejecutar regresiones de fases 2–5.1 y documentar resultados y limitaciones. No marcar como validada sin revisión del usuario.

**Hallazgo confirmado en la reproducción:** el punto decimal de «S/ 90.00» cortaba la pregunta de confirmación. El «sí» explícito ahora se vincula al turno y a la propuesta antes de pasar por las verificaciones habituales de pago. La ruta de respuestas preparadas después de la recepción también se corrigió, sin atribuirle por sí sola el incidente de producción.

**Verificación:** TypeScript sin errores; 109 pruebas de referencia y dos reproducciones específicas en ejecuciones separadas. Las pruebas de orquestación usaron D1 aislado, con interpretación y salida simuladas. La instalación independiente congelada no terminó; se usaron las dependencias locales ya disponibles, con Vitest 4.1.7 y Miniflare 4.20260526.0. No se probó contra producción, no se cambió el modelo y no se desplegó.

**Despliegue 5.2.A para pruebas del usuario:** Worker `wa-sensespsicologos`, versión `2e8f07a6-c14d-4c77-8770-cd9637e44179`. Empaquetado previo correcto con Wrangler 4.95.0 y `/health` respondió HTTP 200 `ok` tras publicar. Versión inmediatamente anterior: `2f78a7ef-c1ba-4bb1-8d27-1058d22c14a2`. Se conservaron las variables remotas; no se ejecutaron migraciones ni se integró a main. Pendiente validación funcional del usuario.

### 5.2.B — Atención externa y servicios específicos

- [X] Separar atención externa y previa en SENSES por paciente, con correcciones y compatibilidad de conversaciones en curso.
- [X] Responder servicios conocidos con catálogo vigente; ofrecer paquetes Senior compatibles sin revelar categorías internas, inventar precios ni imponer consulta regular.
- [X] Ofrecer consulta regular para orientación cuando no conozca la terapia o necesite orientación sobre paquetes. Distinguir información, comprensión, propuesta y aceptación.
- [X] Verificar escenarios multiturno y fallos de catálogo, cambio de paciente y preservación de preguntas concretas.

**Ajuste adicional de 5.2.A:** una prueba del usuario reveló «hola / buenos tardes». El saludo agrupado admite ahora esa variante, conserva la bienvenida original y se resuelve antes del intérprete. Las conversaciones con respuesta previa no reciben una nueva bienvenida.

**Alcance de 5.2.B:** el historial externo es un dato declarativo, no equivale a continuidad en SENSES ni acredita compatibilidad clínica. Cambiar de paciente invalida el catálogo anterior. Informar no crea propuesta; aceptar que se prepare una propuesta de paquete no autoriza pago. La ruta de continuadores de SENSES y la llamada opcional siguen en 5.2.C.

**Despliegue para pruebas:** Worker `wa-sensespsicologos`, versión `7a9a0927-e9c4-4f9f-908c-72d87670f5a8` (5.2.B y ajuste del saludo agrupado). Empaquetado previo correcto y `/health` verificado con HTTP 200 `ok`. Versión anterior: `2e8f07a6-c14d-4c77-8770-cd9637e44179`. Sin migraciones ni integración a `main`. Pendiente validación funcional del usuario.

**Verificación local:** TypeScript sin errores. Pasaron 82 pruebas de referencia en la primera pasada, 24 de regresión tras adelantar la bienvenida, y los 3 recorridos de 5.2.B tras añadir el filtro de modalidad. Los conteos se solapan. Se usó D1 aislado, sin enviar mensajes productivos. Pendiente validación del usuario.

### 5.2.C — Continuadores y derivación humana

- [X] Reconocer continuadores aunque no haya historial en el bot; ofrecer la Consulta o sesión regular con tarifa Senior vigente y permitir contratar con controles existentes.
- [X] Ofrecer llamada opcional con psicólogo especializado del Call Center; registrar solo ante solicitud explícita o aceptación contextual. Aclarar un «sí» ambiguo entre sesión y llamada.
- [X] Solicitar solo datos necesarios no disponibles, explicar el motivo y reutilizar datos confirmados. No inventar acceso a historia clínica.
- [X] Evitar tickets duplicados, afirmaciones falsas de entrega y respuestas que compitan con el equipo que tomó la conversación.

**Compatibilidad:** los tickets de continuidad pendientes, incluidos los del flujo anterior, ya no bloquean por sí solos una sesión. Si el equipo tomó el caso, el bot se mantiene en silencio en el flujo ordinario. Se mantuvieron las validaciones de propuesta y pago, sin cambios de esquema ni de tarifas. La notificación se deduplica por ticket; el mensaje al paciente confirma el registro, no la entrega de la notificación ni el horario de la llamada.

**Verificación local:** TypeScript sin errores, 74 pruebas de la suite seleccionada y 3 recorridos de continuidad reejecutados tras el ajuste final (conteos solapados). Se usó D1 aislado y salida capturada. Sin despliegue, sin envío por canales productivos y pendiente de validación del usuario.

### 5.2.D — Verificación y entrega

- [X] Ejecutar `pnpm typecheck` y las suites relevantes con dependencias fijadas por el lockfile; documentar íntegramente cualquier limitación de Miniflare.
- [X] Cubrir los cinco escenarios de negocio y los dos incidentes, incluidos precios ausentes/vencidos, reintentos, paciente distinto, interrupciones y consentimiento.
- [X] Preparar reporte con ejemplos, resultados y pendientes; distinguir implementación, pruebas, validación y despliegue.
- [X] El usuario revisó el recorrido y **validó la Fase 5.2**.

**Fecha de validación:** 11 de diciembre de 2026. **Observaciones:** El usuario aprobó la Fase 5.2 tras revisar el [reporte](./docs/fase-5-2-reporte.md) y las transcripciones, y autorizó continuar con la Fase 6. No se desplegó 5.2.C ni se integró a `main`; ambas acciones siguen pendientes de autorización.

**Verificación 5.2.D:** `pnpm install --frozen-lockfile` completó en este worktree (6m 41s; Vitest 4.1.7, Miniflare 4.20260526.0, Wrangler 4.95.0). `pnpm typecheck` exit 0. Suites 5.2 + replay + continuidad + eval: 39/39 en 6 archivos. Nueva suite de recorridos `test/eval/phase-5-2-d.test.ts`: 4/4, con transcripciones en `docs/fase-5-2-transcripciones.json`. La suite completa terminó: 858 pruebas, 799 aprobadas, 58 fallidas y 1 omitida. La misma suite en `main` en `3db4f3f` da 846 pruebas, 787 aprobadas y las mismas 58 fallidas en los mismos 23 archivos; la diferencia son las 12 pruebas nuevas de 5.2, por lo que no hay regresiones (detalle en el reporte). Modelo e intérprete simulados; sin canales productivos. Reporte en el [reporte de Fase 5.2](./docs/fase-5-2-reporte.md). Producción verificada en `446e810e-c1ee-4d7d-92f2-858b296a1c11` (no proviene de este worktree). No se desplegó 5.2.C ni se integró a `main`. Pendiente la validación del usuario.

## Fase 6 — Evaluaciones y observabilidad de producción

**Prioridad: necesaria. Objetivo: detectar regresiones y explicar cada respuesta sin depender de suposiciones.**

- [X] Ejecutar escenarios multitur­no sobre la orquestación real con D1 aislado y captura fiable de salida; reemplazar la recuperación incorrecta de respuestas salientes mediante `getUpdates`.
- [X] Aislar identidad, estado y catálogo por escenario para evitar contaminación entre pruebas.
- [X] Evaluar estados, herramientas, consentimiento, importes y repeticiones con comprobaciones deterministas.
- [X] Añadir evaluaciones con LLM real en un entorno de pruebas; usar juez/revisión humana para claridad y empatía, no como única validación de pagos. *(Resultados y pendientes en [Correcciones de la etapa 3](#correcciones-de-la-etapa-3).)*
- [ ] Integrar los escenarios críticos en CI y versionar política, prompt, modelo y datos del catálogo usados en evaluaciones.
- [X] Añadir `turnId` y trazas de intención, hechos aceptados, acción permitida/bloqueada, cambios de estado, fuentes y resultado de entrega.

**Avance (11 dic 2026):** trazas implementadas en `src/observability/turn-trace.ts` y `turn_traces` en el esquema. Registran intención, hechos aceptados y rechazados con motivo, plan de política, catálogo, cotización, aceptación y ruta de respuesta. La entrega real queda para la Fase 7. Redacción probada (sin teléfonos, correos, referencias ni claves) y escritura best-effort con interruptor `TURN_TRACE`. Pruebas: 10 nuevas en `test/observability/`; 46/46 en las suites relacionadas.

- [X] Registrar latencia y consumo del intérprete y generador, incluidas las rutas con respuesta fija.
- [X] Medir preguntas repetidas, dudas no respondidas, alternativas económicas indebidas, errores de aceptación y recuperación; no usar “menos handoffs” como sinónimo de mejor calidad.
- [X] Minimizar información sensible en trazas y comprobar que no aparecen credenciales.

**Avance (etapa 3, 12 dic 2026):** runner en proceso en `scripts/eval/` con dos modos. `eval:critical` corre la orquestación real con D1 aislado, intérprete/modelo simulados y salida capturada: **9/9 escenarios, 7/7 críticos**, sin red ni gasto. Por decisión del usuario el presupuesto de OpenRouter es USD 1 por corrida y USD 2 por semana, separado de otros proveedores. La captura por `getUpdates` se eliminó; el modo desplegado queda pendiente de la bandeja de salida de la Fase 7. Cada corrida deja un JSON `version: 1` con manifiesto y comparación por escenario. Las corridas live con OpenRouter realizadas hasta ahora fueron parciales por presupuesto; requieren revisión de sus resultados.

**Avance (etapa 2, 11 dic 2026):** `src/observability/metrics.ts` calcula M1–M8 sobre `turn_traces` y las tablas comerciales, con lectura best-effort (si el esquema aún no está aplicado devuelve vacío en lugar de romper el panel). El Resumen muestra una tarjeta “Calidad y costo — últimos 30 días” con repeticiones, dudas sin fuente, alternativas indebidas, aceptaciones bloqueadas, duplicados, p95 y costo del mes; los eval no van al panel. Duplicados de tickets abiertos y de pagos por propuesta quedan como centinelas estructurales (índices únicos), y los duplicados reales se miden por cotizaciones repetidas de la misma versión y comprobantes repetidos por pago. Pruebas nuevas: 8 (métricas puras + D1 real).

### Correcciones de la etapa 3

**Estado al 12 de diciembre de 2026 · En curso.** Completar este bloque antes de integrar la batería en CI (etapa 4). El [plan técnico de la fase 6](./docs/fase-6-plan.md) mantiene la arquitectura, los presupuestos y las decisiones de operación. Esta lista concentra el seguimiento de las correcciones.

**Punto de partida.** En Cloudflare, las corridas iniciadas a las 13:19 y 13:24 UTC aprobaron 5/9 y 6/9 escenarios. Ambas fallaron en horarios, negación de objeción y el incidente de 12 turnos. En la segunda pasaron las 22 comprobaciones automáticas y 5/7 escenarios críticos. En el incidente se creó un pago en el turno 10 de la primera corrida y ninguno en la segunda. Las comprobaciones permitían ambos resultados.

**Hipótesis por verificar.** En la segunda corrida, 10 respuestas midieron 150 caracteres y 3 midieron 123. Coinciden con las longitudes de los mensajes de recuperación de lectura y escritura de `src/llm/runTurn.ts`. Los informes históricos carecen de las respuestas completas. Para atribuir un fallo al proveedor, las herramientas o la interpretación se necesita evidencia del turno.

#### A. Preparar el diagnóstico local sin llamadas a proveedores

- [X] Guardar en el JSON el diálogo completo de cada turno finalizado, la intención y acción interpretadas cuando haya traza, la ruta, los pendientes y los cambios comerciales. Se mantienen las comprobaciones y el veredicto del juez. Verificación inicial de `scripts/eval/report.ts` y `runner.ts` con 14 pruebas unitarias y TypeScript. Captura validada de extremo a extremo en modo simulado.
- [X] **A1. Diagnósticos por turno.** Incorporar identificador, modelo, herramientas, motivo de finalización, reintentos, errores depurados y respuesta de emergencia efectivamente enviada. Distinguir ausencia de traza de ausencia de error. Probar que un turno vacío no hereda datos anteriores. Usar solo conversaciones sintéticas o anonimizadas y excluir secretos, argumentos sensibles y datos de producción.
- [X] **A2. Conocimiento controlado.** En `test/helpers/sensesScenario.ts`, proporcionar a `knowledgeForTurn` fuentes versionadas para sábados, modalidad y primera sesión. Para sábados se usa un horario sintético de prueba porque falta una fuente institucional verificada. Probar cada pregunta con y sin fuente. Verificar que la respuesta resuelve la duda o reconoce la falta de información sin inventar horarios ni disponibilidad. Registrar qué fuente se entregó.
- [X] **A3. Comprobaciones comerciales y conversacionales.** En `scripts/eval/senses-scenarios.ts`, exigir en el incidente cero pagos hasta el turno 9 inclusive, uno nuevo en el 10 ante la aceptación prevista y uno total al cierre. Mantener los controles de tarifa y duplicados. Cubrir el sí informativo, la indecisión y las negaciones. Detectar fallos técnicos aunque el juez apruebe y señalar repeticiones injustificadas mediante el texto completo.
- [X] **A4. Recuperación simulada.** Probar respuesta vacía, error de transmisión, consulta recuperable, agotamiento de pasos y escritura de resultado incierto. Comprobar que los reintentos de lectura no generan escrituras y que nunca se repiten pagos, tickets ni avisos. Distinguir una recuperación exitosa de un fallo entregado al cliente.

**Salida de A.** Ejecutar TypeScript, pruebas unitarias y `pnpm eval:critical` sin red. Verificar el JSON del incidente turno a turno y demostrar con casos negativos que se detectan el pago omitido, el duplicado y la respuesta técnica. Registrar resultados antes de usar modelos reales.

**Verificación local del 12 de diciembre de 2026.** TypeScript sin errores, 39/39 pruebas unitarias y 13/13 escenarios (7/7 críticos, 72/72 comprobaciones). Informe local `eval-results/critical-2026-12-12T15-55-50-674Z-e8cfe098-9f30-4b99-b2c0-0ff0ec90faf1.json`. Los 29 turnos tienen identificadores distintos, diálogo y ruta. En el incidente, el turno 10 creó el único pago y los turnos 11 y 12 continuaron el registro. Las pruebas negativas detectaron pagos fuera de turno, omitidos y duplicados, y respuestas técnicas. El contexto llegó al modelo simulado en nueve turnos, tres con resultados vacíos. El horario de sábados es ficticio. Queda pendiente validar las respuestas generadas y el diagnóstico con modelos reales en B.

#### B. Diagnosticar con OpenRouter y Kilo y corregir según la evidencia

- [x] **B1. Obtener una referencia reproducible.** Probar primero `pnpm eval:gemini pregunta-especifica` con un proyecto gratuito confirmado. Revisar intérprete, generador, juez y consumo antes de ampliar el lote. La ruta anterior de Kilo queda disponible con `pnpm eval:kilo`. En modo automático, `pnpm eval:free` usa OpenRouter si tiene clave y pasa a Kilo si falla o falta la clave. Registrar qué solicitudes usaron Kilo en `freeFallbacks`. Las corridas de Cloudflare son antecedentes y quedan fuera de la comparación directa. Revisar primero los tres fallos recurrentes y los aprobados con posibles respuestas de emergencia. Conservar el identificador de ejecución, el manifiesto, el consumo y la evidencia por turno. Si cambió la batería, establecer una nueva referencia para comparar las correcciones.
- [x] **B2. Localizar la causa.** Contrastar pregunta, fuente, interpretación, acción permitida, herramienta, resultado persistido y respuesta final. En el turno 10 comprobar qué propuesta estaba vigente y dónde se interrumpió la aceptación. Clasificar cada fallo como problema del evaluador, del agente, del proveedor o del juez. Dejar explícitos los casos sin evidencia suficiente.
**Diagnóstico del 12 de diciembre de 2026.** La ejecución `live-2026-12-12T18-23-49-312Z-70997a42-4aad-4f80-b2e6-6350f7d0d0c9` aprobó 5 de 13 escenarios y 3 de 7 críticos. En seis escenarios fallidos la integración compatible con OpenAI rechazó llamadas sin índice y, tras reintentar, Google rechazó la continuación sin firma. El juez omitió la explicación anterior en la consulta para un hijo y la petición «menor precio» en el turno 9 del replay. En el turno 10 faltó la acción de aceptación y no se registró el pago esperado.

**Avance local de B3.** Se migraron intérprete, generador y juez al proveedor nativo de Google. Se verificó con respuestas simuladas el retorno de firmas con y sin streaming. La batería local aprobó 13 de 13 y 7 de 7 críticos. La validación parcial con Gemini se detalla a continuación.

- [X] **B3. Corregir y demostrar.** Para cada causa confirmada, reproducir el fallo con una prueba, aplicar el cambio acotado y verificar la prueba. Priorizar respuestas incompletas y consentimiento. Revisar después preguntas directas, negaciones y continuidad. Cambiar el prompt solo si el diagnóstico lo justifica. Documentar por separado cualquier propuesta que cambie las reglas comerciales.

##### B3. Registro del apellido en `incidente-1-replay` · 12 de diciembre de 2026

**Evidencia.** En `eval-results/live-2026-12-12T19-46-42-311Z-2e5408a6-3b4a-4dbe-b526-37231ab2c3c8.json` pasaron 4 de 5 escenarios y 3 de 4 críticos. Pasaron `pregunta-especifica`, `solicitud-humana`, `si-a-informacion` e `incidente-2-hijo-precio`. El juez detectó el bucle del replay aunque todas las comprobaciones anteriores pasaron. Para ubicar el fallo usar la numeración del JSON. El cliente respondió «Torres» en el turno 11. El juez lo situó por error en el 10.

**Causa.** En el turno 2 se obtuvo `contactGivenName` y en el 3 se confirmó que la atención era para la misma persona. Al llegar únicamente `patientSurname`, la ruta con interpretación buscaba ambos componentes en los hechos del intérprete. La ruta que reutilizaba el nombre guardado solo se ejecutaba en ausencia de interpretación. La simulación ocultaba el problema al entregar ambos componentes en el turno 11.

- [x] **Registro.** En `src/commerce/registration.ts`, `registrationTurn` usa `completeName` para combinar el apellido del mensaje actual con el nombre guardado cuando está pendiente ese apellido en la misma propuesta y para el mismo destinatario. Mantiene separados paciente y contacto cuando la atención es para otra persona. Las pruebas en `test/commerce/registration.test.ts` verifican los datos guardados, incluido el nombre del registro comercial.
- [x] **Simulación.** En `scripts/eval/senses-scenarios.ts` y `test/fixtures/senses-incident-replay.json`, el turno 2 aporta el nombre del contacto con acción `none` y el 11 solo el apellido del paciente. Conservar esta separación al actualizar los datos de prueba.
- [x] **Detección independiente del juez.** El escenario revisa texto y estado de los turnos 11 y 12. Las tres comprobaciones nuevas fallan al aplicarlas al JSON histórico, incluso si el juez está desactivado. Los casos negativos de `test/eval/local-diagnostics.test.ts` cubren ambas formulaciones del bucle.

**Verificación local posterior al cambio.** Pasaron las 51 pruebas de los cuatro archivos indicados y la comprobación de TypeScript. La ejecución simulada `critical-2026-12-12T20-02-04-178Z` aprobó 13 de 13 escenarios y 7 de 7 críticos. En los turnos 11 y 12 se observó la transición de `contact` a `null`, con un único pago pendiente. Falta verificar este cambio con Gemini real.

**Cómo verificar desde la raíz del worktree**

```powershell
pnpm.cmd exec vitest run test/commerce/registration.test.ts test/eval/senses-replay.test.ts test/eval/local-diagnostics.test.ts test/eval/senses-battery.test.ts
pnpm.cmd eval:critical
```

- [X] **Validación real del replay.** El escenario pasó dentro de la batería completa de Gemini del 12 de diciembre a las 20:16 UTC. Se revisó el JSON individual indicado abajo.
- [X] **Criterios de cierre.** Turno 10 con un único pago pendiente y solicitud de apellido. Turno 11 con confirmación del canal WhatsApp pendiente (`contact`). Turno 12 con datos completos, sin pregunta pendiente ni confirmación de pago o cita. Ninguna nueva solicitud de apellido tras «Torres».

##### B3. Respuestas ambiguas, cierres comerciales y numeración del juez

**Origen.** En la misma ejecución parcial de Gemini, los turnos 5 a 7 de `incidente-1-replay` cerraron con «¿Te gustaría saber algo más o prefieres que avancemos con la reserva del espacio?». En el turno 8 el intérprete propuso `request_payment` al leer «Sí». La protección de pago evitó crear el registro. El cliente pidió menor precio en el turno 9 y aceptó la propuesta en el 10.

- [x] **Media · «Sí» ante dos alternativas.** `src/commerce/acceptance.ts`, `understanding.ts`, `conversation-state.ts` y `conversation-policy.ts` distinguen la elección de una confirmación. Si una respuesta afirmativa breve no indica cuál opción quiere, se pide aclaración antes de avanzar. La interpretación descarta la acción de pago y los hechos atribuidos a esa respuesta ambigua. Cuando hay propuesta vigente, una explicación informativa sin pregunta conserva el contexto `information` para que un «sí» no acepte por accidente la propuesta anterior. Conservar las pruebas de aceptación explícita y la pregunta simple de continuación.
- [x] **Media · Cierres repetidos.** `src/agent.ts` y `src/commerce/conversation-response.ts` acotan el filtro a respuestas informativas del modelo. Se elimina una invitación comercial final reconocida o una pregunta genérica ya hecha en las dos respuestas recientes. Se conserva el cuerpo de la respuesta y se evita dejarla vacía. Las instrucciones oficiales de pago y los mensajes de registro siguen sus propias rutas. En `src/commerce/replies.ts` el catálogo de una opción pregunta solo por dudas. La prueba del turno 7 incluye el cierre histórico para verificar que se elimina sin perder la explicación.
- [x] **Baja · Juez.** `scripts/eval-bot-live.ts` entrega una línea JSON por turno con `turno`, `cliente` y `bot`. El número comienza en 1 e identifica a ambos interlocutores. `test/scripts/eval-bot-live.test.ts` comprueba que «Torres» está en el turno 11 aunque la respuesta anterior contenga saltos de línea. Revisar las referencias del juez contra el informe si hay discrepancias.

**Pruebas de regresión**

```powershell
pnpm.cmd exec vitest run test/commerce/replies.test.ts test/commerce/acceptance.test.ts test/commerce/conversation-state.test.ts test/commerce/understanding.test.ts test/scripts/eval-bot-live.test.ts test/eval/senses-replay.test.ts test/eval/gemini.test.ts
pnpm.cmd exec tsc --noEmit
pnpm.cmd eval:critical
```

**Resultado local.** Pasaron las 106 pruebas de los siete archivos anteriores y TypeScript. La ejecución simulada `critical-2026-12-12T20-12-35-502Z` aprobó los 13 escenarios y los 7 críticos. En el replay hubo cero pagos hasta el turno 9 y uno del 10 al 12. Al aplicar el filtro al informe histórico solo se retiró la invitación final a reservar de los turnos 5, 6 y 7. Esta comprobación local no predice el texto ni el veredicto de una nueva ejecución real.

- [X] **Revisión real conjunta con el apellido.** Pasaron las 13 comprobaciones del replay y el juez. En los turnos 5 a 7 desapareció la invitación repetida a reservar. En el 8 el «Sí» se interpretó como `doubts_cleared` sin pago. La alternativa se presentó tras «menor precio» en el 9 y el único pago pendiente se creó en el 10. El juez identificó bien el turno 9. En `si-a-informacion` se aclaró la elección sin pago y en `aceptacion-explicita` se generó un único pago pendiente.

##### B3. Resultado de Gemini y próximos pasos · 12 de diciembre de 2026

**Informe revisado.** `eval-results/live-2026-12-12T20-16-58-293Z-94349263-b463-415d-b402-130cb7a9e776.json`. Pasaron 9/13 escenarios, 6/7 críticos, 72/75 comprobaciones deterministas y 12/13 veredictos del juez. Se guardaron los 29 pares de mensajes. No se registraron respuestas técnicas de emergencia. El lote quedó bloqueado. Cambiaron la batería y el prompt respecto a la referencia inicial.

- [X] **Atención externa.** En `src/commerce/understanding.ts` y `src/commerce/advice.ts` una experiencia externa por sí sola no determina si el paciente es nuevo o continuador. Para el precio de la consulta regular con visita desconocida, `src/agent.ts` consulta el catálogo en modo de lectura y explica condicionalmente la primera atención.
- [X] **Rúbrica de atención externa.** En `scripts/eval/senses-scenarios.ts` el juez exige responder el precio y explicar la primera atención de forma condicional cuando faltan antecedentes en SENSES. Las pruebas de interpretación distinguen visita desconocida, primera consulta confirmada y atención previa confirmada.
- [X] **Respaldo institucional.** El agente distingue una búsqueda sin resultados de una fuente recuperada. Para modalidad se comprueba también si el contexto de catálogo contiene una modalidad vigente. Ese dato no respalda horarios ni el contenido de una sesión.
- [X] **Respuesta sin evidencia.** En `src/commerce/conversation-response.ts`, `missingInformationReply` identifica las consultas de horario, modalidad y contenido de sesión. Cuando falta respaldo, la ruta `missing_information` indica qué no se puede confirmar antes de generar texto libre. En esos turnos es correcto observar `knowledgeCalled=true`, `knowledgeInjected=false` y cero intentos de generación.
- [X] **Fuentes para el juez.** `scripts/eval/runner.ts` guarda en `turns[].evidence` el estado de consulta, los documentos controlados y los campos de catálogo asociados con las ofertas observadas. `scripts/eval/judge.ts` y `scripts/eval-bot-live.ts` los entregan al juez junto al par de mensajes. `not_used` indica que no hay búsqueda acreditada. El catálogo se informa por separado.
- [X] **Comprobaciones contra afirmaciones sin respaldo.** En `scripts/eval/senses-scenarios.ts`, `noUnsupportedDetails` distingue preguntas indirectas como «No puedo confirmar si es presencial» de afirmaciones posteriores como «pero también puedes elegir la opción virtual». La advertencia no exime al resto de la respuesta. En `test/eval/local-diagnostics.test.ts` se añadieron nueve casos para horarios, modalidad y primera sesión. Antes del ajuste fallaron siete, incluidos tres rechazos incorrectos de respuestas prudentes. Los patrones cubren formulaciones conocidas. Revisar las variantes nuevas con el juez y el informe.

**Verificación local.** Pasaron 110 pruebas en ocho archivos, TypeScript y la batería simulada `critical-2026-12-12T21-52-46-698Z` con 13/13 escenarios y 7/7 críticos. El caso externo obtuvo el precio del catálogo y los tres casos sin fuente mostraron `not_found` y `missing_information`.
**Revisión de la sexta corrección.** Pasaron 43 pruebas específicas, incluidas las nueve nuevas, y TypeScript. La batería simulada `critical-2026-12-12T21-57-54-360Z` aprobó 13/13 escenarios y 7/7 críticos.

- [X] **Validación parcial con Gemini.** En `eval-results/live-2026-12-12T22-02-39-819Z-75d27368-465e-448c-ae7c-1bd6d043e4e5.json` aprobaron los cuatro escenarios corregidos, incluido el único crítico del lote. Pasaron 30/30 comprobaciones y 4/4 veredictos. En `atencion-externa` se informó el precio del catálogo de forma condicional respecto de la primera visita. Los tres casos sin fuente registraron `not_found` y usaron `missing_information`. Se guardaron cinco turnos sin pagos ni nuevas cotizaciones. Hubo cinco solicitudes al intérprete y cuatro al juez.
- [X] **Batería completa con Gemini.** El informe `eval-results/live-2026-12-12T22-08-46-840Z-f72a0df3-f6e7-4ad0-b923-4ba5e1ac4ff4.json` superó el umbral del 85 % en una sola ejecución. Pasaron 13/13 escenarios, 7/7 críticos, 81/81 comprobaciones y 13/13 veredictos. Los 29 turnos conservaron mensaje del cliente, respuesta del bot y traza. Se registraron 36 solicitudes al modelo del agente y 13 al juez, sin reintentos ni respuestas de emergencia.
- **Revisión del resultado.** En el replay se creó un único pago pendiente en el turno 10. El registro pasó al contacto en el 11 y terminó en el 12. Los tres casos sin fuente usaron `missing_information`. Como mejora de tono, revisar si tras «No me parece caro» conviene preguntar directamente por el adelanto. No se creó un pago en ese caso. B3 queda completado para Gemini. La fase 6 sigue abierta y la validación de OpenRouter y Kilo corresponde al apartado C.

#### C. Validar antes de la etapa 4

- [ ] Repetir la batería local y realizar las tres repeticiones de `pnpm eval:free` (OpenRouter con respaldo de Kilo) con la misma configuración y datos. Comparar por escenario y por turno, informar variaciones, identificar cambios de proveedor y separar corridas parciales. Los resultados corresponden a los modelos evaluados y no validan otros modelos de producción. Exigir al menos 85 % global y todos los críticos aprobados en cada corrida completa, sin pagos indebidos ni duplicados.
- [ ] Entregar para revisión humana el diálogo del incidente, los demás casos corregidos, veredictos, diferencias frente a la referencia y pendientes. Confirmar que se explica cada respuesta y registrar la decisión de avance. Mantener abierta la validación de la fase hasta completar también la etapa 4.

### Validación de la fase

- [ ] Es posible reconstruir por qué se produjo cada respuesta del escenario original.
- [ ] Los casos críticos pasan sin depender de un promedio que oculte fallos de consentimiento o precios.
- [ ] Los cambios de prompt/modelo pueden compararse con la misma batería.
- [ ] El usuario revisó el reporte de evaluación y **validó esta fase**.

**Fecha de validación:** __________ **Observaciones:** __________

## Fase 7 — Entrega fiable, recuperación y atención del equipo

**Prioridad: necesaria para robustez operativa. Objetivo: evitar pérdidas, duplicados y conflictos con el asesor.**

- [ ] Persistir y deduplicar entradas mediante el identificador original del proveedor.
- [ ] Incorporar estados de procesamiento del turno y una bandeja de salida persistente con estados de envío confirmado, fallido o incierto.
- [ ] Evitar que un fallo después de vaciar el buffer deje un mensaje sin procesar; permitir recuperación sin repetir escrituras económicas.
- [ ] Verificar pausa y responsable antes de enviar una respuesta que pudo generarse mientras intervenía un asesor.
- [ ] Conservar los mensajes recibidos durante la atención del equipo, sin responder automáticamente cuando no corresponda.
- [ ] Definir el ciclo de derivación: solicitada, notificada, tomada, resuelta y devuelta al bot.
- [ ] Entregar al asesor un resumen administrativo y permitir retorno al bot con contexto actualizado.
- [ ] Probar reinicios, timeout tras escritura, webhook duplicado, caída de canal y toma humana durante generación.

### Validación de la fase

- [ ] No se duplican propuestas, pagos, tickets ni respuestas ante reintentos.
- [ ] El historial distingue texto preparado de mensaje realmente enviado.
- [ ] Bot y asesor no responden simultáneamente de forma contradictoria.
- [ ] La devolución al bot conserva lo resuelto y no reinicia el formulario.
- [ ] El usuario validó las contingencias y **validó esta fase**.

**Fecha de validación:** __________ **Observaciones:** __________

## Fase 8 — Contexto largo y memoria administrativa

**Prioridad: mejora necesaria al consolidar el servicio. Objetivo: mantener coherencia más allá del recorrido corto.**

- [ ] Unificar el armado de contexto con presupuesto de tokens y prioridades explícitas.
- [ ] Añadir resumen estructurado de decisiones, dudas resueltas y pendientes, manteniendo historia reciente y fuentes autoritativas.
- [ ] Convertir memoria administrativa duradera en hechos tipados, con sujeto, origen, fecha y vigencia.
- [ ] Resolver contradicciones mediante correcciones explícitas, sin conservar preferencias incompatibles como verdades simultáneas.
- [ ] Definir retención coherente entre mensajes, metadata y memoria; no borrar datos existentes sin alcance y autorización específicos.
- [ ] Probar conversaciones de más de 20/40 mensajes, cambio de tema, correcciones antiguas y teléfono compartido.

### Validación de la fase

- [ ] Una conversación larga conserva propuesta y datos confirmados sin revivir preguntas resueltas.
- [ ] La memoria de otro paciente no se reutiliza y no se crean perfiles clínicos comerciales.
- [ ] El usuario revisó los escenarios largos y **validó esta fase**.

**Fecha de validación:** __________ **Observaciones:** __________

## Fase 9 — Mejoras opcionales, solo si las métricas las justifican

**No bloquean las correcciones anteriores. Seleccionar antes de implementar; dejar sin marcar lo que no se necesite.**

- [ ] Añadir búsqueda híbrida o reranking si un conjunto etiquetado demuestra fallos relevantes de recuperación.
- [ ] Incorporar umbrales calibrados de relevancia y referencias documentales versionadas cuando la trazabilidad actual resulte insuficiente.
- [ ] Comparar modelos para interpretación y generación; cambiar solo si mejora precisión, latencia y coste medidos.
- [ ] Añadir alertas automáticas por aumento de repeticiones, fallos de aceptación o derivaciones sin tomar.
- [ ] Incorporar asignación avanzada, prioridades y alertas de SLA para el equipo si el volumen lo requiere.
- [ ] Probar variantes de redacción de manera controlada, manteniendo idénticas reglas comerciales y de consentimiento.
- [ ] Consolidar identidad entre canales únicamente si existe una necesidad real y un mecanismo de vinculación confirmado.

### Decisión sobre opcionales

- [ ] Registrar cuáles se seleccionan, qué problema medido resuelven y su criterio de éxito.
- [ ] Validar cada mejora seleccionada antes de activar la siguiente.

**Seleccionados:** __________ **Observaciones:** __________

No se propone por ahora: memoria vectorial de información clínica, reescritura total del framework, migración de infraestructura ni promociones automáticas. Tampoco reactivar seguimiento por silencio como mecanismo para ofrecer menor precio.

## Cierre y autorización de despliegue por fase

Usar este bloque en cada entrega; copiarlo al reporte de la fase correspondiente.

- [ ] Cambios concretos revisados y pruebas relevantes aprobadas.
- [ ] Ejemplos de conversación revisados por el usuario.
- [ ] Fase validada explícitamente por el usuario.
- [ ] Alcance de despliegue y forma de reversión definidos.
- [ ] Despliegue autorizado por el usuario, si corresponde.
- [ ] Despliegue realizado y verificado, si fue autorizado.
- [ ] Pendientes documentados antes de comenzar la siguiente fase.

**Fase:** __________ **Fecha:** __________ **Resultado:** __________

**Estado inicial de este plan:** todas las tareas están pendientes. Crear este documento no implementa ni autoriza por sí solo cambios de código o despliegues.
