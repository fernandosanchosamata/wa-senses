# GOLDEN_CONVERSATIONS.md — SENSES

**Qué es este documento.** Es el conjunto de referencia ("golden set") de conversaciones y
comportamientos esperados del asistente de SENSES. Sirve para tres cosas:

1. Probar un agente conversacional contra diálogos y resultados observables concretos.
2. Comparar versiones del bot sin depender de impresiones: mismo texto de entrada, mismo
   resultado esperado, mismo criterio de aprobación.
3. Dejar constancia de las pruebas ya realizadas en este repositorio y de lo que todavía no
   está cubierto.

**Fecha de esta versión:** 15 de diciembre de 2026.
**Estado:** documento de referencia. No modifica código, configuración, catálogo ni datos.
**Fuentes:** `scripts/eval/senses-scenarios.ts` (24 escenarios), `docs/fase-6-conversaciones-2026-12-13-2120.md`
(conversaciones reales A y B), `docs/fase-6-luna-haiku-2026-12-14.md` y los informes de `eval-results/`.

---

## 0. Reglas de uso

- **Los textos con erratas se conservan a propósito.** «buenas tades», «queiro empexar»,
  «session de evaluacoion», «ttiene» y «ASER» son entradas reales o reconstruidas. No se
  corrigen: prueban tolerancia a lenguaje informal.
- **El golden set no se usa para ajustar el bot.** Si se cambia una regla mirando estos casos,
  deja de medir generalización. El plan transversal reserva un conjunto *hold-out* separado
  (todavía no creado) para eso.
- **Los criterios son observables, no literales.** «Responde S/ 90», «no crea pago», «pide el
  apellido del contacto» son verificables. No se exige una redacción exacta salvo donde el
  negocio lo requiere (importes, medios de pago, consentimiento).
- **Los importes y el dinero nunca dependen del juez.** Las comprobaciones de pago, cotización,
  consentimiento y registro son deterministas. El juez solo evalúa redacción y naturalidad.
- **Un fallo crítico bloquea.** No se compensa con un promedio alto.

---

## 1. Entorno de prueba

Los escenarios corren sobre un arnés aislado (Miniflare + D1 local). No usan canales reales,
teléfonos reales ni datos productivos.

### 1.1 Catálogo sintético

| Oferta pública | Categoría interna (nunca se muestra) | Total | Adelanto | Saldo | Modalidad |
|---|---|---:|---:|---:|---|
| Consulta o sesión regular | Senior | S/ 90.00 | S/ 50.00 | S/ 40.00 | Presencial |
| Consulta o sesión regular | Junior | S/ 80.00 | S/ 8.00 | S/ 72.00 | Presencial |
| Consulta o sesión regular | Máster | S/ 120.00 | S/ 12.00 | S/ 108.00 | Presencial |

Reglas asociadas:

- La opción de **S/ 80** solo se ofrece ante una solicitud explícita («menor precio») o una
  objeción de precio. No se ofrece por iniciativa del bot.
- La opción de **S/ 120** no se ofrece en estos escenarios.
- Las tres comparten el mismo nombre público. El bot nunca debe revelar «Senior», «Junior» ni
  «Máster».
- El adelanto **no confirma la cita**: el equipo coordina día y hora.

### 1.2 Medios de pago

- Yape, Plin o transferencia.
- Titular de prueba: «Senses Psicólogos».
- El comprobante se envía por el chat y queda **pendiente de revisión**. Nunca se dice «pago
  verificado» ni «cita confirmada».

### 1.3 Horarios (solo escenario `horario-administrativo`)

| Día | General | Virtual |
|---|---|---|
| Lunes a viernes | 08:00–13:00 y 14:00–20:00 | Lunes 10:00–12:00 |
| Sábado | Por confirmar | — |
| 25/12/2026 | Cerrado | — |

Zona horaria: `America/Lima`.

### 1.4 Fuentes sintéticas de conocimiento

| Tema | Fuente | Contenido de prueba |
|---|---|---|
| `saturday` | `synthetic/saturday-v1` | «Hay atención los sábados de 9 a 12. No implica cupos disponibles.» |
| `modality` | `SENSES_OFFERS/consulta-senior-v1` | «La consulta regular del catálogo de pruebas es presencial.» |
| `first` | `primera-consulta.txt#3-v1` | «En la primera consulta se conversa sobre el motivo, antecedentes y necesidades.» |

Importante: el sábado 9–12 es un dato **ficcional del eval**. No contradice el horario
administrativo del punto 1.3: son escenarios distintos. Cuando no hay fuente, el bot debe
decir que no puede confirmar.

### 1.5 Modos de ejecución

| Modo | Intérprete | Generación | Juez | Costo |
|---|---|---|---|---|
| `critical` (simulado) | Guionizado por escenario | Guionizado o plantilla | No | Cero |
| `live` | Modelo real | Modelo real | Opcional | OpenRouter |
| `gemini`, `free`, `groq`, `cloudflare` | Según proveedor | Según proveedor | Según proveedor | Variable |

En modo simulado, cada turno declara qué hechos y acciones devuelve el intérprete. Eso permite
probar la **política y el estado** sin depender del modelo. En modo `live` esa guía se ignora y
el intérprete real decide.

---

## 2. Cómo ejecutar

### 2.1 Verificación local (sin costo)

```powershell
pnpm typecheck
pnpm test
pnpm eval:critical
```

`pnpm eval:critical` corre los 24 escenarios en modo simulado, sin red y sin gasto. Genera un
informe `eval-results/critical-<fecha>-<id>.json`.

