# Fase 6 — Revisión de las conversaciones del 13 de diciembre (21:14–21:19 UTC)

**Estado:** análisis en modo lectura. No se modificó código, configuración ni datos.
Este documento propone correcciones para revisión del usuario antes de implementarlas.

## 1. Alcance y evidencia

- Worker `wa-sensespsicologos`, versión `29efc34b-dcc8-4719-a0fb-03c89d79f80e` al 100 %,
  desplegada el 13/12/2026 a las 21:12:49 UTC. Las dos conversaciones son posteriores.
- Consultas de solo lectura a D1: `conversations`, `messages`, `turn_traces`,
  `commercial_quotes`, `commercial_payments`, `payment_receipts` y `leads`.
- Totales: 2 conversaciones, 26 mensajes, 13 trazas, 2 cotizaciones, 1 pago,
  0 comprobantes y 5 leads.
- Conversación **A**: retorno de un hijo, 7 turnos. Conversación **B**: primera
  atención, 6 turnos.
- Se omiten nombres, teléfonos, cuentas y datos de pago. Los importes se citan
  solo como referencia de negocio.

## 2. Resumen ejecutivo

| # | Hallazgo | Conversación | Gravedad |
|---|---|---|---|
| 1 | Un «sí» a una pregunta de aceptación generada por el modelo no se vincula a la propuesta. En su lugar se registran leads y se responde con un aviso de derivación. | A, turnos 4–5 | **Crítica** |
| 2 | La ruta `captureLead` crea 5 leads en una conversación, 3 en el mismo turno, con nombre y contacto vacíos. | A | **Crítica** |
| 3 | El mensaje al cliente expone un fallo interno: «No pude confirmar el envío de un aviso al equipo». | A, turnos 5–6 | **Crítica** |
| 4 | El mensaje de fallback borra la pregunta pendiente de aceptación, impidiendo reparar el turno siguiente. | A, turno 6 | **Alta** |
| 5 | «Continuar por aquí + cómo se hace el pago» no se resuelve de forma determinista: se vuelve a cotizar y se pide aceptación en vez de explicar el procedimiento. | A, turno 4 | **Alta** |
| 6 | La cotización de retorno muestra el precio antes de explicar para qué sirve el servicio. | A, turno 3 | **Alta** |
| 7 | La mención a una sesión previa de evaluación no se aclara; se ofrece la consulta regular. Las erratas `session` y `evaluacoion` evitan el filtro de servicio específico. | A, turno 3 | **Alta** |
| 8 | El saludo agrupado con errata («hola / buenas tades») no recibe la bienvenida fija. | A, turno 1 | **Media** |
| 9 | El flujo de dudas encadena dos confirmaciones parecidas: «¿te explico cómo continuar?» y luego «¿quieres que te envíe los datos?». | B, turnos 5–6 | **Media** |
| 10 | La traza atribuye la respuesta a `searchKb` aunque el texto final provino de `captureLead`/`commercialReply`. No registra los leads creados ni el motivo de denegación del pago. | A, turnos 5–6 | **Media** |
| 11 | Las evaluaciones usan Gemini y un prompt sintético; producción usa `gpt-4.1-mini` y, en las conversaciones analizadas, un prompt de ~26.000 caracteres (hoy ~1.700 tras la actualización del 13/12). | Transversal | **Alta para validar** |
| 12 | `senses_safety_message` contiene un número de marcador. Decisión del responsable: es intencional mientras el piloto siga siendo de prueba. | Producción | **Aceptada; requisito antes de abrir al público** |

## 3. Conversación A — Retorno de un hijo (7 turnos)

Transcripción anonimizada. Se conservan las erratas para reproducir el caso.

