# Capacidades del Sistema y Roadmap (Bot + CRM)

Este documento detalla todas las funcionalidades activas que componen **gradIA chat** (el Agente de Inteligencia Artificial y el panel administrativo CRM), así como la matriz de funcionalidades pendientes por extender (Roadmap de Giros Verticales, Modo Agencia y Comandos Operativos).

---

## 1. Tabla de Estado: Implementado vs. Pendiente por Extender

| Área / Módulo | Funcionalidad | Estado | Descripción |
|---|---|:---:|---|
| **Canales** | WhatsApp Cloud API Oficial | ✅ | Integración nativa con webhooks de Meta Graph API v21.0. |
| **Canales** | Telegram Bot API | ✅ | Comunicación bidireccional completa vía bot de Telegram. |
| **Canales** | Adaptadores Twilio, Zernio y ManyChat | ✅ | Adaptadores de canal para proveedores y pasarelas externas. |
| **Canales** | WhatsApp Coexistence | ✅ | Compatibilidad simultánea con la app móvil de WhatsApp Business. |
| **Inteligencia y Audio** | Transcripción de Notas de Voz | ✅ | Descarga según el canal → Whisper v3 Turbo en Cloudflare Workers AI → texto al LLM. |
| **Inteligencia y Audio** | Análisis de Imágenes (Pro) | ✅ | Imagen completa y consulta al LLM con visión; hasta cuatro imágenes por grupo. Sin OCR previo. |
| **Inteligencia y Audio** | Base de Conocimiento (RAG) | ✅ | Búsqueda semántica vectorial con Cloudflare Vectorize (bge-m3). |
| **Inteligencia y Audio** | Cerebro Multimodelo (BYOK) | ✅ | Soporte para OpenAI, Anthropic y Google Gemini con llave propia. |
| **Agente y Concurrencia** | Memoria con Durable Objects | ✅ | Buffer de respuesta (5–30s) para agrupar mensajes continuos. |
| **Agente y Concurrencia** | Herramienta de Captura de Leads | ✅ | Extracción automática de intención y contacto (`captureLead`). |
| **Agente y Concurrencia** | Agendamiento de Citas | ✅ | Integración para reservar citas con Cal.com (`scheduleAppointment`). |
| **Agente y Concurrencia** | Pausa de Intervención Humana | ✅ | Pausa automática de 1h al responder el dueño (`isOwnerMessage`). |
| **Automatización** | Follow-up Bot Proactivo | ✅ | Seguimiento automático a leads entre 3h y 20h tras venta abierta. |
| **Automatización** | Watchdog de Salud | ✅ | Alertas automáticas al dueño por fallos recurrentes (Telegram/WA). |
| **Automatización** | Analizador Nocturno de Calidad | ✅ | Evaluación diaria a las 3 AM UTC de sentimiento y resolución. |
| **Automatización** | Guardrails Anti-Spam y Tope Diario | ✅ | Tres textos iguales en 60s: pausas progresivas de 1, 5 y 60 minutos con aviso. Protección adicional de 50 turnos en 24h y pausa de 12h. |
| **Automatización** | Purga Automática de Privacidad | ✅ | Eliminación automática de mensajes con más de 90 días en D1. |
| **CRM / Panel Admin** | Vista General y KPIs (`/admin/overview`) | ✅ | Métricas de conversaciones, leads, tickets y estado en vivo. |
| **CRM / Panel Admin** | Bandeja de Conversaciones (`/admin/conversations`) | ✅ | Hilo en vivo con polling HTMX, filtros y envío manual. |
| **CRM / Panel Admin** | Gestión de Prospectos (`/admin/leads`) | ✅ | Seguimiento de estados: nuevo, contactado, vendido o perdido. |
| **CRM / Panel Admin** | Mesa de Ayuda (`/admin/tickets`) | ✅ | Registro y resolución de incidencias generadas por handoff. |
| **CRM / Panel Admin** | Módulo de Campañas (`/admin/campanas`) | ✅ | Difusiones segmentadas respetando la ventana de 24h y plantillas. |
| **CRM / Panel Admin** | Editor de Base de Conocimiento (`/admin/kb`) | ✅ | Carga, edición y reindexación directa de documentos y FAQs. |
| **CRM / Panel Admin** | Centro de Mejoras (`/admin/mejoras`) | ✅ | Sugerencias autónomas basadas en dudas no resueltas (Flywheel). |
| **CRM / Panel Admin** | Configuración Visual (`/admin/config`) | ✅ | Ajuste sin código de tono, velocidad, estilo y modelo. |
| **CRM / Panel Admin** | Estadísticas y Heatmap (`/admin/stats`) | ✅ | Gráficas diarias y mapa de calor de horarios con mayor demanda. |
| **CRM / Panel Admin** | Auditoría de Costes (`/admin/costs`) | ✅ | Estimación de gasto de tokens por modelo utilizado. |
| **Especialización** | Giros Verticales a Medida (14 Nichos) | ❌ | Paneles, flujos y herramientas dedicadas por tipo de negocio. |
| **Arquitectura** | Modo Agencia (Multi-tenant) | ❌ | Switcher centralizado para gestionar y revender a múltiples clientes. |
| **Automatización** | Comando `/mantenimiento` | ❌ | Diagnóstico integral, purga forzada y reconstrucción de índices. |
| **Automatización** | Comando `/campaña` | ❌ | Creador guiado por IA de difusiones y secuencias comerciales. |
| **Automatización** | Comando `/afinar` | ❌ | Calibración y fine-tuning continuo del prompt con IA. |
| **Automatización** | Comando `/clonar` | ❌ | Rastreo web e importación automática a Vectorize desde URLs. |
| **Automatización** | Comando `/precios` | ❌ | Conector de listas de precios y catálogos en vivo sin alucinaciones. |

