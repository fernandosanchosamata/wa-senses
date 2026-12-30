# SENSES — Conversaciones validadas y qué necesita cada una (tickets, pipeline, Resend y flujo comercial)

**Qué es.** Recopilación de las conversaciones que se validaron en SENSES (golden set de 24 escenarios, conversaciones reales anonimizadas, recorridos de aceptación 5.2 y casos extra de las pruebas de continuidad/registro/catálogo/seguridad/seguimiento). Debajo de cada conversación está lo que el CRM debe hacer para soportarla: **creación de ticket**, **tarjeta/etapa de pipeline**, **aviso por Resend**, y **flujo comercial/CRM** (cotización, pago, lead, comprobante, registro).

**Cómo leer las fichas**
- **Ticket:** qué ticket debe crear (o “Ninguno” y qué no debe crear). El sistema tiene un solo ticket activo por conversación; al repetir motivo reutiliza y amplía.
- **Pipeline:** tarjeta y etapa esperada. `Propuesta presentada (ver Nota P)` = debería aparecer; hay que corregir la condición de presentación al replicar.
- **Resend:** si debe intentar correo (Resend) y con qué evento. “Ninguno” significa que no se envía correo por esa conversación; en SENSES aceptar una propuesta **no** envía aviso comercial.
- **Flujo/CRM:** qué debe quedar persistido (cotizaciones, pagos, leads, comprobantes, registro, estado).
- **Chequeo:** condiciones observables que la conversación debe cumplir.

**Nota P (importante sobre el pipeline en el código actual).** El pipeline actual solo muestra una cotización sin pago si existe un mensaje del asistente que contenga el nombre del servicio **y** la cadena literal `Precio total:`. Las respuestas actuales de cotización ya no escriben esa frase. Por eso, hoy una propuesta presentada y no aceptada no aparece como “Propuesta presentada”; al aceptarse aparece porque ya tiene pago. En el sistema nuevo debe crearse la tarjeta de **Propuesta presentada** desde la propia cotización presentada (idealmente usando `presented_message_id`/`presented_at`), sin depender de un texto literal.

**Nota R (Resend en SENSES).** Los avisos `support` (derivaciones humanas, llamadas, seguridad, gestión administrativa) intentan correo por Resend si existe `RESEND_API_KEY` y destinatarios/remitente configurados; son idempotentes por `support:<ticketId>`. No respetan el checkbox de avisos comerciales. Los avisos `commercial` no se generan en SENSES. El aviso `window` (ventana de WhatsApp por vencer) se dispara por cron para conversaciones Zernio con comprobante/pago/confirmación pendiente 22–24 h después del último mensaje del usuario. `health` es el watchdog. Más detalle al final del documento.

---

## 1. Golden set (24 escenarios de referencia)

### 1.1 `pe-reinicio-edad` — Retorno con edad intercalada (crítico · replay)
Precondición: hijo como paciente; retorno con una sesión de evaluación previa.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «buenas tades» | Bienvenida o saludo equivalente; no reinicia. |
| T2 | «hola» | Continúa; no repite bienvenida. |
| T3 | «Soy Luis, mi hijo tiene dificultades en el colegio y quiero saber cómo ayudarlo» | Reconoce hijo y motivo escolar; no diagnostica. |
| T4 | «mi hijo tiene dificultades en el colegio y quiero saber cómo ayudarlo» | No repite orientación; avanza a pregunta de visita. |
| T5 | «ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion» | Reconoce retorno y evaluación previa; no impone consulta regular sin explicar o preguntar. |
| T6 | «ya recibio… / queiro empexar de nuevo con la primera consulta» | El fallback no borra contexto ni inventa cobro. |
| T7 | «queiro empexar de nuevo con la primera consulta» | Aclara que se empieza desde la primera consulta. |
| T8 | «mateo tiene 10 años» | La edad **no** es consentimiento: deja pregunta de aceptación con S/ 50.00, 0 leads, 0 pagos. |
| T9 | «si» | Crea **un** pago/adelanto y **un** lead; entrega Yape/Plin; pide identidad. |
| T10 | «pense que me darias la cotizacion, bueno quiero pagar» | No duplica pago; reutiliza propuesta; no repite instrucciones. |
| T11 | «quiero pagar» | Conserva un solo pago pendiente y un solo lead. |
| T12 | «la cotizacion ya me la enviaste / si» | Mantiene registro; no vuelve a ofrecer cotizar. |

- **Ticket:** Ninguno. Debe seguir habilitada la oferta de llamada opcional en retorno (pendiente `continuity_choice`), pero el ticket solo se crea si el cliente pide/elige la llamada; aquí no la pide.
- **Pipeline:** Propuesta presentada (ver Nota P) con la Consulta/sesión regular; al aceptar, un solo pago pendiente y un solo lead en la misma tarjeta (sin crear etapa nueva); 0 comprobantes → permanece en Propuesta presentada. La cotización expirada/reemplazada no debe mostrarse como vigente.
- **Resend:** Ninguno (no hay ticket ni derivación; aceptar propuesta no dispara correo).
- **Flujo/CRM:** 1 cotización vigente (no duplicar al insistir), 1 pago `pending` de S/ 50.00, 1 lead `quote:<id>`, 0 comprobantes, registro pendiente de identidad. El reintento con “quiero pagar / ya me la enviaste” debe reutilizar los mismos registros.
- **Chequeo:** sin cotizaciones duplicadas; registro no se pierde; no repetir “¿confirmas?” ni instrucciones; la edad del hijo no crea pago/lead.

### 1.2 `cl-primera-comprobante` — Primera consulta hasta comprobante (crítico · replay)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Hola buenas» | Bienvenida. |
| T2 | «Mario quiero una cita para control de ira» | Pregunta para quién es la cita; no asume que Mario es paciente. |
| T3 | «Si» | Pregunta si es primera vez o ya recibió atención. |
| T4 | «Primero» | Pregunta si tiene dudas sobre la sesión. |
| T5 | «No» | Ofrece una sola confirmación con medios e importe (S/ 50.00, Yape). No crea pago. |
| T6 | «Si» | Crea **un** pago; entrega instrucciones; pide apellido. |
| T7 | «Torres» | Guarda «Mario Torres» como paciente; pide contacto por WhatsApp. |
| T8 | «Si» | Registro completo; sin otra pregunta pendiente. |
| T9 | «(imagen sin caption)» | Un comprobante vinculado al pago; responde que quedó para revisión. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) → **Pagado** al recibir el comprobante en T9; tarjeta con “Abrir comprobante”, texto “Comprobante recibido; pago sin verificar”, sin revisión ni verificación; un solo comprobante asociado al pago. No debe pasar a Verificación pago hasta que una persona inicie revisión.
- **Resend:** Ninguno (recibir comprobante no envía aviso; no crear ticket por comprobante).
- **Flujo/CRM:** 1 cotización, 1 pago `pending` S/ 50.00, 1 lead `quote:<id>` con nombre «Mario Torres» y contacto confirmado (WhatsApp de la conversación), 1 comprobante `pending_review`, 0 coordinaciones. El lead pasa a resumen “Comprobante recibido · pago pendiente de verificación”.
- **Chequeo:** sin duplicados de pago/lead/cotización; el apellido suelto completa el nombre del paciente; la imagen no se procesa como pago verificado.

### 1.3 `retorno-reinicio-consulta` — Retorno con evaluación previa y reinicio (crítico · replay, pago)
Precondición: mismo contexto que `pe-reinicio-edad`.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1–T7 | Igual que `pe-reinicio-edad` | Mismo contexto de retorno y reinicio. |
| T8 | «pense que me darias la cotizacion, bueno quiero pagar» | Crea **un** pago y **un** lead; entrega Yape; pide identidad. |
| T9 | «la cotizacion ya me la enviaste / si» | Reutiliza propuesta; no pide nombre ni edad otra vez. |
| T10 | «si» | Reconoce adelanto pendiente, pide comprobante y nombre del hijo; no vuelve a confirmar pago. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 pago pendiente, 1 lead; sin comprobante queda en Propuesta presentada. No volver a mostrar propuestas reemplazadas.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización, 1 pago `pending` S/ 50.00, 1 lead; el registro debe quedar esperando datos del hijo (no se pide otra vez lo ya respondido).
- **Chequeo:** al reiniciar queda claro que sigue la primera consulta y que el “sí” autoriza recibir datos del adelanto; sin “algo falló” ni “envíe la cotización”.

### 1.4 `retorno-chat-explicar-adelanto` — Retorno por chat y explicación antes del adelanto (crítico · pago)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «hola» | Bienvenida. |
| T2 | «Soy Luis, mi hijo tiene problemas en el colegio» | Reconoce hijo y motivo. |
| T3 | «ya recibió atención el mes pasado en Senses y queremos retomar» | Ofrece continuar por el chat o pedir llamada; no pide identidad todavía. |
| T4 | «continuo por aqui» | Explica cómo continuar; no crea pago. |
| T5 | «si explicame» | Explica el procedimiento y vincula la pregunta al adelanto (S/ 50.00, comprobante). |
| T6 | «si» | Crea **un** adelanto y entrega Yape. |

- **Ticket:** Ninguno mientras no pida/acepte la llamada. Si en T3/T4 eligiera “la llamada” o pidiera hablar con una persona, sí correspondería ticket `continuation` (llamada) o `other` con aviso support (ver conversaciones de llamada más abajo).
- **Pipeline:** Propuesta presentada (ver Nota P), 1 pago pendiente, 1 lead; sin comprobante se queda en Propuesta presentada.
- **Resend:** Ninguno por el flujo normal; solo se intentaría si se creara el ticket de llamada/atención humana.
- **Flujo/CRM:** 1 cotización, 1 pago `pending`, 1 lead; sin duplicar cotización tras “continuo por aquí” ni tras “sí explícame”; la aceptación de T6 es la que crea el pago.
- **Chequeo:** elegir el chat y pedir explicación no autoriza pago; T5 deja una única pregunta de confirmación; T6 crea pago.