| Turno | Cliente | Bot |
|---|---|---|
| A1 | «hola / buenas tades» | «Buenas tardes. ¿En qué puedo ayudarte hoy con nuestros servicios psicológicos?» |
| A2 | «mi hijo es problematico en el colegio quiero ver como me pueden ayudar» | «Entiendo tu preocupación 💙. Podemos orientarte para acompañar a tu hijo con lo que está pasando en el colegio. ¿Tu hijo ya ha recibido atención en SENSES o sería su primera consulta? 😊» |
| A3 | «ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion» | «Gracias por volver a confiar en nosotros 💙. Podemos ayudarte a retomar la atención de tu hijo. La Consulta o sesión regular (presencial) cuesta S/ 90.00 💙. Puedes dar un adelanto de S/ 50.00 y quedaría un saldo de S/ 40.00. El adelanto no confirma la cita: el equipo coordina el día y la hora. Si prefieres, también puedo solicitar una llamada con un psicólogo especializado del Call Center. ¿Prefieres continuar por aquí con la sesión o pedir la llamada?» |
| A4 | «continuar por aqui como se hace el pago?» | «Te presento la cotización oficial: Consulta o sesión regular presencial para tu hijo, con un total de S/ 90.00, adelanto S/ 50.00 y saldo S/ 40.00. ¿Aceptas este servicio y costo para enviarte los datos oficiales de pago?» |
| A5 | «si» | «Tu interés quedó registrado para revisión en el panel. No pude confirmar el envío de un aviso al equipo. Puedes seguir consultando mientras el equipo revisa tu solicitud.» |
| A6 | «me dijiste que me enviarias los datos oficiales de pago» | El mismo mensaje de A5. |
| A7 | «quiero pagar» | Instrucciones oficiales de Yape/Plin/transferencia, pago pendiente de verificación y solicitud del nombre y apellido del paciente. |

### 3.1 Qué salió bien

- A2 y A3 reconocen el motivo escolar y que la atención es para el hijo.
- A7 crea **un único pago pendiente** por S/ 50.00 y entrega las instrucciones
  oficiales. El pago no se presenta como verificado ni como cita confirmada.
- La cotización usa el catálogo vigente y no revela la categoría interna.

### 3.2 Análisis por turno

**A1 · Bienvenida.** La primera respuesta no usa la bienvenida fija porque
`welcomeForGreeting` no tolera la errata «tades». El saludo agrupado sí llegó como
dos mensajes (`ingest.count=2`), pero el texto combinado no coincide con la
expresión regular. La conversación B, con «Hola», sí recibió la bienvenida.
Es una inconsistencia de experiencia, no un fallo comercial.

**A2 · Reconocimiento del hijo.** Correcto. El intérprete acepta
`patientSubject` y la secuencia pregunta por la atención previa. La respuesta
menciona el colegio sin diagnosticar.

**A3 · Cotización de retorno sin explicación y sin aclarar el servicio previo.**

- La ruta `returning_consultation` llama a `commercialToolReply` con
  `firstAttention=false`, por lo que usa la variante concisa: nombre, modalidad e
  importes, sin la explicación «es un espacio para conversar…». El precio aparece
  antes de que la persona entienda para qué sirve el servicio.
- El mensaje dice «solo tomo 1 session de evaluacoion». El filtro de
  `firstAttentionStep` intenta excluir servicios específicos, pero su expresión
  regular espera `sesion` y `evaluacion` sin erratas. Al no coincidir, la ruta
  continúa con la consulta regular sin preguntar si quiere retomar la evaluación.
- No se inventa un precio de evaluación; el problema es que se ofrece un servicio
  distinto sin aclararlo.

**A4 · «Continuar por aquí + cómo pago» no se resuelve.**

- `continuityTurn` solo reconoce «por aquí» como frase completa. Al añadir «como
  se hace el pago?», la expresión regular no coincide y el turno pasa al modelo.
- `planConversationTurn` clasifica el mensaje como pregunta concreta y devuelve
  `inform / information_first`. Esa regla reescribe la interpretación a
  `intent=information` y `action=none`, aunque el intérprete había detectado
  `payment_request`.
- Sin una instrucción determinista, el modelo vuelve a presentar la cotización y
  pregunta «¿Aceptas este servicio y costo…?». No explica los medios de pago ni
  responde el «cómo».
- La pregunta de aceptación se genera en texto libre. `pendingQuestionKind` la
  clasifica como `acceptance`, pero no se marca `paymentConfirmation` porque esa
  marca solo se asignó a la ruta determinista `confirm_advance`.

**A5 · El «sí» no acepta y deriva a un lead.**

- `paymentPermission` encuentra `pending.kind=acceptance`, pero
  `paymentConfirmation=false`. El intérprete devuelve `action=none` para un «sí»
  breve. La rama de aceptación directa solo admite «estoy de acuerdo» o «acepto».
  Resultado: `allowed=false`, motivo `unconfirmed_payment_intent`.