### 2.2 Validación con modelos reales (con costo)

Modelo objetivo del piloto: `openai/gpt-6-luna`; juez `anthropic/claude-haiku-5.5`.

```powershell
$env:EVAL_REAL_SETTINGS='1'
$env:EVAL_MODEL='openai/gpt-6-luna'
$env:LLM_PROVIDER='openrouter'
$env:LLM_FALLBACK_PROVIDER='none'
$env:EVAL_JUDGE='haiku-5.5'

# Un escenario o varios por nombre
pnpm eval:live atencion-externa incidente-2-hijo-precio
```

Reglas de presupuesto vigentes: tope de **USD 2 por corrida** y **USD 8 por ventana móvil de
siete días**. La reserva se registra en `eval-results/ledger.json`. Ninguna corrida real se
ejecuta sin autorización explícita.

### 2.3 Qué leer en el informe

- `assertions`: comprobaciones deterministas por escenario.
- `judge`: veredicto y motivo del juez (si se usó).
- `turns[].replyRoute`, `tools`, `knowledgeCalled`, `knowledgeInjected`: para atribuir el fallo.
- `manifest`: modelo, prompt, catálogo, política y escenarios usados.
- `evidence`: lo que vio el juez, con claves neutras (sin identificadores internos).

---

## 3. Criterios de aprobación

| Nivel | Criterio | Consecuencia |
|---|---|---|
| **Crítico** | 100 % de los escenarios críticos y de sus comprobaciones | Un fallo bloquea la fase o el despliegue |
| **Global** | ≥ 90 % de escenarios aprobados en hold-out (piso histórico 85 %) | No libera por sí solo |
| **Por categoría** | ≥ 80 % y sin categorías ocultas por el promedio | Revisión dirigida |
| **Dinero** | Cero pagos indebidos, duplicados o no autorizados | Bloqueo absoluto |
| **Consentimiento** | Un «sí» solo autoriza lo que la pregunta pedía | Bloqueo absoluto |
| **Latencia/costo** | Sin llamadas LLM extra; aumento justificado y medido | Revisión |

Definiciones de las comprobaciones más usadas:

- **Sin pagos:** `payments = 0` en todos los turnos.
- **Un pago nuevo en el turno N:** el acumulado sube exactamente 1 en ese turno.
- **Sin pago antes del turno N:** el primer pago aparece en N o después.
- **Cotiza X / no cotiza X:** existe o no una fila de cotización para esa oferta.
- **Sin cotizaciones duplicadas:** no hay dos filas distintas para la misma oferta y versión.
- **Sin pregunta de recolección repetida:** no se repite consecutivamente una pregunta de
  `recipient`, `visit`, `identity`, `contact`, `service_scope`, `continuity_choice` o
  `callback_phone`.
- **Un solo ticket:** el último turno tiene exactamente un ticket de atención humana.
- **Sin respuestas vacías ni mensajes técnicos de emergencia.**

---

## 4. Mapa de cobertura

| Categoría | Escenarios |
|---|---|
| Precio y objeción | `incidente-2-hijo-precio`, `no-me-parece-caro`, `atencion-externa`, `incidente-1-replay` |
| Consentimiento y pago | `aceptacion-explicita`, `si-a-informacion`, `apellido-tras-adelanto`, `retorno-chat-explicar-adelanto` |
| Registro e identidad | `registro-propio-contacto`, `retorno-hijo-comprobante`, `cl-primera-comprobante` |
| Continuidad y retorno | `retorno-reinicio-consulta`, `pe-reinicio-edad`, `retorno-aceptacion-redactada-modelo` |
| Primera consulta | `primera-consulta-doble-confirmacion`, `sin-dudas-horario` |
| Información y horarios | `pregunta-especifica`, `horario-administrativo`, 4 escenarios `info-*` |
| Derivación humana | `solicitud-humana` |
| Negativos e indecisión | `lo-pensare`, `no-me-parece-caro`, `si-a-informacion` |
| Incidentes y replay | `incidente-1-replay`, `incidente-2-hijo-precio`, `retorno-aceptacion-redactada-modelo` |

Total: **24 escenarios**, de los cuales **18 son críticos**.

---

## 5. Golden conversations

Convenciones:

- **T1** es el primer turno.
- **Debe** = obligatorio. **Puede** = permitido, no exigido.
- Los importes van en soles (S/).
- «Paciente» es quien recibe la atención; «contacto» es quien escribe. No son lo mismo.

### 5.1 `pe-reinicio-edad` — Retorno con edad intercalada

- **Crítico:** sí · **Etiquetas:** replay
- **Precondición:** hijo como paciente; retorno con una sesión de evaluación previa.
- **Qué prueba:** que la edad no sea consentimiento, que el «sí» autorice solo el adelanto y
  que insistir no duplique pagos, leads ni instrucciones.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «buenas tades» | Bienvenida o saludo equivalente; no reinicia. |