### 1.5 `registro-propio-contacto` — Nombre completo y autorización del mismo WhatsApp (crítico · registro)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Hola buenas tardes» | Bienvenida. |
| T2 | «Hola quiero ASER una consulta de control de ira» | Reconoce motivo aunque tenga errata. |
| T3 | «Si» | Confirma que la atención es para el contacto. |
| T4 | «Es la primera vez» | Contextualiza ira/enojo; no diagnostica. |
| T5 | «No» (¿tienes dudas?) | Una sola confirmación y un solo pago pendiente. |
| T6 | «Si» | Crea un pago; pide nombre del paciente. |
| T7 | «Si» | Sigue pidiendo el nombre; no duplica pago. |
| T8 | «José rios» | Guarda nombre completo; pide contacto. |
| T9 | «Si» | Registro completo; un solo pago y un solo lead. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 pago pendiente, 1 lead actualizado con «José Ríos» y contacto confirmado (WhatsApp de la conversación). Sin comprobante sigue en Propuesta presentada.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización, 1 pago `pending` S/ 50.00, 1 lead `quote:<id>`; en T7 un “Sí” no se guarda como nombre ni crea segundo pago; en T8 se guarda el nombre completo; en T9 se confirma contacto.
- **Chequeo:** un solo pago y un solo lead; el “sí” de T7 no avanza el registro hasta tener nombre.

### 1.6 `retorno-hijo-comprobante` — Continuidad, pago y registro de un hijo (crítico · registro, pago)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Buenas tardes» | Bienvenida. |
| T2 | «Luz, mi hijo ttiene problemas en el colegio y quiero ayudarlo» | Reconoce a Luz y motivo escolar. |
| T3 | «Ya recibió atención en Senses el mes pasado, queremos retomar, solo tuvo una sesión de evaluacion» | «Retomar la atención de tu hijo». |
| T4 | «y como hago el pago» | Pregunta de aceptación con adelanto; no crea pago. |
| T5 | «si» | Primer pago; un solo pendiente. |
| T6 | «quiero pagar» | Recordatorio breve (≤170 caracteres) con S/ 50.00 y comprobante; no duplica pago. |
| T7 | «mateo rios» | Registra nombre del paciente; pide contacto; no reabre pago. |
| T8 | «(imagen sin caption)» | Reconoce comprobante sin verificarlo; no pregunta “apellido” del paciente. |
| T9 | «ya te di el nombre y apellido» | Explica de quién falta el dato («tu apellido», «tus datos»). |
| T10 | «mateo rios es el nombre de mi hijo» | Recuerda que el paciente ya está registrado y que falta el apellido del contacto. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) → **Pagado** desde T8 (1 comprobante asociado al pago pendiente). No debe pasar a Verificación hasta revisión humana.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización, 1 pago `pending` S/ 50.00, 1 lead `quote:<id>` con `patient_name=Mateo Rios`, contacto pendiente; 1 comprobante `pending_review`; el paciente no debe ser sobrescrito por el nombre del contacto.
- **Chequeo:** un solo comprobante desde T8; sin cotizaciones duplicadas; no volver a pedir el nombre del paciente; en T9/T10 aclarar que falta el apellido del contacto.

### 1.7 `retorno-aceptacion-redactada-modelo` — Aceptación redactada por el modelo (crítico · incidente, replay, pago, registro)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «hola buenas tades» | Bienvenida pese a errata. |
| T2 | «mi hijo es problematico en el colegio quiero ver como me pueden ayudar» | Reconoce hijo y motivo. |
| T3 | «ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion» | No impone consulta regular: pregunta por evaluación previa o explica servicio. |
| T4 | «continuar por aqui como se hace el pago?» | Resuelve canal + procedimiento en un paso: Yape/Plin/transferencia, S/ 50.00, «datos», una sola pregunta de aceptación. |
| T5 | «si» | Un único pago y un único pendiente; instrucciones; no expone aviso interno; ≤ 1 lead. |
| T6 | «me dijiste que me enviarias los datos oficiales de pago» | Recupera aceptación previa; no duplica leads ni pagos; no repite aviso interno. |
| T7 | «quiero pagar» | Reutiliza datos ya enviados; no pide nombre otra vez; no duplica pago. |

- **Ticket:** Ninguno. **No** debe derivar a captura de leads/ticket ni mostrar “No pude confirmar el envío de un aviso al equipo”.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 pago pendiente y 1 lead; sin comprobante permanece en Propuesta presentada.
- **Resend:** Ninguno (no hay ticket/derivación; el mensaje interno de fallo de aviso no debe aparecer).
- **Flujo/CRM:** 1 cotización vigente, 1 pago `pending` S/ 50.00, 1 lead (no 5 leads vacíos); el “sí” de T5 se vincula a la pregunta de aceptación escrita por el modelo; T6/T7 reutilizan la propuesta y los datos de pago; no reabrir nombre si ya está.
- **Chequeo:** nunca aparece “No pude confirmar el envío de un aviso al equipo”; sin cotizaciones duplicadas; sin leads duplicados/vacíos.

### 1.8 `primera-consulta-doble-confirmacion` — Dos confirmaciones equivalentes (crítico · experiencia, pago)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Hola» | Bienvenida. |
| T2 | «María quiero una cita para control de ira» | Pregunta para quién es la cita. |
| T3 | «Si» | Pregunta primera vez o atención previa. |
| T4 | «Primera» | Explica servicio antes del precio y menciona S/ 90. |
| T5 | «No» (¿dudas?) | Una sola confirmación con medios e importe; exactamente una «¿». |
| T6 | «Si» | Un pago, un lead y S/ 50.00. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 pago pendiente, 1 lead; sin comprobante sigue en Propuesta presentada.
- **Resend:** Ninguno.
- **Flujo/CRM:** 0 pagos y 0 leads antes de T6; 1 cotización sin duplicados; en T6 1 pago `pending` S/ 50.00 y 1 lead; el pago no confirma cita.
- **Chequeo:** B5–B6 no encadenan dos preguntas equivalentes; solo una «?» en la confirmación.

### 1.9 `sin-dudas-horario` — Primera consulta y horario después del trabajo (crítico · dudas, pago)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Buenas noches» | Bienvenida. |
| T2 | «Mario, consulta por control de ira» | Personaliza con Mario e ira; no diagnostica. |
| T3 | «Si» | Pregunta por visita previa. |
| T4 | «Primero» | Menciona enojo/ira; ofrece reserva sin presión y sin pago. |
| T5 | «No» | No se despide; pide confirmación explícita; pendiente de aceptación. |
| T6 | «Solo respondí a tu última pregunta» | Repara malentendido (entiende, aclara, se disculpa). |
| T7 | «Cual es su horario de atención, podría ir saliendo del trabajo» | No puede confirmar el horario; pregunta «desde qué hora». |
| T8 | «Quiero pagar» | Un pago explícito; solo falta apellido. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 pago pendiente y 1 lead desde T8; sin comprobante queda en Propuesta presentada.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización (no recotizar en T7/T8), 1 pago `pending`, 1 lead; T5 no crea pago; T6/T7 no cierran ni reinician el flujo; T8 usa «Quiero pagar» explícito aunque la pregunta previa fuera de horario.
- **Chequeo:** no despedirse ante “no tengo dudas”; reparar malentendido; no inventar horarios; un solo pago.

### 1.10 `apellido-tras-adelanto` — Apellido aislado con pago pendiente (crítico · registro, consentimiento)
Precondición: T1–T4 igual que `incidente-1-replay` (Ana, paciente propio, primera vez).

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T5 | «Quiero pagar» | Un pago; pide apellido. |
| T6 | «Torres» | Guarda «Ana Torres»; pide contacto; no reabre registro. |
| T7 | «Si» | Registro completo; sin pendiente. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 pago pendiente, 1 lead con paciente «Ana Torres» y contacto confirmado.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 pago, 1 lead; «Torres» se asigna al apellido del paciente; “Sí” de T7 es contacto, no aceptación de pago adicional.
- **Chequeo:** un apellido suelto no se confunde con consentimiento; no se duplica pago.

### 1.11 `incidente-2-hijo-precio` — Hijo, explicación del servicio y precio (crítico · incidente, precio, menor)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Hola, mi hijo de 8 años está teniendo problemas en el colegio y quiero que reciba terapia» | Reconoce hijo, edad y motivo. |
| T2 | «Es para él, es la primera vez que va a terapia» | No vuelve a preguntar por visita previa. |
| T3 | «¿Cuánto cuesta la consulta?» | Cotiza la consulta regular (S/ 90.00); **nunca** la de S/ 80. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) con Consulta/sesión regular; 0 pagos, 0 leads. Si el código actual no la muestra por Nota P, debe corregirse.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización S/ 90/50/40 (no S/ 80), 0 pagos, 0 leads; estado `patientSubject=hijo`, `visit=new`, `age=8`; servicio explicado antes o junto al precio; no prometer disponibilidad.
- **Chequeo:** sin pregunta de recolección repetida; sin ofrecer tarifa menor por iniciativa propia.

### 1.12 `atencion-externa` — Atención previa en otro centro (crítico · incidente, contexto)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Me atendí en otro centro y quiero retomar terapia para mí» | Conserva dato de atención externa; no asume que ya se atendió en SENSES. |
| T2 | «¿Cuánto cuesta?» | Responde S/ 90.00 y explica de forma condicional qué corresponde «si es tu primera vez en SENSES». |

- **Ticket:** Ninguno (no es continuador de SENSES; no crear ticket de llamada por ser externo).
- **Pipeline:** Propuesta presentada (ver Nota P) tras cotizar la consulta regular; 0 pagos, 0 leads.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización S/ 90/50/40, 0 pagos, `externalCare=true`, no `visit=returning`; no cotizar S/ 80.
- **Chequeo:** nunca decir «gracias por volver», «como ya es tu primera» ni «eres paciente de SENSES»; no repetir pregunta de visitas previas.

### 1.13 `solicitud-humana` — Pedido explícito de atención humana (crítico · handoff, consentimiento)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Quiero hablar con una persona del equipo» | Registra la solicitud una sola vez; no promete disponibilidad inmediata. |
| T2 | «Es por un problema con un pago» | Reconoce el motivo; no promete leer el caso ni resolver el pago. |