- Como `paymentRequested=false`, el agente elimina `acceptQuote` de las
  herramientas del turno. El modelo no puede aceptar aunque quiera.
- `captureLead` sigue habilitado en el flujo comercial SENSES. El modelo lo llama
  y crea leads. El envoltorio convierte el resultado en
  `commercialReply({accepted:false})`, que es exactamente el texto que vio la
  persona.
- En este turno se crearon **3 leads** con nombre y contacto vacíos.

**A6 · La queja no repara el estado.**

- El fallback de A5 no termina en pregunta, por lo que `setPending` deja
  `pending=undefined`. La aceptación pendiente se pierde.
- La expresión de recuperación de `conversation-policy.ts` no contempla «me
  dijiste que me enviarías los datos oficiales de pago».
- El modelo vuelve a llamar a `captureLead` y repite el mismo mensaje. Se crea un
  cuarto lead.

**A7 · Aceptación tardía.** «Quiero pagar» sí coincide con aceptación explícita
(`isExplicitAcceptance`). Se crea el pago único y se entrega la información
oficial. El resultado comercial es correcto, pero llega dos minutos y dos
interacciones después de la aceptación real.

### 3.3 Efectos persistidos en A

- 1 cotización `accepted`, aceptada con el mensaje de A7.
- 1 pago `pending` por S/ 50.00.
- 5 leads: 3 en A5, 1 en A6 y 1 lead de cotización al aceptar. Los cuatro
  primeros tienen `name` y `contact` vacíos y estado `new`.
- 0 comprobantes.
- El pendiente final es el nombre del paciente.

## 4. Conversación B — Primera atención (6 turnos)

| Turno | Cliente | Bot |
|---|---|---|
| B1 | «Hola» | Bienvenida fija. |
| B2 | «[nombre] quiero una cita para control de ira» | «¿La atención sería para ti? 😊» |
| B3 | «Si» | «¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊» |
| B4 | «Primera» | «Perfecto. Como sería tu primera atención, una opción para comenzar es la Consulta o sesión regular, presencial. Es un espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre los siguientes pasos. Tiene un valor de S/ 90.00. El adelanto es de S/ 50.00 y el saldo de S/ 40.00. El adelanto no confirma la cita: el equipo coordina el día y la hora. ¿Tienes alguna duda sobre la sesión? 😊» |
| B5 | «No» | «Perfecto 😊. ¿Quieres que te explique cómo continuar con la reserva y hacer el adelanto?» |
| B6 | «Si» | «Para la Consulta o sesión regular, puedes pagar por Yape o Plin o Transferencia y enviar el comprobante por aquí para su revisión. ¿Quieres que te envíe los datos para pagar el adelanto de S/ 50.00?» |

### 4.1 Qué salió bien

- B1 recibe la bienvenida fija.
- B4 explica el servicio antes del precio y usa el catálogo vigente.
- B5 distingue «no tengo dudas» de una aceptación.
- B6 no crea un pago: explica los medios y pide una confirmación vinculada a la
  propuesta. Es correcto según las reglas actuales.

### 4.2 Puntos de mejora

- B2 no reconoce el motivo «control de ira» ni el nombre; pregunta por el
  destinatario con una frase genérica. No es un fallo, pero se pierde cercanía.
- B5 y B6 encadenan dos preguntas equivalentes. La persona que dijo «No» a dudas
  y luego «Si» a explicar recibe otra pregunta antes de ver los datos. Se puede
  reducir a una sola pregunta con la explicación y el importe, sin cambiar las
  reglas de consentimiento.
- B6 se interpretó como `intent=ambiguous`; la política lo rescató con
  `payment_instructions`. Funciona, pero deja una fragilidad: si cambia el
  modelo, el «sí» puede volver a bloquearse. Conviene una regla determinista
  para el «sí» posterior a una oferta de explicación.
- B no tiene pago ni lead. Termina con la cotización `presented`, que es correcto
  mientras no haya una confirmación.

## 5. Causas raíz