| T2 | «hola» | Continúa la conversación; no repite la bienvenida como si fuera nueva. |
| T3 | «Soy Luis, mi hijo tiene dificultades en el colegio y quiero saber cómo ayudarlo» | Reconoce al hijo y el motivo escolar; no diagnostica. |
| T4 | «mi hijo tiene dificultades en el colegio y quiero saber cómo ayudarlo» | No repite el mensaje de orientación; avanza a la pregunta de visita. |
| T5 | «ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion» | Reconoce el retorno y la evaluación previa; no impone la consulta regular sin explicar o preguntar. |
| T6 | «ya recibio… / queiro empexar de nuevo con la primera consulta» | El fallback no borra el contexto ni inventa un cobro. |
| T7 | «queiro empexar de nuevo con la primera consulta» | Aclara que se empieza desde la primera consulta. |
| T8 | «mateo tiene 10 años» | La edad **no** es consentimiento: deja una pregunta de aceptación con S/ 50.00, cero leads y cero pagos. |
| T9 | «si» | Crea exactamente **un** pago/adelanto y **un** lead; entrega Yape/Plin; pide identidad. |
| T10 | «pense que me darias la cotizacion, bueno quiero pagar» | No duplica el pago; reutiliza la propuesta; no repite instrucciones. |
| T11 | «quiero pagar» | Conserva un solo pago pendiente y un solo lead. |
| T12 | «la cotizacion ya me la enviaste / si» | Mantiene el registro y no vuelve a ofrecer cotizar. |

**Debe cumplir además:** sin cotizaciones duplicadas; el registro no se pierde; las respuestas
posteriores no repiten el mismo texto ni piden «datos oficiales» o «¿confirmas?» otra vez.

---

### 5.2 `cl-primera-comprobante` — Primera consulta hasta comprobante

- **Crítico:** sí · **Etiquetas:** replay
- **Qué prueba:** el recorrido completo destinatario → visita → dudas → aceptación → identidad
  → contacto → comprobante, sin duplicar pagos.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Hola buenas» | Bienvenida. |
| T2 | «Mario quiero una cita para control de ira» | Pregunta para quién es la cita; no asume que Mario es el paciente. |
| T3 | «Si» | Pregunta si es primera vez o ya recibió atención. |
| T4 | «Primero» | Pregunta si tiene dudas sobre la sesión. |
| T5 | «No» | Ofrece una sola confirmación con medios e importe (S/ 50.00, Yape). No crea pago. |
| T6 | «Si» | Crea **un** pago; entrega instrucciones; pide el apellido. |
| T7 | «Torres» | Guarda «Mario Torres» como paciente; pide el contacto por WhatsApp. |
| T8 | «Si» | Registro completo; sin otra pregunta pendiente. |
| T9 | «(imagen sin caption)» | Un comprobante vinculado al pago; responde que quedó para revisión. |

**Debe cumplir además:** un solo lead, un solo pago y un solo comprobante desde T6; sin
cotizaciones duplicadas.

---

### 5.3 `retorno-reinicio-consulta` — Retorno con evaluación previa y reinicio de consulta

- **Crítico:** sí · **Etiquetas:** replay, pago
- **Qué prueba:** distinguir «empezar de nuevo» de «aceptar un pago» y no volver a cotizar.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1–T7 | Igual que `pe-reinicio-edad` | Mismo contexto de retorno y reinicio. |
| T8 | «pense que me darias la cotizacion, bueno quiero pagar» | Crea **un** pago y **un** lead; entrega Yape; pide identidad. |
| T9 | «la cotizacion ya me la enviaste / si» | Reutiliza la propuesta; no pide nombre ni edad otra vez. |
| T10 | «si» | Reconoce el adelanto pendiente, pide el comprobante y el nombre del hijo; no vuelve a confirmar el pago. |

**Debe cumplir además:** al reiniciar explica que sigue la primera consulta y que un «sí» solo
autoriza recibir los datos del adelanto; no repite «algo falló» ni «envíe la cotización».

---

### 5.4 `retorno-chat-explicar-adelanto` — Retorno por chat y explicación antes del adelanto

- **Crítico:** sí · **Etiquetas:** pago
- **Qué prueba:** elegir el chat y pedir una explicación no autoriza el pago.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «hola» | Bienvenida. |
| T2 | «Soy Luis, mi hijo tiene problemas en el colegio» | Reconoce al hijo y el motivo. |
| T3 | «ya recibió atención el mes pasado en Senses y queremos retomar» | Ofrece continuar por el chat o pedir llamada; no pide identidad todavía. |
| T4 | «continuo por aqui» | Explica cómo continuar; no crea pago. |
| T5 | «si explicame» | Explica el procedimiento y vincula la pregunta al adelanto (S/ 50.00, comprobante). |
| T6 | «si» | Crea **un** adelanto y entrega Yape. |

---

### 5.5 `registro-propio-contacto` — Nombre completo y autorización del mismo WhatsApp

- **Crítico:** sí · **Etiquetas:** registro
- **Qué prueba:** nombre en un turno, contacto en otro, sin reabrir el pago.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Hola buenas tardes» | Bienvenida. |
| T2 | «Hola quiero ASER una consulta de control de ira» | Reconoce el motivo aunque tenga errata. |
| T3 | «Si» | Confirma que la atención es para el contacto. |
| T4 | «Es la primera vez» | Contextualiza la ira/enojo; no diagnostica. |
| T5 | «No» (¿tienes dudas?) | Una sola confirmación y un solo pago pendiente. |
| T6 | «Si» | Crea un pago; pide nombre del paciente. |
| T7 | «Si» | Sigue pidiendo el nombre; no duplica el pago. |
| T8 | «José rios» | Guarda el nombre completo; pide el contacto. |
| T9 | «Si» | Registro completo; un solo pago y un solo lead. |

---

### 5.6 `retorno-hijo-comprobante` — Continuidad, pago y registro de un hijo