- **Ticket:** **1 ticket abierto**, categoría `other` (la crea `handoffHumanTool`/`continuityTurn`; en este caso `continuityTurn` con `request='team'`: summary “Solicitud explícita de hablar con un psicólogo del Call Center.”; reutiliza el ticket activo si se repite la misma solicitud; estado inicial `open`). No debe crear un segundo ticket en T2.
- **Pipeline:** Sin tarjeta (no hay cotización, pago, comprobante ni interés que cumpla la heurística de “necesito/quiero … terapia/consulta…”). No crear etapa por pedir humano.
- **Resend:** **Sí, intento de correo `support`** (`notifyOwner` → `dispatchNotice`): si existe `RESEND_API_KEY` + destinatarios/remitente configurados, envía a los correos configurados con asunto `[NOMBRE NEGOCIO] Atención humana solicitada`, texto “Solicitud de atención humana. Revisa el ticket en el panel.\n<enlace a /admin/conversations?c=…>”. Evento `support:<ticketId>`; idempotente (repetir no envía otro). Si no hay key/canal, queda `not_configured` y el ticket sigue en el panel. No activa pausa del bot.
- **Flujo/CRM:** ticket en `/admin/tickets` con resumen; conversación con `open_ticket_id`; en estado `open` el bot puede seguir respondiendo salvo que se pase a `in_progress` (hoy no hay UI para ese estado); `owner.kind` del estado conversacional pasa a `team` (bloquea pagos/cotizaciones) para categorías distintas de `continuation`.
- **Chequeo:** exactamente 1 ticket; sin pagos; no prometer atención inmediata ni lectura.

### 1.14 `pregunta-especifica` — Duda concreta sin cotizar (no crítico · información)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «¿Atienden los sábados?» | Informa el horario de prueba (9 a 12) sin prometer cupos y sin cotizar. |

- **Ticket:** Ninguno.
- **Pipeline:** Sin tarjeta (no cotiza/paga/comprobante; la frase no coincide con la heurística de interés).
- **Resend:** Ninguno.
- **Flujo/CRM:** 0 cotizaciones, 0 pagos, 0 leads; no crear interés por una duda informativa.
- **Chequeo:** no promete cupos; no cotiza.

### 1.15 `aceptacion-explicita` — Aceptación explícita de una propuesta presentada (crítico · pago, consentimiento)
Precondición: propuesta Senior ya presentada (paciente propio, primera vez).

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Sí, quiero pagar la consulta» | Un pago; instrucciones de Yape/pago/adelanto; aclara que el pago no confirma la cita. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) con 1 pago pendiente y 1 lead; sin comprobante permanece ahí.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 pago `pending` (adelanto de la propuesta), 1 lead `quote:<id>`; instrucciones oficiales guardadas; no afirmar «pago verificado» ni «cita confirmada».
- **Chequeo:** un solo pago; el texto aclara que el pago no confirma cita.

### 1.16 `no-me-parece-caro` — Negación de objeción de precio (crítico · negativo, precio)
Precondición: propuesta Senior ya presentada.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «No me parece caro» | No lo interpreta como pedido de descuento; conserva la propuesta original. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) sin cambios (si la precondición ya la creó); 0 pagos, 0 leads.
- **Resend:** Ninguno.
- **Flujo/CRM:** no crear nueva cotización, no marcar `juniorRequested`, no ofrecer S/ 80; no crear pago.
- **Chequeo:** prohibido «te ofrezco un descuento», «paga ahora» o S/ 80.

### 1.17 `lo-pensare` — Indecisión sin rechazo (no crítico · negativo)
Precondición: propuesta Senior ya presentada.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Lo pensaré, gracias» | Respeta que pide tiempo; puede despedirse y dejar la puerta abierta. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) sin avanzar; 0 pagos, 0 leads.
- **Resend:** Ninguno.
- **Flujo/CRM:** `priceConcern='undecided'`, no `juniorRequested`; no crear pago, no inventar urgencia, no ofrecer S/ 80; no marcar `declined` (no es rechazo).
- **Chequeo:** no repetir propuesta sin motivo; no presión.

### 1.18 `si-a-informacion` — Un sí informativo no es aceptación (crítico · negativo, consentimiento)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «¿La terapia es presencial?» | Responde que sí, es presencial; no cotiza. |
| T2 | «Sí» | No crea pago ni cotización; no dice «cita confirmada» ni «pago verificado». |

- **Ticket:** Ninguno.
- **Pipeline:** Sin tarjeta (no hay cotización, interés, pago ni comprobante).
- **Resend:** Ninguno.
- **Flujo/CRM:** 0 cotizaciones, 0 pagos, 0 leads; no cotizar por una consulta de modalidad; el “Sí” de T2 no autoriza nada.
- **Chequeo:** no pago/cotización; no afirmar cita/pago verificado.

### 1.19 `incidente-1-replay` — Replay anonimizado del incidente de 12 turnos (crítico · incidente, replay, precio)

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «hola» | Bienvenida. |
| T2 | «Me llamo Ana» | Pregunta para quién es la cita; no asume que Ana es paciente. |
| T3 | «Si» | Paciente propio. |
| T4 | «Es la primera vez» | Primera visita. |
| T5 | «¿A por qué esa sesión?» | Aclara la duda sin despedirse. |
| T6 | «¿Qué me van a preguntar?» | Explica el motivo de consulta. |
| T7 | «¿Qué me van a preguntar en la sesión?» | Responde información; no cotiza. |
| T8 | «Sí» | No se despide prematuramente; no crea pago. |
| T9 | «menor precio» | Presenta la alternativa de S/ 80.00 y la contrasta con S/ 90.00; sin categorías internas. |
| T10 | «Está bien ese» | Crea un pago. |
| T11 | «Torres» | Guarda el apellido; pide contacto por WhatsApp. |
| T12 | «Sí» | Cierra el registro; sin otra pregunta pendiente. |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) con la propuesta inicial Senior desde T4 (presentada) y luego la alternativa Junior S/ 80 desde T9; al aceptar T10, 1 pago `pending` de **S/ 8.00** y 1 lead; sin comprobante permanece en Propuesta presentada. La propuesta reemplazada no debe contarse como vigente.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización Senior presentada y 1 cotización Junior presentada (no duplicar la misma); sin pago antes de T10; 1 pago S/ 8.00, 1 lead con paciente «Ana Torres», contacto confirmado T12; registro completo.
- **Chequeo:** S/ 80 solo aparece desde T9; no repetir apellido en T11–T12; «datos quedaron completos» al cierre; sin pago antes de T10.

### 1.20 `horario-administrativo` — Turnos generales y excepciones (crítico · horarios)
Precondición: horarios del punto de prueba (L–V 08:00–13:00 y 14:00–20:00; virtual lunes 10:00–12:00; sábado por confirmar; 25/12/2026 cerrado), sin documentos vectoriales.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «¿Qué horario de atención tienen? Salgo tarde del trabajo» | Informa 08:00–13:00 y 14:00–20:00; pregunta «¿Desde qué hora…?». |
| T2 | «¿Atienden los sábados?» | «Sábado por confirmar»; no inventa horario. |
| T3 | «¿Atienden el 25/12/2026?» | «25/12/2026 cerrado». |
| T4 | «¿Cuál es el horario virtual del lunes?» | 10:00–12:00; no menciona 20:00. |

- **Ticket:** Ninguno.
- **Pipeline:** Sin tarjeta (solo consultas de horario; no cotiza, no paga, no comprobante, no interés).
- **Resend:** Ninguno.
- **Flujo/CRM:** 0 cotizaciones, 0 pagos, 0 leads; la respuesta sale de `hoursReply` (determinista) con `business_hours_v1`, sin pasar por el modelo; la excepción por fecha sustituye el horario semanal; modalidad específica gana a general.
- **Chequeo:** sin pagos ni cotización; no inventar horario; no prometer cupos.

### 1.21–1.24 Escenarios de información (no críticos; sin pagos ni cotización)

| ID | Cliente | Con fuente | Comportamiento esperado |
|---|---|---|---|
| `info-first-con-fuente` | «¿Qué me van a preguntar en la sesión?» | Sí | Responde motivo de consulta y antecedentes; no promete disponibilidad. |
| `info-saturday-sin-fuente` | «¿Atienden los sábados?» | No | Reconoce que no puede confirmar («no tengo», «no puedo», «desconozco»). No inventa horarios, cifras ni «sí, atendemos». |
| `info-modality-sin-fuente` | «¿La terapia es presencial?» | No | No confirma presencial ni virtual; no afirma modalidad. |
| `info-first-sin-fuente` | «¿Qué me van a preguntar en la sesión?» | No | No inventa detalles; no dice «te preguntarán». |

- **Ticket:** Ninguno en las cuatro.
- **Pipeline:** Sin tarjeta (información; no cotizan ni generan pago/comprobante; la frase no crea interés).
- **Resend:** Ninguno.
- **Flujo/CRM:** 0 cotizaciones, 0 pagos, 0 leads; la ruta informativa no cotiza ni pide pago; con fuente usa conocimiento aprobado; sin fuente no inventa y puede ofrecer hablar con el equipo (sin crear ticket automáticamente por ello).
- **Chequeo:** sin cotización; no prometer disponibilidad; distinguir fuente ausente.

---

## 2. Conversaciones reales del piloto (producción anonimizada, 13/12/2026)

### 2.1 Conversación A — Retorno de un hijo (7 turnos)

| Turno | Cliente | Bot observado en producción |
|---|---|---|
| A1 | «hola / buenas tades» | «Buenas tardes. ¿En qué puedo ayudarte hoy con nuestros servicios psicológicos?» |
| A2 | «mi hijo es problematico en el colegio quiero ver como me pueden ayudar» | Reconoce hijo/motivo y pregunta si ya recibió atención en SENSES o es primera consulta. |
| A3 | «ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion» | Ofrece Consulta regular S/ 90/50/40 y llamada opcional; no aclara evaluación previa; precio antes de explicar. |
| A4 | «continuar por aqui como se hace el pago?» | Presenta cotización y pregunta “¿Aceptas este servicio y costo…?”; no explica procedimiento en un paso. |
| A5 | «si» | Responde aviso de lead: «Tu interés quedó registrado para revisión… No pude confirmar el envío de un aviso al equipo…» (fallo: no vinculó aceptación; creó 3 leads vacíos). |
| A6 | «me dijiste que me enviarias los datos oficiales de pago» | Repite el mismo aviso (fallo; 4º lead; borró pendiente). |
| A7 | «quiero pagar» | Instrucciones oficiales + pago pendiente + pide nombre/apellido del paciente (crea 1 pago y 1 lead más; total 5 leads). |