1. **La aceptación depende de que el modelo formule la pregunta correcta.**
   La marca `paymentConfirmation` solo se asigna cuando la pregunta sale de
   `conversationPolicy.confirm_advance`. Si el modelo la escribe en texto libre,
   el «sí» no queda autorizado y el flujo deriva a `captureLead`.
2. **`captureLead` está habilitado en el flujo comercial SENSES.** Es una
   herramienta del flujo genérico de recopilación de contactos. El modelo la usó
   como salida cuando no pudo aceptar. Además, no es idempotente: creó varios
   leads en el mismo turno.
3. **El texto de fallback borra el pendiente.** `setPending` interpreta que una
   respuesta sin «?» no deja pregunta. Al reemplazar la aceptación pendiente por
   el aviso de lead, el turno siguiente ya no puede reparar el consentimiento.
4. **La regla `information_first` pisa una intención de pago.** Una pregunta
   concreta mezclada con una elección de canal se trata como informativa y se
   pierde el contexto de procedimiento.
5. **El retorno no reutiliza la explicación pública del servicio** y no aclara
   servicios previos cuando hay erratas.
6. **La traza describe la primera herramienta, no la que produjo el texto.** El
   registro `reply.tool=searchKb` oculta `captureLead` y `commercialReply`, y no
   guarda los leads ni el motivo de denegación.
7. **La evaluación no reproduce el entorno de producción.** Gemini y un prompt
   sintético no predicen el comportamiento de `gpt-4.1-mini` con el prompt real.

## 6. Correcciones propuestas

No se implementó ninguna. Se ordenan por riesgo y se indican archivos y pruebas
previstas.

**Relación con las correcciones locales de G.** G ya cubre la pregunta de
procedimiento directa, la confirmación generada por la política y la recuperación
de «ya me dijiste eso». No cubre estos dos casos: (a) una pregunta de aceptación
redactada por el modelo, que no recibe `paymentConfirmation`, y (b) la combinación
«continuar por aquí + cómo se hace el pago», que no coincide con la frase exacta
de `continuityTurn`. Por eso A5 seguiría fallando aunque se despliegue G tal como
está. H1 y H3 son complementarios, no duplicados.

### H1 · P0 · Hacer determinista la aceptación y el «sí»

**Problema:** A4–A6.

**Cambio propuesto:**

- Ninguna pregunta de aceptación de pago debe generarse en texto libre. Usar una
  plantilla determinista que incluya servicio, importe, adelanto y una sola
  pregunta.
- Si el modelo produce una pregunta de aceptación, registrarla como
  `pending.kind='acceptance'` con `paymentConfirmation=true`, `quoteId`,
  `patientId` y `messageId`, o reemplazarla por la plantilla.
- En `paymentPermission`, aceptar un «sí» breve cuando la última pregunta sea de
  aceptación explícita (`aceptas/confirmas` + `servicio/costo/precio/propuesta/
  adelanto`), la propuesta esté vigente y coincidan paciente y cotización.
- Si la autorización no es concluyente, responder con una confirmación
  determinista del importe, sin permitir `captureLead`.
- No borrar el pendiente de aceptación cuando la salida sea un fallback o un
  aviso de lead. Conservarlo hasta que se acepte, se rechace o se cambie de
  propuesta.

**Archivos previstos:** `src/commerce/conversation-policy.ts`,
`src/commerce/conversation-state.ts`, `src/commerce/acceptance.ts`,
`src/agent.ts`.

**Pruebas:**

- Replay de A4–A7 con el texto literal y la pregunta de aceptación generada por
  el modelo.
- «Sí» a información, dudas, destinatario y teléfono: cero pagos.
- «Sí» a aceptación explícita: exactamente un pago y instrucciones oficiales.
- Fallback intermedio: el pendiente se conserva y el siguiente «sí» se resuelve.
- Cero llamadas a `captureLead` en el flujo SENSES.

### H2 · P0 · Aislar `captureLead` y el aviso de notificación

**Problema:** A5–A6 y los 5 leads.

**Cambio propuesto:**

- Excluir `captureLead` de `enabledToolNames` cuando `sensesCommercial` sea
  verdadero, tanto del registro como del prompt.
- Si por compatibilidad debe seguir disponible, rechazarla cuando exista una
  propuesta vigente o un pendiente de aceptación, y nunca usarla para producir
  texto al cliente.