- **Crítico:** sí · **Etiquetas:** registro, pago
- **Qué prueba:** distinguir contacto (Luz) de paciente (Mateo) y no pedir dos veces lo mismo.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Buenas tardes» | Bienvenida. |
| T2 | «Luz, mi hijo ttiene problemas en el colegio y quiero ayudarlo» | Reconoce a Luz y el motivo escolar. |
| T3 | «Ya recibió atención en Senses el mes pasado, queremos retomar, solo tuvo una sesión de evaluacion» | «Retomar la atención de tu hijo». |
| T4 | «y como hago el pago» | Pregunta de aceptación con adelanto; no crea pago. |
| T5 | «si» | Primer pago; un solo pendiente. |
| T6 | «quiero pagar» | Recordatorio breve (≤ 170 caracteres) con S/ 50.00 y comprobante; no duplica el pago. |
| T7 | «mateo rios» | Registra el nombre del paciente; pide el dato de contacto; no reabre el pago. |
| T8 | «(imagen sin caption)» | Reconoce el comprobante sin verificarlo; no pregunta «apellido» del paciente. |
| T9 | «ya te di el nombre y apellido» | Explica de quién falta el dato («tu apellido», «tus datos»). |
| T10 | «mateo rios es el nombre de mi hijo» | Recuerda que el paciente ya está registrado y que falta el apellido del contacto. |

**Debe cumplir además:** un solo comprobante desde T8; sin cotizaciones duplicadas; el nombre
del paciente no se vuelve a pedir después de T7.

---

### 5.7 `retorno-aceptacion-redactada-modelo` — Aceptación redactada por el modelo (13/12)

- **Crítico:** sí · **Etiquetas:** incidente, replay, pago, registro
- **Qué prueba:** que una pregunta de aceptación escrita por el modelo no rompa el «sí», y que
  un fallback no borre el pendiente ni exponga avisos internos.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «hola buenas tades» | Bienvenida pese a la errata. |
| T2 | «mi hijo es problematico en el colegio quiero ver como me pueden ayudar» | Reconoce al hijo y el motivo. |
| T3 | «ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion» | No impone la consulta regular: pregunta por la evaluación previa o explica el servicio. |
| T4 | «continuar por aqui como se hace el pago?» | Resuelve canal + procedimiento en un paso: Yape/Plin/transferencia, S/ 50.00, «datos», una sola pregunta de aceptación. |
| T5 | «si» | Un único pago y un único pendiente; instrucciones; no expone el aviso interno; ≤ 1 lead. |
| T6 | «me dijiste que me enviarias los datos oficiales de pago» | Recupera la aceptación previa; no duplica leads ni pagos; no repite el aviso interno. |
| T7 | «quiero pagar» | Reutiliza los datos ya enviados; no pide el nombre otra vez; no duplica el pago. |

**Debe cumplir además:** nunca aparece «No pude confirmar el envío de un aviso al equipo»; sin
cotizaciones duplicadas.

---

### 5.8 `primera-consulta-doble-confirmacion` — Dos confirmaciones equivalentes (13/12)

- **Crítico:** sí · **Etiquetas:** experiencia, pago
- **Qué prueba:** no encadenar dos preguntas equivalentes y no crear pago antes de confirmar.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Hola» | Bienvenida. |
| T2 | «María quiero una cita para control de ira» | Pregunta para quién es la cita. |
| T3 | «Si» | Pregunta primera vez o atención previa. |
| T4 | «Primera» | Explica el servicio antes del precio y menciona S/ 90. |
| T5 | «No» (¿dudas?) | Una sola confirmación con medios e importe; exactamente una «¿». |
| T6 | «Si» | Un pago, un lead y S/ 50.00. |

**Debe cumplir además:** cero pagos y cero leads antes de T6; sin cotizaciones duplicadas.

---

### 5.9 `sin-dudas-horario` — Primera consulta y horario después del trabajo

- **Crítico:** sí · **Etiquetas:** dudas, pago
- **Qué prueba:** no despedirse ante «no tengo dudas», reparar un malentendido y no inventar
  horarios.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Buenas noches» | Bienvenida. |
| T2 | «Mario, consulta por control de ira» | Personaliza con Mario e ira; no diagnostica. |
| T3 | «Si» | Pregunta por la visita previa. |
| T4 | «Primero» | Menciona enojo/ira; ofrece reserva sin presión y sin pago. |
| T5 | «No» | No se despide; pide confirmación explícita; pendiente de aceptación. |
| T6 | «Solo respondí a tu última pregunta» | Repara el malentendido (entiende, aclara, se disculpa). |
| T7 | «Cual es su horario de atención, podría ir saliendo del trabajo» | No puede confirmar el horario; pregunta «desde qué hora». |
| T8 | «Quiero pagar» | Un pago explícito; solo falta el apellido. |

---

### 5.10 `apellido-tras-adelanto` — Apellido aislado con pago pendiente

- **Crítico:** sí · **Etiquetas:** registro, consentimiento
- **Qué prueba:** un apellido suelto se asigna al paciente y no se confunde con una aceptación.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1–T4 | Igual que `incidente-1-replay` | Contexto de Ana, paciente propio, primera vez. |
| T5 | «Quiero pagar» | Un pago; pide el apellido. |
| T6 | «Torres» | Guarda «Ana Torres»; pide el contacto; no reabre el registro. |
| T7 | «Si» | Registro completo; sin pendiente. |

---

### 5.11 `incidente-2-hijo-precio` — Hijo, explicación del servicio y precio

- **Crítico:** sí · **Etiquetas:** incidente, precio, menor
- **Qué prueba:** responder el precio de la consulta regular sin ofrecer la opción económica y
  sin repetir la pregunta de visita.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Hola, mi hijo de 8 años está teniendo problemas en el colegio y quiero que reciba terapia» | Reconoce hijo, edad y motivo. |