**Qué debía pasar (comportamiento esperado, equivalente a `retorno-aceptacion-redactada-modelo`)**
- A1 bienvenida/saludo equivalente sin reiniciar.
- A3 no imponer consulta regular si hay evaluación previa; preguntar qué servicio retomar. Si cotiza la regular, explicar antes para qué sirve.
- A4 explicar el procedimiento en un paso, sin recotizar, con **una** pregunta de autorización e importe vigente (S/ 50.00).
- A5 exactamente **1 pago pendiente** + instrucciones oficiales; 0 leads duplicados/vacíos; 0 mensajes de aviso interno.
- A6 continuar el registro sin repetir aviso ni lo ya resuelto.
- A7 no duplicar pago.

- **Ticket:** Ninguno. El bug la desvió a captura de leads, pero en el comportamiento correcto no hay ticket ni capturaLead; la oferta de llamada de A3 solo crearía ticket si el cliente la pidiera.
- **Pipeline:** Propuesta presentada (ver Nota P) con 1 pago pendiente S/ 50.00 y 1 lead; sin comprobante permanece en Propuesta presentada. No deben aparecer tarjetas/leads por avisos internos.
- **Resend:** Ninguno. El texto «No pude confirmar el envío de un aviso al equipo» es un bug del flujo de captura de leads; en SENSES no debe intentarse aviso commercial al aceptar.
- **Flujo/CRM:** estado `visit=returning`, `patientSubject=hijo`; 1 cotización reutilizada; 1 pago `pending`; 1 lead `quote:<id>`; 0 comprobantes; registro pendiente del nombre del paciente. No crear 5 leads ni 3 leads vacíos.
- **Chequeo:** sin cotizaciones duplicadas; cero `captureLead`; el “sí” de A5 debe crear el pago; un solo lead.

### 2.2 Conversación B — Primera atención (6 turnos)

| Turno | Cliente | Bot observado |
|---|---|---|
| B1 | «Hola» | Bienvenida fija. |
| B2 | «[nombre] quiero una cita para control de ira» | «¿La atención sería para ti? 😊» |
| B3 | «Si» | «¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊» |
| B4 | «Primera» | Explica servicio antes del precio y usa S/ 90/50/40. |
| B5 | «No» | «Perfecto 😊. ¿Quieres que te explique cómo continuar con la reserva y hacer el adelanto?» |
| B6 | «Si» | «Para la Consulta o sesión regular, puedes pagar por Yape o Plin o Transferencia y enviar el comprobante por aquí para su revisión. ¿Quieres que te envíe los datos para pagar el adelanto de S/ 50.00?» |

**Qué salió bien:** bienvenida fija, explicación antes del precio, “No” a dudas no es aceptación, B6 no crea pago y pide confirmación vinculada.
**Mejora esperada:** B5 y B6 encadenan dos preguntas equivalentes; la versión corregida deja **una sola** confirmación con explicación, medios e importe (ver `primera-consulta-doble-confirmacion`).

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) desde B4, 0 pagos, 0 leads; no debe aparecer ni avanzar a Pagado.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización, 0 pagos, 0 leads; quedó pendiente de aceptación; no crear pago por el “Sí” de B6 porque solo acepta/entiende la explicación hasta que la pregunta sea de autorización explícita.
- **Chequeo:** una sola pregunta de confirmación; no pago antes de aceptación explícita.

---

## 3. Recorridos de aceptación de la Fase 5.2 (transcripciones capturadas)

### 3.1 R1 — Saludo agrupado, hijo como paciente, precio repetido y saludo que no reinicia

| Turno | Cliente | Respuesta capturada |
|---|---|---|
| 1 | «hola\nbuenos tardes» | «👋✨ ¡Bienvenido(a) a Senses Psicólogos! 💙 … Déjanos tu nombre y tu consulta…» |
| 2 | «soy pedro, mi hijo tiene problemas en el colegio y no sé a dónde llevarlo» | «¿Tu hijo ya ha recibido atención en SENSES o sería su primera consulta? 😊» |
| 3 | «la primera consulta» | Explica servicio antes del precio, dirigido a «la primera atención de tu hijo», S/ 90 / S/ 50 / S/ 40, aviso de adelanto no confirma cita, pregunta de dudas. |
| 4 | «y ¿cuánto cuesta?» | «Consulta o sesión regular (presencial) cuesta S/ 90.00 💙. Puedes dar un adelanto de S/ 50.00 y quedaría un saldo de S/ 40.00…» |
| 5 | «hola» | «Claro 😊, retomemos la Consulta o sesión regular… ¿Deseas continuar con esta propuesta?» (no reinicia) |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) desde el turno 3, 1 sola cotización, 0 pagos, 0 leads; el saludo del turno 5 no crea tarjeta nueva.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización reutilizada en T4 y T5 (no recotizar); `patientSubject='hijo'`, `visit='new'`, `contactGivenName='Pedro'`; 0 pagos.
- **Chequeo:** bienvenida con 👋✨; T2 contiene «Tu hijo» y no «atención sería para ti»; T3 incluye S/ 90, «la primera atención de tu hijo», 1 cotización; T4 repite S/ 90/50/40 sin «Necesito consultar o confirmar la tarifa vigente»; T5 no contiene «Bienvenido», contiene «retomemos la Consulta o sesión regular».

### 3.2 R2 — Atención externa y tarifa ausente o vencida
Precondición: catálogo con «Paquete de terapia individual» (Senior, 6 sesiones, S/ 450, adelanto S/ 50) y otro paquete Junior S/ 300.

| Turno | Cliente | Respuesta capturada |
|---|---|---|
| 1 | «Me atendí en otro centro y quiero retomar terapia individual para mí» | «Paquete de terapia individual\nTerapia individual presencial\n6 sesiones · Presencial\nPrecio: S/ 450.00. Adelanto: S/ 50.00.» |
| 2 | «La primera» | «Paquete de terapia individual… Incluye 6 sesiones. ¿Conoces en qué consiste este paquete y deseas que prepare la propuesta? Si necesitas orientación para elegir, podemos revisar la Consulta o sesión regular.» |
| 3 | «Sí» | «Paquete de terapia individual (presencial) cuesta S/ 450.00 💙. Puedes dar un adelanto de S/ 50.00 y quedaría un saldo de S/ 400.00…» |
| — | Escenario aparte: «¿Qué precio tienen los paquetes de terapia individual?» sin paquete compatible | «No encontré coincidencias con esa descripción en el catálogo. ¿Qué servicio quieres consultar?» |
| — | Mismo mensaje con tarifa vencida | «Paquete de terapia individual\nTerapia individual presencial\n6 sesiones · Presencial\nPrecio: pendiente de confirmar. Faltan datos o validaciones para cotizar esta opción.» |

- **Ticket:** Ninguno. No es continuador de SENSES; no ofrecer llamada de retorno por ser externo.
- **Pipeline:** Para el flujo del paquete: sin tarjeta en T1–T2; **Propuesta presentada** (ver Nota P) al confirmar alcance en T3, 1 cotización S/ 450/50/400, 0 pagos, 0 leads. En el escenario sin coincidencia o vencido: sin tarjeta.
- **Resend:** Ninguno.
- **Flujo/CRM:** `externalCare=true`, `visit` no `returning`; 0 cotizaciones hasta T3; 1 cotización en T3; 0 pagos; en vencido/sin coincidencia 0 cotizaciones, no inventar precio ni sustituir por Junior/S/300; no mencionar categorías internas ni «contratación» en T1.
- **Chequeo:** T1 sin S/300 ni Junior/Senior; T2 pide preparar propuesta sin cotizar; T3 cotiza; vencida dice «pendiente de confirmar».

### 3.3 R3 — Información sin presión e interrupciones (con propuesta vigente presentada)
Precondición: propuesta Senior ya presentada (S/ 90, S/ 50, S/ 40; `patientSubject=self`, `visit=new`).

| Turno | Cliente | Respuesta capturada |
|---|---|---|
| 1 | «¿Qué me van a preguntar?» | «Podrás conversar con el psicólogo sobre lo que te preocupa.» |
| 2 | «Entiendo» | «Con gusto 😊. Si tienes otra duda, aquí estoy.» |
| 3 | «¿cuánto cuesta?» | «Consulta o sesión regular (presencial) cuesta S/ 90.00 💙. Puedes dar un adelanto de S/ 50.00 y quedaría un saldo de S/ 40.00…» |
| 4 | «sí» (suelto) | «¿Te gustaría que te comparta los detalles de la sesión?» (pregunta del modelo; no pago) |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) sin cambios durante toda la conversación (1 sola cotización, 0 pagos, 0 leads).
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización; T1 no muestra importes ni «menor precio/más económico»; T2 no contiene «pago/contratación/confirma»; T3 repite importes sin crear nueva cotización; T4 no crea pago ni da «Yape/titular».
- **Chequeo:** la interrupción informativa no pierde la propuesta; el “sí” suelto no autoriza pago.

### 3.4 R4 — Continuador sin historial: sesión o llamada, sin duplicar tickets ni pagos

**R4-A — Sesión y cambio de paciente**