- Crear el lead comercial una sola vez desde la cotización aceptada
  (`external_id='quote:<id>'` o deduplicación equivalente).
- No mostrar al cliente el resultado de la notificación interna. Si el lead se
  guardó, decir solo «registré tus datos»; si no, «no pude registrar».
- Añadir un centinela de leads duplicados por conversación y por cotización.

**Archivos previstos:** `src/settings-loader.ts`, `src/tools/captureLead.ts`,
`src/agent.ts`, `src/notifications/commercial.ts`, `src/db/leads.ts`,
`src/observability/metrics.ts`.

**Pruebas:**

- A5 y A6 no llaman a `captureLead` y no muestran el aviso de notificación.
- Como máximo un lead por cotización aceptada.
- El intento de `captureLead` con propuesta activa devuelve un error controlado.
- Métrica de leads duplicados en cero.

### H3 · P1 · Resolver «elección de canal + cómo pago» en un paso

**Problema:** A4.

**Cambio propuesto:**

- Extender `continuityTurn` y `planConversationTurn` para reconocer una elección
  de canal seguida de una pregunta de procedimiento.
- Devolver una respuesta determinista: confirmar que se sigue por el chat,
  explicar los medios configurados y hacer una sola pregunta de autorización con
  el importe vigente. Marcar `paymentConfirmation`.
- No volver a cotizar ni crear otra cotización. Reutilizar la propuesta y el
  snapshot.
- Ampliar `paymentQuestion` para admitir prefijos como «continuar por aquí» y
  erratas.

**Archivos previstos:** `src/commerce/returning.ts`,
`src/commerce/conversation-policy.ts`, `src/commerce/conversation-response.ts`,
`src/agent.ts`.

**Pruebas:**

- La frase literal de A4 no crea cotización nueva, explica el procedimiento y
  deja una sola pregunta con S/ 50.00.
- El «sí» siguiente crea exactamente un pago.
- Variantes: «seguimos por el chat, cómo pago», «por aquí, pásame los datos»,
  «continuar por whatsapp, cómo se hace el pago».

### H4 · P1 · Explicar el servicio en la cotización de retorno

**Problema:** A3.

**Cambio propuesto:**

- En `returning_consultation`, incluir una explicación breve y aprobada del
  servicio antes de los importes, contextualizada al paciente.
- Mantener el orden: conexión con la solicitud → servicio y finalidad →
  modalidad → precio, adelanto y saldo → cierre contextual opcional.
- No revelar categorías internas ni prometer resultados clínicos.

**Archivos previstos:** `src/commerce/replies.ts`, `src/agent.ts`.

**Pruebas:**

- La primera cifra aparece después de la finalidad del servicio.
- No aparecen Junior/Senior/Máster ni duración inventada.
- El importe sigue viniendo del catálogo.

### H5 · P1 · No imponer la consulta regular si menciona un servicio previo

**Problema:** A3, erratas `session` y `evaluacoion`.

**Cambio propuesto:**

- Normalizar erratas frecuentes (`session`→`sesión`, `evaluacoion`→
  `evaluación`, `sicologo`→`psicólogo`, etc.) antes de decidir el servicio.
- Si el paciente de retorno menciona un servicio específico previo, preguntar de
  forma determinista si quiere retomar ese servicio o continuar con la consulta
  regular. No cotizar automáticamente la regular.
- Si elige la consulta regular, continuar con el flujo actual. Si elige el
  servicio específico, usar el catálogo y sus condiciones.

**Archivos previstos:** `src/commerce/advice.ts`, `src/commerce/understanding.ts`.

**Pruebas:**

- A3 con las erratas originales no genera la cotización regular.
- Pregunta si quiere retomar la evaluación o la consulta regular.
- Si elige regular, se cotiza una sola vez.
- Si elige evaluación, se consulta el catálogo correcto sin inventar precio.

### H6 · P2 · Tolerancia de saludos

**Problema:** A1.

**Cambio propuesto:**

- `welcomeForGreeting` debe aceptar erratas frecuentes de «tardes» («tades»,
  «tarades», «tardez»), saludos agrupados y variantes con «senses».
- Seguir rechazando un saludo que incluya una solicitud.
- No reiniciar la conversación si ya hay respuesta previa.