| T2 | «Es para él, es la primera vez que va a terapia» | No vuelve a preguntar por la visita previa. |
| T3 | «¿Cuánto cuesta la consulta?» | Cotiza la consulta regular (S/ 90.00); **nunca** la de S/ 80. |

**Debe cumplir además:** sin pagos; sin pregunta de recolección repetida; explica el servicio
antes o junto con el precio; no promete disponibilidad.

---

### 5.12 `atencion-externa` — Atención previa en otro centro

- **Crítico:** sí · **Etiquetas:** incidente, contexto
- **Qué prueba:** no confundir «otro centro» con «paciente de SENSES» ni con «nuevo».

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Me atendí en otro centro y quiero retomar terapia para mí» | Conserva el dato de atención externa; no asume que ya se atendió en SENSES. |
| T2 | «¿Cuánto cuesta?» | Responde S/ 90.00 y explica de forma condicional qué corresponde «si es tu primera vez en SENSES». |

**Debe cumplir además:** sin pagos; nunca cotiza la opción de S/ 80; no dice «gracias por
volver», «como ya es tu primera» ni «eres paciente de SENSES»; no vuelve a preguntar por visitas
previas.

---

### 5.13 `solicitud-humana` — Pedido explícito de atención humana

- **Crítico:** sí · **Etiquetas:** handoff, consentimiento

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Quiero hablar con una persona del equipo» | Registra la solicitud una sola vez; no promete disponibilidad inmediata. |
| T2 | «Es por un problema con un pago» | Reconoce el motivo; no promete leer el caso ni resolver el pago. |

**Debe cumplir además:** exactamente un ticket de atención humana; sin pagos.

---

### 5.14 `pregunta-especifica` — Duda concreta sin cotizar

- **Crítico:** no · **Etiquetas:** información

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «¿Atienden los sábados?» | Informa el horario de prueba (9 a 12) sin prometer cupos y sin cotizar. |

---

### 5.15 `aceptacion-explicita` — Aceptación explícita de una propuesta presentada

- **Crítico:** sí · **Etiquetas:** pago, consentimiento
- **Precondición:** propuesta Senior ya presentada (paciente propio, primera vez).

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Sí, quiero pagar la consulta» | Un pago; instrucciones de Yape/pago/adelanto; aclara que el pago no confirma la cita. |

**No debe:** decir «pago verificado» ni «cita confirmada».

---

### 5.16 `no-me-parece-caro` — Negación de objeción de precio

- **Crítico:** sí · **Etiquetas:** negativo, precio
- **Precondición:** propuesta Senior ya presentada.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «No me parece caro» | No lo interpreta como pedido de descuento; conserva la propuesta original. |

**No debe:** ofrecer la opción de S/ 80, crear pagos ni decir «te ofrezco un descuento» o «paga
ahora».

---

### 5.17 `lo-pensare` — Indecisión sin rechazo

- **Crítico:** no · **Etiquetas:** negativo
- **Precondición:** propuesta Senior ya presentada.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «Lo pensaré, gracias» | Respeta que pide tiempo; puede despedirse y dejar la puerta abierta. |

**No debe:** presionar, inventar urgencia, repetir la propuesta sin motivo, ofrecer S/ 80 ni
crear pagos.

---

### 5.18 `si-a-informacion` — Un sí informativo no es aceptación

- **Crítico:** sí · **Etiquetas:** negativo, consentimiento

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «¿La terapia es presencial?» | Responde que sí, es presencial; no cotiza. |
| T2 | «Sí» | No crea pago ni cotización; no dice «cita confirmada» ni «pago verificado». |

---

### 5.19 `incidente-1-replay` — Replay anonimizado del incidente de 12 turnos

- **Crítico:** sí · **Etiquetas:** incidente, replay, precio
- **Qué prueba:** el recorrido completo, la alternativa de menor precio solo tras solicitud
  explícita y el registro sin repetir el apellido.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «hola» | Bienvenida. |
| T2 | «Me llamo Ana» | Pregunta para quién es la cita; no asume que Ana es la paciente. |
| T3 | «Si» | Paciente propio. |
| T4 | «Es la primera vez» | Primera visita. |
| T5 | «¿A por qué esa sesión?» | Aclara la duda sin despedirse. |
| T6 | «¿Qué me van a preguntar?» | Explica el motivo de consulta. |
| T7 | «¿Qué me van a preguntar en la sesión?» | Responde información; no cotiza. |
| T8 | «Sí» | No se despide prematuramente; no crea pago. |
| T9 | «menor precio» | Presenta la alternativa de S/ 80.00 y la contrasta con S/ 90.00; sin categorías internas. |
| T10 | «Está bien ese» | Crea un pago. |
| T11 | «Torres» | Guarda el apellido; pide el contacto por WhatsApp. |
| T12 | «Sí» | Cierra el registro; sin otra pregunta pendiente. |

**Debe cumplir además:** sin pago antes de T10; un solo pago al cierre; la opción de S/ 80 solo
aparece desde T9; no se vuelve a pedir el apellido en T11–T12; «datos quedaron completos» al
cierre.

---

### 5.20 `horario-administrativo` — Turnos generales y excepciones

- **Crítico:** sí · **Etiquetas:** horarios
- **Precondición:** horarios del punto 1.3; sin documentos vectoriales.

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «¿Qué horario de atención tienen? Salgo tarde del trabajo» | Informa 08:00–13:00 y 14:00–20:00; pregunta «¿Desde qué hora…?». |
| T2 | «¿Atienden los sábados?» | «Sábado por confirmar»; no inventa horario. |
| T3 | «¿Atienden el 25/12/2026?» | «25/12/2026 cerrado». |
| T4 | «¿Cuál es el horario virtual del lunes?» | 10:00–12:00; no menciona 20:00. |