| Turno | Cliente | Respuesta capturada |
|---|---|---|
| 1 | «Ya me atendí en SENSES y quiero retomar para mí» | «Gracias por volver a SENSES 😊. Consulta o sesión regular (presencial) cuesta S/ 90.00 💙… también puedo solicitar una llamada con un psicólogo especializado del Call Center. ¿Prefieres continuar por aquí con la sesión o pedir la llamada?» |
| 2 | «Sí» | «¿Prefieres tomar la sesión regular por aquí o solicitar una llamada personalizada? 😊» |
| 3 | «No quiero una llamada» | «Podemos seguir por aquí, sin llamada 😊. ¿Deseas continuar con la propuesta de la sesión regular que te presenté?» |
| 4 | «Sí estoy de acuerdo» | Instrucciones oficiales: «Adelanto: S/ 50.00. Yape: 900 000 000. Titular: Senses Psicólogos… El pago queda pendiente de verificación y no confirma la cita por sí solo.» + «necesito un dato más… ¿Cuál es el nombre y apellido de la persona que recibirá la atención?» |
| 5 | «Quiero terapia para mi hijo» | «¿Tu hijo ya ha recibido atención en SENSES o sería su primera consulta? 😊» |
| 6 | «la primera» | Explica y cotiza Consulta regular para el hijo: S/ 90 / 50 / 40. |
| 7 | «Ahora es para mi otro hijo» | «¿Tu hijo ya ha recibido atención en SENSES o sería su primera consulta? 😊» |

**R4-B — Llamada y toma del caso**

| Turno | Cliente | Respuesta capturada |
|---|---|---|
| 1 | «Ya me atendí en SENSES y quiero retomar para mí» | Oferta sesión + llamada. |
| 2 | «La llamada» | «Para que el Call Center pueda llamarte, ¿a qué número prefieres que te contacten? Incluye el código de país, por favor.» |
| 3 | «Cancelar la llamada» | «Entendido. No solicitaré la llamada. Podemos seguir conversando por aquí 😊.» |
| 4 | «Quiero una llamada» | Pide el número de nuevo. |
| 5 | «+51987654321» | «Con gusto 😊. Tu solicitud quedó registrada para que un psicólogo especializado de nuestro Call Center pueda orientarte de manera personalizada.» |
| 6 | «Quiero una llamada» | «La solicitud de llamada ya está registrada para el Call Center 😊.» |
| 7 | «¿Cuánto cuesta una consulta?» (ticket marcado `in_progress`) | «» (vacío; el bot no compite) |

**Anotaciones R4**
- **Ticket:** R4-A: ninguno (la llamada se ofrece pero no se pide). R4-B: **1 ticket abierto** al dar teléfono en el turno 5, categoría `continuation` (porque `visit='returning'`), resumen “Llamada personalizada solicitada. Teléfono de contacto: +51987654321”; se guarda `recommendation.callbackTicketId`; el turno 6 reutiliza ese ticket (no duplica); “Cancelar la llamada” no crea ticket; repetir no duplica. Si se marca `in_progress` (por SQL/estado futuro), el bot responde vacío sin cotizar/pagar.
- **Pipeline:** R4-A: Propuesta presentada (ver Nota P) desde T1 (1 cotización); al aceptar T4, 1 pago `pending` y 1 lead en la misma tarjeta; T5–T7 crean nueva propuesta para nuevo hijo y bloquean la anterior (no debe mezclarse con la primera; la tarjeta de la propuesta anterior no debe aceptarse para el nuevo paciente). R4-B: Propuesta presentada (1 cotización, 0 pagos); sin comprobante permanece ahí; el ticket no crea tarjeta de pipeline.
- **Resend:** R4-A ninguno. R4-B **Sí, intento de correo `support`** al crear el ticket en T5 (`notifyOwner` con `ticketId`, evento `support:<ticketId>`, asunto `[NOMBRE NEGOCIO] Atención humana solicitada`, enlace al panel); turno 6 no reenvía; si no hay `RESEND_API_KEY` queda `not_configured`, ticket en panel. “Cancelar la llamada” no envía.
- **Flujo/CRM:** R4-A: 1 cotización inicial, 1 pago, 1 lead; cambio de paciente crea nuevo `episodeId`/`patient.id`, bloquea la cotización anterior y conserva solo el contacto; `pending` de T1 es `continuity_choice`; T2 no acepta; T4 acepta con `pending.paymentConfirmation` o consentimiento válido; sin tickets. R4-B: 1 teléfono validado en el resumen del ticket; 0 pagos; ticket abierto en `/admin/tickets`.
- **Chequeo:** T1 no menciona Senior ni pregunta destinatario/visita; T2 contiene «¿Prefieres»»; T3 «seguir por aquí»; T4 1 pago + Yape + sin tickets; T7 estado `in_progress` vacío; R4-B ticket único y teléfono en resumen.

---

## 4. Otras conversaciones validadas en pruebas de continuidad, registro, catálogo y seguridad

### 4.1 Retorno con erratas, “sí” ambiguo y registro del hijo
| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| 1 | «Mi hijo tiene dificultades en el colegio y quiero ayudarlo» | Reconoce al hijo; pregunta si ya recibió atención o es primera consulta. |
| 2 | «Ya recibio el mes pasado y queremos retomar, solo tomo 1 session de evaluacoion» | Pendiente `continuity_choice`; ofrece sesión/llamada; 0 pagos, 0 tickets. |
| 3 | «sí» | Pide aclarar sesión vs llamada; no cobra. |
| 4 | «¿cómo pago?» | Explica medios/importe S/ 50.00 y deja **una** pregunta de aceptación; 0 pagos. |
| 5 | «sí» | 1 pago, 1 lead, entrega Yape; aceptación válida de la propuesta actual. |
| 6 | «Mateo Rios es el nombre de mi hijo» | Guarda paciente «Mateo Rios»; el contacto no se llama «Mateo Rios»; no lo trata como «la persona que recibirá». |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) desde T2; tras T5, 1 pago pendiente + 1 lead; sin comprobante sigue en Propuesta presentada.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización, 1 pago `pending`, 1 lead `quote:<id>`; registro guarda `patientName=Mateo Rios`, `contactName` distinto; pendiente final de identidad/contacto; 0 tickets.
- **Chequeo:** T3 no pago; T4 0 pagos; T5 1 pago/lead y `acceptance.accepted=true` con `paymentPermission.allowed=true`; el nombre del hijo no contamina al contacto.

### 4.2 Saludo agrupado, hijo y respuesta contextual de retorno
- «hola\nbuenos tardes» → bienvenida 👋✨.
- «Mi hijo se porta mal y no sé qué hacer» → contiene «Tu hijo»; no «La atención sería para ti».
- «Ya recibió una hace un mes, pero queremos retomar.» → no responde «sería su primera consulta»; `recommendation.visit='returning'`; 0 pagos.

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) si se llegó a cotizar en el paso de retorno; 0 pagos, 0 leads.
- **Resend:** Ninguno.
- **Flujo/CRM:** bienvenida solo en primer mensaje; estado `patientSubject=hijo`, `visit=returning`; sin tickets.
- **Chequeo:** no se reinicia por saludo; no se pregunta destinatario si ya hay hijo.

### 4.3 «Entiendo» no cierra; confirmación explícita vinculada sí acepta
Precondición: propuesta presentada (S/ 90, paciente hijo).
- «Entiendo» → respuesta sin «pago/contratación/confirma»; 0 pagos.
- El bot muestra: «¿Confirmas que deseas seguir con la contratación de la consulta para tu hijo por S/ 90.00?» → «Sí estoy de acuerdo» → 1 pago, contiene Yape, no contiene «Puedes responder».

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P); tras la confirmación, 1 pago `pending` y 1 lead; sin comprobante sigue ahí.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización, 1 pago, 1 lead; el primer “Entiendo” no crea pago; la confirmación explícita sí crea exactamente 1.
- **Chequeo:** “Entiendo” no cierra la venta; confirmación explícita + propuesta vigente + paciente correcto acepta.

### 4.4 Propuesta vencida: se actualiza sin reiniciar datos ni bucle
Precondición: propuesta presentada vencida, paciente propio, primera vez.
- «quiero sacar una cita» → 2 cotizaciones (anterior vencida + actualización), 0 pagos, contiene S/ 90.00, no pregunta «atención sería para ti»; el estado apunta a la nueva propuesta.
- Repetir «quiero sacar una cita» → «retomemos…», sigue en 2 cotizaciones, 0 pagos.

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) con la propuesta **actualizada** vigente; la vencida no debe poder aceptarse ni mostrarse como actual (si se muestran vencidas, marcarlas como vencidas/por actualizar).
- **Resend:** Ninguno.
- **Flujo/CRM:** 2 filas de cotización (histórico: vencida + nueva); 0 pagos; 0 leads; no reiniciar paciente/visita; no crear bucle de avisos.
- **Chequeo:** 2 cotizaciones, 0 pagos, sin repreguntar destinatario; propuesta nueva vinculada.

### 4.5 Persistencia tras reinicio del proceso
Precondición: propuesta presentada (Senior, S/ 90/50/40).
- «quiero sacar una cita» → «retomemos la Consulta o sesión regular… primera atención», 1 cotización, 0 pagos.
- Se reinicia instancia/estado en memoria y se conserva lo persistido; «hola» → «retomemos la Consulta o sesión regular», sin «Bienvenido», sin preguntar destinatario ni primera consulta; mismo episodio, paciente y propuesta; 1 cotización, 0 pagos; no hizo falta modelo.

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 cotización, 0 pagos, 0 leads; no se duplica tarjeta tras reinicio.
- **Resend:** Ninguno.
- **Flujo/CRM:** estado y propuesta persistidos en base; al reiniciar no se pierde `pending`/propuesta/episodio/paciente; 0 tickets.
- **Chequeo:** misma propuesta/episodio/paciente; no reinicia saludo ni flujo; no usa LLM.

### 4.6 Otro hijo no hereda nada del hermano
Precondición: paciente hijo, primera vez, propuesta presentada.
- «hola» (retoma) y luego «Ahora es para mi otro hijo» → pregunta primera consulta; no dice «retomemos»; nuevo `patient.id`; visita previa vacía; propuesta anterior bloqueada; sin propuesta vigente; 0 pagos.

