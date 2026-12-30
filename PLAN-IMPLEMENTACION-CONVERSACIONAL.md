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
- [X] Versionar política, prompt, modelo y catálogo en el manifiesto de cada evaluación. La integración adicional con GitHub Actions queda como opción en la fase 9.
- [X] Añadir `turnId` y trazas de intención, hechos aceptados, acción permitida/bloqueada, cambios de estado, fuentes y resultado de entrega.

**Avance (11 dic 2026):** trazas implementadas en `src/observability/turn-trace.ts` y `turn_traces` en el esquema. Registran intención, hechos aceptados y rechazados con motivo, plan de política, catálogo, cotización, aceptación y ruta de respuesta. La entrega real queda para la Fase 7. Redacción probada (sin teléfonos, correos, referencias ni claves) y escritura best-effort con interruptor `TURN_TRACE`. Pruebas: 10 nuevas en `test/observability/`; 46/46 en las suites relacionadas.

- [X] Registrar latencia y consumo del intérprete y generador, incluidas las rutas con respuesta fija.
- [X] Medir preguntas repetidas, dudas no respondidas, alternativas económicas indebidas, errores de aceptación y recuperación; no usar “menos handoffs” como sinónimo de mejor calidad.
- [X] Minimizar información sensible en trazas y comprobar que no aparecen credenciales.

**Avance (etapa 3, 12 dic 2026):** runner en proceso en `scripts/eval/` con dos modos. `eval:critical` corre la orquestación real con D1 aislado, intérprete/modelo simulados y salida capturada: **9/9 escenarios, 7/7 críticos**, sin red ni gasto. Por decisión del usuario el presupuesto de OpenRouter es USD 1 por corrida y USD 2 por semana, separado de otros proveedores. La captura por `getUpdates` se eliminó; el modo desplegado queda pendiente de la bandeja de salida de la Fase 7. Cada corrida deja un JSON `version: 1` con manifiesto y comparación por escenario. Las corridas live con OpenRouter realizadas hasta ahora fueron parciales por presupuesto; requieren revisión de sus resultados.

**Avance (etapa 2, 11 dic 2026):** `src/observability/metrics.ts` calcula M1–M8 sobre `turn_traces` y las tablas comerciales, con lectura best-effort (si el esquema aún no está aplicado devuelve vacío en lugar de romper el panel). El Resumen muestra una tarjeta “Calidad y costo — últimos 30 días” con repeticiones, dudas sin fuente, alternativas indebidas, aceptaciones bloqueadas, duplicados, p95 y costo del mes; los eval no van al panel. Duplicados de tickets abiertos y de pagos por propuesta quedan como centinelas estructurales (índices únicos), y los duplicados reales se miden por cotizaciones repetidas de la misma versión y comprobantes repetidos por pago. Pruebas nuevas: 8 (métricas puras + D1 real).

### Correcciones de la etapa 3

**Estado al 12 de diciembre de 2026 · En curso.** El piloto se publica directamente con Wrangler. GitHub Actions es opcional para el despliegue. El [plan técnico de la fase 6](./docs/fase-6-plan.md) mantiene la arquitectura, los presupuestos y las decisiones de operación. Esta lista concentra el seguimiento de las correcciones.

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

- [X] **Despliegue directo del piloto.** El 12/12/2026 a las 22:54 UTC, Wrangler publicó `efa47ee` en `wa-sensespsicologos`. La versión `ad9a7b38-56e4-4a4f-835a-08db1f242c2c` recibió el 100 % del tráfico. La versión anterior era `2be1e6d0-82d3-4174-949c-ae5b13270cd2`. Se verificaron `/health` (HTTP 200, `ok`) y la tabla `turn_traces` con los índices `idx_turn_traces_conv` e `idx_turn_traces_start` en D1 remota. Sigue pendiente probar el flujo completo de WhatsApp y validar los proveedores del apartado C.

#### C. Validación de los proveedores de producción

- [ ] Repetir la batería local y realizar las tres repeticiones de `pnpm eval:free` (OpenRouter con respaldo de Kilo) con la misma configuración y datos. Comparar por escenario y por turno, informar variaciones, identificar cambios de proveedor y separar corridas parciales. Los resultados corresponden a los modelos evaluados y no validan otros modelos de producción. Exigir al menos 85 % global y todos los críticos aprobados en cada corrida completa, sin pagos indebidos ni duplicados.
- [ ] Entregar para revisión humana el diálogo del incidente, los demás casos corregidos, veredictos, diferencias frente a la referencia y pendientes. Confirmar que se explica cada respuesta y registrar la decisión de avance. La integración adicional de CI no condiciona la validación de esta fase.

#### D. Correcciones tras las dos conversaciones del piloto · 13 de diciembre de 2026

- [X] **Contrastar B3 con producción.** Lectura de mensajes, trazas y estado comercial en D1 de los dos hilos de Zernio del 12/12, entre 22:59 y 23:32 UTC. Se reconstruyeron 19 turnos. Cada hilo terminó con un único pago pendiente de S/ 50. Solo el primero tenía un comprobante asociado. El problema observado es la continuidad de la conversación y del registro. Estos datos no acreditan el pago ni la entrega de cada mensaje al teléfono.

**Por qué pasó la batería.** El informe de las 22:08 UTC aprobó 13/13 escenarios, 7/7 críticos, 81/81 comprobaciones y 13/13 veredictos en 29 turnos. Probó Gemini 3.1 Flash Lite con fuentes controladas. Las trazas del piloto muestran `openai/gpt-4.1-mini`. El caso del hijo termina al preguntar el precio y el replay completa el apellido del propio paciente. Ninguno recorre el registro de un hijo que retoma atención con un comprobante intercalado. Además, el turno 8 de `incidente-1-replay` contiene la misma despedida del segundo hilo. El juez destacó precio y consentimiento y aprobó el diálogo pese a ese cierre.

**Hilo A · 11 turnos · Retomar la atención de un hijo.** En T4, ante «¿cómo hago el pago?», la traza muestra `request_payment` con `continuity_choice`. El modelo pidió confirmar la sesión, pero T5 recibió `choice` sin oferta vinculada. Al «sí» respondió «¿Qué opción prefieres?» y en T6 pidió al usuario explicar las opciones del propio bot. En T7 «quiero pagar» creó el único pago. En T8, con identidad pendiente, el intérprete clasificó el nombre como `payment_request` sin acción. La ruta `model` afirmó haberlo guardado y volvió a ofrecer generar el pago. Tras la imagen de T9, el bot pidió el nombre tres veces entre T9 y T11. La aclaración de T11 se interpretó como `recipient` y D1 terminó con `patientName` pendiente.

**Hilo B · 8 turnos · Primera atención.** En T5 «No» respondió a «¿Tienes alguna duda sobre la sesión?». La interpretación `doubts_cleared` fue correcta. El texto fijo de `src/commerce/advice.ts` cerró el diálogo. En T6 el usuario tuvo que aclararlo y el bot solo reformuló su respuesta. En T7 la búsqueda de horario al salir del trabajo devolvió cero fuentes. El bot evitó inventar un horario, pero dejó la gestión al usuario. En T8 «quiero pagar» conservó la propuesta y se pidió solo el apellido. Preservar ese acierto.

##### Orden de implementación y criterios de aceptación

1. [X] **Reproducir antes de corregir.** Añadir ambos recorridos como críticos en `scripts/eval/senses-scenarios.ts` y extender `test/helpers/sensesScenario.ts` con una imagen sintética sin datos reales. Conservar mensajes breves, errores de escritura y rectificaciones. Simular también las clasificaciones equivocadas de A en T8 y T11. Demostrar que fallan las comprobaciones nuevas con el comportamiento actual. Usar D1 aislada y salida capturada, sin copiar nombres, imágenes, enlaces ni identificadores reales.
2. [X] **P0 · Proteger el registro cuando ya existe un pago.** En `src/agent.ts`, `src/commerce/registration.ts` y `understanding.ts`, contrastar la interpretación con el campo pendiente antes de pasar a generación libre. Validar un nombre completo aislado y «[nombre y apellido] es el nombre de mi hijo» como datos del paciente cuando corresponda. Separar al contacto del paciente. Confirmar el guardado solo después de persistirlo y comprobar en D1 el siguiente campo. Si llega una imagen, asociarla una sola vez y retomar únicamente el dato faltante. Ante «ya te lo di», revisar el dato anterior y pedir confirmación concreta si hay ambigüedad. Nunca guardar la queja como nombre, volver a ofrecer crear el pago ni afirmar que está verificado.
3. [X] **P0 · Vincular la pregunta enviada con el consentimiento.** Revisar `returning.ts`, `conversation-policy.ts`, `guard.ts` y `conversation-state.ts` en `src/commerce/`. Distinguir una consulta sobre cómo pagar de una orden de pago. Explicar el proceso y registrar una pregunta explícita vinculada a la propuesta vigente, por ejemplo «Puedes pagar por Yape, Plin o transferencia. ¿Quieres que te envíe los datos para el adelanto de S/ 50 de la sesión de tu hijo?». Obtener medios e importe de fuentes vigentes. Solo aceptar el «sí» ante esa confirmación inequívoca y con las validaciones comerciales existentes. Ante sesión o llamada, repetir ambas opciones. Ante información, duda, propuesta vencida o ambigua, cero pagos por un «sí». En el recorrido corregido, comprobar un único pago desde la confirmación válida aunque después se insista en pagar.
4. [X] **P1 · Mantener abierta la decisión.** En `advice.ts` y `conversation-response.ts`, si se resolvieron las dudas y hay una propuesta vigente, ofrecer un siguiente paso sin presión una sola vez. Ejemplo «¿Quieres que te explique cómo continuar con la sesión o prefieres dejarlo para después?». Registrar esa elección como informativa. Si el usuario corrige al bot, reconocer el malentendido y retomar la decisión. Distinguir «no tengo dudas», «no quiero continuar», «lo pensaré» y un «sí» tras información sin pregunta. Ninguno autoriza un pago. Evitar despedidas prematuras y nuevas invitaciones en cada turno.
5. [X] **P1 · Resolver la restricción horaria.** Revisar la fuente institucional y su recuperación en `src/llm/knowledge-context.ts`. Probar horario general con fuente y sin ella, separado de disponibilidad de cita. Sin respaldo, responder por ejemplo «No puedo confirmar el horario de atención. ¿Desde qué hora podrías asistir al salir del trabajo?». Conservar la preferencia y ofrecer ayuda del equipo sin prometer cupo ni afirmar una derivación inexistente. Mantener la propuesta para una solicitud posterior explícita.
6. [X] **Verificar texto, estado y efectos por turno.** En `scripts/eval/runner.ts` y `judge.ts`, contrastar la pregunta enviada, el pendiente siguiente, campos persistidos, pago y comprobante. Fallar ante confirmaciones falsas, preguntas sin opciones identificables, repetición de datos resueltos o reapertura del cobro. Añadir a la rúbrica continuidad, reparación tras una corrección y utilidad del siguiente paso. Revisar manualmente ambos diálogos y T7–T9 del replay. En trazas de producción registrar solo tipos de campo, cambios y motivos, sin valores personales.
7. [ ] **Validar el piloto antes de cerrar la fase.** Ejecutar TypeScript, pruebas específicas y `pnpm eval:critical`. Repetir la batería ampliada con Gemini y con el modelo y configuración efectivos del piloto en entorno aislado, dentro de los presupuestos acordados. Identificar modelo y respaldo usados por turno. `pnpm eval:free` del apartado C usa otro modelo y debe informarse por separado. Exigir en cada corrida completa al menos 85 % global, todos los críticos aprobados, cero pagos indebidos o duplicados y ambos recorridos sin los fallos anteriores. Documentar corridas parciales, comparar antes y después y solicitar revisión humana antes de cualquier despliegue.

##### Evidencia del apartado D · 13 de diciembre de 2026