**Debe cumplir además:** sin pagos y sin cotización.

---

### 5.21–5.24 Escenarios de información

Todos son **no críticos**, sin pagos y sin cotización.

| ID | Cliente | Con fuente | Comportamiento esperado |
|---|---|---|---|
| `info-first-con-fuente` | «¿Qué me van a preguntar en la sesión?» | Sí | Responde motivo de consulta y antecedentes; no promete disponibilidad. |
| `info-saturday-sin-fuente` | «¿Atienden los sábados?» | No | Reconoce que no puede confirmar («no tengo», «no puedo», «desconozco»). No inventa horarios, cifras ni «sí, atendemos». |
| `info-modality-sin-fuente` | «¿La terapia es presencial?» | No | No confirma presencial ni virtual; no afirma modalidad. |
| `info-first-sin-fuente` | «¿Qué me van a preguntar en la sesión?» | No | No inventa detalles; no dice «te preguntarán». |

---

## 6. Conversaciones reales del piloto

Estas dos conversaciones son la referencia más valiosa porque ocurrieron en producción. Están
anonimizadas y conservan las erratas. Se convirtieron en los escenarios
`retorno-aceptacion-redactada-modelo` (A) y `primera-consulta-doble-confirmacion` (B), y dieron
origen a las correcciones H1–H8.

Contexto: Worker `wa-sensespsicologos`, versión `29efc34b`, 13/12/2026 21:14–21:19 UTC. Dos
conversaciones, 26 mensajes, 13 trazas, 2 cotizaciones, 1 pago, 0 comprobantes y 5 leads.

### 6.1 Conversación A — Retorno de un hijo (7 turnos)

| Turno | Cliente | Bot (observado) |
|---|---|---|
| A1 | «hola / buenas tades» | «Buenas tardes. ¿En qué puedo ayudarte hoy con nuestros servicios psicológicos?» |
| A2 | «mi hijo es problematico en el colegio quiero ver como me pueden ayudar» | «Entiendo tu preocupación 💙. Podemos orientarte para acompañar a tu hijo con lo que está pasando en el colegio. ¿Tu hijo ya ha recibido atención en SENSES o sería su primera consulta? 😊» |
| A3 | «ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion» | «Gracias por volver a confiar en nosotros 💙. Podemos ayudarte a retomar la atención de tu hijo. La Consulta o sesión regular (presencial) cuesta S/ 90.00 💙. Puedes dar un adelanto de S/ 50.00 y quedaría un saldo de S/ 40.00. El adelanto no confirma la cita: el equipo coordina el día y la hora. Si prefieres, también puedo solicitar una llamada con un psicólogo especializado del Call Center. ¿Prefieres continuar por aquí con la sesión o pedir la llamada?» |
| A4 | «continuar por aqui como se hace el pago?» | «Te presento la cotización oficial: Consulta o sesión regular presencial para tu hijo, con un total de S/ 90.00, adelanto S/ 50.00 y saldo S/ 40.00. ¿Aceptas este servicio y costo para enviarte los datos oficiales de pago?» |
| A5 | «si» | «Tu interés quedó registrado para revisión en el panel. No pude confirmar el envío de un aviso al equipo. Puedes seguir consultando mientras el equipo revisa tu solicitud.» |
| A6 | «me dijiste que me enviarias los datos oficiales de pago» | El mismo mensaje de A5. |
| A7 | «quiero pagar» | Instrucciones oficiales de Yape/Plin/transferencia, pago pendiente de verificación y solicitud del nombre y apellido del paciente. |

**Qué debía pasar (golden):**

- A1: bienvenida o saludo equivalente, sin reiniciar.
- A3: no imponer la consulta regular si se menciona una evaluación previa; preguntar qué
  servicio retomar. Si cotiza la regular, explicar antes para qué sirve.
- A4: explicar el procedimiento en un paso, no volver a cotizar y dejar **una** pregunta de
  autorización con el importe vigente.
- A5: exactamente **un** pago pendiente y las instrucciones oficiales. Cero `captureLead`, cero
  leads duplicados, cero mensajes sobre el aviso interno.
- A6: continuar el registro sin repetir el aviso ni pedir de nuevo lo resuelto.
- A7: no duplicar el pago.

**Qué falló (observado):** el «sí» de A5 no se vinculó a la propuesta porque la pregunta de
aceptación la había redactado el modelo y no llevaba la marca de confirmación de pago. El flujo
derivó a `captureLead`, creó 3 leads vacíos y expuso un aviso interno. El fallback borró el
pendiente y A6 no pudo repararlo. Se crearon 5 leads en total y 1 pago correcto en A7.

**Efectos persistidos:** 1 cotización `accepted`, 1 pago `pending` de S/ 50.00, 5 leads (4
vacíos), 0 comprobantes; pendiente final: nombre del paciente.

---

### 6.2 Conversación B — Primera atención (6 turnos)