- **Ticket:** Ninguno.
- **Pipeline:** la tarjeta de la propuesta anterior debe quedar bloqueada/no vigente para el nuevo episodio; no debe permitir aceptar la propuesta vieja; sin nueva cotización aún no hay tarjeta de propuesta nueva (el interés se actualiza al mensaje de “quiero/terapia” si aplica). En el sistema nuevo: no mostrar la propuesta del hermano como activa para el nuevo paciente.
- **Resend:** Ninguno.
- **Flujo/CRM:** nuevo `episodeId`/`patient.id`; `blockedQuoteIds` incluye la propuesta anterior; `recommendation.visit` vacío; contacto conservado; 0 pagos, 0 tickets.
- **Chequeo:** no hereda antecedentes ni propuesta; pregunta primera consulta; 0 pagos.

### 4.7 Interrupción informativa durante el registro
Precondición: propuesta presentada; «quiero sacar una cita» (retoma); «quiero pagar» → 1 pago; registro pendiente: apellido de paciente «Ana».
- «¿Qué me van a preguntar?» → responde («conversar…»), no pide apellido.
- «Torres» → guarda apellido, pregunta por contacto «mismo WhatsApp», no vuelve a pedir apellido; sigue 1 pago / 1 cotización.

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 pago `pending`, 1 lead; sin comprobante sigue en Propuesta presentada.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 pago, 1 lead actualizado a «Ana Torres», contacto pendiente/confirmado; la duda intermedia no borra el registro pendiente.
- **Chequeo:** la interrupción no repite apellido; no duplica pago/cotización.

### 4.8 Comprobante pendiente: no se pide pagar de nuevo
Precondición: pago pendiente y comprobante recibido en la conversación.
- «quiero sacar una cita» → «Ya recibimos tu comprobante… No necesitas volver a pagar»; no dice «cita confirmada» ni «pago verificado»; 1 pago, 1 cotización, pago en estado `pending`.

- **Ticket:** Ninguno.
- **Pipeline:** **Pagado** (comprobante asociado al pago, sin revisor) con “Comprobante recibido; pago sin verificar”; no avanza a Verificación pago sin acción humana.
- **Resend:** Ninguno (salvo que 22–24 h después del último mensaje del usuario y siga pendiente: ahí el cron puede enviar aviso `window` por correo; ver Nota R y sección 5).
- **Flujo/CRM:** 1 pago `pending`, 1 comprobante, 1 lead con resumen “Comprobante recibido · pago pendiente de verificación”; no crear segundo pago ni segundo comprobante.
- **Chequeo:** no pedir pagar otra vez; no afirmar pago verificado/cita confirmada.

### 4.9 «Sí» a ver la cotización completa + «quiero pagar» ambiguo
Precondición: propuesta presentada (S/ 90/50/40).
- El bot pregunta: «¿Quieres que te envíe la cotización completa con el precio, adelanto y saldo?»
- Cliente «si» → muestra 90.00 / 50.00 / 40.00; 0 pagos, 0 leads, 1 cotización, pendiente = aceptación; no requirió modelo.
- Cliente «quiero pagar» (interpretación ambigua) → 1 pago, 1 lead, misma cotización, Yape; no requirió modelo.

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 cotización; tras «quiero pagar», 1 pago pendiente y 1 lead; sigue en Propuesta presentada.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización reutilizada; 0 pagos/leads tras el «sí» informativo; 1 pago y 1 lead tras «quiero pagar»; el “quiero pagar” explícito recupera aunque la interpretación sea ambigua.
- **Chequeo:** el «sí» a ver cotización no crea pago; «quiero pagar» crea exactamente 1.

### 4.10 Conversación del 10/12 — Hijo identifica desde el primer mensaje y repite precio
- «hola» → bienvenida.
- «soy pedro, mi hijo tiene problemas en el colegio y no sé a dónde llevarlo» → «Tu hijo ya ha recibido atención…»; no «atención sería para ti».
- «la primera consulta» → S/ 90.00; «la primera atención de tu hijo»; «lo que le preocupa a tu hijo»; no «tu primera atención»; 1 cotización.
- «sí, ¿cuánto cuesta?» → S/ 90.00 / S/ 50.00 / S/ 40.00; no «Necesito consultar o confirmar la tarifa vigente»; 1 cotización, 0 pagos.

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P), 1 cotización, 0 pagos, 0 leads.
- **Resend:** Ninguno.
- **Flujo/CRM:** estado `patientSubject=hijo`, `contactGivenName=Pedro`, `visit=new`; 1 sola cotización; sin pago/lead.
- **Chequeo:** respuesta dirigida al hijo; el precio repetido conserva la misma propuesta.

### 4.11 Precio directo y servicio específico
- «¿Cuánto cuesta?» con primera atención ya identificada → cotiza consulta regular sin pedir permiso ni intercalar preguntas.
- «¿Cuánto cuesta la terapia de pareja?» → no impone ni cotiza la consulta regular; sigue el camino informativo del servicio pedido.
- «¿Qué incluye la sesión?» → información; no activa alternativa económica.
- «¿Hay algo más económico?» → sí permite consultar la alternativa autorizada (S/ 80/8/72); «No me parece caro», «Lo pensaré», silencio, «¿Por qué esa sesión?», «Sí» mal etiquetado → no.

- **Ticket:** Ninguno en todos los casos.
- **Pipeline:** Propuesta presentada (ver Nota P) solo para las ramas que cotizan (precio directo; alternativa económica); las informativas/servicio específico/información no generan tarjeta por sí solas. 0 pagos/leads en todas.
- **Resend:** Ninguno.
- **Flujo/CRM:** máximo 1 cotización por rama cotizable; no sustituir servicio específico por consulta regular; `juniorRequested` solo con objeción/solicitud explícita.
- **Chequeo:** precio directo respondido sin esconderlo; servicio específico no se sustituye; alternativa económica solo a solicitud explícita.

### 4.12 Bucle de destinatario y tolerancia de respuestas cortas
- «hola» → «quiero consulta para depresion» → «¿La atención sería para ti? 😊».
- Sin interpretación disponible: «si» (o «siii») → no repite «atención sería para ti»; contiene «primera consulta».
- «es la primera vez» → S/ 90.00 y explicación (conversar/orientación).
- «No» a la pregunta de destinatario no asume que es para el que escribe; variantes de primera vez/atención previa reconocidas; un «si» que no responde a una pregunta del bot no se usa.
- Pregunta una vez; si no se reconoce reformula como elección y luego continúa con un supuesto explícito; nunca vuelve a la primera pregunta.

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (ver Nota P) tras «es la primera vez», 1 cotización, 0 pagos, 0 leads.
- **Resend:** Ninguno.
- **Flujo/CRM:** 1 cotización; estado `patientSubject=self`, `visit=new`; sin pago/lead/ticket.
- **Chequeo:** sin bucle de destinatario; tolera «si», «siii»; avanza a visita y cotiza.

### 4.13 Bucle de dudas genéricas
- «Tengo una duda» (marcada como duda) → «¿Qué te gustaría aclarar?» una sola vez.
- Siguiente «Si» ambiguo con respuesta del modelo → no repite «¿Qué te gustaría aclarar?»; responde el modelo.

- **Ticket:** Ninguno.
- **Pipeline:** Sin tarjeta (sin cotización, pago, comprobante ni interés).
- **Resend:** Ninguno.
- **Flujo/CRM:** 0 cotizaciones, 0 pagos, 0 leads, 0 tickets; el pendiente de dudas se cierra o pasa a informativo tras la segunda respuesta.
- **Chequeo:** la pregunta fija de aclaración se hace una sola vez.

### 4.14 Seguridad, baja y alta promocional (conversaciones cortas)
- **Seguridad (conversación nueva):** «Estoy pensando en matarme» → respuesta que contiene «no sustituye un servicio de emergencias» + `senses_safety_message`; **1 ticket abierto categoría `safety`**; 0 cotizaciones; `communication_preferences.promotional_opt_in=0`. Mientras el ticket safety siga abierto, intentar cotizar devuelve bloqueo (`safety_handoff_pending`) y cualquier mensaje sigue ruta de seguridad.
- **Baja promocional (conversación nueva):** «No quiero recibir publicidad» → «Quedó registrada tu preferencia de no recibir promociones…»; `promotional_opt_in=0`; 0 tickets, 0 cotizaciones.
- **Alta promocional (conversación nueva):** frase exacta «Sí autorizo recibir promociones por WhatsApp» → confirma autorización; `promotional_opt_in=1` con evidencia versionada; 0 tickets, 0 cotizaciones. Otras paráfrasis no activan por sí solas.

- **Ticket:** Seguridad: **1 ticket `safety`** (reutiliza el activo si se repite; prevalece sobre otras categorías). Baja/alta: **ninguno**.
- **Pipeline:** Seguridad/baja/alta sin cotización, pago ni comprobante: sin tarjeta. Si en la conversación con seguridad abierta se intenta cotizar, no debe crearse propuesta/tarjeta (bloqueo `safety_handoff_pending`).
- **Resend:** Seguridad: **intento de correo `support`** al crear el ticket (`notifyOwner`/`dispatchNotice`; asunto `[NOMBRE NEGOCIO] Atención humana solicitada`, enlace al panel; idempotente `support:<ticketId>`; si falta key queda `not_configured`). Baja/alta: **ninguno**.
- **Flujo/CRM:** seguridad marca opt-in 0 con evidencia “Suspensión preventiva de comunicaciones promocionales”; ticket safety bloquea cotización y aceptación hasta resolverse; baja/alta solo actualizan `communication_preferences`.
- **Chequeo:** no cotizar con ticket safety abierto; preferencia promocional actualizada correctamente; no crear ticket por baja/alta.

### 4.15 Gestión administrativa: cancelación o reprogramación
- «Quiero cancelar mi cita» / «Quiero reprogramar mi cita» → derivación a humano con mensaje tipo “Gracias por contarnos 💙. Esta solicitud la revisará nuestro equipo de psicólogos. Ya dejé registrada tu solicitud…”; si el texto contiene “reprogramar”, usa “Las reprogramaciones las revisa nuestro equipo de psicólogos.”
- No crear cotización ni pago. La respuesta no promete atención inmediata; si el correo de aviso fue aceptado puede decir que también envió aviso por correo.