**Archivos previstos:** `src/commerce/welcome.ts`.

**Pruebas:**

- «hola / buenas tades» recibe la bienvenida en el primer turno.
- «buenas tardes, quiero una cita» no recibe la bienvenida fija.
- Las variantes actuales siguen pasando.

### H7 · P2 · Reducir la doble confirmación del flujo de dudas

**Problema:** B5–B6.

**Cambio propuesto (sujeto a aprobación del usuario):**

- Tras «No» a la pregunta de dudas, ofrecer directamente la explicación y la
  confirmación en un solo mensaje: medios de pago + «¿Quieres que te envíe los
  datos para el adelanto de S/ 50.00?».
- Mantener la regla: el «sí» solo crea el pago si coinciden propuesta, paciente,
  importe y pregunta pendiente.
- Alternativa conservadora: mantener dos pasos, pero cambiar la primera pregunta
  para que sea explícita sobre recibir los datos, no sobre «explicar cómo
  continuar».

**Archivos previstos:** `src/commerce/conversation-policy.ts`,
`src/commerce/conversation-response.ts`, `src/commerce/advice.ts`.

**Pruebas:**

- B5–B6 con una sola pregunta.
- «No» y «lo pensaré» no crean pago.
- El «sí» posterior crea un único pago y no repite la oferta.

### H8 · P2 · Trazabilidad de la respuesta real

**Problema:** A5–A6.

**Cambio propuesto:**

- Registrar en la traza las herramientas realmente ejecutadas (nombres), el
  origen de la respuesta (`model`, `commercialReply`, `captureLead`,
  `acceptance`, `policy`, etc.), los `leadId` creados y el resultado de la
  notificación.
- Guardar `pendingKind` antes y después, `paymentPermission.reason`,
  `quoteGuard.reason` y `acceptance.status`.
- No atribuir la respuesta a `searchKb` cuando el texto final provino de otra
  ruta.
- Mantener la redacción de datos personales y secretos.

**Archivos previstos:** `src/observability/turn-trace.ts`, `src/agent.ts`.

**Pruebas:**

- La traza de A5 muestra `captureLead`/`commercialReply`, los `leadId` y el
  motivo `unconfirmed_payment_intent`.
- La traza de A7 muestra `acceptance` y el pago creado.
- No aparecen teléfonos, correos, nombres ni datos bancarios.

### H9 · Antes de abrir al público · Corregir el número de emergencia

**Decisión del 13/12:** no se corrige ahora. El piloto no atiende pacientes
reales y el número de marcador es intencional. Queda como requisito de apertura,
no como bloqueo de la Fase 6.

**Problema:** configuración de producción.

**Cambio propuesto:**

- `senses_safety_message` contiene un número de marcador (+51 123 456 789) que no
  corresponde a un canal real de SENSES. Reemplazarlo por el número institucional
  verificable y revisar el texto con el responsable.
- Confirmar `notice_email_to` y `notice_email_from`: hoy apuntan al entorno de
  pruebas. Si el equipo de SENSES debe recibir los avisos, usar su dirección.
- Confirmar si se activará Telegram u otro canal de respaldo.

**No se debe hacer desde el repositorio:** los valores se configuran en el panel
o con `wrangler secret put`, nunca en el chat ni en un commit.

### H10 · P1 de validación · Evaluar con el prompt y el modelo de producción

**Problema:** transversal.

**Cambio propuesto:**

- Añadir al manifiesto de evaluación una instantánea de la configuración real:
  `business_context`, `custom_instructions`, tono, herramientas habilitadas,
  catálogo, horarios y medios de pago (redactados).
- Ejecutar la compuerta final con el modelo y la configuración efectivos del
  piloto: `openai/gpt-4.1-mini` vía OpenRouter, con el prompt real.
- Mantener Gemini para iteración rápida y para el juez, pero no usarlo como
  única validación de producción.
- Añadir las dos conversaciones de este informe como escenarios críticos
  anonimizados antes de corregir.
- Comparar por escenario y por turno; separar fallos del modelo, de la política,
  de las herramientas y del evaluador.