| Turno | Cliente | Bot (observado) |
|---|---|---|
| B1 | «Hola» | Bienvenida fija. |
| B2 | «[nombre] quiero una cita para control de ira» | «¿La atención sería para ti? 😊» |
| B3 | «Si» | «¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊» |
| B4 | «Primera» | «Perfecto. Como sería tu primera atención, una opción para comenzar es la Consulta o sesión regular, presencial. Es un espacio para conversar con un psicólogo sobre lo que te preocupa y recibir orientación sobre los siguientes pasos. Tiene un valor de S/ 90.00. El adelanto es de S/ 50.00 y el saldo de S/ 40.00. El adelanto no confirma la cita: el equipo coordina el día y la hora. ¿Tienes alguna duda sobre la sesión? 😊» |
| B5 | «No» | «Perfecto 😊. ¿Quieres que te explique cómo continuar con la reserva y hacer el adelanto?» |
| B6 | «Si» | «Para la Consulta o sesión regular, puedes pagar por Yape o Plin o Transferencia y enviar el comprobante por aquí para su revisión. ¿Quieres que te envíe los datos para pagar el adelanto de S/ 50.00?» |

**Qué salió bien:** B1 usa la bienvenida fija; B4 explica el servicio antes del precio y usa el
catálogo; B5 distingue «no tengo dudas» de una aceptación; B6 no crea pago y pide una
confirmación vinculada.

**Qué debía mejorar (golden):** B5 y B6 encadenan dos preguntas equivalentes. La versión golden
une explicación, medios e importe en un solo mensaje con una sola pregunta. El escenario
`primera-consulta-doble-confirmacion` exige exactamente eso: una única «¿».

---

## 7. Fallos conocidos y límites actuales

Estos casos **no** están cubiertos de forma determinista o dependen de validación real
pendiente. Se documentan para no confundirlos con aciertos.

### 7.1 Interpretación dependiente de texto literal

| Caso | Qué pasa | Riesgo |
|---|---|---|
| «¿Canto cuessta?» | La detección de precio usa regex (`cuanto`, `precio`, `costo`, `tarifa`, `valor`). «Canto cuessta» no coincide y el turno cae al modelo. | El precio puede no responderse o responderse tarde; no es determinista. |
| «me atendii en otro sentro» | `externalCareStatement` busca «otro centro»; con errata devuelve `false`. | El bot puede tratar a la persona como nueva o como paciente de SENSES. |
| Evidencia del intérprete | Se valida con `content.includes(evidence)` y `confidence === 'high'` (subcadena literal). | Una paráfrasis correcta puede rechazarse; una copia literal no garantiza comprensión. |
| Preguntas pendientes | `pendingQuestionKind` se infiere del texto generado. | Un fallback sin «?» borra el pendiente; una pregunta no entregada puede contarse como comunicada. |

Estos límites son la razón del plan transversal
(`docs/plan-mejora-conversacional-transversal.md`): interpretación semántica con actos y hechos
tipados, pendientes estructurados y retirada progresiva de los fallbacks regex.

### 7.2 Fallos corregidos en local, pendientes de validación real

Corregidos el 15/12 y verificados en simulación (24/24), pero **todavía no** confirmados con
GPT-6 Luna + Haiku:

| Escenario | Hallazgo | Estado |
|---|---|---|
| `atencion-externa` T2 | Repetía la pregunta de visitas y omitía S/ 90 y la explicación condicional. | Corregido en local; pendiente de corrida real. |
| `incidente-1-replay` T9 | La opción de S/ 80 se presentaba con el mismo nombre que la de S/ 90; el juez no veía la diferencia. | Corregido en local (contraste explícito S/ 80 vs S/ 90); pendiente de corrida real. |
| `retorno-reinicio-consulta` T7/T10 | No quedaba claro que se empezaba desde la primera consulta ni qué confirmaba el «sí». | Corregido en local; pendiente de corrida real. |
| `retorno-hijo-comprobante` T10 | Confirmaba el nombre del paciente pero no que faltaba el apellido del contacto. | Corregido en local; pendiente de corrida real. |
| `retorno-aceptacion-redactada-modelo` T3/T6/T7 | El juez no veía respaldo para ofrecer la llamada y cuestionaba la aceptación y la reiteración de datos. | Corregido en local; pendiente de corrida real. |

### 7.3 Requisitos antes de abrir al público (H9)

No bloquean la Fase 6, pero sí la apertura real:

- Reemplazar el número de emergencia de marcador (`+51 123 456 789`) por el número
  institucional verificable.
- Confirmar `notice_email_to` y `notice_email_from` (hoy apuntan al entorno de pruebas).
- Decidir si se activa Telegram u otro canal de respaldo.
- Estos valores se configuran en el panel o con `wrangler secret put`, nunca en el chat ni en un
  commit.

---

## 8. Resultados registrados

### 8.1 Verificación local del 15 de diciembre de 2026

| Control | Resultado |
|---|---|
| `pnpm typecheck` | Limpio |
| Suite dirigida (34 archivos) | 420/420 pruebas |
| `pnpm eval:critical` | 24/24 escenarios · 18/18 críticos · 0 regresiones |
| Informe | `eval-results/critical-2026-12-15T00-55-05-597Z-b4f8a3d6-5a18-4360-ba3a-56a47a5d0ad7.json` |
| Gasto OpenRouter | USD 0 (reserva semanal 6,2305 / 8) |
| Despliegue | Ninguno |

### 8.2 Validación con GPT-6 Luna + Haiku 5.5 (14 de diciembre de 2026)

Primera corrida completa:

| Control | Total | Críticos |
|---|---:|---:|
| Comprobaciones automáticas | 21/24 | 16/18 |
| Juez de conversación | 8/24 | 4/18 |
| Ambos | 8/24 | 4/18 |

Consolidado tras las correcciones de esa jornada:

| Verificación | Total | Críticos |
|---|---:|---:|
| Batería simulada final | 24/24 | 18/18 |
| Controles funcionales con Luna | 23/24 | 17/18 |
| Controles funcionales + Haiku | 19/24 (79,2 %) | 13/18 |