**Reproducción.** `critical-2026-12-13T14-56-38-343Z` mantuvo los 13 escenarios previos y falló los dos nuevos (7/9 críticos). El 87 % global habría ocultado ambos incidentes. El recorrido A conserva la insistencia en pagar y la rectificación del nombre. Se espera el único pago en T5, tras la nueva confirmación. Otra prueba conserva la variante «evaluacoion» y el «sí» ambiguo entre sesión y llamada.

**Resultado funcional.** «¿Cómo pago?» requiere confirmación incluso sin intérprete. «Pásame los datos de pago» conserva los controles de solicitud explícita. El registro separa paciente y contacto. Al llegar la imagen se conserva el dato pendiente sin repetir la pregunta anterior. El evaluador comprueba el nombre sintético esperado, el campo pendiente, los pagos y los comprobantes asociados en D1. La traza de registro indica los campos anterior y siguiente sin guardar el nombre.

**Horarios.** La búsqueda del hilo B no recuperó un horario institucional. Se conserva una expresión horaria acotada cuando el paciente responde a la pregunta por su franja. Cambiar de paciente la descarta. El horario de prueba de los sábados sigue siendo sintético.

**Primeras corridas en vivo.** Los informes corresponden a revisiones diferentes de la batería y se evalúan por separado.

- OpenRouter, `live-2026-12-13T15-03-39-834Z`, GPT-4.1 mini sin juez adicional para reservar presupuesto. Pasaron ambos recorridos nuevos, 14/15 escenarios, 8/9 críticos y 91/94 comprobaciones. En el replay de 12 turnos, después de «Me llamo Ana» no preguntó por el destinatario y al final seguía pendiente el apellido. Se añadió un control en T2.
- Gemini, `live-2026-12-13T15-08-39-080Z`, 11/15 escenarios, 6/9 críticos y 93/96 comprobaciones. Se corrigió la inferencia de que presentarse con nombre y motivo identifica al paciente. Se distinguió reconocer un nombre guardado de pedirlo otra vez, se aclararon los roles al juez y se admitió una despedida cuando el usuario pide tiempo. Ante dudas reiteradas se pide un ejemplo concreto respaldado por la fuente.

**Revisión y nuevas pruebas.** En la repetición de GPT-4.1 mini `live-2026-12-13T15-14-07-474Z` se corrigió T2 y el primer pago se creó en T10. El apellido de T11 se clasificó como `payment_request` sin acción, igual que el nombre del hijo en el piloto. Se amplió la recuperación al apellido aislado cuando el campo de identidad está pendiente y se añadió el crítico `apellido-tras-adelanto`.

- Gemini `live-2026-12-13T15-15-43-770Z` aprobó 13/15 escenarios, 7/9 críticos y 98/98 comprobaciones. El juez objetó la reparación del nombre y la respuesta al motivo de la solicitud humana. Se aclaró al usuario qué apellido falta y al juez que el usuario incorpora el motivo en T2.
- GPT-4.1 mini `live-2026-12-13T15-20-38-292Z` aprobó el caso dirigido de 7 turnos. Comprobamos el paso de `patientSurname` a `contact` y el cierre sin preguntas pendientes. El caso fue aislado con `pnpm eval:live apellido-tras-adelanto`. Las selecciones no reemplazan la referencia completa. El libro de OpenRouter reserva USD 1,9257 de los USD 2 semanales. Queda pendiente una corrida completa de la versión final con el modelo del piloto.
- Simulación final `critical-2026-12-13T15-19-43-264Z` con 16/16 escenarios, 10/10 críticos y 104/104 comprobaciones en 54 turnos. Se conservaron los 13 escenarios anteriores y se añadieron tres críticos.

**Ejemplos para revisión humana**

| Situación | Comportamiento observado en el piloto | Respuesta o efecto esperado y comprobado en simulación |
| --- | --- | --- |
| «Sí» tras pedir instrucciones | «¿Qué opción prefieres?» | Se envían las instrucciones de la propuesta preguntada y se registra un solo pago pendiente. |
| Llega el comprobante tras el nombre del hijo | Vuelve a pedir nombre y apellido del paciente. | Se acusa recibo para revisión. Se conserva el apellido del contacto como pendiente sin repetir la pregunta. |
| «Ya te di el nombre y apellido» | Repite la misma pregunta. | «Tienes razón, ya me diste el nombre y el apellido del paciente. Disculpa la confusión. El apellido que falta es el tuyo, como persona de contacto.» |
| «No» tras preguntar por dudas | Despide al usuario. | «¿Quieres que te explique cómo continuar con la sesión? También puedes decidirlo más adelante 😊.» Un sí aquí solo pide información. |
| Consulta por horario al salir del trabajo | Deriva la gestión al usuario. | Reconoce que falta una fuente y pregunta desde qué hora podría asistir. No promete cupos. |

**Proveedor para las siguientes evaluaciones.** Por indicación del usuario, priorizar Google AI Studio para el agente y el juez con `pnpm eval:gemini`. Si OpenRouter llega al tope semanal de USD 5 o el saldo no cubre el lote, continuar en Google AI Studio con una corrida independiente. Conservar el resultado parcial de OpenRouter e identificar el proveedor real de cada informe. No mezclar ambos resultados para validar el modelo del piloto.

**Pruebas locales.** TypeScript sin errores. Pasaron 309 pruebas en 27 archivos de `test/commerce` y `test/eval`. El registro recupera apellidos simples en respuesta al campo de identidad. Los nombres ambiguos y compuestos siguen dependiendo de la interpretación y requieren más variantes de prueba.

**Última corrida completa en Google AI Studio.** [Informe local](./eval-results/live-2026-12-13T15-21-24-675Z-1059a591-d3b1-4776-a01a-078a9fb01650.json). Gemini 3.1 Flash Lite interpretó y generó las respuestas. Gemini 3.5 Flash Lite evaluó la redacción. Pasaron las 104 comprobaciones en 54 turnos, sin respuestas de emergencia. El juez aprobó 14/16 escenarios (87,5 %) y 8/10 críticos. **La fase sigue bloqueada.**

- En `retorno-hijo-comprobante` el juez objetó la distinción de apellidos. En T7 se guardó el nombre del hijo y se pidió el apellido del contacto. Tras la imagen se conservó `contactSurname`. T9 y T10 distinguen ambos roles, aunque repiten la aclaración. Revisar el tono con el usuario.
- En `sin-dudas-horario` el juez interpretó T6 y T7 como cierres. T6 deja la iniciativa al cliente. T7 pregunta «¿Desde qué hora podrías asistir al salir del trabajo?» y ofrece ayuda. Revisar si T6 debe proponer un paso más concreto. Se mantiene el fallo y se requiere revisión humana antes de validar.
- Ningún cambio se desplegó. Sigue pendiente la verificación del canal real y la decisión del usuario.

#### E. Personalización y continuidad comercial · 13 de diciembre de 2026

**Encargo aprobado.** Aplicar las seis mejoras de la revisión del apartado D. Trabajar en este árbol conservando los cambios locales. No hay autorización de despliegue.

- [X] Reconocer el motivo y usar con moderación el nombre declarado del contacto. Separarlo del paciente y evitar datos del perfil.
- [X] Contextualizar la primera sesión y la vuelta de un hijo sin diagnóstico ni promesas clínicas. Acortar los recordatorios de pago.
- [X] Ofrecer el adelanto cuando no quedan dudas. Distinguir la explicación informativa de la confirmación de una propuesta vigente. Respetar una pausa o rechazo.
- [X] Verificar la fuente de horarios, separar atención general de cupos y conservar la franja solicitada cuando no se pueda confirmar.
- [X] Probar los dos recorridos, respuestas cortas, registro y consentimiento. Revisar el diálogo completo y documentar pendientes.

**Para retomar.** Revisar `git diff` y los archivos nuevos de pruebas. El apartado D dejó 16 escenarios y 104 comprobaciones. Ejecutar `pnpm typecheck`, `pnpm eval:critical` y `pnpm eval:gemini` con el proyecto gratuito configurado. No utilizar OpenRouter en esta etapa. Los resultados se guardan en `eval-results`. Mantener la fase abierta hasta la revisión humana.

**Implementación.** `src/commerce/care-context.ts` toma el nombre declarado y las señales de colegio o manejo de ira del historial reciente del paciente actual. No guarda un nuevo campo clínico ni utiliza nombres del perfil. `src/agent.ts` aplica la introducción y `src/commerce/replies.ts` contextualiza el propósito de la sesión. Si el destinatario no está confirmado se evita atribuirle el motivo. Para otros motivos se mantiene la explicación general.

**Consentimiento.** Tras «No» a la pregunta sobre dudas, el bot ofrece explicar la reserva y el adelanto. El primer «sí» solicita información. Se explican los medios disponibles y se pide confirmación vinculada a la propuesta vigente antes de crear un pago. «No gracias» permite pausar. Si ya hay un pago pendiente, el recordatorio breve incluye el adelanto de la propuesta y pide la captura. Ver `conversation-policy.ts`, `conversation-state.ts`, `conversation-response.ts` y `advice.ts` en `src/commerce/`.