---

## 2. Todo lo que ya hace el Bot (Agente de IA)

### Canales y Recepción Multicanal
- **Conectividad Múltiple:** Atiende de forma centralizada conversaciones entrantes desde WhatsApp Cloud API, bots de Telegram y conectores complementarios (Twilio, Zernio, ManyChat).
- **Procesamiento de Voz con Whisper:** Descarga la nota de voz según el canal y la transcribe con `@cf/openai/whisper-large-v3-turbo` en Cloudflare Workers AI. El LLM conversacional recibe la transcripción, no el archivo de audio. No requiere instalar Whisper; la latencia depende del archivo y del servicio.
- **WhatsApp Coexistence:** Permite mantener la aplicación física de WhatsApp Business en el celular y la Cloud API en el mismo número. Si el dueño escribe desde el celular, el bot lo detecta (`isOwnerMessage: true`) y se silencia 1 hora para no interferir.

### Imágenes y audios: qué recibe cada modelo

| Entrada | Recorrido actual | Datos que recibe el LLM conversacional |
|---|---|---|
| Imagen (Pro) | Recepción → acceso al archivo → modelo con visión → respuesta de texto. | La imagen completa y el texto de la consulta. No se extrae primero el texto mediante OCR. |
| Audio | Recepción → descarga → Whisper alojado en Cloudflare → transcripción → LLM → respuesta de texto. | El texto transcrito; el archivo de audio se envía a Whisper, no al LLM conversacional. |
| Video por Zernio | Detección del adjunto → aviso fijo de formato no soportado. | No se envía el video al modelo. |

**Imágenes.** «Obtener el contenido de la imagen» significa obtener los bytes del archivo, no sus palabras. Para Zernio WhatsApp, el servidor descarga la imagen completa usando `Authorization: Bearer` con la clave de Zernio y entrega esos bytes al LLM mediante Vercel AI SDK. La clave de Zernio no se adjunta al mensaje del modelo. En otros canales, el constructor puede entregar una URL accesible en lugar de descargar los bytes en ese punto; la imagen sigue siendo entrada visual para el modelo.

El proveedor de LLM configurado recibe el contenido visual (Gemini en la configuración actual). El modelo debe admitir visión: puede describir objetos, interpretar capturas y leer texto visible, con posibles errores según la calidad de la imagen. No hay una etapa separada de OCR. El análisis está habilitado en Pro; en Free se comunica al agente que la imagen no se puede analizar.

Se adjuntan como máximo **cuatro imágenes por grupo procesado**. Las descargas de imágenes protegidas de Zernio se limitan a **5 MiB por archivo**. Si una de estas descargas falla, se continúa con el texto y una indicación al modelo para pedir el reenvío sin inventar el contenido. Si hay más de cuatro imágenes, se indica que las restantes deben enviarse en otro mensaje. Los enlaces de imágenes antiguas se sustituyen por una referencia textual al preparar el historial: no se vuelven a adjuntar como imágenes en cada turno.

**Audios.** El servidor descarga hasta **16 MiB por archivo** y envía el audio codificado en base64 a Whisper mediante el binding `AI` de Cloudflare. Whisper realiza reconocimiento de voz; después el texto resultante entra al buffer del agente. No hay instalación local ni se necesita una clave de OpenAI para esta llamada a Workers AI. Si falla la transcripción, el agente recibe una indicación de que no se pudo entender el audio. El modelo conversacional genera la respuesta, que el adaptador actual de Zernio envía como texto; este flujo no genera voz.

