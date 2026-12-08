# Diagnóstico técnico del asistente conversacional de SENSES

Fecha: 7 de diciembre de 2026. Alcance: arquitectura, implementación local, configuración comercial consultada en producción y conversación actual completa conservada en D1.

## 1. Resumen ejecutivo

**El asistente tiene una base funcional considerable, pero su comportamiento conversacional todavía no es suficientemente predecible para considerarlo maduro en producción.** No falta un LLM ni una base de conocimiento: falta una política conversacional unificada que controle cuándo preguntar, explicar, cotizar, resolver una duda, aceptar una propuesta o derivar.

Los controles económicos están más desarrollados que la experiencia de conversación. Conviven un intérprete semántico, expresiones regulares, estado comercial, respuestas fijas y un modelo generador. Cada componente puede funcionar aisladamente y, aun así, producir un recorrido incoherente.

### Hallazgos principales

1. **La explicación previa al precio se omite por diseño del renderizador.** La ruta automática obtiene la propuesta y utiliza una plantilla que comienza con «cuesta…». Aunque el repositorio devuelve una descripción, esa plantilla no la utiliza.
2. **La repetición denunciada está confirmada.** Dos preguntas concretas recibieron la misma respuesta: «Claro 😊. ¿Qué te gustaría aclarar?». Ambas quedaron registradas como `ask_doubt`; esa rama termina el turno antes de recuperar conocimiento o generar una explicación.
3. **La alternativa económica apareció primero por iniciativa del bot.** El mensaje de error `first_consultation_required` invita a pedir menor precio. Después el usuario sí escribió «menor precio» y recién entonces recibió la tarifa de S/ 80. No sería correcto afirmar que esa segunda cotización se hizo sin una petición explícita.
4. **Existe otra ruta que incumple tu regla:** el seguimiento por silencio puede ofrecer una tarifa inferior sin objeción económica. No fue la causa del incidente observado, pero es un riesgo real del código.
5. **El intérprete valida estructura y procedencia textual, pero no garantiza que la interpretación sea correcta.** Que una evidencia aparezca en un mensaje no significa que ese mensaje autorice la acción elegida.
6. **Las pruebas no constituyen actualmente una garantía suficiente:** en la selección ejecutada, 71 pruebas pasan y 17 fallan. Además, no encontré pruebas específicas del nuevo intérprete ni del recorrido multitur­no que falló.

**Recomendación:** conservar D1, Durable Objects, catálogo, herramientas económicas y recuperación de conocimiento. Corregir primero el contrato entre interpretación, política y respuesta. No recomiendo comenzar por una migración de framework, una memoria vectorial del paciente ni un cambio indiscriminado de modelo.

## 2. Evidencia, método y límites

### Qué revisé