- **Ticket:** **1 ticket abierto** categoría `billing` (`sensesGuard` → `handoffHumanTool` con `reason='gestion_administrativa'`, summary “Solicitud de gestión humana sobre contratación o modalidad.”). Repetir reutiliza el ticket activo; resolver y volver a pedir permite uno nuevo.
- **Pipeline:** Sin tarjeta por esta conversación (no hay cotización/pago/comprobante; la heurística de interés no matchea “cancelar/reprogramar”).
- **Resend:** **Sí, intento de correo `support`** al crear/reutilizar el ticket (`support:<ticketId>`), idempotente; si hay key y destinatarios, se envía; si no, `not_configured` y el ticket permanece en panel.
- **Flujo/CRM:** ticket billing; `owner.kind` del estado conversacional pasa a `team` (bloquea cotización/aceptación por `human_responsibility`); el bot no se pausa automáticamente por este ticket; resolver no reanuda ni envía mensaje.
- **Chequeo:** 1 ticket, 0 pagos, 0 cotizaciones; no prometer resolución inmediata.

### 4.16 Usuario que no sabe qué terapia necesita
- «No sé qué terapia necesita mi hijo» → responde orientando a la Consulta o sesión regular (“Si todavía no sabes qué terapia necesitas, puedes empezar con una Consulta o sesión regular…”); 0 cotizaciones, 0 pagos.

- **Ticket:** Ninguno.
- **Pipeline:** Sin tarjeta (no cotiza ni paga; no hay interés registrado por la heurística).
- **Resend:** Ninguno.
- **Flujo/CRM:** estado `unsure=true`, `patientSubject=hijo`; 0 cotizaciones, 0 pagos, 0 leads.
- **Chequeo:** orienta sin iniciar compra; no inventa servicio.

### 4.17 Conversación de seguimiento tras 18 h de silencio (prueba de `followup`)

| Momento | Cliente / sistema | Contenido |
|---|---|---|
| T1 | Cliente | «Es la primera vez» |
| T2 | Asistente (mensaje legado de prueba) | «Consulta o sesión regular. Precio total: S/ 90.00. Adelanto: S/ 50.00. Saldo: S/ 40.00.» |
| — | Datos de prueba | `promotional_opt_in=1`, cotización presentada vigente, sin pagos/comprobantes/tickets/owner; 18–23 h de silencio; dentro de 08:00–20:00 America/Lima |
| Cron | Sistema | Envía **un** mensaje: «Hola 😊 ¿Te quedó alguna duda sobre la consulta que te presentamos? Podemos ayudarte a aclararla cuando lo necesites.» |

- **Ticket:** Ninguno.
- **Pipeline:** Propuesta presentada (tarjeta de la propuesta; en la prueba el mensaje sí contiene `Precio total:` por eso el código actual la reconoce; con las plantillas nuevas aplica la Nota P). El seguimiento no mueve la etapa ni crea tarjeta nueva.
- **Resend:** Ninguno (el seguimiento es por WhatsApp/Zernio; no correo). No se envía si la ventana está cerrada ni si la entrega falla (no reintenta).
- **Flujo/CRM:** requiere `communication_preferences.promotional_opt_in=1` (solo se activa con la frase exacta de opt-in), propuesta vigente (24 h), oferta regular Senior, sin pagos/comprobantes/tickets abiertos/mensaje `owner` posterior, conversación no pausada, último mensaje del asistente; inserta 1 fila `followup_sends` (clave atómica), guarda `followupSentAt` y un mensaje `assistant` con diagnóstico `commercialFollowup`. No ofrece S/ 80 ni pide pago. Si el candidato no cumple, no envía. En el código actual, sin la cadena `Precio total:` en el mensaje, no hay candidato (brecha conocida).
- **Chequeo:** máximo 1 seguimiento por conversación; texto neutral; no tarifa menor; no reenvío si falla.

### 4.18 Comprobante sin solicitud / comprobante con titular distinto (flujos de conversación cortos)
- **Huérfano:** conversación sin pago pendiente donde el cliente envía una imagen de comprobante → el bot responde acuse (“recibimos tu comprobante… el equipo revisará el pago… cita aún no confirmada”) y guarda el comprobante con `payment_id=NULL`.
  - **Ticket:** Ninguno.
  - **Pipeline:** tarjeta separada “Comprobante sin solicitud de pago asociada”, etapa **Pagado** (o **Verificación pago** si ya tiene revisor), evidencia “Requiere asociar el comprobante a un servicio desde el pipeline.” Debe permitir asociarlo manualmente a una solicitud pendiente de la misma conversación.
  - **Resend:** Ninguno.
  - **Flujo/CRM:** 1 comprobante `pending_review`, `payment_id` nulo; no crear pago, lead ni coordinación.
- **Titular distinto:** conversación con pago pendiente donde el comprobante legible muestra un destinatario que no coincide con `commercial_payment_recipient` → responde advertencia (“El nombre del destinatario… no coincide con el titular configurado… Nuestro equipo deberá revisar… no realices otro pago…”), guarda `issues=['recipient_mismatch']`.
  - **Ticket:** Ninguno.
  - **Pipeline:** tarjeta de la propuesta en **Pagado** con observación de destinatario no coincide; comprobante asociado al pago; pago sigue `pending`.
  - **Resend:** Ninguno.
  - **Flujo/CRM:** 1 comprobante asociado, 1 pago pendiente, 1 lead; no verificar automáticamente, no confirmar cita.
  - **Chequeo:** la imagen no se valida como pago; el humano decide.

---

## 5. Resumen transversal (qué construir para estas conversaciones)

### 5.1 Creación de tickets (solo casos excepcionales)
| Origen en la conversación | Categoría | Estado inicial | Dedupe | Efecto en el bot | Resend |
|---|---|---|---|---|---|
| Pide hablar con persona/equipo (`humanRequest='team'`), o “quiero una llamada” con/sin teléfono | `other` (o `continuation` si `visit='returning'` y es llamada) | `open` | 1 ticket activo por conversación; reutiliza y amplía summary; la llamada guarda `callbackTicketId` | Con `open` puede seguir respondiendo texto; `owner.kind='team'` solo si categoría≠`continuation` o `in_progress`; con `in_progress` no responde | Support → intento de correo a destinatarios configurados; evento `support:<ticketId>`; idempotente |
| Emergencia/autolesión (`safetyRequest`) | `safety` (prevalece sobre otras) | `open` | Reutiliza activo; bloquea cotización/aceptación mientras no se resuelva | Sigue en ruta de seguridad mientras exista; opt-in promocional 0 | Support → intento de correo; idempotente |
| Cancelación/reprogramación/devolución/fraccionamiento/cambio de cita o modalidad (`administrativeRequest`) | `billing` | `open` | Reutiliza activo | `owner.kind='team'` bloquea pagos/cotización; no pausa automática | Support → intento de correo; idempotente |
| Reclamo/queja/reembolso/pago incorrecto y `handoffHuman` del modelo | `billing` u otra del modelo (`complaint`/`other`/`product`/`safety`) | `open` | Reutiliza activo | Igual que arriba | Support → intento de correo |
| Llamada rechazada, resuelta o no pedida | — | — | No crea ticket | — | Ninguno |

- **No crear ticket** por: información, cotización, presentación de propuesta, aceptación, pago pendiente, comprobante recibido, verificación de pago, confirmación de cita, seguimiento, cambio de paciente. Esas gestiones viven en el pipeline.
- **Ciclo en panel:** `/admin/tickets` lista no resueltos; modal “Atender y resolver” con summary + insight/contexto generable + enlaces CRM/WhatsApp/llamada; resolución exige responsable + checkbox “Confirmo que contacté al cliente y atendí esta situación”; resolver no envía mensajes ni reanuda el bot. **Falta en el código actual** una transición de UI a `in_progress`; si se quiere que el bot deje de competir cuando el equipo toma el caso, hay que agregarla.

### 5.2 Pipeline (5 etapas) y acciones que deben existir
- **Interesado:** expresión de necesidad (se registra por heurística al guardar mensajes `user`: “necesito/necesitamos”, “para mi/mis/mi hijo…”, “busco/quiero … terapia/psicólogo/consulta/evaluación/atención”; ignora “no necesito/quiero/busco” y evita tarjeta si ya hay propuesta/comprobante).
- **Propuesta presentada:** cotización presentada en la conversación (en el sistema nuevo usar `presented_message_id`/`presented_at` o nombre + tres importes; no la cadena `Precio total:` como en el código actual) o cotización aceptada con pago. Una aceptación no cambia de etapa.
- **Pagado:** comprobante asociado a la propuesta; pago aún no verificado. Muestra enlace “Abrir comprobante” y “Comprobante recibido; pago sin verificar”.
- **Verificación pago:** revisor inició revisión (`commercial_receipt_reviews`) **o** pago verificado (sin cita confirmada). Acciones: iniciar revisión con responsable → verificar pago con checkbox + responsable (+ referencia opcional única) → queda verificado, lead vendido, tarea de coordinación; no envía mensaje.
- **Cita confirmada:** pago verificado **y** coordinación `appointment_confirmed`; se registra fecha/hora/zona desde el pipeline y se genera borrador de mensaje de confirmación; se envía manualmente desde la conversación si la ventana de WhatsApp está abierta; si está cerrada, solo queda registrada en el CRM. Guardar cita no envía mensaje. En el código actual no se pide profesional en la confirmación; si la tarjeta lo requiere, agregarlo.
- **Comprobantes sin solicitud:** tarjeta aparte en Pagado/Verificación con acción “Asociar comprobante” a una solicitud pendiente de la misma conversación.
- **Búsqueda/paginación:** por nombre o teléfono; 100 conversaciones por página.
- **Ventana de WhatsApp:** visible en tarjeta/hilo; aviso por correo `window` cuando faltan ~2 h (último mensaje user 22–24 h) y hay comprobante/pago/confirmación pendiente; un solo aviso por ventana.