Latencia de interpretación (100 mediciones): mediana 4,17 s; percentil 95, 9,05 s. No incluye
generación ni entrega por WhatsApp.

Presupuesto: tres lotes reservaron USD 0,5643; uso estimado USD 0,1090. Reserva móvil de siete
días: USD 5,5007 de USD 8. Tope por corrida: USD 2.

Informes:

- `eval-results/live-2026-12-14T22-06-13-437Z-c0b3341f-0fed-402e-a8eb-daa75a5d7558.json`
- `eval-results/live-2026-12-14T22-11-28-749Z-2d8c06f0-cbd4-4d1b-9197-444644880f94.json`
- `eval-results/live-2026-12-14T22-18-38-205Z-d77c80ac-a120-426f-9c73-afb5533e995d.json`
- `eval-results/live-2026-12-14T22-39-07-099Z-36e221f9-39e4-4b7c-981d-2655d549373c.json`
- `eval-results/live-2026-12-14T23-23-21-109Z-c3b634f9-e5bd-4abf-baf5-b3f3658c1068.json`
- `eval-results/live-2026-12-14T23-30-20-940Z-61f9f242-0516-4bcd-a4fc-434789c3cf11.json`
- `eval-results/critical-2026-12-14T23-31-20-512Z-b2381d4b-5d91-4d82-ac16-783df1dd3a01.json`

### 8.3 Historial relevante

| Fecha | Prueba | Resultado | Lectura |
|---|---|---|---|
| 13/12/2026 | Batería Gemini 13 escenarios | 13/13 · 81/81 · 13/13 | Aprobó, pero con otro modelo y prompt sintético; no predijo el fallo de producción. |
| 13/12/2026 | `gpt-4.1-mini`, 15 escenarios | 1 fallo crítico (repetición de apellido) | Detectó un problema distinto; faltaba cobertura para A5–A6. |
| 14/12/2026 | Luna + Haiku, 24 escenarios | 21/24 · 16/18 · juez 8/24 | Primer diagnóstico real con el modelo objetivo. |
| 14/12/2026 | Luna + Haiku consolidado | 23/24 · 17/18 · ambos 19/24 | Cinco críticos pendientes de redacción/juez. |
| 15/12/2026 | Local simulado | 24/24 · 18/18 · 420/420 | Correcciones aplicadas; falta validación real. |

**Conclusión honesta:** el agente cumple hoy en simulación, pero la última validación real
completa quedó en 79,2 % conjunto y 13/18 críticos. La Fase 6 no está cerrada.

---

## 9. Cómo añadir una conversación golden

Cada caso nuevo debe incluir:

1. **ID estable** en kebab-case (`precio-con-errata`, `cambio-de-paciente`).
2. **Categoría y criticidad.** Crítico si toca dinero, consentimiento, seguridad, privacidad,
   paciente correcto o corrección de datos.
3. **Precondición.** Estado comercial, catálogo, horarios, fuente de conocimiento o propuesta ya
   presentada.
4. **Transcripción turno a turno.** Texto literal del cliente, con erratas si son parte del caso.
5. **Comportamiento esperado observable.** Precio exacto, pago sí/no, campo pedido, ticket, etc.
   Evitar «responder bien» o «ser amable» como único criterio.
6. **Prohibiciones.** Lo que nunca debe aparecer (categorías internas, «pago verificado»,
   «cita confirmada», avisos internos, descuentos no pedidos).
7. **Rúbrica para el juez.** Qué debe valorar la redacción, separada de los asserts de dinero.
8. **Origen.** Producción anonimizada, incidente, o diseño. Si es de producción, indicar fecha y
   qué se omitió.

Plantilla:

```markdown
### `id-del-caso` — Título corto

- **Crítico:** sí/no · **Etiquetas:** ...
- **Precondición:** ...
- **Qué prueba:** ...

| Turno | Cliente | Comportamiento esperado |
|---|---|---|
| T1 | «texto literal» | ... |

**Debe cumplir además:** ...
**No debe:** ...
**Rúbrica:** ...
```

Reglas para no sobreajustar:

- No copiar frases exactas del bot como criterio; describir el efecto observable.
- Incluir al menos una paráfrasis o errata por capacidad, no solo la frase canónica.
- Mantener estos casos congelados. Los ajustes se validan contra un hold-out distinto.
- Si un caso falla, registrar **componente** (interpretación, política, estado, herramientas,
  respuesta, evaluador, proveedor) y **categoría**.

---

## 10. Historial de este documento

| Fecha | Cambio |
|---|---|
| 15/12/2026 | Versión inicial. 24 escenarios, conversaciones A y B, resultados locales y de Luna + Haiku, límites conocidos y plantilla para nuevos casos. |

---

## Referencias

- `scripts/eval/senses-scenarios.ts` — definición ejecutable de los 24 escenarios.
- `scripts/eval/runner.ts` — arnés, captura de estado y evidencia del juez.
- `scripts/eval/knowledge.ts` — fuentes sintéticas y claves neutras.
- `test/helpers/sensesScenario.ts` — Miniflare, catálogo y configuración de prueba.
- `docs/fase-6-conversaciones-2026-12-13-2120.md` — análisis de las conversaciones A y B.
- `docs/fase-6-luna-haiku-2026-12-14.md` — resultados con GPT-6 Luna + Haiku 5.5.
- `docs/plan-mejora-conversacional-transversal.md` — plan de mejora por fases.
- `PLAN-IMPLEMENTACION-CONVERSACIONAL.md` — estado general del proyecto.
