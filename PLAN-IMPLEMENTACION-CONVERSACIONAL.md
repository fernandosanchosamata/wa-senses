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

## Fase 6 — Evaluaciones y observabilidad de producción

**Prioridad: necesaria. Objetivo: detectar regresiones y explicar cada respuesta sin depender de suposiciones.**

- [ ] Ejecutar escenarios multitur­no sobre la orquestación real con D1 aislado y captura fiable de salida; reemplazar la recuperación incorrecta de respuestas salientes mediante `getUpdates`.
- [ ] Aislar identidad, estado y catálogo por escenario para evitar contaminación entre pruebas.
- [ ] Evaluar estados, herramientas, consentimiento, importes y repeticiones con comprobaciones deterministas.
- [ ] Añadir evaluaciones con LLM real en un entorno de pruebas; usar juez/revisión humana para claridad y empatía, no como única validación de pagos.
- [ ] Integrar los escenarios críticos en CI y versionar política, prompt, modelo y datos del catálogo usados en evaluaciones.
- [ ] Añadir `turnId` y trazas de intención, hechos aceptados, acción permitida/bloqueada, cambios de estado, fuentes y resultado de entrega.
- [ ] Registrar latencia y consumo del intérprete y generador, incluidas las rutas con respuesta fija.
- [ ] Medir preguntas repetidas, dudas no respondidas, alternativas económicas indebidas, errores de aceptación y recuperación; no usar “menos handoffs” como sinónimo de mejor calidad.
- [ ] Minimizar información sensible en trazas y comprobar que no aparecen credenciales.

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