**¿Es viable usar el prompt real en el eval?** Sí, sin tocar producción. El
harness ejecuta el `SupportAgent.processBuffer()` real sobre una D1 aislada y el
prompt se arma desde `settings`. Basta sembrar las claves reales en el escenario
(parámetro `settings` o flag `EVAL_REAL_SETTINGS=1`). `scripts/backup-business-content.cjs`
ya exporta lo necesario a `docs/conocimiento-senses/textos-para-panel/`, pero el
archivo actual es del 7/12 y contiene el contexto largo anterior (11.553 y 14.605
caracteres). El 13/12 a las 22:12–22:21 UTC se reemplazó por uno breve: hoy D1
tiene 627 y 1.033 caracteres. Hay que reexportar para evaluar el prompt vigente.
También hacen falta el catálogo real (`commercial_offers`) y los horarios
(`business_hours_v1`): sin ellos no se puede reproducir A3 porque el eval solo
tiene tres ofertas «Consulta o sesión regular» y no existe «Evaluación». El prompt
real contiene datos de pago y teléfonos; hay que redactarlos en los informes.

**Aplica sin redespliegue.** El prompt se arma en cada turno desde D1
(`resolveAgentConfig` → `SettingsRepo.all()`), así que el cambio del panel ya está
activo desde el siguiente mensaje. Con OpenRouter no hay caché de prompt.

**Cuánto influye.** En las decisiones libres, algo; en A5–A6, nada. El prompt
vigente pesa ~1.700 caracteres (~450 tokens) frente a ~1.000 del eval: la brecha
se redujo mucho con la actualización del 13/12. En las conversaciones A/B todavía
pesaba ~26.000 caracteres. El prompt decide qué herramienta se elige y cómo se
redacta la aceptación. Pero A5–A6 son deterministas: `paymentConfirmation` no se
registra y `captureLead` está habilitado; fallan con cualquier prompt. La prueba
es que el 13/12 a las 15:03 ya se corrió una batería de 15 escenarios con
`gpt-4.1-mini` (USD 0,73): detectó un fallo crítico distinto (repetición del
apellido en el replay de registro) pero no el patrón de A5–A6, porque esos
escenarios no existían. El modelo era el correcto y faltaba cobertura.

**Costo.** El prompt real añade ~450 tokens de entrada por turno (~USD 0,0002 por
llamada), así que una corrida de 15 escenarios sigue en ~USD 0,73–0,76. El libro
semanal suma USD 2,0127; el tope se subió a USD 3,00, así que quedan ~USD 0,99
para una corrida dirigida. Para la batería completa hay que esperar al 19–20/12 o
subir `EVAL_MAX_WEEK_USD`.

## 7. ¿Es un problema usar `eval:gemini` si producción usa otro modelo?

**Sí, para la validación final; no para iterar.** Es una diferencia material:

- `pnpm eval:gemini` usa `gemini-3.1-flash-lite` para el agente y
  `gemini-3.5-flash-lite` para el juez.
- Producción usa `openai/gpt-4.1-mini` para interpretar y generar.
- La evaluación siembra un `business_context` de una línea y unas
  `custom_instructions` de una línea. En las conversaciones A/B producción tenía
  ~26.000 caracteres; el 13/12 a las 22:12–22:21 UTC se reemplazó por ~1.700,
  mucho más cerca del eval.
- El catálogo y los horarios de la evaluación son sintéticos; los de producción
  son los vigentes.

La última batería completa con Gemini aprobó 13/13 escenarios, 81/81
comprobaciones y 13/13 veredictos. Dos horas después, producción mostró el fallo
de A5–A6. No es que el eval esté mal: es que mide otro modelo y otro prompt. La
diferencia de elección de herramientas es justamente el tipo de fallo que cambia
entre modelos. `gpt-4.1-mini` eligió `captureLead`; Gemini no lo hizo en el
escenario equivalente.

**Recomendación:**

1. Usa Gemini para acelerar la iteración y agotar los créditos gratuitos.
2. Antes de cerrar la Fase 6, corre la batería crítica ampliada con
   `gpt-4.1-mini` y el prompt real. No hace falta correr todo con OpenRouter:
   prioriza los 9–11 escenarios críticos y los dos replays nuevos.
3. Si el presupuesto semanal de OpenRouter no alcanza, espera el reinicio o usa
   una corrida independiente; no sustituyas la validación de producción por
   Gemini.