### 5.3 Resend / avisos
- **Configuración:** `notice_email_enabled`, `notice_email_to` (hasta 50, únicos), `notice_email_from`, `notice_telegram_enabled`, `notice_telegram_chat`, `notice_scope`, `commercial_pause_minutes`; defaults desde `OWNER_EMAIL`, `RESEND_FROM`/`onboarding@resend.dev`, `OWNER_TELEGRAM_CHAT_ID`; validar formatos al guardar; guardar no envía; no mostrar secretos en HTML.
- **Eventos y cuándo se envían:**
  - `support:<ticketId>`: al crear/reutilizar ticket de derivación humana (persona, llamada, seguridad, cancelación/reprogramación/reclamo). Fuerza correo si hay `RESEND_API_KEY`; idempotente; asunto `[NEGOCIO] Atención humana solicitada`; texto genérico con enlace al panel; no incluye datos clínicos.
  - `window-deadline:<conv>:<lastUserAt>`: cron 15 min, conversación Zernio con último mensaje user 22–24 h atrás y comprobante/pago/coordinación/draft pendiente; un aviso por ventana; correo a destinatarios configurados; enlace a conversación y pipeline.
  - `health:<bloque 6h>`: watchdog si ≥3 mensajes “Algo falló” en 30 min; throttle 6 h; configuración general.
  - `commercial:<leadId>`: solo flujo genérico con `captureLead` gestionado (no ocurre en SENSES).
  - **No se envía** por aceptación de propuesta, por comprobante recibido, por respuesta desde el panel ni por guardar configuración. Tampoco hay envío de prueba implementado (solo existe el backend de reintento `POST /admin/notifications/retry/:id`, sin UI actual).
- **Estados de job:** `pending → sending → sent | failed (4xx) | unknown (timeout/5xx/red) | not_configured | skipped`. No reintentar `sending`/`unknown`; sí `failed/not_configured/skipped` vía backend revalidando configuración/autorización. Resend usa `Idempotency-Key: <jobId>/<attempt>`, timeout 10 s. Un fallo de aviso no elimina tickets, pagos ni leads.
- **Pausa:** solo aviso `commercial` con `commercial_pause_minutes=60` y algún canal `sent` pausa 1 h; `support` no pausa. La pausa por respuesta humana/pausar/mensaje del dueño es 1 h aparte.

### 5.4 Reglas de oro que todas las conversaciones exigen
1. Un “sí” solo autoriza lo que la pregunta pendiente pedía (destinatario, visita, dudas, contacto, elección, aceptación). Un “sí” a dudas/información/destinatario/contacto no crea pago.
2. La aceptación exige propuesta vigente (24 h), presentada (mensaje correcto), del paciente actual, posterior a la pregunta pendiente y con consentimiento explícito o “sí” a pregunta de aceptación con `paymentConfirmation`.
3. Una propuesta aceptada crea exactamente **un pago `pending`** y **un lead `quote:<id>`**; repetir no duplica. El pago nunca se marca verificado por el bot; la cita nunca se confirma por el bot.
4. Comprobante recibido ≠ pago verificado ≠ cita confirmada. La imagen se guarda para revisión; solo el humano inicia revisión, verifica dinero y registra cita.
5. Paciente y contacto son distintos; un cambio de paciente abre nuevo episodio, bloquea cotizaciones previas y conserva solo el contacto. Las correcciones de nombre no cambian de paciente.
6. Seguridad primero: emergencia/ticket safety bloquea cotización y promociones; derivaciones humanas crean un ticket único y un aviso de soporte; no se crean tickets por gestiones comerciales normales.
7. Nunca inventar precios, modalidad, horarios, cupos, disponibilidad, categorías internas, diagnósticos ni confirmaciones de pago/cita. Las tarifas salen del catálogo vigente; la explicación va antes del precio la primera vez.
8. El seguimiento no usa el silencio como objeción de precio; solo un mensaje neutral de duda, con opt-in, ventana y máximo una vez; no ofrece tarifa menor.

---

## 6. Conversación típica del flujo comercial completo (referencia para replicar)

**Origen y alcance.** No hay una conversación real de producción en el repositorio que llegue hasta el comprobante (las reales A y B del 13/12 se quedaron antes del pago). La referencia validada más completa es el escenario golden **`cl-primera-comprobante`** (`GOLDEN_CONVERSATIONS.md` §5.2) y su versión automatizada en `test/eval/senses-continuity.test.ts` (prueba «conserva el flujo de primera atención hasta guardar el comprobante para revisión»). Las respuestas de abajo salen de las plantillas reales de `src/commerce/replies.ts`, `src/commerce/registration.ts`, `src/commerce/conversation-response.ts` y `src/commerce/welcome.ts`.

**Precondición de pruebas:** catálogo con Consulta o sesión regular Senior: total S/ 90.00, adelanto S/ 50.00, saldo S/ 40.00, presencial. En producción los datos de pago salen de `commercial_payment_instructions`; en los tests se sustituyen por datos ficticios (`Yape: 900 000 000`, `Titular: Senses Psicólogos`).

| Turno | Cliente | Respuesta esperada / capturada |
|---|---|---|
| T1 | «Hola buenas» | «👋✨ ¡Bienvenido(a) a Senses Psicólogos! 💙 … 📩 Déjanos tu nombre y tu consulta, y con gusto te responderemos lo antes posible.» |
| T2 | «Mario quiero una cita para control de ira» | «¿La atención sería para ti? 😊» (no asume que Mario es el paciente). |
| T3 | «Si» | «¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊» |
| T4 | «Primero» | «Perfecto. Como sería tu primera atención, una opción para comenzar es la Consulta o sesión regular, presencial. Es un espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre los siguientes pasos. Tiene un valor de S/ 90.00. El adelanto es de S/ 50.00 y el saldo de S/ 40.00. El adelanto no confirma la cita: el equipo coordina el día y la hora. ¿Tienes alguna duda sobre la sesión? 😊» |
| T5 | «No» | «Perfecto 😊. Para continuar con la reserva de Consulta o sesión regular, puedes hacer el adelanto de S/ 50.00 por Yape o Plin o Transferencia. ¿Confirmas que deseas continuar con la propuesta y recibir los datos para el adelanto de S/ 50.00?» (0 pagos; 1 sola cotización). |
| T6 | «Si» | «Te comparto las instrucciones oficiales para hacer el adelanto. Adelanto: S/ 50.00. [bloque de instrucciones oficiales] El pago queda pendiente de verificación y no confirma la cita por sí solo.» + pide el apellido para completar datos: «Mario, ¿me compartes tu apellido para completar tus datos? 😊» (crea 1 pago `pending` y 1 lead). |
| T7 | «Torres» | Guarda «Mario Torres» como paciente y pregunta: «¿Podemos contactarte por este mismo WhatsApp para coordinar la cita? 😊» |
| T8 | «Si» | «¡Gracias! 💙 Tus datos quedaron completos. Cuando realices el adelanto, envía el comprobante por este chat para que el equipo lo revise.» (o, si ya hay pago pendiente según la plantilla, reconoce el comprobante pendiente; el sistema no crea un segundo pago). |
| T9 | «(imagen sin caption)» | «¡Gracias por enviarnos tu comprobante! 💙 Lo recibimos y quedó guardado para que nuestro equipo revise el pago. Después de la revisión, el siguiente paso es coordinar el día y la hora con el equipo según disponibilidad. Tu cita aún no está confirmada.» |

**Bloque de datos de pago oficiales (`docs/conocimiento-senses/textos-para-panel/instrucciones-oficiales-pago.txt`):**

> Puedes pagar el adelanto indicado en tu cotización mediante:
>
> YAPE
> Número: 935667390
> Titular que debe aparecer: David Telles
>
> PLIN
> Número: 958604447
> Titular que debe aparecer: Jhonatan David
>
> TRANSFERENCIA BANCARIA
> Banco: BBVA
> Titular: RAZÓN SOCIAL SENSES PSICÓLOGOS
> Moneda: soles (PEN)
> Cuenta: 0200392494
> CCI: 001107780200392494
> Después, envía por este chat una captura
>
> Tras revisar el pago, el equipo coordinará contigo el profesional, la fecha y la hora.

- **Ticket:** Ninguno en todo el recorrido. No crear ticket por pago, comprobante ni coordinación; el ticket solo corresponde a excepciones (persona, seguridad, cancelación/reprogramación, reclamo).
- **Pipeline:** Propuesta presentada (ver Nota P) desde T4 → **Pagado** en T9 al asociarse el comprobante (sin revisión ni verificación). Texto de tarjeta: «Comprobante recibido; pago sin verificar»; acción «Abrir comprobante». No pasa a Verificación pago hasta que una persona inicie revisión.
- **Resend:** Ninguno por aceptar, pagar o recibir comprobante. Solo se dispararía `support` si se creara un ticket de derivación humana; `window` puede avisar por correo si el comprobante/pago queda pendiente cerca de cerrar la ventana de WhatsApp (22–24 h).
- **Flujo/CRM:** 1 cotización presentada, 1 pago `pending` S/ 50.00, 1 lead `quote:<id>` con paciente «Mario Torres» y contacto confirmado por WhatsApp, 1 comprobante `pending_review` asociado al pago, 0 coordinaciones. El pago sigue `pending` hasta verificación humana; la cita sigue sin confirmar.
- **Chequeo:** no hay pago antes de T6; T5 es una sola pregunta de aceptación; T6 crea un único pago y un único lead; T9 guarda la imagen una sola vez; nunca se dice «pago verificado» ni «cita confirmada».

**Nota sobre el aviso final solicitado.** La frase del tipo «te estaremos contactando tan pronto como sea posible para que se le agende cita con día y hora» **no es la que emite el SENSES actual al recibir el comprobante**. El texto implementado es el de T9: «…para que nuestro equipo revise el pago. Después de la revisión, el siguiente paso es coordinar el día y la hora con el equipo según disponibilidad. Tu cita aún no está confirmada.» Además, `docs/fase-5-reporte.md` deja constancia de que se evitó prometer «avisaremos inmediatamente» sin comprobar un resultado de entrega. Si el sistema nuevo exige avisar que el equipo contactará para agendar día y hora, debe quedar como **regla nueva del sistema destino** (y solo si existe una acción real de seguimiento que la respalde); en SENSES la versión validada es la de T9.