La autenticación depende del canal: Zernio WhatsApp requiere su clave para descargar archivos protegidos; WhatsApp directo con Meta usa el proxy firmado HMAC del Worker; otros adaptadores proporcionan enlaces de archivos con su propio mecanismo de acceso. No todos los canales utilizan el proxy HMAC.

**Conocimiento y privacidad.** Analizar una imagen o transcribir un audio en una conversación no los incorpora automáticamente al RAG ni entrena un modelo. El historial puede conservar texto, transcripciones y referencias a imágenes. El archivo visual se comparte con el proveedor de LLM seleccionado y el audio con Cloudflare Workers AI para transcribirlo; la retención y el uso por esos proveedores dependen de sus condiciones y de la configuración de la cuenta. Workers AI tiene una cuota gratuita y cargos por uso según el plan: no se debe describir Whisper como gratuito sin límite.

Implementación: `src/media/incoming.ts`, `src/media/download.ts`, `src/media/transcribe.ts` y `src/agent.ts`. Estos recorridos describen el manejo de medios; las capacidades dependen del proveedor y del modelo.

### Proveedores de LLM, panel y respaldo (7 de noviembre de 2026)

**Actualización del 8 de noviembre:** el panel se simplificó a modelo principal
y modelo de respaldo, ambos escritos como texto libre, sin sugerencias de una
lista ni campos rápido/inteligente. Se restauró el ingreso de claves desde el
panel con una clave independiente por proveedor en D1. Esta actualización
reemplaza la política inicial de usar solo secretos descrita en los puntos
históricos del 7 de noviembre siguientes.

Los campos de claves siempre se renderizan vacíos y ocultos. El checkbox muestra
solo la clave nueva escrita o pegada; las guardadas nunca se devuelven al navegador.
Un campo vacío conserva la clave existente; una nueva la reemplaza y una casilla
separada permite quitarla. Las claves D1 de cada proveedor tienen prioridad sobre
las del entorno para el principal y el respaldo. Si se quita una clave D1, puede
usarse la del entorno si existe. Se conserva la autenticación del panel y se
deshabilita la caché de la página de configuración.

No se implementó cifrado adicional de aplicación: las claves son texto en D1;
ocultarlas en un input no las cifra. Se almacenan junto con los ajustes de IA en
un lote atómico y se valida la selección antes de escribir. La clave única antigua
se vincula a su proveedor previo al guardar para no transferirla al cambiar de LLM.
Guardar desde el panel no requiere editar archivos ni desplegar nuevamente.

- Gemini utiliza el adaptador nativo `@ai-sdk/google`, con `GOOGLE_API_KEY` y sus propios modelos y endpoint. Corrige el uso anterior de Gemini a través de OpenAI que fallaba en `searchKb` por `index` y `thought_signature`.
- OpenAI, Anthropic y xAI mantienen adaptadores separados. OpenRouter utiliza `@openrouter/ai-sdk-provider`, compatible con la versión 6 de AI SDK instalada.
- El panel permite indicar proveedor, modelo fijo o modelos rápido/inteligente, respaldo y plazo por proveedor (5–120 segundos, 20 por defecto). Un modelo fijo prevalece sobre los dos niveles. La configuración se guarda en D1 y no requiere deploy; las credenciales deben existir previamente como secretos de Cloudflare.
- No se aceptan claves nuevas en D1 desde el formulario. Las claves antiguas se leen por compatibilidad, sin cifrado adicional de aplicación; deben migrarse a secretos y después quitarse desde el panel.
- OpenRouter permite IDs personalizados gratuitos o pagados. `:free` debe existir en el catálogo. La consulta al catálogo del 7 de noviembre encontró `minimax/minimax-m3.1-flash` con precio, sin una variante `:free`; no se configura como gratuito ni se activa sin clave.
- El respaldo está desactivado por defecto. Ante fallo, salida vacía o timeout del principal se intenta el respaldo configurado. Si una herramienta empezó a ejecutarse, no se reintenta la solicitud completa ni se cambia de modelo, porque esa acción podría haber modificado datos. Una operación ya iniciada puede terminar aunque se cancele la generación; el bot no promete que haya sido revertida.
- La prueba del panel usa streaming, ejecuta `searchKb` y exige una respuesta con texto. La prueba simple anterior de «ok» no comprobaba herramientas y no detectó la incompatibilidad original.
- `.dev.vars` sigue siendo local; `wrangler.toml` contiene proveedor/modelos no secretos; las claves de producción viven en secretos de Cloudflare. Cambiar secretos de Workers implica una actualización de versión, aunque editar selecciones en D1 no la requiera.