- Código de entrada, agente, interpretación, comercio, registro, herramientas, conocimiento, notificaciones, memoria, observabilidad y evaluaciones.
- La conversación actualmente disponible en D1: **24 mensajes, 12 del usuario y 12 del asistente**, desde el saludo hasta la confirmación de datos de contacto.
- Metadata final de esa conversación, instrucciones personalizadas, contexto del negocio y las tres variantes de Consulta o sesión regular del catálogo remoto.
- Pruebas locales seleccionadas y configuración de CI.
- Referencias oficiales de [estado de Agents](https://developers.cloudflare.com/agents/runtime/lifecycle/state/index.md), [trazas de Workers](https://developers.cloudflare.com/workers/observability/traces/index.md) y [getUpdates de Telegram](https://core.telegram.org/bots/api#getupdates).

Las consultas remotas fueron exclusivamente `SELECT`; D1 reportó cero filas escritas. No envié mensajes, no ejecuté evaluaciones contra canales reales, no cambié configuración ni desplegué.

El análisis toma como base el árbol de trabajo actual. Ya existían modificaciones en [src/agent.ts](./src/agent.ts) y [src/admin/routes.ts](./src/admin/routes.ts), además de [LIMPIEZA-CONVERSACIONES-PRUEBAS.md](./LIMPIEZA-CONVERSACIONES-PRUEBAS.md). No las modifiqué. No verifiqué una equivalencia binaria entre este checkout y la versión desplegada: el historial y sus diagnósticos sí coinciden con las rutas aquí descritas.

### Límites de lo que puede concluirse

- «Toda la conversación» significa todo el historial actual conservado en la aplicación, no conversaciones previamente eliminadas ni mensajes que solo existan en el teléfono.
- La metadata conserva la última interpretación, no un snapshot completo por turno. Por ello puede identificarse la rama ejecutada, pero no reconstruir con certeza todos los estados intermedios que la provocaron.
- No reproduzco cuentas de pago, teléfono, apellido ni identificadores del canal. Los fragmentos mínimos sirven para explicar los errores.
- Las referencias de línea corresponden a este checkout; pueden desplazarse después de cambios.
- Las pruebas propuestas reducen el riesgo; ninguna batería finita garantiza todas las respuestas posibles de un LLM.

## 3. Reconstrucción de la conversación actual

Se enumeran los 12 intercambios, con datos personales y financieros de destino omitidos.

| Turno | Entrada del usuario | Respuesta o acción del bot | Diagnóstico |
|---|---|---|---|
| 1 | «hola» | Bienvenida; pide nombre y consulta. | Ruta fija `welcomeGreeting`; razonable. |
| 2 | Nombre y motivo de consulta | «¿La atención sería para ti?» | `recipient_missing`; pregunta necesaria, pero sin una breve acogida contextual. |
| 3 | «si» | Pregunta si recibió atención antes. | `visit_missing`; conserva el destinatario. |
| 4 | «es la primera» | Consulta presencial S/ 90, adelanto S/ 50, saldo S/ 40; pregunta si hay dudas. | `ready_for_quote` → catálogo → cotización. Falta explicar por qué se ofrece y para qué sirve. |
| 5 | «a porque esa sesion?» | «Claro 😊. ¿Qué te gustaría aclarar?» | `ask_doubt`; no responde una pregunta ya explícita. |
| 6 | «que me van a preguntar» | Repite exactamente la pregunta anterior. | Otro `ask_doubt`; bucle confirmado. |
| 7 | «que me van a preguntar en la sesion» | Explica brevemente y pregunta si quiere conocer el precio y cómo iniciar. | Recupera 5 resultados de KB. Resuelve la duda, pero vuelve a ofrecer información económica ya presentada. |
| 8 | «si» | «Revisemos primero la consulta regular… opción de menor precio… mayor especialización…». | Intenta `acceptQuote`; recibe `first_consultation_required`. Introduce alternativas no solicitadas y una respuesta desconectada de la pregunta anterior. |
| 9 | «menor precio» | Ofrece consulta de S/ 80, adelanto S/ 8, saldo S/ 72. | `lower_price_requested`; aquí sí hay petición económica explícita. |
| 10 | «esta bien ese» | Entrega instrucciones de pago y pide apellido. | `acceptQuote` exitoso, pago pendiente. Reutiliza el nombre declarado; no lo vuelve a pedir completo. |
| 11 | Apellido | Confirma si puede contactar por el mismo WhatsApp. | Registro estructurado; reutilización adecuada de información. |
| 12 | «si» | Confirma datos completos y solicita comprobante cuando se realice el adelanto. | Registro terminado. No afirma que el pago esté verificado ni que exista cita confirmada. |

### 3.1 Causa del precio sin explicación: confirmada

En [src/agent.ts](./src/agent.ts), líneas 400 y 458, la primera atención puede terminar en una cotización automática y retornar sin llegar al generador de respuestas. En [src/commerce/replies.ts](./src/commerce/replies.ts), línea 49, la plantilla de `quoteService` comienza con nombre, modalidad y precio, ignorando la descripción devuelta por [src/commerce/repo.ts](./src/commerce/repo.ts), línea 99.

**Cambiar únicamente el prompt no arregla esta ruta.** La instrucción personalizada de explicar el servicio existe, pero la plantilla determinista no la ejecuta.

Además, las descripciones remotas están centradas en categorías internas y características de profesionales. [src/commerce/public-offers.ts](./src/commerce/public-offers.ts), línea 15, limpia esos textos, pero no aporta por sí mismo una descripción de finalidad aprobada. Hace falta contenido público orientado al usuario, no solo eliminar palabras internas.

### 3.2 Causa de las preguntas repetidas: rama confirmada, clasificación defectuosa

El prompt del intérprete define `ask_doubt` para un «sí, tengo dudas» **sin explicar cuál**: [src/commerce/understanding.ts](./src/commerce/understanding.ts), línea 91. Sin embargo, la validación de acciones, línea 178, comprueba confianza autodeclarada, evidencia literal, ambigüedad y algunos IDs; no exige que realmente falte una pregunta concreta.

En [src/agent.ts](./src/agent.ts), línea 368, `ask_doubt` produce la pregunta fija y retorna. No verifica que el cliente ya haya indicado la duda ni que el bot acaba de preguntar lo mismo.

Los diagnósticos del historial confirman esa rama en los dos fallos. No es un caso demostrado de falta de documentos, de pérdida de historia por exceder 20 mensajes ni de respuesta vacía del proveedor. En esos turnos el flujo salió antes de la búsqueda automática de conocimiento.

### 3.3 Alternativa económica: distinguir tres problemas

**A. Incidente observado:** la respuesta de bloqueo en [src/commerce/advice.ts](./src/commerce/advice.ts), línea 187, menciona menor precio sin exigir una objeción. Esa es la primera introducción de la alternativa en este historial.

**B. Cotización posterior:** «menor precio» sí satisface una petición explícita. El importe S/ 80 y el adelanto S/ 8 coinciden con el catálogo consultado; no son un descuento inventado. No corresponde eliminar el soporte para esta solicitud legítima.

**C. Riesgo adicional no ocurrido aquí:** [src/commerce/followup.ts](./src/commerce/followup.ts) selecciona una opción inferior para seguimiento tras silencio, con opt-in y otras condiciones, pero sin exigir `priceConcern=explicit`. Esto contradice tu instrucción actual. Además, identifica una propuesta buscando el literal «Precio total:», que ya no usa la plantilla actual: una dependencia frágil que puede impedir que se active. No debe “arreglarse” ese literal reactivando involuntariamente la oferta no deseada.

La instrucción remota personalizada también dice no enviar promociones ni programar seguimientos promocionales. Esa prohibición en texto no controla directamente el cron. Debe convertirse en política de aplicación, no dejarse solo al modelo.

### 3.4 El «sí» que acabó bloqueado

El usuario respondió a una pregunta sobre recibir información; el sistema intentó aceptar la cotización. [src/commerce/repo.ts](./src/commerce/repo.ts), línea 106, vuelve a ejecutar `quoteAdvice` antes de aceptar. El error observado concuerda con la comprobación de categoría permitida en [src/commerce/advice.ts](./src/commerce/advice.ts), línea 187.

**No hay evidencia histórica suficiente para afirmar qué bandera cambió en ese turno.** Atribuirlo específicamente a `juniorRequested` o `specializationRequested` sería una hipótesis. Sí está demostrado que se intentó una aceptación, se bloqueó y se respondió invitando a cambiar de tarifa. Se necesita registrar estado antes/después y motivo de decisión para resolver este tipo de incidente sin adivinar.

## 4. Arquitectura actual

```mermaid
flowchart TD
  A[Webhook del canal] --> B[SupportAgent por canal y usuario]
  B --> C[Buffer y scheduler del Durable Object]
  C --> D[Mensajes en D1 e historial reciente]
  D --> E[Guards de seguridad y administración]
  E --> F[Interpretación estructurada con LLM]
  F --> G[Estado comercial y decisiones por ramas]
  G --> H[Respuestas fijas: bienvenida, preguntas, catálogo, cotización, pago]
  G --> I[Generación LLM con historial, estado, memoria y conocimiento]
  I --> J[Herramientas con validaciones económicas]
  J --> K[Renderizadores y sustituciones de respuesta]
  H --> L[Persistencia de respuesta y envío]
  K --> L
  M[Cron: análisis, memoria, seguimiento y purga] --> D
```

Componentes principales:

- [src/index.ts](./src/index.ts): webhooks, enrutamiento y cron.
- [src/agent.ts](./src/agent.ts): orquestador de múltiples responsabilidades.
- [src/commerce/understanding.ts](./src/commerce/understanding.ts): extracción semántica y acciones propuestas.
- [src/commerce/advice.ts](./src/commerce/advice.ts): observación, recomendaciones y reglas comerciales.
- [src/commerce/repo.ts](./src/commerce/repo.ts): catálogo, cotización, aceptación y estado económico.
- [src/settings-loader.ts](./src/settings-loader.ts): composición de instrucciones y configuración. La política SENSES está siempre activa en la línea 109; el flujo genérico de captación no representa el recorrido principal actual.
- [wrangler.toml](./wrangler.toml): D1, Vectorize, Workers AI, Durable Object, logs y trazas. La dependencia instalada de Agents es 0.1.6; no asumir disponibles APIs nuevas del SDK sin comprobar versión.

### Principal problema de diseño

La precedencia conversacional está codificada en numerosos `if` con retornos tempranos. Una clasificación equivocada puede impedir que actúen componentes correctos posteriores. Las instrucciones del negocio, reglas en código, renderizadores y cron no comparten una única política ejecutable.

## 5. Matriz de madurez

“Implementada” significa que existe una capacidad funcional identificable, no que carezca de limitaciones. “Parcial” indica que hay piezas reales, pero faltan garantías importantes para el caso de uso.

| Capacidad | Estado | Madurez práctica |
|---|---|---|
| Conversation State Management | Parcialmente implementada | Persistencia sólida como base; transiciones y coherencia fragmentadas. |
| Structured Memory | Parcialmente implementada | Hechos estructurados durante la conversación; memoria duradera limitada y sin ciclo de vida completo. |
| Context Management | Parcialmente implementada | Ventanas de historial y varios contextos; sin presupuesto unificado ni resumen conversacional versionado. |
| Semantic Intent Detection | Parcialmente implementada | Clasificador estructurado real; confianza y validación semántica insuficientes. |
| Contextual Interpretation | Parcialmente implementada | Interpreta respuestas cortas y evidencia; fallos observados en dudas y aceptación. |
| Slot Filling | Parcialmente implementada | Registro administrativo funcional; esquemas y estados pendientes dispersos. |
| Loop Detection and Prevention | Parcialmente implementada | Hay límites técnicos; detector de bucles conversacionales del bot ausente. |
| Conversation Recovery | Parcialmente implementada | Recuperación de proveedor y herramientas; reparación del diálogo y entrega incompletas. |
| Human Handoff | Implementada | Ticket, aviso, panel y retorno disponibles; falta gestión integral de responsabilidad y SLA. |
| Knowledge Retrieval | Implementada | RAG operativo y catálogo separado; faltan medición de relevancia y trazabilidad documental completa. |
| Conversation Observability | Parcialmente implementada | Logs, diagnósticos, tokens y análisis; no reconstruye cada decisión de extremo a extremo. |
| Conversational AI Evals | Parcialmente implementada | Fixtures, juez y tests; no existe una barrera fiable del recorrido multitur­no de SENSES. |

## 6. Diagnóstico por capacidad

### 6.1 Conversation State Management

**Estado: parcialmente implementada.**

**Cómo funciona.** El Durable Object guarda conversación, canal, buffer y variables operativas. D1 guarda historial, pausa, ticket abierto y metadata. El dominio comercial conserva propuestas, pagos, comprobantes y coordinación en tablas separadas. `commercialAdvice`, `conversationUnderstanding` y `commercialRegistration` viven en JSON.

**Evidencia:** [src/agent.ts](./src/agent.ts), líneas 47, 265 y 326; [src/db/conversations.ts](./src/db/conversations.ts); [src/commerce/advice.ts](./src/commerce/advice.ts), líneas 42 y 55; [src/db/schema.sql](./src/db/schema.sql).

**Limitaciones.** No existe un estado conversacional canónico con transiciones validadas y revisión monotónica. Hay múltiples escrituras del estado comercial y referencias derivadas del texto. Las pausas por conversación descartan la entrada antes de persistirla: [src/agent.ts](./src/agent.ts), método `ingest`. El buffer se vacía antes de persistir/procesar el turno; un fallo intermedio puede dejar trabajo sin recuperación automática. La identidad estable por canal tampoco distingue por sí sola varios episodios o pacientes de un teléfono compartido.

**Mejora.** Incorporar un `ConversationState` versionado, con episodio, paciente actual, fase, pregunta pendiente tipada, oferta presentada y responsable de atención. Mantener pagos y citas en sus tablas autoritativas. Aplicar transiciones mediante un reducer y control de revisión; registrar eventos mínimos para reconstrucción, sin necesidad de implantar event sourcing completo.

**Pruebas.** Reinicio del DO, dos entradas rápidas, fallo entre recepción y persistencia, corrección de paciente, saludo sin reinicio, pausa con mensajes nuevos, cambio de oferta y expiración. Verificar que el mismo evento no produzca dos transiciones ni dos acciones.

**¿Vale la pena?** Sí, prioridad alta: es el soporte de casi todas las demás mejoras. No hace falta reemplazar D1 ni Durable Objects.

### 6.2 Structured Memory

**Estado: parcialmente implementada.**

**Cómo funciona.** El intérprete conserva hechos con campo, valor, mensaje de origen, evidencia y confianza. El registro separa paciente y contacto. Por otra parte, el analizador genera hechos administrativos persistidos como frases en `customer_facts`; el agente inyecta hasta ocho y aplica una lista restrictiva que excluye información clínica.

**Evidencia:** [src/commerce/understanding.ts](./src/commerce/understanding.ts), líneas 23 y 124; [src/db/facts.ts](./src/db/facts.ts), líneas 16 y 28; [src/commerce/privacy.ts](./src/commerce/privacy.ts); [src/insights/analyzer.ts](./src/insights/analyzer.ts), línea 232.

**Limitaciones.** La memoria duradera de frases no tiene clave semántica, fuente de mensaje, reemplazo de contradicciones o vencimiento. Dos preferencias incompatibles pueden coexistir. La purga de mensajes a 90 días no elimina automáticamente metadata, hechos, leads ni tickets, por lo que pueden sobrevivir evidencias referenciadas a mensajes inexistentes. Al cambiar entre dos personas con el mismo parentesco, `patientSubject` no basta para diferenciarlas.

**Mejora.** Memoria administrativa tipada: `key/value`, sujeto, episodio, origen, fecha, validez y estado de confirmación. Reemplazo explícito de preferencias corregidas y política de retención coherente. Separar memoria duradera de hechos transitorios; no incorporar diagnósticos ni motivos clínicos a una memoria comercial general.

**Pruebas.** Cambio de nombre/preferencia, nuevo paciente, teléfono compartido, fuente eliminada, corrección posterior a 40 mensajes y rechazo de persistencia clínica. Verificar que el historial del asistente no se convierta en hecho del usuario.

**¿Vale la pena?** Sí para memoria administrativa. **No recomiendo por ahora memoria vectorial de conversaciones o perfiles psicológicos**: no resuelve este incidente y añade complejidad y exposición innecesaria.

### 6.3 Context Management

**Estado: parcialmente implementada.**

**Cómo funciona.** El generador recibe 20 mensajes. El intérprete consulta 40, recortando cada contenido a 2.500 caracteres. El contexto de catálogo usa hasta 30 mensajes de las últimas 24 horas. Registro y recuperación de nombres consultan otras ventanas. Se agregan instrucciones, estado, hechos, catálogo y RAG como bloques del sistema.

**Evidencia:** [src/agent.ts](./src/agent.ts), líneas 294 y 603; [src/commerce/understanding.ts](./src/commerce/understanding.ts), líneas 99 y 121; [src/commerce/catalog-context.ts](./src/commerce/catalog-context.ts), línea 32; [src/llm/knowledge-context.ts](./src/llm/knowledge-context.ts), línea 8.

**Limitaciones.** Las ventanas no comparten un presupuesto de tokens ni una representación única de lo importante. El resumen comercial del lead no equivale a un resumen de diálogo. El generador puede volver a proponer pasos ya resueltos; ocurrió al ofrecer informar el precio después de haberlo cotizado. `MessagesRepo.lastN` ordena solo por fecha, mientras otras consultas añaden UUID: ninguno proporciona una secuencia causal explícita para empates.

**Mejora.** Un ensamblador de contexto con prioridad: política vigente → estado confirmado → último turno y pregunta pendiente → hechos del servicio → evidencia recuperada → resumen → historia reciente. Presupuesto por tokens, resumen estructurado incremental y `sequence` por conversación. Conservar preguntas resueltas, no solo hechos personales.

**Pruebas.** Diálogos de más de 20/40 mensajes, preguntas anafóricas, cambio de tema, empates de timestamp, correcciones y documentos extensos. Confirmar que reducir historia no cambia una aceptación ni revive una pregunta resuelta.

**¿Vale la pena?** Sí. No obstante, ampliar el número de mensajes no arregla las dos repeticiones actuales: ocurrieron dentro de la ventana.

### 6.4 Semantic Intent Detection

**Estado: parcialmente implementada.**

**Cómo funciona.** `generateObject` devuelve seis intenciones, un campo respondido, hechos y una acción tipada. Tiene schema Zod, tiempo máximo de 15 segundos, evidencia literal y validación de IDs. Si falla, se usan heurísticas. Seguridad y administración también tienen detección regex previa.

**Evidencia:** [src/commerce/understanding.ts](./src/commerce/understanding.ts), líneas 11, 119, 126 y 178; [src/commerce/advice.ts](./src/commerce/advice.ts), línea 96; [src/commerce/guard.ts](./src/commerce/guard.ts).

**Limitaciones.** `high/uncertain` es confianza declarada por el propio modelo, no una probabilidad calibrada. El esquema mezcla comprender con proponer acciones y no representa bien mensajes con varias intenciones. La evidencia literal evita cierta invención, pero no valida la implicación semántica. Las salidas de error se degradan a reglas con comportamiento distinto. La llamada interpretativa usa directamente el modelo rápido, sin la recuperación del generador principal.

**Mejora.** Separar clasificación de intención, extracción de hechos y decisión de negocio. Incorporar `hasConcreteQuestion`, tema de la duda, cambio de intención y objeto de aceptación. La política debe rechazar acciones incompatibles aunque el clasificador marque confianza alta. Añadir abstención y una aclaración específica cuando haya ambigüedad real.

**Pruebas.** «¿Por qué esa sesión?», «qué me van a preguntar», «sí, pero…», «no me parece caro», «lo pensaré», «quiero algo más económico», negaciones, errores ortográficos, mensajes mixtos y fallo del clasificador. Medir matriz de confusión y falsos positivos de aceptación/objeción.

**¿Vale la pena?** Sí; ya existe y debe endurecerse. No recomiendo reemplazarla exclusivamente por expresiones regulares.

### 6.5 Contextual Interpretation

**Estado: parcialmente implementada.**

**Cómo funciona.** Combina historia, hechos anteriores, estado, ofertas y propuesta reciente. Interpreta sí/no respecto de la pregunta previa, reconoce paciente/contacto y aplica correcciones. Hay excepciones deterministas para preguntas concretas sobre destinatario y dudas.

**Evidencia:** [src/commerce/understanding.ts](./src/commerce/understanding.ts), líneas 54, 83 y 136; [src/commerce/acceptance.ts](./src/commerce/acceptance.ts); [src/commerce/repo.ts](./src/commerce/repo.ts), línea 115.

**Limitaciones.** `pendingQuestion` es texto generado, no un contrato emitido por el sistema con opciones válidas. Las excepciones dependen de la redacción anterior. Un «sí» a recibir información puede interpretarse como pago. La validación económica sigue dependiendo parcialmente de analizar números y nombre en la respuesta redactada. El historial confirma fallos contextuales, no ausencia total de interpretación.

**Mejora.** Persistir cada pregunta con `questionId`, propósito, entidades y respuestas admitidas. Separar `request_information`, `accept_offer` y `request_payment_details`. Registrar la presentación de una propuesta como evento estructurado, con importes, versión y estado de entrega, no inferirla desde el texto.

**Pruebas.** Mismo «sí» después de destinatario, dudas, información, pago y teléfono; «no» a dudas no equivale a rechazo; duda intermedia conserva propuesta; aceptación de oferta reemplazada se bloquea; pregunta concreta nunca deriva en «¿qué quieres aclarar?».

**¿Vale la pena?** Sí, **prioridad inmediata**. Es una causa directa del incidente.

### 6.6 Slot Filling

**Estado: parcialmente implementada.**

**Cómo funciona.** Se extraen destinatario, primera visita, edad cuando aplica y datos administrativos. Después de aceptar una propuesta, el registro pide solo el siguiente dato pendiente, reutiliza nombre, separa contacto/paciente y permite posponer datos. Existe además un recolector genérico, pero su rama principal está desactivada al ser SENSES comercial permanente.

**Evidencia:** [src/commerce/registration.ts](./src/commerce/registration.ts), líneas 66, 83, 138 y 186; [src/contacts/collection.ts](./src/contacts/collection.ts); [src/settings-loader.ts](./src/settings-loader.ts), línea 109.

**Limitaciones.** `Advice`, interpretación, registro y recolector genérico modelan datos relacionados de manera distinta. `done` provoca retorno temprano en registro, por lo que la corrección posterior requiere un recorrido explícito. El cambio entre dos pacientes del mismo parentesco no tiene identidad suficiente. Algunas heurísticas confunden declaraciones o negaciones y no tienen historial de intentos por slot.

**Mejora.** Un registro de slots por propósito y sujeto, con valor, evidencia, confirmación y versión. El planificador pregunta únicamente por requisitos de la acción actual; permitir correcciones incluso tras completar registro. Diferenciar datos para orientar, contratar y coordinar: no convertir la primera atención en un formulario largo.

**Pruebas.** Varios datos en un mensaje, nombre sin apellido, apellido corregido, otro contacto, negativa a dar datos, pregunta durante registro, retorno tras interrupción, cambio de paciente y corrección posterior a `done`.

**¿Vale la pena?** Sí, consolidando lo existente. No hace falta recopilar datos clínicos adicionales para mejorar la venta.

### 6.7 Loop Detection and Prevention

**Estado: parcial en controles técnicos; detector de bucles conversacionales del bot ausente.**

**Cómo funciona actualmente.** Hay límite de seis pasos de herramientas, timeout, recuperación acotada, control de mensajes repetidos del usuario y tope diario de turnos. Algunos estados previenen repetir bienvenida o derivación.

**Evidencia:** [src/agent.ts](./src/agent.ts), llamada a `runLlmTurn` con `steps.length >= 6`; [src/llm/runTurn.ts](./src/llm/runTurn.ts); [src/spam.ts](./src/spam.ts), línea 28.

**Limitaciones.** Nada compara sistemáticamente la intención de la siguiente pregunta del bot con la anterior y el progreso obtenido. El antispam cuenta repeticiones del usuario, no errores del bot: podría penalizar a alguien que repite porque no recibió respuesta. Los campos `lastSearchKbScore` y `toolCallsInLast2Turns` no equivalen a detección de bucles; el primero no se actualiza en el agente y el segundo recibe el conteo del último turno, no una agregación de dos.

**Mejora.** Guardar `lastAction`, `pendingSlot`, huella semántica o tipo de pregunta, número de intentos y revisión de estado. Antes de enviar, detectar «misma pregunta + usuario aportó respuesta o duda concreta + ningún progreso». Reparar respondiendo la duda o aclarando específicamente; derivar solo ante fallos persistentes o petición del cliente. Una repetición solicitada por el usuario debe seguir permitida.

**Pruebas.** Reproducir los turnos 5–7; respuestas parafraseadas repetitivas, herramienta idéntica sin progreso, «ya te dije», repetición legítima solicitada y usuario que reformula sin ser sancionado.

**¿Vale la pena?** Sí, prioridad inmediata. Un detector por acciones/slots basta al inicio; no hace falta otro LLM para cada respuesta.

### 6.8 Conversation Recovery

**Estado: parcialmente implementada.**

**Cómo funciona.** Se recupera de streaming vacío mediante generación sin SSE, restringiendo reintentos después de herramientas. No repite escrituras inciertas; puede cambiar de proveedor antes de iniciar herramientas. Tiene respuestas deterministas de catálogo, captura temprana del comprobante y recuperación de algunos datos desde historia.

**Evidencia:** [src/llm/runTurn.ts](./src/llm/runTurn.ts), líneas 106 y 152; [src/agent.ts](./src/agent.ts), líneas 336 y bloque de fallback; [src/commerce/advice.ts](./src/commerce/advice.ts), línea 28.

**Limitaciones.** Recuperación técnica no equivale a reparar el diálogo: no hay una estrategia general para reconocer «ya respondí» y retomar. Muchas ramas guardan la respuesta antes de enviarla; el historial puede contener texto no entregado. No se observa una bandeja transaccional común de salida ni deduplicación persistente por ID original del proveedor en la ruta revisada. Los tiempos del intérprete y generador son independientes, además del buffer y retrieval.

**Mejora.** Estados de turno `received/processing/ready/sent/failed/unknown`, ID de evento entrante, outbox de respuestas y reconciliación de entrega. Presupuesto temporal por turno completo. Reparación contextual: reconocer el fallo brevemente, contestar la duda y conservar la propuesta vigente. Verificar la pausa/propiedad de la conversación antes de enviar, no solo al comenzar.

**Pruebas.** Caída del modelo, timeout tras escritura, D1 falla tras vaciar buffer, envío fallido, reenvío del webhook, reinicio del DO y asesor que interviene durante generación. No duplicar propuestas, pagos ni mensajes; no afirmar envío sin confirmación.

**¿Vale la pena?** Sí. Preservar los controles existentes contra reintentos de escrituras, que son valiosos.

### 6.9 Human Handoff

**Estado: implementada, con madurez operativa incompleta.**

**Cómo funciona.** Crea/reutiliza ticket abierto, notifica, conserva resultados de envío y permite atención desde el panel. Seguridad y algunas gestiones se desvían antes del LLM; los continuadores tienen una ruta específica. Hay pausa manual, intervención del dueño y retorno al bot con contexto.

**Evidencia:** [src/tools/handoffHuman.ts](./src/tools/handoffHuman.ts), línea 27; [src/db/tickets.ts](./src/db/tickets.ts), línea 31; [src/notifications/dispatch.ts](./src/notifications/dispatch.ts), línea 31; [src/commerce/returning.ts](./src/commerce/returning.ts); [src/admin/routes.ts](./src/admin/routes.ts), líneas 653, 702 y 712.

**Limitaciones.** Crear ticket no equivale a que alguien lo haya leído o asumido. El handoff de soporte usa correo y no aplica automáticamente la misma pausa que el aviso comercial. No hay un contrato integral de asignación, aceptación, tiempo de espera y devolución. La regex administrativa también captura «prefiero presencial», que puede ser una preferencia normal y no una excepción.

**Mejora.** Estados `requested/notified/claimed/resolved/returned`, responsable, prioridad y SLA; distinguir derivación obligatoria de ayuda opcional. Una política explícita debe definir cuándo el bot sigue contestando información y cuándo debe callar. Entregar resumen administrativo y enlace con acceso controlado, sin copiar información clínica innecesaria a avisos.

**Pruebas.** Ticket único bajo concurrencia, aviso fallido, proveedor acepta sin lectura, asesor toma conversación durante generación, retorno con resumen, solicitud explícita de persona y continuador sin nueva cotización.

**¿Vale la pena?** Ya existe y debe conservarse. No usarlo como sustituto de responder preguntas ordinarias sobre servicios.

### 6.10 Knowledge Retrieval

**Estado: implementada.**

**Cómo funciona.** Embeddings `bge-m3`, Vectorize top-5 y contenido almacenado como metadata. El agente consulta automáticamente conocimiento al llegar a la rama generativa. Las continuaciones cortas pueden incorporar mensajes anteriores del usuario. Precios y adelantos provienen de D1 mediante herramientas económicas, no de RAG.

**Evidencia:** [src/tools/searchKb.ts](./src/tools/searchKb.ts), línea 11; [src/llm/knowledge-context.ts](./src/llm/knowledge-context.ts), línea 21; [src/kb/reindex.ts](./src/kb/reindex.ts); [src/tools/catalogQuery.ts](./src/tools/catalogQuery.ts).

**Limitaciones.** Tener resultados no garantiza relevancia: no hay umbral calibrado, reranking ni evaluación visible de cobertura. El resultado expone título, contenido y score, pero no un identificador/versionado documental completo. Las ramas tempranas no pasan por esta búsqueda; eso explica por qué RAG no reparó las dos dudas. La búsqueda de catálogo puede caer en otra categoría disponible cuando falta la inicial: debe revisarse para no presentar una opción económica por fallback accidental.

**Mejora.** Separar descripción pública aprobada, finalidad y datos económicos. Conservar `docId/chunkId/version`, medir relevancia y añadir búsqueda híbrida solo si los ensayos la justifican. Garantizar que las dudas concretas lleguen al resolver informativo. Bloquear fallback comercial a una categoría no autorizada por la política.

**Pruebas.** Preguntas sobre finalidad, primera sesión y modalidad; fuente contradictoria, documento obsoleto, falta de catálogo, embeddings fallidos y datos económicos discordantes en KB. Medir recall@k sobre un conjunto etiquetado y fidelidad de la respuesta a la evidencia.

**¿Vale la pena?** Sí, ya aporta valor. **No es la causa principal del bucle observado** y no necesita reemplazarse antes de arreglar el enrutamiento.

### 6.11 Conversation Observability

**Estado: parcialmente implementada.**

**Cómo funciona.** Guarda mensajes, herramientas, modelo y consumo; emite diagnósticos de interpretación, catálogo y errores. Hay panel, análisis posterior de conversaciones, notificaciones con estados y logs/trazas de Workers habilitados; el muestreo de trazas está configurado en 0,1.

**Evidencia:** [src/db/messages.ts](./src/db/messages.ts), línea 42; [src/agent.ts](./src/agent.ts), bloques `turnDiagnostics` y persistencia final; [src/commerce/understanding.ts](./src/commerce/understanding.ts), línea 195; [src/insights/analyzer.ts](./src/insights/analyzer.ts); [wrangler.toml](./wrangler.toml).

**Limitaciones.** Muchas respuestas fijas no registran modelo/tokens, aunque antes se haya invocado el intérprete. El consumo de este se escribe en logs, no en la misma contabilidad de mensajes; también hay análisis y embeddings por contabilizar. No hay un `turnId` único con estado antes/después, política aplicada, fuentes y entrega. El `health_score` de [src/api.ts](./src/api.ts) mide ausencia de escalamiento: una derivación correcta puede bajar esa métrica, por lo que no debe llamarse calidad conversacional.

**Mejora.** Traza por turno y eventos estructurados: interpretación, hechos aceptados/rechazados, acción propuesta, decisión de política, motivo, fuentes, latencias, coste de todas las llamadas y entrega. Versionar prompt/política/modelo/catálogo. Métricas de preguntas repetidas, dudas contestadas, descuentos no solicitados, aceptación incorrecta, recuperación y tiempo de toma humana.

**Pruebas.** Reconstruir los turnos 5 y 8 solo desde trazas; verificar correlación, cobertura de rutas fijas, suma del coste de intérprete/generador y ausencia de secretos/datos innecesarios. Separar entrega confirmada de texto generado.

**¿Vale la pena?** Sí, prioridad alta: sin evidencia por turno se corrigen síntomas y se pierden las causas.

### 6.12 Conversational AI Evals

**Estado: parcialmente implementada.**

**Cómo funciona.** Existen 20 escenarios genéricos con rúbrica, herramienta esperada y un runner con juez LLM, además de tests de componentes. CI ejecuta typecheck y tests locales.

**Evidencia:** [scripts/eval-scenarios.ts](./scripts/eval-scenarios.ts); [test/fixtures/eval-scenarios.json](./test/fixtures/eval-scenarios.json); [scripts/eval-bot-live.ts](./scripts/eval-bot-live.ts), líneas 160, 191 y 258; [.github/workflows/ci.yml](./.github/workflows/ci.yml).

**Limitaciones importantes.**

- Los escenarios son principalmente de un mensaje; no reproducen el recorrido de SENSES.
- El runner reutiliza un chat fijo: los escenarios pueden contaminarse entre sí.
- Pretende recuperar mensajes salientes mediante `getUpdates`. Esa API entrega actualizaciones entrantes, no un historial de las respuestas enviadas por `sendMessage`; además, polling y webhook son mecanismos excluyentes. El runner no ofrece una captura fiable de la respuesta real.
- `expectedToolCall` se proporciona al juez, pero el runner no recoge una traza correlacionada de ejecución que permita comprobarlo de forma determinista.
- [test/agent.test.ts](./test/agent.test.ts) verifica identidad del DO, no el recorrido completo. El helper de Miniflare usa un agente vacío: [test/helpers/miniflareSetup.ts](./test/helpers/miniflareSetup.ts), línea 9. Hay otros tests con mocks del agente; esto no significa que no exista ninguna prueba de lógica, sino que no hay equivalencia con una conversación real integral.
- La búsqueda en los tests no encontró referencias específicas a `understandConversation`, `firstAttentionStep` o `ask_doubt`.
- La suite seleccionada actualmente falla; no puede tratarse como barrera de regresión verde.

**Mejora.** Harness multitur­no que ejecute la orquestación real con D1 aislado y adaptador de salida capturable. Dos niveles: interpretación controlada para contratos deterministas y LLM real en entorno de pruebas para precisión semántica. Comprobar estados, acciones, importes, entrega y preguntas, no solo redacción. Usar juez para claridad/empatía y revisión humana de muestras; no dejar consentimiento o precios exclusivamente a un juez.

**Pruebas.** Replay anonimizado de los 12 turnos, paráfrasis, negaciones, interrupciones, cambios de paciente, contexto largo, timeout y handoff. Repetir casos estocásticos con modelos/configuración versionados. Cero cobros/aceptaciones indebidas y cero alternativas económicas proactivas en los casos negativos obligatorios.

**¿Vale la pena?** Sí, prioridad inmediata junto con los cambios. No lanzar pruebas a WhatsApp real ni a datos productivos para validar cada ajuste.

## 7. Experiencia de usuario propuesta

### Objetivo

Que el usuario entienda **qué se ofrece, por qué puede servirle y cuánto cuesta**, sin sentir que conversa con un formulario o que se le intenta cobrar antes de resolver sus dudas.

### Flujo recomendado

1. Acoger la solicitud con una frase breve, sin diagnosticar ni pedir detalles clínicos innecesarios.
2. Confirmar únicamente destinatario y primera atención si no están ya claros y si la regla comercial lo requiere.
3. Presentar una recomendación orientativa: nombre público, modalidad y finalidad aprobada.
4. Mostrar precio, adelanto y saldo consultados; no pedir permiso para informar el precio.
5. Responder cualquier duda concreta antes de sugerir una nueva acción.
6. Mantener la propuesta vigente mientras se aclaran preguntas; no volver a venderla desde cero.
7. Proporcionar instrucciones de pago solo ante aceptación contextual válida.
8. Completar los datos necesarios sin repetir los ya confirmados.
9. Distinguir comprobante recibido, dinero verificado y cita confirmada.

### Ejemplo para el turno 4

> Perfecto. Como sería tu primera atención, una opción para comenzar es la **Consulta o sesión regular, presencial**. En ella podrás conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre los siguientes pasos.
>
> Tiene un valor de **S/ 90**. El adelanto es de **S/ 50** y el saldo de **S/ 40**. ¿Tienes alguna duda sobre la sesión?

Es una propuesta de redacción, no un texto ya implantado. La finalidad debe respaldarse con contenido aprobado del servicio. Los importes corresponden a la lectura actual del catálogo y deben seguir resolviéndose dinámicamente, no copiarse al prompt. No afirmar que esta es la atención clínicamente indicada ni obligar a una consulta regular cuando la persona pide otra prestación habilitada.

### Ejemplo de reparación de los turnos 5–6

> Te la menciono como una opción para una primera atención. Sirve para conversar con un psicólogo sobre lo que te preocupa y orientarte sobre cómo continuar.

Y ante la pregunta siguiente, explicar directamente qué puede abordar la sesión con la información autorizada. **No responder otra vez «¿qué te gustaría aclarar?»**, no repetir automáticamente el precio y no introducir opciones económicas.

### Regla estricta de alternativa económica

| Señal | Comportamiento |
|---|---|
| «Me parece caro», «no me alcanza», «¿hay algo más económico?» | Consultar una alternativa autorizada y adecuada al paciente; explicar sus condiciones reales. |
| «Lo pensaré», «gracias», silencio | Respetar la decisión; no inferir presupuesto ni ofrecer espontáneamente menor precio. |
| «¿Por qué esa sesión?» o «¿qué me preguntarán?» | Explicar finalidad/contenido; no cambiar tarifa. |
| Error interno, categoría incompatible, propuesta inválida | Recuperar la propuesta o explicar el problema de forma neutral; no convertirlo en una invitación a rebajar. |
| «No me parece caro» | No activar objeción económica. |
| El usuario solicita explícitamente todas las opciones/precios | Informar lo solicitado sin convertirlo en una recomendación económica basada en una supuesta limitación personal. |

## 8. Arquitectura objetivo incremental

```text
Entrada persistida e idempotente
  → Normalización y contexto del episodio
  → Intérprete: intención + hechos + duda concreta + evidencia
  → Reducer: estado confirmado y revisión
  → Policy engine: acción permitida y motivo
  → Ejecutor de herramientas idempotentes
  → Response planner: contenido obligatorio, respuesta a la duda y pregunta permitida
  → Renderizador: datos económicos deterministas + explicación aprobada
  → Validador: no repetición, no oferta económica indebida, no afirmaciones sin fuente
  → Outbox, envío y resultado de entrega
```

### Contratos propuestos

- **TurnInterpretation:** intención principal/secundaria, hechos candidatos, pregunta concreta, referencia a respuesta pendiente y evidencia. No concede permisos.
- **ConversationState:** episodio, paciente/contacto, slots, pregunta pendiente, oferta vigente, dudas resueltas, responsable, revisión y señales de recuperación.
- **PolicyDecision:** acción, precondiciones satisfechas, bloqueos y código de motivo; ninguna oferta económica puede saltarse esta capa.
- **ResponsePlan:** explicación necesaria, datos autoritativos, respuesta a la pregunta, cierre opcional y datos que no deben repetirse.
- **TurnTrace:** IDs, versiones, decisiones, cambios, fuentes, tiempos, consumo y resultado de entrega, con minimización de contenido sensible.

No duplicar en el estado conversacional la verdad financiera. Una oferta presentada es una referencia a una versión del catálogo; pago y cita se consultan en los registros de dominio.

## 9. Plan de implementación priorizado

Estimaciones orientativas para una persona familiarizada con el proyecto, incluyendo pruebas; no son compromisos de calendario. Hay dependencias y tareas que pueden solaparse.

| Prioridad | Trabajo | Componentes actuales | Resultado verificable | Esfuerzo orientativo |
|---|---|---|---|---|
| P0.1 | Incorporar el replay del incidente y reparar la base de pruebas | [test/commerce/](./test/commerce/), [test/agent.media.test.ts](./test/agent.media.test.ts), [scripts/eval-bot-live.ts](./scripts/eval-bot-live.ts) | Contratos vigentes claros; casos que fallan antes del arreglo y pasan después. | 1–2 días |
| P0.2 | Bloquear `ask_doubt` ante pregunta concreta y añadir prevención de repetición | [src/commerce/understanding.ts](./src/commerce/understanding.ts), [src/agent.ts](./src/agent.ts) | Los turnos 5–7 se responden sin pedir repetir la duda. | 1–2 días |
| P0.3 | Explicación breve antes del precio y control de cierres | [src/commerce/replies.ts](./src/commerce/replies.ts), [src/commerce/repo.ts](./src/commerce/repo.ts), [src/commerce/public-offers.ts](./src/commerce/public-offers.ts) | Servicio y finalidad antes del importe; no reofrecer precio ya presentado. | 0,5–1,5 días |
| P0.4 | Una única regla para alternativas económicas | [src/commerce/advice.ts](./src/commerce/advice.ts), [src/commerce/followup.ts](./src/commerce/followup.ts), [src/tools/catalogQuery.ts](./src/tools/catalogQuery.ts) | Ninguna alternativa proactiva por silencio, indecisión, error o fallback de categoría. | 1–2 días |
| P0.5 | Separar interés informativo y aceptación; auditar cambios de estado | [src/commerce/acceptance.ts](./src/commerce/acceptance.ts), [src/commerce/understanding.ts](./src/commerce/understanding.ts), [src/commerce/repo.ts](./src/commerce/repo.ts) | Un «sí» a información no inicia pago; el bloqueo del turno 8 tiene traza explicable. | 1–2 días |
| P1.1 | Estado canónico y pregunta pendiente tipada | [src/agent.ts](./src/agent.ts), [src/commerce/advice.ts](./src/commerce/advice.ts), [src/commerce/registration.ts](./src/commerce/registration.ts) | Transiciones versionadas, correcciones y cambio de paciente coherentes. | 3–5 días |
| P1.2 | Evals multitur­no aisladas y puerta de calidad en CI | [scripts/eval-bot-live.ts](./scripts/eval-bot-live.ts), [test/fixtures/](./test/fixtures/), [.github/workflows/ci.yml](./.github/workflows/ci.yml) | Captura real de salida, aislamiento por escenario, métricas y regresiones obligatorias. | 2–4 días |
| P1.3 | Trazas de extremo a extremo y coste completo | [src/db/messages.ts](./src/db/messages.ts), [src/agent.ts](./src/agent.ts), [src/insights/analyzer.ts](./src/insights/analyzer.ts) | Cada respuesta explica intención, política, estado, fuentes y entrega. | 2–3 días |
| P1.4 | Recepción idempotente, outbox y recuperación de turno | [src/index.ts](./src/index.ts), [src/agent.ts](./src/agent.ts), [src/replies/](./src/replies/) | Sin pérdida/duplicación bajo fallos y reenvíos; entrega distinguible de generación. | 3–5 días |
| P2.1 | Presupuesto de contexto, memoria administrativa y retención | [src/llm/knowledge-context.ts](./src/llm/knowledge-context.ts), [src/db/facts.ts](./src/db/facts.ts), [src/crons/purgeOldMessages.ts](./src/crons/purgeOldMessages.ts) | Contexto largo coherente y memoria corregible con origen/validez. | 2–4 días |
| P2.2 | Calidad de retrieval y contenido público de catálogo | [src/tools/searchKb.ts](./src/tools/searchKb.ts), [src/kb/](./src/kb/), [src/commerce/public-offers.ts](./src/commerce/public-offers.ts) | Fuentes versionadas y respuestas respaldadas; medir antes de añadir reranker. | 2–4 días |
| P2.3 | Responsable humano, SLA y retorno al bot | [src/db/tickets.ts](./src/db/tickets.ts), [src/notifications/](./src/notifications/), [src/admin/routes.ts](./src/admin/routes.ts) | Derivación tomada/resuelta, no solo ticket creado. | 2–3 días |

### Dependencias y orden de entrega

1. Congelar un conjunto mínimo de regresión y las reglas actuales de negocio.
2. Implementar P0 en cambios pequeños; no esperar una reescritura completa para resolver el incidente.
3. Introducir estado/política canónicos y migración compatible con metadata existente.
4. Integrar trazas, harness real y pruebas de fallo; después robustecer entrega.
5. Optimizar contexto y retrieval con métricas, no por intuición.

### Criterios mínimos de aceptación

- Cero repeticiones injustificadas en el replay y sus variantes; aclaraciones solo ante ambigüedad real.
- Explicación del servicio antes del precio en primera recomendación, salvo petición directa de precio que admita respuesta breve y contextual.
- Cero ofertas económicas proactivas en casos sin evidencia o petición explícita pertinente.
- Cero aceptación de pago por un «sí» a información, identidad o dudas.
- Correcciones de paciente y datos conservan separación de sujetos.
- Precios y adelantos siempre del catálogo vigente; pago y cita nunca inferidos del texto.
- Todos los casos deterministas críticos pasan en CI. Evaluación semántica repetida con resultados desglosados; no aprobar solo por un promedio global.
- Despliegue posterior por etapas, con observación de métricas y reversión de código compatible con datos. Este diagnóstico no ejecuta ese despliegue.

## 10. Verificación realizada y deuda de pruebas

Comando ejecutado, únicamente sobre pruebas locales:

```powershell
pnpm exec vitest run test/commerce test/llm/runTurn.test.ts test/llm/knowledge-context.test.ts test/tools/searchKb.test.ts test/tools/handoffHuman.test.ts test/scripts/eval-bot-live.test.ts test/eval/eval-scenarios.test.ts
```

Resultado: **11 archivos; 9 pasan y 2 fallan. 88 pruebas; 71 pasan y 17 fallan.**

También se ejecutó `pnpm typecheck`: **aprobado**, sin errores de TypeScript. Esto verifica tipos, no corrección del comportamiento conversacional.

| Archivo | Fallos | Lectura del resultado |
|---|---:|---|
| [test/commerce/commerce.test.ts](./test/commerce/commerce.test.ts) | 12 de 20 | Fixtures usan una oferta Junior sin preparar autorización comercial; la nueva política bloquea antes del comportamiento que pretendían probar. También hay expectativas de categorías visibles, activación del modo comercial y comprobantes desalineadas. |
| [test/commerce/replies.test.ts](./test/commerce/replies.test.ts) | 5 de 7 | Espera categorías internas y frases antiguas; también detecta ausencia de avisos de pago/cita en determinadas plantillas. |
| Otros nueve archivos seleccionados | 0 | Cubren piezas útiles, pero no demuestran que el diálogo completo ni el clasificador real sean correctos. |

No interpretar los 17 fallos como 17 defectos independientes de producción. Algunos son expectativas obsoletas, otros fixtures que ya no alcanzan la rama objetivo, y otros exigen decidir qué información debe mantenerse visible al cliente. **Tampoco basta cambiar los asserts para que todo pase**: primero fijar el contrato comercial actual y preservar invariantes económicas y de consentimiento.

El runner vivo no se ejecutó porque envía tráfico real y no ofrece una captura confiable de salida. No se creó ninguna conversación de prueba en producción.

## 11. Conclusión

Tu observación es correcta: hacía falta explicar el servicio antes del precio y contestar las dudas sin pedir que se repitieran. El historial permite comprobarlo, y el código explica por qué ocurre.

El problema central no es que “el bot no tenga memoria” ni que “necesite un prompt más largo”. **Tiene memoria, interpretación y reglas, pero no un contrato único y comprobable entre esas piezas.** La solución prioritaria es convertir la intención interpretada en una acción validada, diseñar la respuesta según la necesidad actual y comprobar el recorrido completo con pruebas multitur­no.

Este documento es el único entregable nuevo del diagnóstico. No se han aplicado las mejoras propuestas ni modificado la implementación.