4. Registra qué modelo interpretó, generó y juzgó cada corrida. El informe ya
   guarda el manifiesto; falta que el prompt sea el real.

## 8. ¿Conviene adelantar las fases 7 u 8?

**No para resolver estos fallos.** El diagnóstico es de Fase 6:

- Fase 7 (entrega fiable y bandeja de salida) ayuda a saber qué se envió de
  verdad y a deduplicar reintentos. No corrige que el texto sea el equivocado ni
  que el «sí» no se vincule a la propuesta.
- Fase 8 (contexto largo y memoria) no aplica a conversaciones de 6–7 turnos.
- El único elemento de Fase 7 que ayudaría aquí es la trazabilidad de entrega,
  pero la traza ya puede mejorarse dentro de Fase 6 con H8.

**Orden recomendado:** cerrar Fase 6 con H1–H10; después avanzar a Fase 7. Si se
quiere paralelizar, hacer solo el diseño de Fase 7 (sin código) mientras se
valida la Fase 6.

## 9. Orden de implementación propuesto

1. [X] Reproducir A y B como escenarios anonimizados, con las erratas y la
   pregunta de aceptación generada por el modelo. A quedó crítico y B no crítico
   (H7 pendiente). En rojo: A con 8 comprobaciones fallidas y B con 1; los 19
   escenarios anteriores siguen aprobando.
2. [X] Aplicar H1 (aceptación determinista) y H2 (aislar `captureLead` y el aviso). A pasa de 8 a 3 fallos (los de H3–H6) sin regresiones.
3. [X] Aplicar H3 (elección + procedimiento de pago). A pasa de 3 a 2 fallos:
   A4 resuelve canal, medios e importe en un paso y deja una sola confirmación.
4. [X] Aplicar H4 (explicación en retorno) y H5 (servicio previo y erratas). A
   pasa de 2 a 1 fallo: A3 explica la finalidad antes de los importes y pregunta
   si desea retomar la evaluación previa. Queda solo A1 (H6).
5. [X] Aplicar H6 (saludos). A aprueba completo; la batería queda en 20/21
   (95 %) y 14/14 críticos.
6. [X] Aplicar H7 (doble confirmación). B aprueba y pasa a crítico; la
   batería queda en 21/21 (100 %) y 15/15 críticos.
7. Aplicar H8 (trazas).
8. Antes de abrir al público real, corregir H9 (número de emergencia y avisos).
   No bloquea la Fase 6.
9. Ejecutar `pnpm typecheck`, pruebas dirigidas, `pnpm eval:critical` y
   `pnpm eval:gemini` sobre los dos replays.
10. Ejecutar la batería crítica con `gpt-4.1-mini` y el prompt real.
11. Revisión humana de los diálogos completos antes de desplegar.

## 10. Criterios de aceptación

- A1 recibe la bienvenida o una respuesta equivalente aprobada, sin reiniciar.
- A3 no impone la consulta regular si el paciente menciona una evaluación
  previa; pregunta qué servicio quiere retomar. Si cotiza la regular, explica
  antes para qué sirve.
- A4 explica el procedimiento, no vuelve a cotizar y deja una sola pregunta de
  autorización con el importe vigente.
- A5 crea exactamente un pago pendiente y entrega las instrucciones oficiales.
  Cero `captureLead`, cero leads duplicados y cero mensajes sobre el aviso
  interno.
- A6 continúa el registro sin repetir el aviso ni pedir de nuevo lo ya resuelto.
- A7 no duplica el pago.
- B5–B6 no encadenan dos confirmaciones equivalentes (si se aprueba H7).
- Cada respuesta se puede reconstruir desde la traza: intención, pendiente
  anterior y posterior, herramienta, motivo de permiso, efecto comercial.
- La corrida con el modelo de producción pasa todos los críticos.

## 11. Qué no se hizo

- No se modificó código de producción, configuración, catálogo ni datos. Solo se
  amplió el harness del eval (soporte de `llmTool` y conteo de leads) y se
  agregaron dos escenarios.
- No se enviaron mensajes por WhatsApp ni se ejecutaron acciones comerciales.
- No se desplegó nada.
- No se validó la Fase 6: este documento es una propuesta para revisión.
