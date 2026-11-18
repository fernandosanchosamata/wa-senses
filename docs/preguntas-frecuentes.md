# GradIA Chat — Preguntas Frecuentes y Arquitectura Técnica

Documento recopilatorio de dudas frecuentes, funcionamiento interno, capacidades de infraestructura y flujos de integración del proyecto **gradIA chat**.

### ¿Por qué confirma el nombre y cuándo deja de pedir datos?

La etapa 3 distingue observaciones de perfil/memoria de datos declarados por el cliente. Puede preguntar «¿Te registro como Fernando?» para confirmar una observación, pero no vuelve a pedir desde cero un nombre ya confirmado. El controlador pregunta solo por el siguiente dato pendiente, conserva varios datos si el cliente los aporta y permite corregirlos o detener la recopilación. Para contacto por el WhatsApp actual guarda la preferencia vinculada a la conversación; no convierte un ID de Zernio en teléfono. Ver [Recopilación de contacto](recopilacion-de-contacto.md).

### ¿Dónde cambio el nombre del negocio, del bot y la zona horaria?

En **Configuración → Identidad del negocio**. Se guardan en D1 y se aplican sin desplegar. El prompt automático y el panel utilizan esa identidad; un prompt manual conserva su texto. Cal.com mantiene su zona explícita si se configuró una. No hay una tabla nueva ni hace falta editar los nombres en `wrangler.toml`. Ver [Identidad y configuración](identidad-y-configuracion.md).

### ¿Cuándo me deriva el bot una conversación y se queda en pausa?

El modelo tiene instrucciones para usar `handoffHuman` si el cliente pide una persona, hay un asunto que necesita revisión humana o lleva más de tres turnos sin avance tras revisar la información actual y pedir la aclaración necesaria. No es un disparador automático por número de mensajes: el LLM decide ejecutar la herramienta. Si Conocimiento contiene la respuesta, debe usarla antes de escalar por falta de información; una petición expresa de atención humana no exige seguir conversando con el bot.

El handoff crea o reutiliza un ticket y los avisos dependen del alcance configurado. Desde la etapa 4, la recopilación comercial completa y autorizada guarda lead y ticket e intenta avisar. **La preferencia actual es seguir respondiendo hasta que intervenga el asesor.** Hay una opción de pausa comercial de una hora solo después de un aviso aceptado. Una respuesta manual del asesor desde el panel conserva la pausa de una hora.

### ¿Dónde configuro Resend y cómo sé si salió el aviso?

En **Configuración → Avisos al equipo** se guardan destinatario, remitente y opciones. La clave se guarda con `pnpm exec wrangler secret put RESEND_API_KEY`, nunca en el formulario ni en Git. `onboarding@resend.dev` solo permite pruebas al correo de la cuenta Resend; producción necesita un dominio verificado. La bandeja distingue falta de configuración, rechazo, resultado desconocido y aceptación. Aceptado no equivale a entregado o leído. Ver [Avisos y handoff](avisos-y-handoff.md).

### ¿El correo al resolver un ticket envía un mensaje?

No. Ese campo identifica a quien resolvió el ticket; ahora admite y muestra claramente nombre o correo. Se guarda en D1, sin enviar correo. Resolver un ticket tampoco reanuda automáticamente el bot: se usa Devolver bot en la conversación.