### Cerebro y Ejecución de Herramientas (Tools)
- **RAG con Vectorize:** Divide y vectoriza documentos corporativos (políticas, preguntas frecuentes, descripciones de producto). Ante cada consulta, busca los fragmentos más relevantes antes de formular una respuesta.
- **Buffer de Conversación (Durable Objects):** Agrupa mensajes si el usuario escribe varias frases cortas seguidas (espera configurable de 5 a 30 segundos), respondiendo a la idea completa en lugar de generar una respuesta por cada frase.
- **Captura Autónoma de Leads (`captureLead`):** Identifica cuando un cliente expresa interés en comprar y registra automáticamente su nombre, teléfono/contacto e intención en la base de datos.
- **Agendamiento de Citas (`scheduleAppointment`):** Conecta con Cal.com para ofrecer disponibilidad horaria y fijar citas directamente desde el chat.
- **Derivación a Humanos (`handoffHuman`):** El modelo puede crear un ticket y solicitar avisos al dueño cuando el cliente pide una persona o no logra resolver la consulta. No pausa automáticamente el bot ni garantiza la entrega del aviso. Ver [reglas y alcance del handoff](#handoff-reglas-y-alcance-actual).

### Handoff: reglas y alcance actual

Revisado el 9 de noviembre de 2026 contra `src/prompts/base.ts`, `src/system-prompt.ts`, `src/tools/handoffHuman.ts`, `src/tools/pauseBot.ts` y las rutas de intervención del administrador. La etapa 2 unificó las reglas de la plantilla; no cambió los efectos de las herramientas.

El prompt generado indica llamar a `handoffHuman` en estos casos:

- El cliente solicita expresamente una persona, un asesor o el dueño.
- Se llevan **más de tres turnos sin avance sobre el mismo problema**, ya se revisó la información actual y se pidió la aclaración necesaria, y todavía no se puede resolver. Repetir mensajes por sí solo no basta.
- El asunto requiere revisión o decisión humana, por ejemplo un reclamo complejo, un cobro controvertido o una solicitud legal o de privacidad que el bot no puede resolver.

También indica no escalar si la pregunta puede resolverse con Conocimiento o todavía falta información que se pueda pedir al cliente. Antes de generar cada respuesta con texto útil, el flujo recupera conocimiento actualizado cuando `searchKb` está habilitado. Si los documentos responden la pregunta, el modelo debe corregir negativas anteriores y responder, sin escalar solo porque el cliente repitió la consulta.

Estas son instrucciones al LLM: **no existe un contador en código que ejecute handoff automáticamente al cuarto turno** ni un detector que lo garantice por palabras clave. El modelo decide llamar a la herramienta y esta debe estar habilitada. Las palabras de escalamiento del panel se incorporan al prompt; no son un disparador independiente. Si se reemplaza el prompt completo desde el panel, las reglas del prompt generado dejan de aplicarse tal cual. La recuperación automática de conocimiento se mantiene como parte del flujo, si está habilitada.

Cuando se ejecuta `handoffHuman`:

1. Crea o reutiliza un ticket en D1 con categoría, motivo y resumen, visible en `/admin/tickets`.
2. Vincula el ticket abierto a la conversación.
3. Intenta avisar solo si el alcance configurado lo permite. Correo por Resend y Telegram se administran en Configuración → Avisos al equipo; las claves permanecen en secretos de Cloudflare. Se conserva WhatsApp por Twilio con plantilla aprobada para instalaciones Pro ya configuradas.

Los avisos son independientes del canal de entrada: un cliente puede escribir por Zernio y el dueño recibir el aviso por Telegram. **No hay un aviso al dueño implementado mediante Zernio.** Si faltan canales, el ticket permanece en el panel y se registra el estado en la bandeja de avisos. Se comprueban HTTP y respuesta del proveedor: aceptado no prueba entrega ni lectura. Telegram funciona como aviso con enlace al panel, no como puente para contestar al cliente de WhatsApp desde Telegram.

**Handoff y pausa son acciones distintas.** La preferencia actual es avisar y seguir respondiendo hasta que intervenga el asesor. Existe una pausa comercial opcional de una hora, solo después de un aviso aceptado y sin extenderla al repetir solicitudes. `pauseBot` sigue siendo una herramienta separada. Responder manualmente desde el panel pausa una hora; resolver el ticket no reanuda el bot. Por eso un ticket abierto no implica silencio ni lectura humana.

**Interés comercial:** desde la etapa 4, la recopilación gestionada con datos completos y autorización de aviso guarda el lead, crea o reutiliza el ticket comercial e intenta notificar. El alcance inicial es solo interesados comerciales confirmados. Las capturas sin esa autorización no se convierten automáticamente en avisos. Se deduplican eventos y canales, y se distingue rechazo de resultado desconocido. Ver [Avisos y handoff](avisos-y-handoff.md).

### Inteligencia Proactiva y Protecciones
- **Follow-up Bot:** Tras 3 a 20 horas de silencio, si hubo una venta abierta o alto interés, el bot retoma el contacto de forma autónoma con un mensaje personalizado y natural.
- **Watchdog de Alerta:** Monitorea la tasa de fallos. Si se acumulan 3 o más errores en 30 minutos, despierta al dueño enviándole una alerta a su Telegram o WhatsApp.
- **Anti-Spam:** Detecta tres textos iguales dentro de 60 segundos y aplica pausas progresivas por conversación, con un aviso antes de quedar en silencio. Ver reglas y límites abajo.

### Protección del consumo: repetición, pausas y límite diario

Estas reglas corren antes de llamar al modelo para evitar gastos por bucles entre bots o abuso sostenido. Son políticas del proyecto; no son límites impuestos por Gemini, Vercel AI SDK, Zernio o Cloudflare. Una repetición por sí sola no demuestra abuso: un cliente puede insistir porque no recibió respuesta.

**Hallazgo y corrección (6 de noviembre de 2026).** La regla anterior comparaba el texto entrante con los últimos cinco registros de usuario, sin límite de antigüedad. Dos coincidencias previas provocaban una pausa silenciosa de una hora. Esto podía bloquear un saludo como «hola» repetido en días distintos y dificultaba probar el bot tras un fallo de IA. La documentación anterior solo mencionaba el antispam de forma general.

**Regla actual de repetición:**

- Se cuentan mensajes de texto entrantes de la misma conversación, incluidos los que todavía están en el buffer. No se consulta todo el historial para decidir la repetición.
- Se normalizan mayúsculas, acentos y espacios; se conserva la puntuación. Los textos de un solo carácter no cuentan. Los mensajes con imagen o audio no pasan por este detector de textos repetidos.
- La tercera aparición del mismo texto dentro de una ventana móvil de **60 segundos** activa una incidencia. Un saludo de hace una hora o de otro día no cuenta.
- Primera incidencia: pausa de **1 minuto**. Segunda incidencia próxima: **5 minutos**. Tercera: **60 minutos**. La severidad vuelve a empezar si transcurren **30 minutos sin nuevas incidencias**. Estos valores están definidos en `src/spam.ts`, no son ajustes del panel.
- Se envía un único aviso por incidencia con el tiempo de espera. Durante una pausa activa, los nuevos mensajes se ignoran; no prolongan la pausa ni incrementan las incidencias. Se respeta el silencio si el dueño pausó globalmente el bot.
- El estado del detector persiste en el Durable Object de esa conversación. Las instancias anteriores sin ese estado empiezan sin incidencias; el despliegue no borra pausas ya registradas en D1.
- Una alarma ya programada comprueba la pausa antes de responder. El contenido que estaba en el buffer se conserva y se retoma cuando llega otro mensaje aceptado tras la pausa; vencer el plazo no envía automáticamente una respuesta.
- El panel permite devolver una conversación al bot. Los logs `[spam-guard]` identifican conversación, duración, número de incidencia y ventana aplicada.

**Protección adicional: 50 turnos en una ventana móvil de 24 horas.** Esta regla ya existía y se mantiene; es independiente del detector de repetición.

Un turno se cuenta mediante un registro `role = 'user'` en la tabla `messages`, normalmente creado al procesar un grupo del buffer. Ejemplo: «hola», «busco audífonos» y «¿cuánto cuestan?» enviados antes de que se procese el buffer pueden formar **un turno**, no tres. Las respuestas del bot no se cuentan. Un turno cuya generación de respuesta falló también cuenta, porque el registro del usuario ya se guardó. Algunos registros especiales, como el aviso de recepción de un video, también usan ese rol y cuentan: no es una medida exacta de llamadas facturadas al modelo.

En el siguiente mensaje de texto sin imagen ni audio, si ya hay **50 o más registros de usuario durante las 24 horas anteriores**, se envía una despedida y se pausa esa conversación **12 horas**. No es un reinicio a medianoche ni un bloqueo de todo el bot. Los mensajes descartados durante la pausa no se suman. Al terminar las 12 horas, si todavía quedan 50 registros en la ventana, el límite puede activarse de nuevo. La comprobación actual no se aplica a entradas con imagen o audio: no es un límite global de costos.

El límite de 50 es una protección fija del proyecto (`DAILY_TURN_CAP` en `src/spam.ts`), sin control en el panel. Llegar a 50 turnos no prueba abuso y puede afectar a una atención legítima extensa. Queda como mejora permitir ajustarlo por negocio y ofrecer derivación humana antes de la pausa.

**Otras causas de silencio:** intervención del dueño (1h), pausa manual del panel y herramientas `pauseBot`/`snoozeUser`. Comparten el campo `conversations.paused_until`; el campo por sí solo no indica el motivo. Hay que revisar los logs y las herramientas registradas en el historial. El antispam no corrige un error de generación de IA ni garantiza la entrega por el proveedor del canal.

**Pendiente:** deduplicar reintentos del proveedor por identificador de evento antes de contar repeticiones. Este detector compara textos; por sí solo no distingue un nuevo mensaje del cliente de una reentrega del mismo webhook.

---

## 3. Todo lo que ya hace el CRM / Panel de Control (`/admin`)

El panel administrativo es un cuadro de mando integral con tema visual retro-terminal optimizado para operadores y dueños de negocio:

1. **Dashboard General (`/admin/overview`):**
   - Resumen en tiempo real del estado operativo: bot en línea/pausado, total de conversaciones, leads generados, tickets abiertos y satisfacción.
2. **Bandeja de Entrada (`/admin/conversations`):**
   - Lista cronológica de chats de todos los canales con indicador visual de sentimiento (positivo, neutral, frustrado o enojado).
   - Vista en tiempo real del chat con recarga selectiva (HTMX), permitiendo pausar al bot o escribir respuestas manuales directas.
3. **Módulo de Leads (`/admin/leads`):**
   - CRM visual para prospectos comerciales. Permite clasificar el embudo en: *Nuevo*, *Contactado*, *Vendido* o *Perdido*, con notas y fecha de actualización.
4. **Mesa de Ayuda y Tickets (`/admin/tickets`):**
   - Bandeja de incidentes reportados por clientes o por el Watchdog, con acceso directo al historial del problema para su resolución.
5. **Módulo de Campañas (`/admin/campanas`):**
   - Plataforma de reenganche masivo. Discrimina automáticamente a los clientes que están dentro de la ventana de 24 horas (mensajes gratuitos) y gestiona el envío de plantillas oficiales para los que están fuera.
6. **Base de Conocimiento (`/admin/kb`):**
   - Gestor de artículos, preguntas frecuentes y catálogos. Permite actualizar la información y reindexar los vectores en Vectorize con un solo clic.
7. **Centro de Mejoras Continuas (`/admin/mejoras`):**
   - Interfaz del *Flywheel*. Revisa dudas reales que los clientes tuvieron y que el bot no pudo resolver, proponiendo textos de respuesta para agregarlos a la base de conocimiento con aprobación del dueño.
8. **Configuración Visual (`/admin/config`):**
   - Control total de la personalidad del bot sin tocar código: tono (Cálido, Formal, Divertido), velocidad de respuesta, partición de burbujas de texto y selección de modelo de IA.
9. **Estadísticas y Análisis de Calidad (`/admin/stats` y `/admin/insights`):**
   - Gráficas de tendencia de tráfico por día, mapas de calor por hora y desglose de resolución de conversaciones generado por IA.
10. **Monitoreo de Costes (`/admin/costs`):**
    - Métricas de consumo de tokens de entrada, salida y tokens en caché para un control financiero riguroso.

---

## 4. Funcionalidades a Extender: Los 14 Giros Verticales (Roadmap)

Módulos pendientes por incorporar para convertir el motor genérico en una solución verticalizada lista para industrias específicas:

1. **Barberías y Salones de Belleza:**
   - Selección interactiva de estilista/barbero, cálculo de tiempos combinados por servicio y recordatorios automáticos de cita.
2. **Restaurantes, Cafeterías y Bares:**
   - Despliegue de carta/menú con alérgenos, verificación de mesas disponibles y toma de pedidos con opción de retiro o delivery.
3. **Inmobiliarias y Bienes Raíces:**
   - Filtro de propiedades por rango de precio, ubicación y número de habitaciones; coordinación de visitas presenciales.
4. **Clínicas y Consultorios Médicos:**
   - Triaje sintomático preliminar, preparación previa a la consulta (ayuno, estudios) y asignación de turnos médicos.
5. **Gimnasios y Centros Fitness:**
   - Comparativa de planes de membresía, control de cupos en clases grupales y preguntas frecuentes sobre entrenadores.
6. **Hotelería y Alojamientos Turísticos:**
   - Consulta de disponibilidad por fechas, guía interactiva de check-in/check-out y solicitud de servicios a la habitación.
7. **Talleres Mecánicos y Automotrices:**
   - Diagnóstico básico de fallas por marca/modelo, cotización de repuestos comunes y agendamiento de mantenimiento preventivo.
8. **Academias, Colegios y Cursos:**
   - Envío de folletos académicos, calendarios de admisión, costos de matrícula y seguimiento a prospectos interesados.
9. **E-commerce y Tiendas Minoristas:**
   - Sincronización de catálogo con stock en tiempo real, alternativas ante productos agotados y rastreo de envíos.
10. **Servicios Profesionales (Abogados, Contadores, Consultores):**
    - Captura formal de los detalles del caso, requisitos documentales previos y agenda para sesiones de consultoría.
11. **Agencias de Viajes y Operadores de Turismo:**
    - Cotizador de paquetes de vuelo y hotel, itinerarios día a día y venta cruzada de traslados o excursiones.
12. **Veterinarias y Cuidado de Mascotas:**
    - Registro del tipo de mascota (perro/gato/exótico), agenda para consultas o peluquería y preguntas sobre esquemas de vacunas.
13. **Salones de Eventos y Banquetes:**
    - Cotización estimada según cantidad de asistentes, selección de paquetes de mantelería/catering y reserva de fechas.
14. **Soporte Técnico y Software (SaaS):**
    - Clasificación de severidad de fallas, recopilación estructurada de pasos para reproducir errores y generación de tickets para ingeniería.

---

## 5. Modo Agencia y Comandos Operativos por Extender

### Modo Agencia (Multi-tenant)
- **Panel Multi-cuenta:** Selector de proyectos en el encabezado para brincar entre diferentes clientes sin tener que cerrar sesión ni abrir consolas separadas.
- **Aislamiento Total de Datos:** Asignación de bases de datos D1 y namespaces de Vectorize independientes para cada negocio cliente.
- **Herramientas de Venta y Reventa:** Generador asistido de propuestas comerciales, contratos marco y cotizadores de tarifas de configuración para comercializar bots como agencia.

### Comandos Operativos en Desarrollo
- **`/mantenimiento`:** Auditoría de tokens de Meta/Telegram, verificación de conectividad de bases de datos, comprobación de cuotas de LLM y optimización de índices vectoriales.
- **`/campaña`:** Asistente interactivo para redactar copys de difusión, calcular la audiencia estimada en ventana y programar el despacho de plantillas HSM aprobadas por WhatsApp.
- **`/afinar`:** Pipeline de reentrenamiento de directivas: analiza conversaciones con feedback negativo y ajusta de forma quirúrgica las instrucciones del sistema sin generar regresiones en el comportamiento del bot.
- **`/clonar`:** Crawler web que extrae el contenido de un sitio web corporativo, limpia el HTML, fragmenta los párrafos y genera los embeddings en Vectorize de manera automatizada.
- **`/precios`:** Conector bidireccional con Google Sheets o bases de datos de inventario para que la IA consulte listas de precios oficiales al segundo, evitando cualquier invención de números en cotizaciones.


### Panel de IA: guardado y prueba en el mismo espacio (8 de noviembre de 2026)

La seccion muestra proveedor y modelo principal, respaldo opcional y solo las claves de los proveedores seleccionados. No precarga modelos del entorno. Guardar configuracion de IA persiste seleccion, modelo y claves conjuntamente y confirma el resultado sin recargar. Probar principal/respaldo consulta al modelo guardado con 1 + 1 y muestra su respuesta real; ya no ejecuta searchKb. Los cambios pendientes requieren guardar antes de probar. La configuracion de D1 conserva prioridad sobre el entorno.


El presupuesto de salida se limita explicitamente: 256 tokens para la prueba del panel y 2048 por generacion del bot, tanto en streaming como en el reintento sin SSE. No es un limite total por conversacion: las herramientas pueden generar varios pasos. En modelos con razonamiento, el presupuesto puede incluir razonamiento interno ademas del texto visible. Esto evita solicitar por defecto el maximo del modelo y reduce rechazos por credito insuficiente; no elimina el coste ni garantiza credito disponible.


### Correccion de Conocimiento y consulta de productos (8 de noviembre de 2026)

searchKb solicita returnMetadata: all a Vectorize para recuperar titulo y contenido, descarta fragmentos sin texto y distingue found, not_found y error. No usa un umbral fijo de similitud para concluir inexistencia. catalogQuery conserva la busqueda estructurada de member/config.local.ts (incluido en produccion, no exclusivo de localhost); si no hay coincidencias, consulta automaticamente Conocimiento y devuelve knowledge.results sin inventar productos ni precios estructurados. Una busqueda vacia o fallida no confirma que el negocio no venda un producto.

El prompt aclara que Informacion del negocio es un resumen, admite datos de documentos relevantes y exige corregir respuestas anteriores contradictorias. Una negativa requiere evidencia explicita. Las instrucciones personalizadas que sustituyen todo el prompt siguen bajo control del administrador.

Diagnostico autenticado de solo lectura: POST /admin/kb/test con formulario query (2 a 500 caracteres). Usa el modelo principal guardado, el prompt vigente y solo searchKb/catalogQuery habilitadas; devuelve respuesta y llamadas con resultados, sin enviar mensajes al cliente ni permitir herramientas de notificacion o escritura. Respeta autenticacion, origen y no-store. No sustituye una prueba completa por WhatsApp ni simula pausas/antispam.


Cada turno con texto util recupera conocimiento automaticamente antes de llamar al LLM, si searchKb esta habilitado. Se consulta con hasta 2000 caracteres del mensaje actual, excluyendo marcadores de URL de imagen, y se incorpora evidencia en un bloque sin cache que aclara que las negativas anteriores no prueban ausencia. Esto suma una consulta de embeddings/Vectorize por turno, incluso si el modelo no llama herramientas. El diagnostico POST /admin/kb/test admite conversation_id para incluir los ultimos 20 mensajes, sin modificar la conversacion ni enviar mensajes. Las llamadas automaticas quedan trazadas con automatic=true.


### Etapa 1: identidad y configuracion (9 de noviembre de 2026)

Implementados business_name, bot_name y business_timezone en la tabla settings existente. Formulario con guardado atomico y validacion en Configuracion. Una misma resolucion alimenta panel, prompt automatico y herramientas del agente; cron usa tambien identidad D1. Fechas del panel con zona del negocio; reservas conservan CALCOM_TIMEZONE explicito. Eliminados nombres y logos fijos de Eraldo del panel; simbolo neutro. Sin nuevas tablas ni cambios de credenciales o reglas comerciales. Vease [Identidad y configuracion](identidad-y-configuracion.md), que reemplaza las indicaciones previas sobre identidad mediante archivos.


### Etapa 2: prompt automatico y contexto (9 de noviembre de 2026)

Plantilla neutral en src/prompts/base.ts y generador en src/system-prompt.ts. Eliminadas referencias heredadas a coach/proveedor y escalamiento al turno 2; regla unica de atencion humana contextual. Reforzada una solicitud de dato pendiente por respuesta, sin afirmar control determinista (etapa 3 pendiente). Descripciones de herramientas solo si estan habilitadas y ajustadas a efectos reales. Sustitucion de variables en una pasada. Vista de prompt base distingue contexto dinamico y conserva modo manual. Diagnostico de lectura con conversation_id incluye historial y memoria, sin acciones externas. Vease [Prompt automatico](prompt-automatico.md).


### Etapa 3: recopilacion de contacto (9 de noviembre de 2026)

Controlador en espanol para interes general y solicitudes explicitas de contratacion. Estado privado en conversations.metadata.contactCollection, sin nuevas tablas ni sincronizar datos personales con Agent.setState. Origen y confirmacion por dato; una pregunta controlada por campo pendiente, correccion de nombres, contacto alternativo y negativa. Dudas informativas vuelven al modelo; peticiones humanas no comerciales no se fuerzan al formulario. Registro confirmado con ID estable y reutilizacion del lead abierto; captureLead no sobrescribe datos confirmados ni duplica la fila gestionada. Las memorias antiguas de nombre no prevalecen sobre el nombre confirmado actual. No se agregan avisos ni pausas automaticas: etapa 4 pendiente. Vease [Recopilacion de contacto](recopilacion-de-contacto.md).


### Etapa 4: avisos comerciales y Resend (9 de noviembre de 2026)

Implementada autorizacion expresa de aviso, ticket comercial estable por lead, bandeja D1 notification_events/notification_jobs y estados por canal. Configuracion en Conexiones > Avisos al equipo para destinatario/remitente Resend, Telegram, alcance y pausa. Claves en secretos Cloudflare, no en D1 ni HTML. Idempotencia persistente y de Resend; reintentos manuales solo de resultados no ambiguos. Sincronizada comunicacion al cliente con resultados reales, sin afirmar lectura. Preferencia del usuario: avisar y seguir respondiendo hasta que intervenga el asesor. Los tickets generales no se suprimen por alcance comercial. Documentacion y configuracion: [Avisos y handoff](avisos-y-handoff.md).