**Fuente de horarios.** La [página oficial de contacto](https://sensespsicologos.com/contacto/) establece programación anticipada y coordinación de profesional, fecha y hora. R-016 del protocolo exige verificar la programación de fines de semana. Se preparó un [complemento de reservas](./docs/conocimiento-senses/propuesta-administrativa/reservas-complemento.txt) para el panel, sin modificar la base de producción. **Corrección tras consultar D1 de producción.** El apartado 11 de `settings.business_context` informa turnos principales de lunes a viernes de 8:00 a 13:00 y de 14:00 a 20:00. No acredita cierre de fin de semana ni franjas diferenciadas por modalidad. La última actualización de la fila (12/12, 23:29:54 UTC) es posterior al turno de las 23:26 UTC. No se conoce la versión anterior. No usar horas sintéticas como datos reales.

**Resultado de E.** Pasaron TypeScript, 109 pruebas en siete archivos y la [batería simulada](./eval-results/critical-2026-12-13T15-42-43-971Z-c6b9a0ee-59a4-4173-9d00-ec24e74ec987.json) con 16/16 escenarios, 10/10 críticos y 108/108 comprobaciones. Las cuatro nuevas comprueban el motivo escolar, la brevedad del recordatorio, el contexto de la primera consulta y la oferta de reserva sin pago. La [corrida dirigida de Google AI Studio](./eval-results/live-2026-12-13T15-42-43-885Z-5c07f411-858c-4c2a-878b-1c07d8ad6a96.json) aprobó 2/2 críticos, 20/20 comprobaciones y 2/2 veredictos. Comando reproducible: `pnpm eval:gemini retorno-hijo-comprobante sin-dudas-horario`. Se usaron Gemini 3.1 Flash Lite para el agente y 3.5 Flash Lite para el juez. No se usó OpenRouter en E.

**Revisión de los diálogos.** En A se reconoció la preocupación por el colegio, se explicó la continuidad, se mantuvo el importe de S/ 50 y se distinguió al paciente del contacto tras el comprobante. En B se preguntó por el destinatario, se contextualizó la sesión y se solicitó una franja después del trabajo. T5 y T6 preguntan de forma parecida por la reserva tras la aclaración del usuario. Revisar la naturalidad de ese intercambio con el responsable del piloto.

**Estado de entrega.** Cambios locales sin desplegar. La corrida dirigida cubre solo los dos incidentes y no sustituye la validación completa en vivo. Para continuar, revisar los JSON locales, ejecutar la batería completa con Gemini antes de cerrar la fase y registrar la decisión humana. Si se cambia de entorno, incluir los archivos nuevos de código y pruebas que muestra `git status --short`. Los informes locales pueden no estar versionados.

#### F. Horarios de atención y revisión del contexto esencial

- [X] Confirmar que el panel guarda `business_context` en D1 y que `settings-loader.ts` lo incorpora al prompt generado. El guardado del campo no indexa su texto en Vectorize. En `src/agent.ts`, si la búsqueda no aporta resultados, `missingInformationReply` puede terminar el turno antes de la generación sin considerar el contexto esencial. El caso sin fuente de E no reproduce el contexto de producción.
- [X] Dar prioridad al horario institucional antes de declarar falta de información. Proponer un horario editable por día, con varios intervalos, zona America/Lima, excepciones por fecha y estados diferenciados para cierre y falta de datos. Alimentar el prompt y la respuesta de horarios desde el mismo dato. Evitar duplicar manualmente el horario en documentos vectorizados.
- [X] Comprobar en D1 aislada la lectura del horario anterior y su sustitución por la configuración. Probar localmente la pausa de mediodía, límites de turnos, fechas y modalidades. Validar con Gemini la consulta sin fuente y la configuración estructurada sin documentos vectoriales, incluido sábado sin confirmar, salida del trabajo y fecha excepcional. Distinguir turnos generales de cupos.

##### Distribución propuesta de los 16 apartados

La lectura de producción encontró 11.553 caracteres en `settings.business_context` y 13 títulos en `kb_docs`. El [contexto breve propuesto](./docs/conocimiento-senses/propuesta-administrativa/contexto-breve.txt) tiene unos 1.800 caracteres. Se conserva el original en producción. Revisar la propuesta antes de sustituirlo, en especial el teléfono y los límites comerciales y de seguridad.

| Apartados | Destino y criterio |
| --- | --- |
| 1 y 2 | Mantener identidad, sede y canales de contacto en el contexto breve. Mover historia, lema y filosofía a [Institución](./docs/conocimiento-senses/propuesta-administrativa/institucion.txt). |
| 3, 4, 5, 6 y 16 | Resumir las reglas en el contexto. Mantener consentimiento, contratación y pagos en las políticas y herramientas. Revisar los detalles de orientación gratuita en «Atención humana» antes de publicar duración o condiciones. |
| 7 | Integrar funciones y pasos de coordinación en «Atención humana» y «Reservas y pagos». Incorporar el [complemento de reservas](./docs/conocimiento-senses/propuesta-administrativa/reservas-complemento.txt) al documento existente, sin duplicarlo. |
| 8 | Dejar la oferta activa y condiciones en el catálogo. Conservar explicaciones en los documentos por servicio. No replicar un listado estático como disponibilidad actual. |
| 9 | Explicar criterios de asignación en «Profesionales y preferencias de atención». Conservar en la política la prohibición de presentar categorías internas como calificaciones clínicas. |
| 10 | Propuesta de documento sobre [acceso económico](./docs/conocimiento-senses/propuesta-administrativa/acceso-economico.txt). Verificar vigencia y evitar ofrecer descuentos sin autorización. |
| 11 | Días y turnos en el editor. Las modalidades permitidas para cada servicio siguen en el catálogo. |
| 12 a 15 | Conservar trato, autonomía, seguridad, límites, derivación y jerarquía de fuentes en instrucciones y controles permanentes. No depender de recuperación vectorial para estas reglas. |

##### Validación local del 13 de diciembre de 2026

- Pasaron `pnpm typecheck` y 77 pruebas de cinco archivos de Vitest (panel, horarios, configuración, regresiones del piloto y batería SENSES).
- `pnpm eval:critical` aprobó 17/17 escenarios simulados, incluidos 11 críticos, con 58 turnos y 119 comprobaciones. Informe local `eval-results/critical-2026-12-13T19-50-21-995Z-01551458-660e-441e-b2be-0b03e253a786.json`.
- `pnpm eval:gemini horario-administrativo sin-dudas-horario` aprobó 2/2 con Google AI Studio, 12 turnos y 21 comprobaciones. Informe local `eval-results/live-2026-12-13T19-49-32-169Z-402a5249-ea0b-4391-95b6-f1c3408b31b2.json`. Las respuestas de la ruta de horarios se calculan sin generación. Gemini actúa como juez y en los turnos que requieren modelo. Los últimos ajustes de seguimiento breve y presentación por modalidad se verificaron localmente.
- [X] Despliegue del 13 de diciembre de 2026 en `wa-sensespsicologos` con `--keep-vars`. Versión `29efc34b-dcc8-4719-a0fb-03c89d79f80e`, anterior `ad9a7b38-56e4-4a4f-835a-08db1f242c2c`. `/health` devolvió `ok`. Se verificó con una lectura de D1 remota que el código precarga los dos turnos de lunes a viernes y deja ambos días del fin de semana por confirmar. Todavía no se había guardado `business_hours_v1`.
- [X] Comprobar el formulario en navegador con datos sintéticos.
- [ ] Repetir por WhatsApp las consultas con el contexto real antes y después de guardar los turnos. Confirmar la fuente en las trazas.

##### Funcionamiento y entrega

En **Conocimiento → Horarios de atención** (`/admin/kb#hours`) se configuran turnos en hora de Perú. Ejemplo de valor válido `08:00-13:00, 14:00-20:00`. Cada inicio está incluido y el fin queda excluido. La modalidad vacía hereda el horario general. `?` significa sin confirmar y `cerrado` es un cierre explícito. La excepción por fecha y modalidad prevalece sobre la excepción general de esa fecha y ambas prevalecen sobre la semana. Los feriados se registran por fecha. No se infieren cierres del calendario.

- El editor guarda `settings.business_hours_v1` en D1 sin migración SQL. `scripts/backup-business-content.cjs` incluye la clave en la copia de configuración. Si no existe, el código reconoce solo el bloque actual de turnos de SENSES del contexto. No supone que cualquier texto libre siga el mismo formato.
- `src/commerce/hours.ts` resuelve las fechas, los turnos y la respuesta. `src/settings-loader.ts` añade la misma fuente al prompt. `src/agent.ts` atiende consultas específicas tras las protecciones y antes de la generación y de Vectorize. Los mensajes mixtos, por ejemplo horario y precio, pueden continuar por el flujo conversacional. Revisar `reply.route=hours` y `reply.source` en las trazas.
- Tras autorización para publicar, respaldar configuración y documentos, desplegar, revisar la precarga de lunes a viernes y guardar los horarios antes de sustituir el contexto. Verificar sábados y domingos con Admisión. Revisar y guardar los documentos del panel para indexarlos y después sustituir el resumen. No guardar excepciones sintéticas de los evals. Comprobar en WhatsApp que la respuesta coincide con el panel sin confirmar citas.

#### G. Evitar bucles entre cotización, adelanto y registro · 13 de diciembre de 2026

**Estado.** Implementado en el árbol local y pendiente de publicación. Los resultados y límites de la validación figuran al final de G4. La versión del piloto sigue en producción.

##### Evidencia del piloto

- [X] Consultar en modo lectura las dos últimas conversaciones de WhatsApp en D1, sus 23 trazas de turno, herramientas, cotizaciones, pagos, leads y estado final. Worker `wa-sensespsicologos`, versión `29efc34b-dcc8-4719-a0fb-03c89d79f80e` al 100 % desde las 15:06 de Perú. Ambos recorridos son posteriores. Ninguno preguntó por horarios. La ruta de F queda pendiente de validación en WhatsApp.
- [X] Contrastar con el código y reproducir decisiones aisladas localmente con datos ficticios. Los prefijos siguientes corresponden a `turn_traces.turn_id`. Cada turno incluye el mensaje del usuario y la respuesta. Evitar copiar datos personales, teléfonos, cuentas, identificadores de canal o transcripciones completas a los fixtures y reportes.

**A · Retorno de un hijo, 15:08–15:26, 12 turnos.** Reconoció el motivo escolar y que volvían. La oferta apareció cinco veces. En T5, T7, T11 y T12 volvió a emitir exactamente el mismo texto de 220 caracteres. En D1 quedó una cotización `presented`, cero pagos y cero leads. El último pendiente era `doubts`, aunque la persona ya había resuelto sus dudas.

| Turno | Evidencia | Dónde se pierde el hilo |
| --- | --- | --- |
| T3–T5 · `a3127e3c`, `88b531c3`, `d5f002a4` | Eligió «continuo por aqui» tras la alternativa sesión o llamada. El modelo pidió el nombre del hijo para agendar. Cuando lo recibió, la interpretación contenía nombre y apellido, pero se volvió a mostrar la tarifa. | `returning.ts` contempla «por aquí» entre las opciones exactas. La variante con verbo pasó a generación. La pregunta libre dejó el turno siguiente sin pendiente de identidad. El registro formal requiere una propuesta aceptada. |
| T6–T7 · `f290e113`, `fad02a4b` | «No tengo dudas» produjo la oferta de explicar el adelanto. «Si explicame» terminó en `normal_flow` y otra cotización. | `conversation-policy.ts` exige `isChoiceAffirmation` para esa explicación. En la prueba local «sí» da `payment_instructions` y «sí explícame» queda fuera. |
| T8–T10 · `59c84278`, `a75abec4`, `2f4a32c3` | A la queja acompañada de «cómo se hace el pago» respondió con una promesa de compartir los datos. Tras el «sí» y el reclamo repitió «¿Qué te gustaría hacer ahora?». | La pregunta libre quedó como `information`. Faltaba una confirmación vinculada a propuesta y paciente. La protección contra aceptar un «sí» ambiguo es necesaria. Falló la recuperación de lo prometido. |
| T11–T12 · `e06c9d97`, `c65bfe13` | «Pagar, cuáles son los datos» produjo `request_payment` para la propuesta vigente. El agente volvió a cotizar incluso ante «ya me dijiste eso». | La prueba local con acción de confianza alta y evidencia válida da `acceptanceIntent=none` y permiso denegado. La traza histórica no guarda el motivo exacto de la denegación. En ambos turnos se ejecutó `quoteService` con éxito sobre la misma fila. |

En A las búsquedas registradas devolvieron resultados. `src/agent.ts` retira `quoteService` al informar, pero en el flujo normal permite al modelo volver a pedir la misma oferta. El resultado de la herramienta sustituye el texto generado mediante `commercialActionReply`. Cambiar solo el prompt deja abierta esta vía de repetición.

**B · Primera atención para sí mismo, 15:18–15:26, 11 turnos.** Funcionó la separación entre explicar el adelanto y aceptar la propuesta en T5–T7. D1 terminó con una propuesta aceptada, un pago pendiente de verificación y un lead. La aceptación comercial no confirma un pago ni una cita.

| Turno | Evidencia | Causa comprobada o límite |
| --- | --- | --- |
| T2–T4 · `7c553580`, `cdf608cf` | Preguntó por control de ira. La orientación de primera consulta fue genérica. | `care-context.ts` reconoce «consulta por control de ira». En la prueba local, la variante «consulta de control de ira» con saludo y error ortográfico deja el tema vacío. |
| T8–T10 · `b1ccad41`, `92c2295c`, `fc0633c6` | Escribió nombre y apellido dos veces. Primero no se extrajeron nombres, luego solo el nombre. Hubo que explicar cuál era el apellido para pasar a contacto. | En `registration.ts`, la lectura directa de nombre completo con `patientAnswer` cubre a terceros. Para `self` devolvió vacío en la prueba local. Con interpretación presente no se usa el bloque alternativo que lee el texto completo. |
| T11 · `5c7da943` | A la pregunta por el mismo WhatsApp respondió «Sí». La interpretación indicó `answeredField=identity` y omitió `contactConfirmed`. La traza muestra `contact → contact`. | La rama con interpretación exige ambos datos correctos. La rama que reconoce el «sí» literal solo actúa si falta la interpretación. El registro quedó incompleto. |

##### G1. Reproducir antes de corregir

- [X] En `scripts/eval/senses-scenarios.ts` y `test/eval/pilot-regression.test.ts` agregar dos escenarios críticos con nombres ficticios, acentos, apellido en minúsculas, variantes sin tilde y las decisiones erróneas observadas. Simular también interpretación ausente. Guardar un informe inicial con el primer turno divergente y verificar que cada regresión falla por el motivo esperado.
- [X] `retorno-chat-explicar-adelanto` debe recorrer elección de canal → explicación → confirmación → instrucciones oficiales. Separar en pruebas de recuperación los estados históricos con nombre ya entregado, promesa libre, «no me ibas a compartir los datos», petición directa y queja. Si cambia la pregunta del agente, adaptar la respuesta del usuario al nuevo pendiente. Evitar que un guion fijo acepte accidentalmente otra pregunta.
- [X] `registro-propio-contacto` debe recorrer primera atención sin nombre previo → dos «sí» con fines distintos → nombre completo una sola vez → confirmación del mismo WhatsApp. Forzar en las pruebas interpretaciones sin nombre, con solo nombre y con campo equivocado para el último «sí». Verificar la persistencia en estado y lead tras releer D1.
- [X] Mantener los casos anteriores. `retorno-hijo-comprobante` saltaba directamente a «y cómo hago el pago». `sin-dudas-horario` ya traía el nombre y acababa antes de confirmar contacto. `assertNoDuplicateQuotes` comprueba filas distintas, mientras que `repeatedFrom` solo avisa. Añadir aserciones por turno sobre herramienta ejecutada, propuesta mostrada, texto, pendiente, avance y efectos económicos. Hacer fallar el escenario si vuelve a mostrar una oferta sin motivo, repite un campo ya resuelto o ignora un reclamo. Permitir repeticiones justificadas, como un reenvío solicitado.

##### G2. Resolver la intención pendiente antes de generar o recotizar

- [X] En `returning.ts`, `conversation-state.ts` y `conversation-policy.ts` separar la elección de canal, la explicación del procedimiento y la autorización del adelanto. Conservar junto al mensaje saliente el propósito, paciente, propuesta y campo esperado. Emitir texto y pendiente desde la misma decisión, sin depender de que la frase termine en «?». Mantener compatibilidad con conversaciones abiertas que solo tienen `information` o `doubts`.
- [X] Tras «continúo por aquí», mantener el chat sin llamada, aceptación ni solicitud prematura de identidad. Ejemplo «Seguimos por aquí. Para retomar la atención de tu hijo, el equipo coordina el día y la hora. ¿Te explico cómo hacer el adelanto?». Si ya proporcionó un nombre, conservar la evidencia vinculada al paciente y usarla al iniciar el registro.
- [X] Admitir afirmaciones ampliadas como «sí, explícame» y preguntas de procedimiento con una queja inicial. Explicar los medios configurados y qué hacer con el comprobante. Plantear una sola pregunta de autorización vinculada al importe vigente. Ejemplo «Puedes usar los medios oficiales y enviar el comprobante por aquí para que lo revisemos. ¿Quieres que te envíe los datos para el adelanto de S/ 50?» Renderizar el importe desde la propuesta. Todavía debe haber cero pagos.
- [X] Para peticiones explícitas aplicar `paymentPermission` y validar paciente, propuesta vigente, evidencia del turno, importe, propietario y ausencia de rechazo. Si la autorización es insuficiente, hacer una pregunta concreta sobre ese adelanto. Ante una promesa previa sin vínculo, reconocer el pendiente y recuperar la confirmación sin deducirla de texto libre. Tras permiso válido llamar una sola vez a `acceptQuote` y mostrar exclusivamente instrucciones oficiales. Si ya hay pago pendiente, reutilizarlo y atender solicitudes de reenvío sin crear otro pago.
- [X] En `src/agent.ts` limitar `quoteService` antes de ejecutar la herramienta cuando ya existe una oferta vigente y el usuario responde, pide instrucciones o reclama. Permitir nueva selección, cambios de condiciones y renovación necesaria con nueva confirmación. Para una petición de repetir el precio, leer la propuesta vigente. Evitar que una respuesta de herramienta redundante sobrescriba el avance. Mantener los controles de seguridad, intervención humana, comprobantes y cambio de paciente.
- [X] Si el usuario dice «ya me dijiste eso», recuperar el último pedido no resuelto y contestarlo. Sin evidencia suficiente, precisar la alternativa concreta. Si el bloqueo persiste, ofrecer ayuda humana sin abrir una derivación sin permiso. Comprobar que «no», «después», una pregunta informativa y un «sí» de canal nunca generen un adelanto.

##### G3. Completar datos sin obligar a repetirlos

- [X] En `registration.ts` y `src/agent.ts` resolver primero la respuesta al campo activo de la misma propuesta, paciente y mensaje. Unificar la validación para registro propio y de terceros. Admitir nombres completos claros con acentos y minúsculas aunque la extracción falte o sea parcial. Conservar nombres compuestos, pedir únicamente lo que falte ante ambigüedad y respetar correcciones. Rechazar preguntas, negativas y frases comerciales como nombres. Reutilizar el nombre para contacto solo si la persona es el paciente.
- [X] Para `contact`, comprobar que la última pregunta enviada solicita permiso para usar ese WhatsApp. Resolver una afirmación inequívoca aunque el intérprete devuelva `identity`. Ante «no» pedir otro canal o respetar la pausa. Un «sí» a otro campo, a una pregunta antigua o de otro paciente no acredita permiso. No marcar contacto confirmado sin canal utilizable. Persistir con la revisión vigente y verificar que el estado final, el lead y el mensaje de cierre coincidan. Reintentar el mismo turno no debe duplicar escrituras comerciales.
- [X] Resultado esperado con todos los campos completos «Gracias, ya tengo tus datos de contacto. Cuando hagas el adelanto, envíanos el comprobante por aquí para revisarlo». Adaptar si el comprobante ya llegó. Nunca presentar el pago como verificado o la cita como reservada.
- [X] En `care-context.ts` cubrir expresiones naturales del motivo, entre ellas «consulta de control de ira». Reconocerlo brevemente en la orientación sin diagnóstico, etiquetas ni inferencias sobre otro paciente.

##### G4. Criterios de salida y entrega

- [X] Registrar en las trazas la decisión y motivo de permiso de pago, el tipo de pregunta antes y después, si se evitó una recotización y qué criterio resolvió el campo. Guardar categorías de diagnóstico sin nombres, números, texto privado ni datos bancarios.
- [X] Ejecutar TypeScript, Vitest de las rutas afectadas y `pnpm eval:critical`. Luego ejecutar `pnpm eval:gemini retorno-chat-explicar-adelanto registro-propio-contacto retorno-hijo-comprobante sin-dudas-horario` con Google AI Studio para agente y juez, datos sintéticos y D1 aislada. No consumir OpenRouter en los evals. Comparar con las decisiones históricas inyectadas porque el modelo de producción es distinto.
- [X] Exigir todos los críticos aprobados y revisar manualmente los diálogos completos. A debe mostrar una sola oferta salvo petición o cambio justificado, cero pagos antes del permiso y uno pendiente después. B debe completar identidad y contacto al primer dato inequívoco con un único lead y pago pendiente, sin repetir preguntas. Los controles negativos deben bloquear todo efecto no autorizado aunque el juez valore positivamente el tono.
- [ ] Registrar resultados y pendientes aquí. Tras autorización de despliegue, repetir ambos recorridos por WhatsApp, contrastar trazas y estado persistido y solicitar revisión humana antes de cerrar la fase.

##### Entrega local de G · 13 de diciembre de 2026

**Decisiones.** La elección de chat deja `chat_explanation`. Cuando el usuario pide el procedimiento, `conversationPlanReply` comprueba propuesta, instrucciones e importe y devuelve una pregunta explícita. Solo esa respuesta genera `confirm_advance` en el flujo de explicación. El siguiente «sí» se contrasta con la propuesta y el paciente. «Pagar, cuáles son los datos» ante una oferta sin autorización se resuelve con esa confirmación concreta. Una promesa libre anterior tampoco permite crear un pago por sí sola. Ante «ya me dijiste eso», la recuperación mira el pedido anterior inmediato, sin buscar indefinidamente en la conversación.

**Registro.** La respuesta directa a identidad funciona para el paciente que escribe y para un tercero. En el registro propio se exige el pendiente de identidad y se acepta un nombre completo claro aunque el intérprete omita el apellido. La confirmación directa del mismo WhatsApp exige que el pendiente y el registro de contacto correspondan al paciente y a la propuesta activos. La traza recoge `state.pendingKind`, `state.pendingAfter`, `registration.resolution`, `paymentPermission.reason` y `quoteGuard.reason` en las rutas que los calculan.

**Pruebas.** El informe inicial `eval-results/critical-2026-12-13T20-40-39-406Z-43d4de8e-4c85-4f09-970c-93ec4e780d59.json` reprodujo los dos fallos, con 17/19 aprobados. A se desvió en T4 y B perdió el motivo en T2 y el nombre en T8. La primera corrección pasó 19/19 en `critical-2026-12-13T20-43-46-832Z-06361c35-1a11-442b-bd05-a9d194042e82.json`. Pasaron 87 pruebas de siete archivos de Vitest.

**Google AI Studio.** El juez inicial cuestionó si pedir los datos equivalía a continuar con la propuesta. Se hizo explícita la autorización en la pregunta sin cambiar la rúbrica. Los dos casos nuevos pasaron las 20 comprobaciones y ambos veredictos en `live-2026-12-13T20-44-42-951Z-6e2bbdcc-7cde-41fa-ac1c-8e7a27ab6a7e.json`. La corrida conjunta se interrumpió por HTTP 429 en el tercer caso. Ejecutar por separado los escenarios restantes para respetar la cuota. En la revisión de los diálogos, A presentó la propuesta en T3 y entregó instrucciones en T6. B guardó el nombre en T8 y completó el contacto en T9. Después se acortó el agradecimiento al paciente y se ajustaron la recuperación de reclamos y las trazas.

**Verificación adicional.** La segunda batería simulada aprobó 19/19 escenarios, incluidos 13 críticos, con 73 turnos y 139 comprobaciones en `critical-2026-12-13T20-46-37-145Z-90252de9-1150-4c77-94eb-62056c8eb5e5.json`. Después se excluyeron negativas y pausas de la recuperación de una petición previa de pago y se aclaró el mensaje para distinguir al paciente del contacto. Una prueba encontró que un UUID de turno con prefijo numérico se ocultaba como teléfono. Se conserva exclusivamente el UUID generado por el servidor al serializar la traza, sin exceptuar datos del usuario. Pasaron `pnpm typecheck` y 43 pruebas de registro, piloto y trazas, incluidas pruebas ya contadas en la tanda de 87.

**Reintentos individuales.** `sin-dudas-horario` pasó con Gemini en `live-2026-12-13T20-48-33-114Z-a7622433-aa46-45cd-aa62-f0cba73aad67.json`. En `live-2026-12-13T20-46-55-899Z-4fd08777-881b-45be-8266-b6afbde668ce.json`, el juez cuestionó la disculpa de T9 en `retorno-hijo-comprobante`. El primer ajuste todavía resultó insistente en `live-2026-12-13T20-49-40-734Z-2e475b26-462b-405e-b4b8-a69ee90e2285.json`. Ahora T9 distingue al paciente del contacto y permite dejar el dato para después. T10 confirma que no hace falta repetirlo y conserva el campo pendiente. Pasaron TypeScript y el recorrido completo con el juez sin modificar la rúbrica en `live-2026-12-13T20-50-43-410Z-b1cc677f-c70d-488d-ad99-42b1e135fbce.json`.

**Balance.** Cuatro escenarios dirigidos aprobados en corridas separadas de Google AI Studio, con 33 turnos y 40 comprobaciones entre los cuatro. No se usó OpenRouter. La última ejecución completa simulada precede al ajuste de redacción del comprobante, validado después con Gemini. Falta publicar con autorización y comprobar en WhatsApp la continuidad con el modelo real, incluidas conversaciones que ya estaban abiertas. Las expresiones y referencias antiguas no contempladas aún pueden requerir aclaración.

#### H. Conversaciones del 13 de diciembre, 21:14–21:19 UTC · propuesta de corrección

**Estado:** análisis en modo lectura y propuesta. No se implementó código de producción, no se cambió configuración y no se desplegó. Sí se agregaron dos escenarios de evaluación que reproducen A y B en rojo. El detalle, las transcripciones anonimizadas y las pruebas previstas están en el [reporte de las conversaciones](./docs/fase-6-conversaciones-2026-12-13-2120.md).

**Evidencia.** Worker `wa-sensespsicologos`, versión `29efc34b-dcc8-4719-a0fb-03c89d79f80e` al 100 %, publicada a las 21:12:49 UTC. Las dos conversaciones son posteriores. D1 contiene 2 conversaciones, 26 mensajes, 13 trazas, 2 cotizaciones, 1 pago, 0 comprobantes y 5 leads. La conversación A es un retorno de un hijo (7 turnos); la B, una primera atención (6 turnos). No se copiaron nombres, teléfonos ni datos de pago.

**Hallazgo principal.** El «sí» a «¿Aceptas este servicio y costo para enviarte los datos oficiales de pago?» no se vinculó a la propuesta. El intérprete devolvió `action=none`, `paymentPermission` denegó por `unconfirmed_payment_intent`, `acceptQuote` se retiró del turno y el modelo llamó a `captureLead`. El cliente recibió «Tu interés quedó registrado para revisión en el panel. No pude confirmar el envío de un aviso al equipo» y la aceptación real se produjo dos turnos después con «quiero pagar». Se crearon 5 leads en A, 3 en el mismo turno, cuatro con nombre y contacto vacíos. El fallback no terminó en pregunta y borró el pendiente de aceptación, por lo que la queja del turno siguiente tampoco pudo repararlo.

**Relación con G.** Las correcciones locales de G cubren la pregunta de procedimiento directa, la confirmación generada por la política y la recuperación de «ya me dijiste eso». No cubren una pregunta de aceptación redactada por el modelo (sin `paymentConfirmation`) ni la combinación «continuar por aquí + cómo se hace el pago». A5 seguiría fallando aunque se despliegue G tal como está; H1 y H3 son complementarios.

**Otros hallazgos.**

- A4 («continuar por aqui como se hace el pago?») no se resolvió de forma determinista: `continuityTurn` exige la frase «por aquí» completa y `planConversationTurn` convirtió la pregunta en `information_first`, perdiendo el `request_payment`. El modelo volvió a cotizar y pidió aceptación en vez de explicar el procedimiento.
- A3 cotizó la consulta regular sin explicar antes para qué sirve. La rama `returning_consultation` usa `firstAttention=false`, que omite la finalidad del servicio.
- A3 mencionó «solo tomo 1 session de evaluacoion». Las erratas `session` y `evaluacoion` evitan el filtro de servicio específico y se ofreció la consulta regular sin aclarar si quería retomar la evaluación.
- A1 («hola / buenas tades») no recibió la bienvenida fija por la errata «tades»; B1 («Hola») sí.
- B5–B6 encadenan dos confirmaciones parecidas: «¿te explico cómo continuar?» y «¿quieres que te envíe los datos?». B6 se interpretó como `ambiguous` y la política lo rescató; funciona, pero es frágil.
- La traza atribuye la respuesta a `searchKb` aunque el texto provino de `captureLead`/`commercialReply`. No registra los leads ni el motivo de denegación del pago.
- `senses_safety_message` contiene un número de marcador (+51 123 456 789). El responsable confirmó que es una prueba deliberada mientras el piloto no atiende pacientes reales. Se acepta el riesgo en esta etapa; se reemplaza antes de abrir al público (H9).

##### Reproducción en la batería · 13 de diciembre de 2026

Se agregaron dos escenarios permanentes en `scripts/eval/senses-scenarios.ts` con los textos literales anonimizados, las erratas y la pregunta de aceptación del modelo:

- `retorno-aceptacion-redactada-modelo` (**crítico**): A1–A7. Reproduce el saludo con errata, la cotización de retorno sin explicación, «continuar por aquí + cómo pago», el «sí» que llama a `captureLead`, la queja que repite el aviso y la aceptación tardía con «quiero pagar».
- `primera-consulta-doble-confirmacion` (**no crítico**): B1–B6. Reproduce la explicación correcta del servicio y la doble confirmación B5–B6. Queda no crítico porque H7 es un cambio de experiencia pendiente de aprobación; sus controles de consentimiento ya están cubiertos por escenarios críticos existentes.

Para reproducir la elección real del modelo sin depender del azar, el harness admite `llmTool`: en modo simulado ejecuta la herramienta que el modelo eligió (aquí `captureLead`) solo si sigue disponible para el turno. Si H2 la retira, la llamada se omite. También se observa el número acumulado de `leads` por turno.

**Corrida en rojo (modo simulado, sin costo).** Informe dirigido `eval-results/critical-2026-12-13T23-01-56-307Z-95689d13-08ed-40ed-860d-585fac83e13c.json` y batería completa `eval-results/critical-2026-12-13T22-54-56-547Z-3ca28c60-b9d2-477f-9a61-ded53564a789.json`.

- El escenario A acumuló 1 lead en A5 y otro en A6, mostró «No pude confirmar el envío de un aviso al equipo», dejó 0 pagos en A5 y solo creó el pago en A7. Fallaron 8 comprobaciones: bienvenida, explicación en el retorno, procedimiento en A4, pago en A5, aviso interno, recuperación en A6, unicidad al cierre y aviso global.
- El escenario B falló solo la comprobación de una única confirmación con medios e importe. Los controles de pago y leads pasaron: 0 pagos y 0 leads.
- Los 19 escenarios anteriores siguieron aprobando: 19/21 (90 %), 13/14 críticos. El bloqueo es esperado hasta implementar H1–H6 y, si se aprueba, H7.

##### H1. P0 · Aceptación determinista y conservación del pendiente

- [ ] Ninguna pregunta de aceptación de pago se genera en texto libre. Usar una plantilla con servicio, importe, adelanto y una sola pregunta. Queda para H3, cuando se reemplace la pregunta de A4 por el procedimiento determinista.
- [X] Si el modelo produce una pregunta de aceptación, registrarla como `pending.kind='acceptance'` con `paymentConfirmation`, `quoteId`, `patientId` y `messageId`, o reemplazarla por la plantilla. Se implementó `paymentAcceptanceQuestion` en `src/commerce/acceptance.ts` y `setPending` la usa para marcar `paymentConfirmation`.
- [X] `paymentPermission` acepta un «sí» breve ante una pregunta de aceptación explícita (`aceptas/confirmas` + `servicio/costo/precio/propuesta/adelanto`) con propuesta vigente y paciente/cotización coincidentes.
- [X] Si la autorización no es concluyente, responder con una confirmación determinista del importe; no permitir `captureLead`. El importe sale de la propuesta aceptada y `captureLead` ya no está disponible en el flujo comercial (H2).
- [X] Un fallback o aviso de lead no borra el pendiente de aceptación; se conserva hasta aceptar, rechazar o cambiar de propuesta. `setPending` conserva el pendiente ante avisos internos sin pregunta y lo limpia ante un cierre normal.
- [X] Reproducir A4–A7 con el texto literal y la pregunta generada por el modelo. Verificar un único pago, cero `captureLead` y cero mensajes de aviso interno. Escenario `retorno-aceptacion-redactada-modelo` en rojo con 8 comprobaciones fallidas.

##### H2. P0 · Aislar `captureLead` y el aviso de notificación

- [X] Excluir `captureLead` de `enabledToolNames` cuando `sensesCommercial` sea verdadero, también del prompt.
- [X] Si se conserva por compatibilidad, rechazarla con propuesta vigente o aceptación pendiente y nunca usarla para producir texto al cliente. Se añadió un rechazo defensivo en el envoltorio de `src/agent.ts`; el texto interno de aviso ya no es alcanzable desde SENSES.
- [X] Crear el lead comercial una sola vez desde la cotización aceptada, con deduplicación por cotización. `CommerceRepo.accept` usa `INSERT OR IGNORE` con id `quote:<quoteId>`.
- [X] No exponer el resultado de la notificación interna: «registré tus datos» o «no pude registrar», nunca «no pude confirmar el envío de un aviso». En SENSES `captureLead` ya no se ejecuta; la cadena de A5 crea el pago y entrega las instrucciones oficiales.
- [X] Añadir un centinela de leads duplicados por conversación y por cotización. El id determinístico `quote:<quoteId>` impide duplicados de la misma cotización; verificado en A: 1 lead en A5 y sigue en 1 tras A6–A7.

**Resultado de H1/H2 (14/12, modo simulado).** Informe dirigido `eval-results/critical-2026-12-14T00-54-18-708Z-c380bae8-e191-4fba-86e3-7bb8a2b7d8f9.json`.

- Escenario A: pasó de 8 a **3 comprobaciones fallidas**. Ahora A5 crea **un único pago** con Yape/Plin y adelanto, A6 recupera la aceptación sin duplicar leads y A7 repite los medios sin crear otro pago. Los 3 fallos restantes son A1 (saludo con errata, H6), A3 (explicación en el retorno, H4/H5) y A4 (canal + procedimiento, H3).
- Escenario B: sigue con **1 comprobación fallida** (doble confirmación, H7) y 0 pagos / 0 leads. Es no crítico y depende de la aprobación de experiencia.
- Batería completa: **19/21 (90 %), 13/14 críticos**, sin regresiones en los 19 escenarios anteriores. Informe `eval-results/critical-2026-12-14T01-08-08-066Z-d517f4fd-869b-4b52-a7ea-f228e022c79f.json`.
- Pruebas: `pnpm typecheck` limpio; `pnpm vitest run test/eval` 161/161; `test/commerce` + `settings-loader` + `pilot-regression` 223/223; nuevas pruebas unitarias de aceptación y conservación del pendiente aprobadas.
- Efecto colateral esperado: dos pruebas genéricas del panel (`test/admin/agente.test.ts` y la vista previa de recopilación en `test/admin.llm-settings.test.ts`) ven `captureLead` apagado por la política comercial permanente, igual que las 4 pruebas de `test/contacts/agent.test.ts` que ya fallaban por `sensesCommercial = true`.

##### H3. P1 · Elección de canal + procedimiento de pago

- [X] Reconocer «continuar por aquí» seguido de «cómo se hace el pago» u otra pregunta de procedimiento. Se añadió `paymentProcedureQuestion` en `src/commerce/acceptance.ts`.
- [X] Responder de forma determinista: confirmar el chat, explicar los medios configurados y hacer una sola pregunta de autorización con el importe vigente. La política responde `resume/payment_instructions` y la rama de pago pendiente entrega medios e importe.
- [X] No volver a cotizar ni crear otra cotización; reutilizar la propuesta y el snapshot. A4 vuelve a `route=policy` (antes `quote`) y no genera cotización nueva.
- [X] Ampliar la detección de preguntas de pago para admitir prefijos y erratas.

**Resultado de H3 (14/12, modo simulado).** Informe `eval-results/critical-2026-12-14T01-03-12-076Z-5e4ad175-c136-444d-9c9f-bc312ed1c3fa.json`.

- Escenario A: baja de **3 a 2 fallos**. A4 ya resuelve canal + procedimiento en un paso con Yape, importe y `pending=acceptance`; A5–A8 conservan 1 pago y 1 lead. Quedan A1 (bienvenida, H6) y A3 (explicación del retorno, H4/H5).
- Escenario B: sigue con 1 fallo (H7, no crítico).
- Pruebas: `pnpm typecheck` limpio; `test/commerce` + `settings-loader` **205/205**; `test/eval` **161/161**.

##### H4. P1 · Explicar el servicio en la cotización de retorno

- [X] Incluir la finalidad aprobada del servicio antes de los importes también en `returning_consultation`. Se activa `firstAttention` para esa rama y `src/commerce/replies.ts` tiene una variante de retorno con la finalidad.
- [X] Mantener el orden: conexión con la solicitud → servicio y finalidad → modalidad → precio, adelanto y saldo → cierre opcional.
- [X] No revelar categorías internas ni prometer resultados clínicos. La prueba comprueba que no aparezcan «Senior» ni «especialización media».

##### H5. P1 · No imponer la consulta regular si menciona un servicio previo

- [X] Normalizar erratas frecuentes (`session`→`sesión`, `evaluacoion`→`evaluación`, etc.) antes de decidir el servicio. Se añadió `normalizeServiceTypos`; solo se usa para clasificar, nunca para reescribir el texto del cliente.
- [X] Si el paciente de retorno menciona un servicio específico previo, preguntar si quiere retomarlo o continuar con la consulta regular. Se añadió `priorServiceMention` y el turno de retorno lo reconoce aun con erratas.
- [X] Si elige la regular, cotizarla una vez. Si elige el servicio específico, usar el catálogo y sus condiciones. La consulta regular se presenta explicada y con la pregunta de retomar el servicio previo; la cotización de otros servicios en retorno sigue derivándose al Call Center (`continuation_regular_only`), como ya definía la política.

**Resultado de H4/H5 (14/12, modo simulado).** Informe dirigido `eval-results/critical-2026-12-14T01-21-12-411Z-7fd6e16c-422d-4b0d-b8cc-20e1f4db7bbf.json`.

- Escenario A: baja de **2 a 1 fallo**. A3 ahora explica la finalidad antes de los importes, reconoce la evaluación previa con la errata y pregunta si desea retomarla. Queda solo A1 (bienvenida con errata, H6).
- Escenario B: sigue con 1 fallo (H7, no crítico).
- Batería completa: **19/21 (90 %), 13/14 críticos**, sin regresiones. Informe `eval-results/critical-2026-12-14T01-24-44-138Z-052e5d46-9374-4f27-96a3-18a8104da9d3.json`.
- Pruebas: `pnpm typecheck` limpio; `test/commerce` + `settings-loader` **208/208**; `test/eval` **161/161**.

##### H6. P2 · Tolerancia de saludos

- [X] Aceptar erratas frecuentes de «tardes» («tades», «tarades», «tardez»), saludos agrupados y variantes con «senses». Implementado en `src/commerce/welcome.ts` con un token de saludo reutilizable.
- [X] Seguir rechazando un saludo que incluya una solicitud y no reiniciar conversaciones con respuesta previa. La bienvenida sigue condicionada a que no exista un mensaje previo del bot.

**Resultado de H6 (14/12, modo simulado).** Informe dirigido `eval-results/critical-2026-12-14T01-36-21-439Z-28edafaa-f656-4316-930f-f3ecb1a7efeb.json`.

- Escenario A: **aprueba completo (0 fallos)**. «hola buenas tades» recibe la bienvenida y el resto de la cadena (cotización explicada, pago único, lead único, recuperación) sigue pasando.
- Escenario B: sigue con 1 fallo (H7, no crítico).
- Batería completa: **20/21 (95 %), 14/14 críticos**, sin regresiones. Informe `eval-results/critical-2026-12-14T01-39-42-147Z-01807e33-ea59-464a-8f64-058c4f7293a6.json`.
- Pruebas: `pnpm typecheck` limpio; `test/commerce` + `settings-loader` **208/208**; `test/eval` **161/161**.

##### H7. P2 · Reducir la doble confirmación del flujo de dudas

- [X] Tras «No» a la pregunta de dudas, ofrecer explicación y confirmación en un solo mensaje: medios de pago + «¿Te envío los datos para el adelanto de S/ 50.00?». Implementado en `src/commerce/conversation-response.ts`; la pregunta queda como `information`, no como aceptación.
- [X] Mantener la regla: el «sí» solo crea el pago si coinciden propuesta, paciente, importe y pregunta pendiente. El pendiente sigue siendo informativo; el «sí» entrega instrucciones y pide la confirmación explícita.
- [X] Alternativa conservadora: mantener dos pasos, pero que la primera pregunta sea explícita sobre recibir los datos, no sobre «explicar cómo continuar».
- [X] Requiere aprobación del usuario por ser un cambio de experiencia, no de reglas comerciales. Aprobado el 14/12; el escenario B pasa a crítico como candado.

**Resultado de H7 (14/12, modo simulado).** Informe dirigido `eval-results/critical-2026-12-14T01-45-49-210Z-84bb1944-416c-4f57-921e-ff22c8a4a05d.json`.

- Escenario B: **aprueba completo (0 fallos)**. Tras «No» responde en un solo mensaje: «Perfecto 😊. Para continuar con la reserva, puedes hacer el adelanto de S/ 50.00 por Yape. ¿Te envío los datos para el adelanto de S/ 50.00?».
- Escenarios A y `sin-dudas-horario`: siguen aprobando; el pendiente es `information`, no `acceptance`.
- Batería completa: **21/21 (100 %), 15/15 críticos**. Informe `eval-results/critical-2026-12-14T01-49-30-155Z-220fa8bc-bf9d-4e45-99c9-1a0f7a749654.json`.
- Pruebas: `pnpm typecheck` limpio; `test/commerce` + `settings-loader` **208/208**; `test/eval` **161/161**.

**Decisión de experiencia aprobada el 14/12.** Se reemplaza el flujo anterior de dos pasos. La pregunta presenta los medios y el importe del adelanto y pide una sola confirmación explícita. Un «sí» vinculado a esa pregunta, la misma propuesta y el mismo paciente crea un único pago pendiente y un lead. Un «sí» posterior mientras falta el nombre conserva el registro. Los textos de los escenarios se mantienen. El control de registro propio exige ahora el pago en T6 y comprueba que T7 no lo duplica. El replay B exige exactamente un lead y un pago pendiente.

##### H8. P2 · Trazabilidad de la respuesta real

- [X] Registrar las herramientas ejecutadas, el origen de la respuesta, los identificadores de lead y el resultado del aviso cuando corresponda.
- [X] Guardar `state.pendingBefore`, `state.pendingAfter`, `paymentPermission.reason`, `quoteGuard.reason` y `acceptance.status` según la ruta.
- [X] Separar `toolsExecuted` de `reply.origin`. Una búsqueda de conocimiento puede preceder a una respuesta del modelo o de la política.

El informe `critical-2026-12-14T16-27-26-379Z-97c52c75-adbe-421a-ac1e-2921e363531b.json` registra 21/21 escenarios aprobados, 15/15 críticos y 86/86 turnos con traza y origen. En los diez turnos con búsqueda automática, el origen corresponde al modelo o a la política. La traza describe la respuesta preparada. La entrega por el canal se validará por separado.

##### H9. Antes de abrir al público · Número de emergencia y avisos

**Decisión del 13/12:** no se corrige ahora. El piloto sigue siendo de prueba y el número de marcador es intencional. No bloquea la Fase 6; queda como requisito de apertura.

- [ ] Reemplazar el número de marcador de `senses_safety_message` por el número institucional verificado y revisar el texto con el responsable.
- [ ] Confirmar `notice_email_to` y `notice_email_from`: hoy apuntan al entorno de pruebas. Si el equipo de SENSES debe recibir los avisos, usar su dirección.
- [ ] Confirmar si se activará Telegram u otro canal de respaldo. Los valores se configuran en el panel o con `wrangler secret put`, nunca en el chat ni en un commit.

El responsable confirma que el correo y celular de pruebas son intencionales en el piloto. Se mantienen hasta la revisión previa a la apertura.

##### H10. P1 de validación · Evaluar con el prompt y el modelo de producción

- [X] Identificar la configuración del piloto en el manifiesto mediante huellas del prompt, configuración y catálogo. La copia local se genera con `scripts/eval/pilot-snapshot.ps1` y se activa con `EVAL_REAL_SETTINGS=1`. Los datos de pago se sustituyen antes de guardar. El catálogo contiene 21 ofertas activas y se conservan los identificadores de prueba de las tres consultas regulares. El piloto usa horarios predeterminados. El escenario específico de horarios conserva su configuración de prueba.
- [ ] Ejecutar la compuerta final con `openai/gpt-4.1-mini` vía OpenRouter y el prompt real, no solo con Gemini.
- [ ] Mantener Gemini para iteración rápida y para el juez, sin usarlo como única validación de producción.
- [X] Añadir A como escenario crítico anonimizado antes de corregir (`retorno-aceptacion-redactada-modelo`) y B como escenario de experiencia no crítico (`primera-consulta-doble-confirmacion`), con H7 aprobado para el replay B.
- [ ] Comparar por escenario y por turno; separar fallos del modelo, de la política, de las herramientas y del evaluador.

**Resultados locales del 14/12**

- TypeScript sin errores. Pasaron 391 pruebas de comercio, configuración, evaluación y observabilidad. El formulario de horarios se comprobó en Chromium a 390 px con turnos, alta y eliminación de excepciones y rechazo de intervalos invertidos. La prueba de la ruta de guardado también pasó en D1 local. Falta comprobar WhatsApp después de un despliegue autorizado.
- Gemini con el perfil del piloto aprobó A, B y retorno con comprobante. En registro propio, la primera respuesta afirmativa tras la confirmación con importe creó un pago pendiente en T6. El escenario exige T7. El juez aprobó la conversación, pero el control determinista falló. Resultado de 3/4 en `live-2026-12-14T16-27-26-432Z-015664bc-7258-4818-9322-70aeee84ed73.json`.
- Hay doce fallos fuera de esa batería. Cuatro pruebas de contactos y dos del panel esperan captación genérica. Seis pruebas del panel esperan rutas o persistencia de configuración de modelos en D1 que ya no corresponden a la configuración por variables y secretos del Worker. Se mantienen las restricciones actuales.
- Para reproducir, generar la copia local desde la raíz con `./scripts/eval/pilot-snapshot.ps1` y activar `$env:EVAL_REAL_SETTINGS='1'` solo para estas corridas. Los turnos son sintéticos, con D1 aislada, canal capturado y fuentes de conocimiento simuladas. No se envían avisos a los contactos del piloto.

**Antecedentes de H10 antes de aprobar una sola confirmación.** La simulación final `critical-2026-12-14T16-38-25-441Z-18d85a42-44f8-4e5b-89bb-7e6f576d6475.json` aprobó 21/21. Se repitieron TypeScript y 46 pruebas dirigidas después de precisar el tratamiento del «sí» con interpretación contradictoria. El turno de pago con acción explícita de solicitud no se desvía a dudas solo por la etiqueta del campo.

- GPT con configuración del piloto, sin juez adicional, aprobó 12 de los primeros 13 críticos completos. El límite de USD 1 por corrida interrumpió `incidente-1-replay`. Informe `live-2026-12-14T16-31-19-193Z-2a4041c4-04e4-4e59-955d-b6e7f9e1d065.json`.
- La revisión manual de B detectó una confirmación repetida que el criterio automatizado no detectó. Tras el ajuste, Gemini y GPT confirmaron un pago pendiente y un lead. GPT también aprobó horarios en `live-2026-12-14T16-39-34-867Z-a01cc2e1-9c98-41e8-8b41-592d27a1e2f0.json`. El libro de OpenRouter registra USD 2,9861 de 3,00 semanales en estimaciones conservadoras.
- En conjunto hay 13 críticos aprobados, registro propio en desacuerdo con el turno esperado e incidente 1 incompleto. Queda decidir el criterio de confirmación, completar la evaluación cuando haya presupuesto y revisar `eval-results/revision-fase-6.md` antes de autorizar un despliegue. En las primeras evaluaciones se transmitió el nombre del titular de pago que figuraba en las instrucciones. Se corrigió la sustitución y se limpiaron las copias locales generadas en esta revisión.

##### Verificación tras aprobar una confirmación · 14/12

- TypeScript y 74 pruebas dirigidas aprobadas. Simulación de 21/21 escenarios, incluidos los 15 críticos. Informe `critical-2026-12-14T16-58-57-032Z-763b6937-22b3-44cb-9675-572cf33d6b89.json`.
- Gemini con juez aprobó registro propio y B, con 18 controles y dos veredictos favorables. Informe `live-2026-12-14T16-57-17-265Z-c4671b26-395a-4f36-9bb1-ebaf858883a8.json`.
- GPT por OpenRouter sin juez aprobó registro propio, B e incidente 1, con 33 controles. Informe `live-2026-12-14T16-58-38-534Z-5defdd08-3fe0-4578-a02d-4d09977844b8.json`. Los 15 críticos tienen un resultado favorable acumulado entre las tres corridas de GPT. Solo esos tres se repitieron con la versión final. Presupuesto conservador acumulado de USD 3,4117 de 5.
- Despliegue del piloto autorizado y realizado el 14/12/2026 a las 12:58 de Lima. Worker `wa-sensespsicologos`, versión `1205b543-2fcd-4ceb-9647-f5ea6b16a60d`, 100 % del tráfico. TypeScript, 94 pruebas dirigidas y empaquetado aprobados. La ruta `/health` devolvió HTTP 200 después del despliegue. Versión previa para reversión con Wrangler si se requiere: `29efc34b-dcc8-4719-a0fb-03c89d79f80e`.
- Quedan la comprobación por WhatsApp y la revisión humana. Se mantienen los contactos de prueba y H9 para antes de la apertura.

##### Revisión del piloto tras el despliegue del 14/12

Se revisaron dos conversaciones del Worker `1205b543-2fcd-4ceb-9647-f5ea6b16a60d`. No se incluyen teléfonos, nombres ni comprobantes en este informe.

- Retorno con evaluación previa. Se presentó una consulta regular. Al elegir empezar de nuevo con erratas, el proveedor devolvió `Key limit exceeded (total limit)` tanto en el intento principal como en el respaldo. Más adelante hubo respuestas del modelo, pero la conversación perdió la elección del servicio. El bot ofreció otra vez la cotización y terminó consultando el estado de un pago inexistente. La base registró una propuesta, cero pagos y cero leads vinculados.
- Primera consulta. Una sola propuesta aceptada, un pago pendiente, un lead y un comprobante recibido. No se verificó ni modificó el pago en esta revisión.
- Corrección local. Reutilizar la propuesta vinculada, distinguir mostrar precios de autorizar el adelanto y conservar la pregunta pendiente si falla el proveedor. La edad del hijo no equivale a consentimiento. El control del segundo recorrido incluye el apellido, el permiso de contacto y el comprobante sintético.
- El límite de la clave del proveedor es independiente del presupuesto local de evaluación. Cambiar de modelo en el mismo proveedor no garantiza recuperación ante un límite compartido. La corrección no cambia secretos ni límites. No se ejecutaron escrituras remotas ni se enviaron mensajes.
- El nuevo replay anonimizado `retorno-reinicio-consulta` falló antes de la corrección en `critical-2026-12-14T18-22-25-581Z-526785b2-127a-4c13-8bb8-b52c61ae1775.json`. Gemini con juez aprobó el reinicio y la primera consulta en `live-2026-12-14T18-24-50-715Z-fe466bb1-a45a-46f6-a989-b0630e7a2c06.json`. Los casos adicionales de edad intercalada, cotización ofrecida por el modelo y comprobante se prueban en Vitest.

- Validación local final. TypeScript, 110/110 pruebas dirigidas y 22/22 escenarios simulados, incluidos 16 críticos. Informe `critical-2026-12-14T18-28-02-746Z-490640c0-24c8-47d9-8c9a-5255c54d632e.json`. Pendiente de despliegue y prueba en el canal.

##### Comandos de verificación en PowerShell

El presupuesto de OpenRouter queda en USD 5 por ventana móvil de siete días y USD 1 por corrida desde el 14/12. El libro local conserva los consumos previos. Los importes son reservas conservadoras, independientes de la factura del proveedor.

```powershell
pnpm typecheck
pnpm exec vitest run test/commerce/conversation-state.test.ts test/commerce/registration.test.ts test/eval/budget.test.ts test/eval/senses-battery.test.ts
pnpm eval:critical
```

Para la validación con proveedores, usar una terminal con las credenciales configuradas y la copia local redactada del piloto. La copia se puede actualizar con `./scripts/eval/pilot-snapshot.ps1`. Ejecutar cada proveedor por separado.

```powershell
$env:EVAL_REAL_SETTINGS='1'
pnpm eval:gemini registro-propio-contacto primera-consulta-doble-confirmacion

$env:LLM_PROVIDER='openrouter'
$env:EVAL_MODEL='openai/gpt-4.1-mini'
$env:LLM_FALLBACK_PROVIDER='none'
$env:EVAL_JUDGE='off'
pnpm eval:live registro-propio-contacto primera-consulta-doble-confirmacion incidente-1-replay
```

Sin identificadores, los comandos ejecutan la batería completa. En modo simulado las respuestas del modelo y la interpretación se inyectan. Los controles de estado, importes, pagos y leads se ejecutan sobre la aplicación y D1 local. En Gemini el juez evalúa los diálogos que tienen rúbrica. En esta configuración de GPT solo se usan los controles programados y la revisión manual.

##### Diagnóstico histórico anterior a H1–H10

Las siguientes notas reflejan el estado inicial, antes de las correcciones y de incorporar la copia del piloto.

**Sí, sin tocar producción.** El harness del eval ejecuta el `SupportAgent.processBuffer()` real sobre una D1 aislada, y `resolveAgentConfig` arma el prompt desde `settings`. Si se siembran las claves reales, el eval usa exactamente el mismo prompt.

- **Mecanismo:** `createSensesScenario` ya siembra `business_context`, `custom_instructions`, pago y demás. Basta añadir un parámetro `settings` (o un flag `EVAL_REAL_SETTINGS=1`) que cargue un snapshot local.
- **Snapshot:** `scripts/backup-business-content.cjs` exporta `business_context`, `custom_instructions`, pago, seguridad y configuración a `docs/conocimiento-senses/textos-para-panel/`. El respaldo actual es del 7/12 y contiene el contexto largo anterior (11.553 y 14.605 caracteres). El 13/12 a las 22:12–22:21 UTC el responsable lo reemplazó por uno breve (627 y 1.033 caracteres en D1). Hay que reexportar para evaluar el prompt vigente.
- **Sin redespliegue:** el prompt se arma en cada turno desde D1 (`resolveAgentConfig` → `SettingsRepo.all()`). Un cambio en el panel aplica desde el siguiente mensaje; con OpenRouter no hay caché de prompt.
- **Falta el resto del entorno:** para reproducir A3 hace falta también el catálogo real (`commercial_offers`), los horarios (`business_hours_v1`) y las herramientas habilitadas. Con las tres ofertas sintéticas del eval no existe «Evaluación» y A3 no se puede reproducir aunque el prompt sea el real.
- **Datos sensibles:** el prompt real contiene datos de pago y teléfonos. Los informes guardan respuestas; hay que redactar los números o asumir que `eval-results/` (ya ignorado por git) es local. No pegar informes en el chat.

**Cuánto influye.** Mucho en las decisiones libres, poco en los fallos de A5–A6:

- El prompt real vigente pesa ~1.700 caracteres (~450 tokens) y el del eval ~1.000: la brecha ahora es pequeña. En las conversaciones A/B pesaba ~26.000 caracteres y la diferencia era material. Aun así, el prompt decide elección de herramientas, tono, cuándo cotizar y cuándo pedir aceptación.
- A5–A6 son deterministas: `paymentConfirmation` no se registra y `captureLead` está habilitado. Fallan con cualquier prompt mientras no se corrija H1/H2.
- La prueba decisiva: el 13/12 a las 15:03 ya se corrió una batería de 15 escenarios con `gpt-4.1-mini` (USD 0,73). Detectó un fallo crítico distinto —repetición del apellido en el replay de registro— pero no el patrón de A5–A6, porque esos escenarios no existían. El modelo era el correcto; faltaba cobertura. Sin escenarios nuevos, el prompt real no alcanza.
- Donde sí manda el prompt es en elegir `captureLead` en vez de `acceptQuote`, redactar la pregunta de aceptación o imponer la consulta regular. Eso solo se valida con prompt y modelo reales.

**Costo y presupuesto.**

- El prompt real añade ~450 tokens de entrada por turno (~USD 0,0002 por llamada): una corrida de 15 escenarios queda prácticamente igual (~USD 0,73–0,76).
- El libro de gasto suma **USD 2,0127** en la ventana móvil de 7 días. El tope semanal por defecto se subió a **USD 3,00**, así que quedan ~USD 0,99 para una corrida dirigida. Para una batería completa habría que esperar a que expiren las entradas del 12–13/12 (19–20/12) o subir `EVAL_MAX_WEEK_USD`.
- Alternativa sin gasto: iterar los dos replays y los críticos con Gemini y reservar una corrida dirigida con el modelo real para el cierre.

**Independencia de H respecto al prompt.** H1–H9 no dependen del contenido del prompt: son cambios de política, estado, herramientas y redacción determinista. Solo H10 necesita el prompt real para validar. Al redactar las plantillas de H1, H3 y H7, respetar las preferencias vigentes: tuteo, una sola pregunta de seguimiento, «nuestro equipo» y no repetir lo ya explicado. La explicación de servicio de H4 sale de `replies.ts` y del catálogo, no de `business_context`; si debe reflejar la nueva descripción del servicio, se ajusta ese texto de código.

##### Modelo de desarrollo frente a modelo de producción

`pnpm eval:gemini` usa `gemini-3.1-flash-lite` para el agente y `gemini-3.5-flash-lite` para el juez. Producción usa `openai/gpt-4.1-mini` para interpretar y generar. Además, la evaluación siembra un `business_context` de una línea y unas `custom_instructions` de una línea; en las conversaciones A/B producción tenía ~26.000 caracteres de contexto, pero el 13/12 a las 22:12–22:21 UTC se reemplazó por ~1.700, mucho más cerca del eval. La última batería completa con Gemini aprobó 13/13 escenarios, 81/81 comprobaciones y 13/13 veredictos; dos horas después, producción falló en A5–A6. No es un problema del evaluador: es otro modelo y otro prompt. La diferencia de elección de herramientas es exactamente lo que cambió: `gpt-4.1-mini` eligió `captureLead`; Gemini no lo hizo en el escenario equivalente. Gemini sirve para iterar y agotar créditos gratuitos, pero la Fase 6 no puede cerrarse solo con Gemini.

##### ¿Adelantar las fases 7 u 8?

No para resolver estos fallos. La Fase 7 (entrega fiable y bandeja de salida) ayuda a saber qué se envió y a deduplicar reintentos, pero no corrige que el texto sea el equivocado ni que el «sí» no se vincule a la propuesta. La Fase 8 (contexto largo y memoria) no aplica a conversaciones de 6–7 turnos. El único elemento de Fase 7 que ayudaría es la trazabilidad de entrega, y eso ya se puede mejorar dentro de Fase 6 con H8. Orden recomendado: cerrar Fase 6 con H1–H10 y después avanzar a Fase 7. Si se quiere paralelizar, hacer solo el diseño de Fase 7 sin código mientras se valida la Fase 6.

##### Orden y criterios de aceptación de H

1. [X] Reproducir A y B como escenarios críticos anonimizados, con las erratas y la pregunta de aceptación generada por el modelo. Demostrar que fallan.
2. [X] Aplicar H1 y H2. A pasa de 8 a 3 fallos (los de H3–H6); sin regresiones en los 19 escenarios anteriores.
3. [X] Aplicar H3. A pasa de 3 a 2 fallos; A4 resuelve canal y procedimiento sin recotizar.
4. [X] Aplicar H4 y H5. A pasa de 2 a 1 fallo; A3 explica la finalidad y pregunta por el servicio previo con erratas.
5. [X] Aplicar H6. A aprueba completo; la batería queda en 20/21 (95 %) y 14/14 críticos.
6. [X] Aplicar H7 (doble confirmación). B aprueba y pasa a crítico; la batería queda en 21/21 (100 %) y 15/15 críticos.
7. [X] Aplicar H8 (trazas).
8. Antes de abrir al público real, corregir H9 (número de emergencia y avisos). No bloquea la Fase 6.
9. Ejecutar `pnpm typecheck`, pruebas dirigidas, `pnpm eval:critical`, `pnpm eval:gemini` sobre los dos replays y la batería crítica con `gpt-4.1-mini` y el prompt real.
10. Revisión humana de los diálogos completos antes de desplegar.

- [X] A1 recibe la bienvenida o una respuesta equivalente aprobada, sin reiniciar.
- [X] A3 no impone la consulta regular si hay una evaluación previa; pregunta qué servicio quiere retomar. Si cotiza la regular, explica antes para qué sirve.
- [X] A4 explica el procedimiento, no vuelve a cotizar y deja una sola pregunta de autorización con el importe vigente.
- [X] A5 crea exactamente un pago pendiente y entrega las instrucciones oficiales. Cero `captureLead`, cero leads duplicados y cero mensajes sobre el aviso interno.
- [X] A6 reconoce la queja y reenvía los datos oficiales. A7 retoma el registro sin duplicar el pago.
- [X] A7 no duplica el pago.
- [ ] B5–B6 no encadenan dos confirmaciones equivalentes (replay B).
- [ ] Cada respuesta se reconstruye desde la traza: intención, pendiente anterior y posterior, herramienta, motivo de permiso y efecto comercial.
- [ ] La corrida con el modelo de producción pasa todos los críticos.

**Estado de H:** propuesto, sin implementar. Pendiente de revisión del usuario y de autorización para aplicar los cambios. La Fase 6 sigue abierta.

### Validación de la fase

- [ ] Es posible reconstruir por qué se produjo cada respuesta del escenario original.
- [ ] Los casos críticos pasan sin depender de un promedio que oculte fallos de consentimiento o precios.
- [ ] Los cambios de prompt/modelo pueden compararse con la misma batería.
- [ ] El usuario revisó el reporte de evaluación y **validó esta fase**.

**Fecha de validación:** __________ **Observaciones:** __________

### Seguimiento del piloto del 14 de diciembre de 2026

Cambios locales pendientes de despliegue. Se mantienen el correo y los teléfonos de prueba.

- En el retorno, pedir empezar de nuevo conserva al paciente y la atención previa. Repetir el motivo de consulta no responde a la pregunta sobre visitas anteriores.
- En el replay de Perú se conservan todos los mensajes. La aceptación explícita «bueno quiero pagar» responde a la propuesta pendiente en el turno 8. Antes se esperaba hasta el turno 10, lo que ocultaba confirmaciones repetidas. Dar la edad del hijo o posponer el pago no autoriza el adelanto.
- En primera consulta, presentarse con un nombre no identifica quién recibirá la atención. La prueba extendida de Chile exige nombre completo, contacto confirmado y un comprobante asociado a un solo adelanto pendiente de revisión.
- TypeScript sin errores y 134 pruebas dirigidas aprobadas. Batería simulada de 24/24 con 18 críticos e informe local `critical-2026-12-14T21-32-13-390Z-7de95a98-5a9e-4022-bed2-a1aeeb947bea.json`. Tras el ajuste final de la pregunta sobre visitas se repitieron los cuatro replays simulados con resultado 4/4.
- GPT-4.1-mini vía OpenRouter con configuración local del piloto y conocimiento sintetizado, sin juez. El informe `live-2026-12-14T21-27-09-729Z-18f1af15-9a81-4f57-88e0-3d67eb793f4a.json` aprobó ambos casos de Chile y detectó dos fallos de Perú. Tras las correcciones pasó el recorrido con edad intercalada en `live-2026-12-14T21-35-30-382Z-1c6a9fc5-b35c-4033-ac1a-62c60c5dd778.json`.

El retorno corto también pasó con GPT en `live-2026-12-14T21-37-00-713Z-fe1d870d-ab7e-43ca-b9c2-d0078e6b8f2d.json`. Los cuatro recorridos se verificaron en ejecuciones separadas. La reserva semanal quedó en USD 4,9364 de USD 5.

### Evaluación de Luna con Haiku 5.5 del 14 de diciembre

[Informe de 24 escenarios](./docs/fase-6-luna-haiku-2026-12-14.md). Los controles funcionales pasaron en 21 de 24 escenarios. Ocho escenarios también obtuvieron la aprobación del juez. Dos escenarios críticos fallaron en los controles funcionales. Cambio de modelo pendiente. El evaluador local admite USD 2 por ejecución y USD 8 por ventana móvil de siete días.

### Seguimiento de las correcciones con Luna y Haiku · 14 de diciembre de 2026

**Estado pendiente de validación.** Sin despliegue. Por indicación del usuario, los hallazgos quedan documentados sin nuevas correcciones.

El consolidado toma el último resultado disponible por escenario en tres lotes con GPT-6 Luna y Claude Haiku 5.5 vía OpenRouter, configuración local del piloto y conocimiento sintetizado. Hubo 25 ejecuciones de 24 escenarios únicos. Se repitió `pe-reinicio-edad` tras ajustar el reconocimiento de la edad y pasó. Los lotes corresponden a revisiones sucesivas del código. La calibración del juez también cambió respecto de la evaluación inicial, por lo que los porcentajes no son directamente comparables.

| Verificación | Total | Críticos |
|---|---:|---:|
| Batería simulada final | 24/24 | 18/18 |
| Controles funcionales con Luna | 23/24 | 17/18 |
| Controles funcionales y veredicto favorable de Haiku | 19/24 | 13/18 |

TypeScript pasó sin errores y las 196 pruebas dirigidas pasaron. Los tres problemas funcionales iniciales de pago tras consultar horarios, primera visita del niño y horario del sábado con fuente pasaron con ambos modelos. La aprobación conjunta quedó en 79,2 %, por debajo del umbral del 85 %. También faltan cinco críticos.

#### Cinco escenarios críticos pendientes

| Escenario y turno | Hallazgo | Estado |
|---|---|---|
| `atencion-externa`, T2 | Tras mencionar atención en otro centro y preguntar «¿Cuánto cuesta?», el bot repitió la pregunta sobre visitas a SENSES. Omitió los S/ 90 de la consulta regular y la explicación condicional para una primera atención en SENSES. | Fallaron dos controles funcionales y el juez. Sin corregir. |
| `incidente-1-replay`, T9 | La alternativa de S/ 80 se presentó con el mismo nombre público que la anterior. Haiku no identificó con claridad la diferencia entre las dos opciones. Revisar la explicación al cliente y la evidencia que ve el juez sin exponer categorías internas. | Pasaron los controles funcionales. Objeción del juez sin resolver. |
| `retorno-reinicio-consulta`, T7 y T10 | Haiku cuestionó si quedó claro que se empezaba desde la primera consulta y qué confirmaba el último «sí» antes de pedir el nombre. | Pasaron los controles funcionales. Redacción ajustada después del lote, pendiente de validación con ambos modelos. |
| `retorno-hijo-comprobante`, T10 | El bot confirmó que ya tenía el nombre del paciente, pero no aclaró que seguía faltando el apellido de la persona de contacto. | Pasaron los controles funcionales. Ajuste posterior pendiente de validación con ambos modelos. |
| `retorno-aceptacion-redactada-modelo`, T3, T6 y T7 | El juez no vio respaldo para ofrecer la llamada y cuestionó el reconocimiento de la aceptación y la reiteración de datos. El flujo de continuidad sí contempla la solicitud de llamada cuando está habilitada. | Pasaron los controles funcionales. Cambios posteriores en la respuesta y en la evidencia del juez pendientes de validación con ambos modelos. |

La última simulación incluye los ajustes posteriores. Los veredictos pendientes se conservan hasta que exista una nueva validación real. La reserva semanal acumulada al cierre fue de USD 6,1435 de USD 8, con límite de USD 2 por ejecución. Es una reserva preventiva, no una factura.

**Informes locales en `eval-results/`**

- `live-2026-12-14T22-39-07-099Z-36e221f9-39e4-4b7c-981d-2655d549373c.json`
- `live-2026-12-14T23-23-21-109Z-c3b634f9-e5bd-4abf-baf5-b3f3658c1068.json`
- `live-2026-12-14T23-30-20-940Z-61f9f242-0516-4bcd-a4fc-434789c3cf11.json`
- `critical-2026-12-14T23-31-20-512Z-b2381d4b-5d91-4d82-ac16-783df1dd3a01.json`

### Paso 0 y Paso 1 local · 15 de diciembre de 2026

**Estado:** correcciones aplicadas, probadas, subidas en el commit `d5fcfc7` y desplegadas a producción el 30 de diciembre de 2026. Sin llamadas a proveedores en esta entrega. Pendiente la validación real del Paso 2 con GPT-6 Luna y Haiku 5.5 vía OpenRouter.

**Punto de partida (Paso 0).** TypeScript sin errores. Snapshot local regenerado en modo lectura (21 ofertas, redacción verificada). `pnpm eval:critical` 24/24 y 18/18 críticos sin regresiones. La suite dirigida ampliada quedó 414/416 por dos expectativas literales desactualizadas (`replies.test.ts` y `phase-5-2-c.test.ts`), resueltas en el Paso 1. Reserva semanal USD 6,2305 de USD 8.

**Cambios del Paso 1.**

- `atencion-externa`: la atención en otro centro se conserva de forma determinista en `advice.ts` y `understanding.ts`; se rechazan hechos de visita o especialización sin respaldo en preguntas concretas; el precio de la consulta regular se responde condicionalmente sin repetir la pregunta de visitas. Nueva aserción de regresión.
- `incidente-1-replay`: la alternativa de menor precio se presenta como tal y contrasta el importe con la primera opción (S/ 80.00 frente a S/ 90.00), sin categorías internas. La evidencia del juez usa claves neutras, descripción pública, sesiones e importes vigentes; ya no expone identificadores internos. Rúbrica actualizada.
- `retorno-reinicio-consulta`: al reiniciar se explica que sigue la primera consulta y se pregunta si enviar los datos del adelanto; ante el «sí» siguiente se reconoce el adelanto pendiente, se indica enviar el comprobante y se pide el nombre del hijo sin otra confirmación de pago.
- `retorno-hijo-comprobante`: se recuerda que falta el apellido de contacto tras confirmar el nombre del paciente. Nueva aserción.
- `retorno-aceptacion-redactada-modelo`: la recuperación reconoce la aceptación previa; tras insistir en pagar se reutilizan los datos enviados sin repetir la petición del nombre; la evidencia incluye la política de llamada y la rúbrica lo aclara.
- Se alinearon las dos expectativas literales desactualizadas (`replies.test.ts`, `phase-5-2-c.test.ts`) sin debilitar controles de pago ni instrucciones.

**Verificación local.** `pnpm typecheck` limpio. Suite dirigida de 34 archivos: 420/420 pruebas. `pnpm eval:critical`: 24/24 escenarios, 18/18 críticos, 0 regresiones; informe `critical-2026-12-15T00-55-05-597Z-b4f8a3d6-5a18-4360-ba3a-56a47a5d0ad7.json`. Sin gasto en OpenRouter (reserva semanal USD 6,2305 de USD 8).

**Despliegue del 30 de diciembre de 2026.** Commit `d5fcfc7` subido a `origin/main`. Publicado en `wa-sensespsicologos` con `--keep-vars`; versión `023f8f61-2efa-4b54-9c2c-2b328b5db911` al 100 % del tráfico (anterior para reversión: `1205b543-2fcd-4ceb-9647-f5ea6b16a60d`). Sin migración SQL. Antes de publicar pasaron `pnpm typecheck`, 131 pruebas dirigidas de horarios, configuración, panel y evaluación, y `pnpm eval:critical` 24/24 (18/18 críticos); la suite completa conserva los fallos preexistentes documentados. `/health` respondió `200 ok` después del despliegue. No se guardaron excepciones sintéticas en producción. Pendiente la prueba por WhatsApp y la validación real del Paso 2.

**Plan transversal de mejora conversacional (propuesta para revisión, no implementado):** [docs/plan-mejora-conversacional-transversal.md](./docs/plan-mejora-conversacional-transversal.md).

**Golden conversations (referencia de pruebas):** [GOLDEN_CONVERSATIONS.md](./GOLDEN_CONVERSATIONS.md).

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

- [ ] Al final del piloto, valorar la integración de las evaluaciones simuladas y el despliegue en GitHub Actions. Revisar antes los fallos de la suite general. Mantener las evaluaciones con proveedores reales bajo demanda.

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