Consulta los detalles, requisitos y limitaciones en [Handoff: reglas y alcance actual](capacidades-y-roadmap.md#handoff-reglas-y-alcance-actual).

---

## 1. Entorno de Ejecución y Desarrollo Local (Localhost)

### ¿Este proyecto levanta en localhost?
**Sí, levanta completamente en local.**
- Se ejecuta con el comando:
  ```bash
  pnpm dev
  ```
- Internamente ejecuta `wrangler dev`, el entorno de emulación oficial de Cloudflare Workers basado en Miniflare / workerd.
- Al arrancar, el servidor queda accesible en `http://localhost:8787`, permitiendo ingresar a la interfaz del panel administrativo en:
  ```
  http://localhost:8787/admin
  ```

### ¿Cómo se gestionan la base de datos y las variables en local?
- **Base de datos D1 local:** En modo desarrollo, Cloudflare D1 se emula de forma local mediante una base de datos SQLite persistente guardada en `.wrangler/state/v3/d1/`.
- **Variables y Secretos:** Se configuran en el archivo local `.dev.vars` (por ejemplo: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `DASHBOARD_PASSWORD`, etc.). Este archivo no se sube a control de versiones.
- **Conexión a recursos remotos en desarrollo:** Si necesitas que el Worker local consulte directamente los recursos aprovisionados en la nube de Cloudflare (como la base vectorial Vectorize o los modelos de Workers AI), se puede iniciar con:
  ```bash
  pnpm dev -- --remote
  ```

### ¿Cómo se prueban los webhooks externos (WhatsApp / Telegram) en localhost?
Como Meta (WhatsApp Cloud API) y Telegram exigen un endpoint público seguro bajo protocolo HTTPS para entregar los webhooks, se debe crear un túnel que exponga el puerto local `8787` hacia internet:
- **Con Cloudflare Tunnel:**
  ```bash
  cloudflared tunnel --url http://localhost:8787
  ```
- **Con ngrok:**
  ```bash
  ngrok http 8787
  ```
La URL pública generada (ej. `https://xxxx.trycloudflare.com`) se configura temporalmente en el panel de Meta Developer como Webhook Callback URL (`https://xxxx.trycloudflare.com/webhooks/whatsapp`).

---

## 2. Canales, Proveedores (BSPs) y Procesamiento de Audio

### ¿Cómo trabaja este proyecto con los audios de WhatsApp?
El procesamiento de notas de voz sigue un flujo en 5 fases implementado en `src/channels/whatsapp.ts`, `src/media/transcribe.ts` y `src/agent.ts`:

1. **Recepción del webhook:** Al recibir un mensaje de voz o audio, Meta envía un evento con `type: "audio"`, un identificador `audio.id` y la propiedad `voice: true`.
2. **Generación de URL proxy firmada:** Meta protege las descargas de medios (no son accesibles de forma pública abierta). El Worker genera un enlace firmado internamente mediante HMAC SHA-256 (`/webhooks/whatsapp/media/:id?exp=...&sig=...`).
3. **Descarga del binario:** Al invocarse el proxy firmado (`serveWhatsAppMedia`), se consulta la Graph API de Meta (`GET /v21.0/{media_id}`) con el token de acceso oficial para obtener el enlace de descarga del archivo (audio `.ogg` codificado en Opus) y se descargan sus bytes.
4. **Transcripción con IA (Whisper):** La función `transcribeAudio` convierte los bytes a Base64 y realiza la llamada a **Cloudflare Workers AI** usando el modelo de código abierto `@cf/openai/whisper-large-v3-turbo`:
   ```typescript
   await env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio: base64 });
   ```
5. **Inyección en el agente:** El texto transcrito sustituye el cuerpo del mensaje dentro de `src/agent.ts`. A partir de ahí, el agente consulta la base de conocimiento vectorial (Vectorize) y el LLM responde al cliente como si se tratara de un mensaje de texto normal.

### Si estoy a través de un Business Solution Provider (BSP), ¿cómo se maneja el audio?
Depende del tipo de proveedor utilizado:
- **BSPs basados en Meta Cloud API directa (ej. 360dialog, Gupshup):** El formato del webhook y la descarga de multimedia es 100% idéntico a la API nativa de Meta Graph (`media_id` descargado con Bearer token).
- **BSPs con API propietaria (ej. Twilio, Zernio, ManyChat):** El proyecto incluye adaptadores dedicados en `src/channels/`:
  - En **Twilio** (`src/channels/twilio.ts`), Twilio almacena el archivo en su propia infraestructura y envía el parámetro `MediaUrl0`. El adaptador toma esa URL directamente como `audioUrl` y la transfiere a Whisper.
  - En **Zernio / ManyChat**, los adaptadores mapean el campo correspondiente de la URL de audio entrante hacia el flujo de transcripción.

### ¿El audio funciona con WhatsApp Coexistence o sin coexistencia?
**Funciona con ambas modalidades.**
- **¿Qué es la coexistencia?** Es la capacidad oficial de Meta que permite conectar un mismo número de teléfono tanto a la app móvil física de **WhatsApp Business** (en el smartphone de la empresa) como a la **WhatsApp Cloud API** de manera simultánea.
- **Comportamiento del audio en coexistencia:** Cuando un cliente envía una nota de voz, Meta envía el mensaje a la app móvil (puedes escuchar el audio en el teléfono) y paralelamente dispara el webhook a Cloudflare con el `media_id`. El bot lo descarga, lo transcribe y lo procesa con normalidad.

### ¿Qué sucede si un humano responde desde el teléfono en modo coexistencia?
Si el dueño o un asesor humano decide responder manualmente a un cliente desde la app móvil de WhatsApp Business:
- Meta notifica a través del webhook el mensaje saliente del negocio (`isOwnerMessage: true`).
- El agente de IA (`src/agent.ts`, línea 79) detecta la intervención humana y **pausa automáticamente al bot durante 1 hora** en esa conversación específica.
- Esto evita que la inteligencia artificial interrumpa o contradiga la atención del asesor humano.

---

## 3. Infraestructura, Capacidad y Costos en Cloudflare

### ¿Cuántas conversaciones se pueden guardar en Cloudflare?
Las conversaciones y mensajes se almacenan en **Cloudflare D1** (base de datos relacional serverless SQLite).
Una conversación típica con 10 mensajes, metadatos, conteo de tokens y análisis de insights ocupa aproximadamente entre **5 KB y 8 KB**.

| Entorno / Plan | Capacidad D1 | Conversaciones estimadas | Operaciones de BD incluidas |
|---|---|---|---|
| **Capa Gratuita (Free Tier)** | 500 MB | **~60,000 a 100,000 conversaciones completas** | 5M de lecturas/día y 100k escrituras/día |
| **Workers Paid ($5 USD/mes)** | 10 GB por base de datos | **1,200,000 a 2,000,000 de conversaciones completas** | 25,000 millones de lecturas/mes y 50M de escrituras/mes |

*(Para almacenamiento histórico masivo a largo plazo, se puede respaldar a **Cloudflare R2**, que es almacenamiento de objetos S3 prácticamente ilimitado y sin cobro por transferencia de salida).*

### En el README decía que este proyecto es para empresas pequeñas, ¿por qué? ¿Solo depende de la infraestructura que se elija?
**Es una decisión de marketing y posicionamiento, no una limitación técnica.**
El README original se redactó con ese enfoque porque:
1. **Propuesta anti-SaaS:** Su objetivo comercial es competir contra plataformas de software como servicio que cobran mensualidades exorbitantes ($50 a $300 USD) a pequeñas empresas por cuotas muy reducidas de mensajes.
2. **Plantilla inicial mono-negocio:** Viene listo para un negocio con un número de WhatsApp.
3. **Cero costo inicial:** Permite validar una idea o proyecto dentro de la capa gratuita sin desembolsar dinero.

**A nivel de ingeniería, la infraestructura es de escala empresarial:**
- **Red perimetral global:** Cloudflare Workers opera en más de 300 ciudades con latencias de milisegundos y balanceo de carga automático.
- **Durable Objects:** Gestionan la concurrencia en memoria para miles de usuarios simultáneos sin colisiones de estado.
- **Escala corporativa:** Si el tráfico crece a cientos de miles de mensajes por hora, la arquitectura puede incorporar **Cloudflare Queues** (para absorber picos sin saturar límites de proveedores de mensajería) y **Cloudflare Hyperdrive** para conectar bases de datos PostgreSQL/MySQL dedicadas.

### ¿Por qué costaría $5 USD con tráfico real y cuánto tráfico cubre exactamente?
El importe de **$5 USD/mes** no es una tarifa de gradIA chat, sino el plan base de **Cloudflare Workers Paid**. Se activa cuando el volumen de actividad sobrepasa los límites de la capa gratuita.

**¿Cuánto tráfico cubre este plan de $5 USD?**
- **10 millones de peticiones HTTP al mes** incluidas (cada mensaje recibido o enviado cuenta como 1 petición).
- **10 GB de almacenamiento en D1** (capacidad para entre 1.2 y 2 millones de conversaciones).
- **25 mil millones (25 Billion) de lecturas de base de datos** al mes y **50 millones de escrituras**.
- **Soporte para Durable Objects**, permitiendo memoria de sesión en tiempo real sin retrasos.
- Límite de tiempo de cómputo CPU ampliado hasta **30 segundos por invocación** (evitando caídas por timeout durante búsquedas vectoriales extensas o procesamiento de audio).

En resumen: con **$5 USD/mes** se mantiene la infraestructura activa de un negocio que reciba **decenas de miles de conversaciones al mes**.

### ¿Cuánto cuesta el consumo de Inteligencia Artificial (LLM)?
El cerebro del bot funciona con tu propia clave de API (OpenAI, Gemini o Anthropic). Al pagar directamente al proveedor por token consumido (sin margen de intermediario):
- Con modelos costo-eficientes de alto rendimiento (como `gemini-flash-lite`, `gpt-4o-mini` o `claude-3-5-haiku`), el costo oscila entre **$0.15 y $0.50 USD por millón de tokens**.
- Una operación con 1,000 a 3,000 conversaciones mensuales consume típicamente entre **$1 y $3 USD** en tokens de IA al mes.

---

## 4. Extensibilidad, Roadmap y Comandos Operativos

### ¿En qué consisten los 14 giros especializados por extender?
Son configuraciones prearmadas de prompts, herramientas y tablas diseñadas para verticalizar el bot según la industria:
1. **Barberías y Salones de Belleza:** Agendamiento de citas con estilistas específicos y cálculo de tiempos por servicio.
2. **Restaurantes y Bares:** Envío de menús interactivos, reservas de mesa y toma de pedidos.
3. **Inmobiliarias:** Calificación de compradores e inquilinos por presupuesto, zona y coordinación de visitas.
4. **Clínicas y Consultorios:** Agendamiento de consultas médicas, triaje básico y recordatorios de asistencia.
5. **Gimnasios y Centros Fitness:** Información de membresías, paquetes de entrenamiento y reserva de clases grupales.
6. **Hotelería y Hospedaje:** Consulta de disponibilidad de habitaciones, servicios del hotel e instrucciones de check-in.
7. **Talleres Automotrices:** Cotización de repuestos, servicios de mantenimiento preventivo y citas de taller.
8. **Academias y Cursos:** Envío de programas educativos, costos y registro de prospectos estudiantiles.
9. **Comercio Electrónico (E-commerce):** Consulta de stock disponible, recomendaciones y estado de pedidos.
10. **Servicios Profesionales (Legal / Contable):** Captura estructurada de casos y agendamiento de asesorías.
11. **Agencias de Viajes y Turismo:** Cotizaciones de paquetes vacacionales, tours y transporte.
12. **Veterinarias y Cuidado Animal:** Citas veterinarias, baño, vacunación y detección de emergencias.
13. **Eventos y Salones:** Cotizaciones personalizadas según número de asistentes y verificación de fechas disponibles.
14. **Soporte Técnico / SaaS:** Levantamiento de tickets de soporte, diagnóstico preliminar y escalado por criticidad.

### ¿Qué es el Modo Agencia (Multi-tenant)?
Es la extensión arquitectónica diseñada para empresas de software, consultores y agencias de marketing que desean revender el servicio a terceros:
- **Administración centralizada:** Despliegue y control de múltiples bots y marcas desde un panel administrativo unificado.
- **Aislamiento multi-tenant:** Cada cliente final dispone de su propia base de datos D1, base de conocimiento Vectorize y credenciales de canal independientes.
- **Herramientas de venta:** Cotizador automatizado y generador de propuestas comerciales para presentar a nuevos clientes.

### ¿Qué función cumple cada uno de los comandos operativos a extender?
- **`/mantenimiento`:** Ejecuta un diagnóstico exhaustivo de la infraestructura. Verifica la validez de los tokens de Meta/Telegram, audita el tamaño y rendimiento de la base de datos D1, elimina registros de sesión caducados y reconstruye índices vectoriales en Vectorize.
- **`/campaña`:** Módulo para la creación y despacho de mensajes de reactivación y difusión a prospectos registrados. Asegura el cumplimiento de las normativas de mensajería (respetando la ventana de 24 horas y despachando plantillas oficiales HSM preaprobadas por Meta).
- **`/afinar`:** Sistema de mejora continua del prompt. Inspecciona las conversaciones que requirieron derivación a un operador humano (*handoff*) o recibieron puntuaciones bajas, identificando lagunas de conocimiento y proponiendo mejoras al prompt del sistema.
- **`/clonar`:** Rastreador e ingestor web automático. Analiza la URL del sitio web de una empresa, extrae las secciones de preguntas frecuentes, productos y políticas, y genera automáticamente los fragmentos y embeddings vectoriales para poblar la base de conocimiento sin carga manual.
- **`/precios`:** Módulo de sincronización de catálogos y tarifas en tiempo real. Permite que el bot consulte precios exactos, variaciones de producto, monedas locales y descuentos vigentes directamente desde una fuente de datos estructurada, impidiendo que el LLM invente valores numéricos.
