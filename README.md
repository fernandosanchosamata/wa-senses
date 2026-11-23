<div align="center">

# 🤖 gradIA chat

### Tu chatbot de IA para WhatsApp, Instagram y Telegram — en **tu propia nube**, gratis y open source.

**Atiende a tus clientes 24/7, responde desde tu base de conocimiento, y te avisa a ti cuando algo lo amerita.** Vive en tu cuenta de Cloudflare, con tu llave de IA. Tus datos son tuyos. Sin mensualidades de SaaS.

<em>Self-hosted, open-source AI support bot for businesses. Lives in **your** Cloudflare, uses **your** AI key. Spanish-first. Deploy in minutes.</em>

[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg)](./LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-f6821f.svg)](https://workers.cloudflare.com/)

[**Instalar**](#-instalar-en-5-minutos) · [**Cómo funciona**](#-cómo-funciona) · [**Capacidades y Roadmap**](./docs/capacidades-y-roadmap.md) · [**Preguntas Frecuentes**](./docs/preguntas-frecuentes.md)

</div>

---

## ¿Qué es gradIA chat?

Un asistente de soporte con IA que montas **en tu propia infraestructura de Cloudflare** en una tarde — sin saber programar. En lugar de pagar una mensualidad a un SaaS que se queda con tus conversaciones, gradIA chat vive en tu cuenta, con tu llave de IA, y **todo es tuyo**.

- 💬 **Multicanal** — WhatsApp, Instagram, Messenger y Telegram desde un mismo cerebro.
- 📚 **Aprende de tus documentos** — subes tus FAQ, políticas y guías; el bot busca ahí antes de responder (RAG con base vectorial).
- 🎙️ **Entiende notas de voz** — transcribe los audios de tus clientes automáticamente.
- 🙋 **Sabe cuándo pedir ayuda** — si algo es delicado o no está seguro, te hace *handoff* a ti.
- 📊 **Panel de administración** — conversaciones, leads, base de conocimiento y métricas, todo en `/admin`.
- ☁️ **Vive en tu Cloudflare** — rápido, barato y sin servidores que mantener.
- 🧠 **Tu cerebro, tu llave** — Claude, ChatGPT o Grok; tú eliges y pagas solo lo que piensa.

> **No necesitas saber programar.** gradIA chat se instala y configura con un asistente de IA como copiloto — corre los comandos por ti, paso a paso.

---

## 🚀 Instalar en 5 minutos

### Opción A — con Claude Code (recomendado, no necesitas saber programar)

Abre [Claude Code](https://claude.com/claude-code) en tu terminal y dile:

```
ármame un chatbot con gradIA chat
```

Claude te explica cómo funciona y cuánto cuesta, verifica que tengas lo necesario, y monta todo por ti: crea tu Cloudflare, despliega el bot y te entrega tu panel vivo. Por debajo corre:

```bash
npx gradiabot init
```

### Opción B — manual (si ya programas)

```bash
git clone https://gradia-labs.com/ mi-chatbot
cd mi-chatbot
pnpm install
# Configura wrangler.toml (tu nombre de worker) y tus secretos
npx wrangler d1 create senses_bot_db  # → pega el database_id en wrangler.toml
npx wrangler secret put ANTHROPIC_API_KEY # (o OPENAI/XAI)
npx wrangler secret put DASHBOARD_PASSWORD
pnpm db:apply:remote
pnpm run deploy
```

Tu panel queda en `https://<tu-worker>.workers.dev/admin`.

### Desarrollo local y configuración de producción

`.dev.vars` guarda variables y secretos para ejecutar el bot en desarrollo local
con Wrangler, normalmente en `http://localhost:8787`. No es un archivo exclusivo
de Gemini ni la fuente de secretos del Worker publicado. Para preparar el entorno:

```powershell
Copy-Item .dev.vars.example .dev.vars
# Completa tus valores locales en .dev.vars antes de iniciar:
pnpm dev
```

Ejecuta la copia solo si `.dev.vars` no existe, para conservar tus valores.
El archivo está ignorado por Git: no incluyas claves reales en la plantilla ni en
la bitácora. El checklist actual `pnpm status` / `pnpm check:status` no carga
`.dev.vars`; con `--remote` usa Wrangler y la URL de `wrangler.toml` para consultar
servicios remotos. Ver [índice de scripts](scripts/README.md).

En producción, el Worker utiliza las variables desplegadas desde `wrangler.toml`,
los secretos guardados en Cloudflare y los ajustes del panel almacenados en D1.
Editar `.dev.vars` no actualiza esos secretos ni cambia por sí solo el bot de
producción; sus valores no se publican automáticamente al desplegar.

El panel `/admin/config` permite guardar **proveedor y modelo principal,
proveedor/modelo de respaldo, una API key por proveedor y tiempo máximo** en D1,
sin desplegar de nuevo. Los modelos se ingresan como texto libre, sin catálogo
desplegable ni selección de niveles rápido/inteligente. El formulario requiere
un modelo principal explícito. El proveedor selecciona su adaptador y endpoint:
Google Gemini nativo, OpenAI Chat Completions, Anthropic, xAI u OpenRouter.
Las URL base personalizadas siguen siendo ajustes técnicos del entorno.

Las claves ingresadas desde el panel se guardan **en D1, sin cifrado adicional de
la aplicación**, según la configuración actual. Cada proveedor conserva su clave
en `llm_api_key_google`, `llm_api_key_openrouter`, `llm_api_key_anthropic`,
`llm_api_key_openai` o `llm_api_key_xai`. El modelo principal y el de respaldo
utilizan la clave de su proveedor. D1 tiene prioridad sobre la clave del entorno;
los secretos de Cloudflare siguen funcionando cuando no hay clave en D1.

Los inputs de API key son de tipo contraseña y siempre vuelven vacíos al abrir
el panel. «Mostrar API key nueva» revela solo lo que se esté escribiendo o
pegando; nunca recupera una clave guardada. Dejar el campo vacío conserva la
clave; ingresar una nueva la reemplaza. Hay una casilla independiente para
quitar la clave D1 de cada proveedor. Si existe una clave del entorno, vuelve
a usarse al quitar la de D1. Las claves guardadas no se incluyen en el HTML,
ni siquiera parcialmente. Ocultar el input no cifra el almacenamiento.

La clave única antigua `llm_api_key` se migra al proveedor que la utilizaba al
guardar la configuración, sin reutilizarla para otro proveedor al cambiar la
selección. Los ajustes de IA y las credenciales se guardan en un lote D1 atómico:
si falla una escritura, se conserva el estado anterior de esos ajustes.

En OpenRouter introduce el ID exacto del catálogo, incluido `:free` solo si esa
variante existe. Gratis no implica ausencia de cuotas ni compatibilidad con todas
las herramientas o imágenes. No se activa un respaldo sin sus credenciales.
Por defecto está desactivado. El plazo predeterminado es 20 segundos por intento
de proveedor (configurable entre 5 y 120). Ante error, respuesta vacía o timeout se
puede usar el respaldo; si ya empezó una herramienta, no se reproduce la solicitud
en otro modelo para evitar acciones duplicadas. La prueba del panel comprueba
streaming y una consulta real a `searchKb`, no solamente una respuesta «ok».

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://gradia-labs.com/)

---

## 💸 Cuánto cuesta

gradIA chat es **gratis y open source**. Lo único que pagas es el consumo directo de tu propia infraestructura, sin comisiones de intermediarios:

| Pieza | Costo | Tráfico y capacidad cubierta |
|---|---|---|
| **Cloudflare** (la casa del bot) | **$0** para arrancar · **$5/mes** con tráfico real | Capa gratuita cubre 100k peticiones/día y 500 MB de base de datos. El plan de $5/mes cubre hasta **10 millones de peticiones/mes** y **10 GB de datos** |
| **Cerebro de IA** (tu llave propia) | ~**$1–3/mes** para un negocio activo | Pagas solo lo que el bot piensa (a precio de coste de OpenAI, Gemini o Claude). Sin márgenes de SaaS |

### ¿Por qué costaría ~$5 USD/mes con tráfico real y cuánto tráfico incluye?

El costo de **$5 USD/mes** no es una tarifa de gradIA chat, sino el plan base de **Cloudflare Workers Paid**. Se requiere cuando tu negocio supera las cuotas de la capa gratuita (`Workers Free`), e incluye una capacidad de tráfico gigantesca:

- **10 millones de peticiones HTTP al mes** (cada mensaje entrante o evento de webhook cuenta como petición).
- **10 GB de almacenamiento en D1 Database** — espacio suficiente para guardar entre **1,200,000 y 2,000,000 de conversaciones completas** con su historial detallado y leads.
- **25 mil millones (25 Billion) de lecturas de base de datos** al mes y **50 millones de escrituras**.
- **Durable Objects incluidos**, garantizando que el agente maneje picos de concurrencia de cientos de personas escribiendo a la vez sin retrasos ni pérdidas de sesión.
- Tiempos de ejecución de CPU de hasta **30 segundos por llamada**, eliminando cualquier riesgo de timeout al consultar bases de conocimiento densas o procesar audios.

> En resumen: con **$5 USD/mes** sostienes una operación de **decenas de miles de clientes y conversaciones al mes**. En un SaaS tradicional (ManyChat, Chatbase, Zendesk), ese mismo volumen costaría entre $100 y $400 USD mensuales.

---

## 🧠 Cómo funciona

```mermaid
flowchart LR
    C["Cliente<br/>(WhatsApp / IG / Telegram)"] -->|mensaje| W["gradIA chat<br/>Cloudflare Worker"]
    W --> A["Agente (Durable Object)<br/>buffer + tools"]
    A -->|busca contexto| V[("Vectorize<br/>base de conocimiento")]
    A -->|piensa| LLM["Tu IA<br/>Claude / GPT / Gemini"]
    A -->|guarda| D[("D1<br/>conversaciones + leads")]
    A -->|responde| C
    A -.->|si algo lo amerita| O["Handoff al dueño"]
    W --- P["Panel /admin<br/>conversaciones · leads · KB · métricas"]
```

Un mensaje entra por un canal → el agente arma contexto desde tu base de conocimiento → tu IA redacta la respuesta con la voz de tu negocio → se responde y se guarda. Si algo es delicado, te avisa a ti.

---

## 🧩 Stack

- **[Cloudflare Workers](https://workers.cloudflare.com/)** (Hono) — el runtime del bot.
- **[Vercel AI SDK](https://sdk.vercel.ai/)** — librería que envía el prompt y el historial al modelo, recibe su respuesta y permite ejecutar herramientas como buscar conocimiento. Corre dentro del Worker; no requiere alojar el proyecto en Vercel.
- **D1** (SQLite) — conversaciones, leads, configuración.
- **Vectorize** (bge-m3) — base de conocimiento / RAG.
- **R2** — media (imágenes, audios).
- **Durable Objects** — coordinan el procesamiento de cada conversación: conservan estado operativo, agrupan mensajes consecutivos en un buffer y programan su procesamiento. El modelo de IA genera la respuesta; el Durable Object organiza la consulta y el envío.

Todo en el ecosistema de Cloudflare: un solo `pnpm run deploy` y está en línea.

### Memoria y conocimiento: qué recuerda el bot

El sistema guarda información y vuelve a entregársela al modelo cuando responde. Esto no entrena al modelo ni significa que recuerde todo para siempre. D1 conserva conversaciones y datos del cliente; Vectorize permite buscar textos del negocio por significado. El Durable Object mantiene el estado operativo del procesamiento.

Los siguientes nombres describen cómo funciona la implementación actual; no son cuatro módulos de memoria independientes:

| Tipo de memoria | Qué significa aquí | Implementación actual |
|---|---|---|
| **De trabajo (working)** | El contexto que el bot tiene a mano para responder ahora. | Recupera los últimos 20 mensajes de D1 y prepara el turno con el prompt, los hechos del cliente y el conocimiento relevante. El Durable Object conserva además mensajes pendientes y estado de procesamiento. |
| **Semántica (semantic)** | Hechos conocidos sobre el cliente o el negocio. | D1 guarda hechos extraídos por el analizador de conversaciones en `customer_facts`; se incorporan hasta 8 por turno. Vectorize recupera contenido del negocio, como productos, preguntas frecuentes y políticas, usando embeddings bge-m3. |
| **Episódica (episodic)** | Registro de lo ocurrido en conversaciones anteriores. | D1 guarda mensajes y análisis con resúmenes de conversaciones. Para responder, el agente usa historial reciente y hechos del cliente; no hay un buscador semántico de episodios antiguos que recupere cualquier conversación pasada. |
| **Procedimental (procedural)** | Reglas sobre cómo actuar y qué herramientas usar. | Está definida en el código, el prompt y la configuración de herramientas. No hay aprendizaje autónomo de nuevos procedimientos a partir de conversaciones. |

La memoria del cliente está asociada a su conversación en un canal: no identifica automáticamente a la misma persona entre WhatsApp y Telegram. Los mensajes están sujetos a la política de retención; los hechos extraídos son un almacenamiento separado. Guardar historial no equivale a enviarlo completo al modelo en cada respuesta.

Referencias de implementación: [agente](src/agent.ts), [hechos del cliente](src/db/facts.ts), [analizador](src/insights/analyzer.ts) y [búsqueda de conocimiento](src/tools/searchKb.ts).

### Costos por mensaje: estimación, no factura

Sí hay una aproximación del costo de IA por respuesta registrada: se guardan el modelo utilizado y los tokens de entrada, salida y entrada en caché reportados por el SDK. El panel calcula costos por mensaje y acumulados multiplicando esos consumos por las tarifas de [src/pricing.ts](src/pricing.ts). No es un precio fijo por mensaje: depende del contexto y de la respuesta generada.

Las tarifas están escritas en el código y requieren actualización manual. **El cálculo no consulta precios oficiales en tiempo real.** Aunque se consulta el catálogo de OpenRouter para verificar que un modelo exista y admita herramientas o imágenes, esa consulta no alimenta las tarifas del cálculo. Si el identificador del modelo no está en la tabla local, se utiliza la tarifa de Haiku como respaldo; esto puede sobreestimar o subestimar el costo, incluso para modelos gratuitos de OpenRouter.

La estimación no equivale a la factura total: no suma automáticamente toda la infraestructura, cargos de canales ni todas las operaciones auxiliares o intentos fallidos de proveedores. Tampoco distingue una tarifa de escritura de caché. Los controles de presupuesto basados en este cálculo comparten esas limitaciones.

### Caché: qué existe actualmente

El agente configura **caché del prompt para Anthropic**: marca el bloque estable de instrucciones para que el proveedor pueda reutilizarlo. Un acierto depende de las condiciones del proveedor; el sistema recoge los tokens de lectura de caché reportados por el SDK. Esto reduce trabajo sobre instrucciones repetidas, pero no reutiliza una respuesta completa ni evita por sí solo llamar al modelo. Otros proveedores pueden aplicar sus propios mecanismos, sin que esta aplicación configure el mismo control explícito.

**No hay una caché de aplicación para respuestas o consultas de conocimiento repetidas.** Cuando la búsqueda de conocimiento está habilitada, se vuelve a preparar el embedding y consultar Vectorize para el turno; una pregunta repetida no obtiene automáticamente la respuesta anterior sin llamar al modelo.

---

## 🛠️ Funcionalidades a extender — Los 14 giros y el Modo Agencia

El núcleo actual de este repositorio proporciona el motor base (**Starter**) multicanal y modular para cualquier tipo de negocio. Los siguientes módulos y herramientas representan **funcionalidades pendientes a extender** para especializar el sistema según las necesidades del negocio:

### Costos y caché pendientes de extender

- **Tarifas desde fuentes oficiales:** integrar precios del catálogo de OpenRouter y fuentes de cada proveedor, con fecha de actualización y distinción por proveedor/modelo. Mostrar «tarifa desconocida» cuando no haya datos, en lugar de asignar silenciosamente la tarifa de otro modelo. Conservar la tarifa aplicada al registrar cada consumo para que una actualización no recalcule el pasado con precios nuevos.
- **Caché de consultas de conocimiento:** reutilizar embeddings y resultados de búsquedas repetidas, con vencimiento e invalidación al cambiar los documentos. Separar los datos por negocio si se incorpora modo agencia.
- **Caché de respuestas para preguntas frecuentes:** evaluar su uso en respuestas generales del negocio. La clave debe contemplar conocimiento, configuración y contexto relevante, con vencimiento e invalidación. Excluir respuestas personales, precios o disponibilidad que requieran datos actuales y operaciones que ejecuten acciones, para evitar respuestas incorrectas o filtraciones entre clientes.
- **Medición del ahorro:** mostrar aciertos, fallos y ahorro estimado de caché, distinguiendo reutilización de respuestas y caché del prompt del proveedor.

### 🎯 14 Giros verticales especializados
Paneles, prompts y herramientas adaptadas al flujo operativo de cada industria:
1. **Barberías y Salones de Belleza:** Agendamiento de citas por profesional, servicios y recordatorios.
2. **Restaurantes y Bares:** Menú interactivo, toma de reservas y pedidos en mesa o delivery.
3. **Inmobiliarias:** Calificación de prospectos (compra/alquiler), filtrado por zona/presupuesto y visitas.
4. **Clínicas y Consultorios:** Agendamiento médico preliminar, requisitos de consulta y preguntas frecuentes.
5. **Gimnasios y Centros Fitness:** Planes de membresía, clases grupales y horarios.
6. **Hotelería y Hospedaje:** Disponibilidad de habitaciones, check-in guiado y servicios.
7. **Talleres Automotrices:** Cotizaciones de mantenimiento, repuestos y citas mecánicas.
8. **Academias y Cursos:** Temarios, inscripciones y resolución de dudas sobre programas educativos.
9. **E-commerce y Retail:** Consulta de stock, recomendaciones y seguimiento de envíos.
10. **Servicios Profesionales (Legal / Contable):** Captura de requerimientos y reservas de consultoría.
11. **Agencias de Viaje y Turismo:** Cotización de paquetes turísticos, tours y traslados.
12. **Veterinarias y Mascotas:** Citas de vacunación, peluquería y urgencias básicas.
13. **Eventos y Salones:** Cotizador según número de invitados y verificación de fechas.
14. **Soporte Técnico / SaaS:** Levantamiento de incidencias, tickets estructurados y escalado.

### 💼 Modo Agencia (Multi-tenant)
Extensión arquitectónica para agencias y consultores:
- Gestión y despliegue de múltiples bots/negocios desde un único panel centralizado.
- Aislamiento de conversaciones, métricas y bases de conocimiento por cada cliente final.
- Generador de cotizaciones y propuestas comerciales listas para revender el servicio.

### 🤖 Comandos operativos a extender (¿qué hace cada comando?)
Herramientas concebidas para ejecutarse como comandos de mantenimiento y automatización:

- **`/mantenimiento`:** Auditoría de salud del sistema. Verifica la vigencia de los tokens de Meta/Telegram, comprueba el estado de la base de datos D1, purga historiales antiguos y regenera índices vectoriales.
- **`/campaña`:** Módulo de envíos y reenganche (broadcast). Permite enviar difusiones segmentadas a leads capturados respetando las ventanas de mensajería (como las plantillas HSM aprobadas por WhatsApp).
- **`/afinar`:** Calibración continua del prompt. Analiza las conversaciones donde hubo quejas o handoff a humanos y sugiere ajustes precisos al prompt del sistema para reducir alucinaciones o errores futuros.
- **`/clonar`:** Ingesta automática de conocimiento. Rastrea la web o páginas clave de la empresa, extrae textos y preguntas frecuentes, y genera directamente los vectores en Vectorize para que el bot responda al instante.
- **`/precios`:** Motor de cotización y catálogo en tiempo real. Conecta listas de precios actualizadas para que la IA responda importes exactos, variantes de producto y promociones sin inventar números.

---

## 🔒 Privacidad — quién ve los datos

**Nadie más que tú.** gradIA chat corre en TU cuenta de Cloudflare con TUS llaves: las conversaciones de tus clientes viven en tu base de datos y **el bot no envía telemetría ni datos de uso a terceros**. No hay ping de activación ni analíticas ocultas — puedes revisarlo tú mismo en `src/`.

- Los **mensajes se borran solos a los 90 días** (cron diario). Los leads y tickets se quedan hasta que tú los borres.
- **No se guardan audios ni imágenes**: se transcriben o describen y solo queda el texto.
- Los links del bot cuentan clics, **sin IP ni navegador**.
- El texto de la conversación sí viaja al **proveedor de IA que tú elegiste** (con tu llave) para poder responder.
- Si preguntan si es un bot, **el bot lo admite**. No lo configures para negarlo.

Como dueño del negocio, **tú eres el responsable** de esos datos: avisa a tus clientes que la atención es automatizada y que guardas la conversación, y atiende las solicitudes de borrado. Todo el detalle está en [`PRIVACY.md`](./PRIVACY.md).

---

## 📄 Licencia

[MIT](./LICENSE) © gradIA chat. Úsalo, modifícalo y móntalo para quien quieras.


Las consultas de Conocimiento recuperan titulo y contenido de Vectorize. Si el catalogo estructurado de member/config.local.ts no encuentra un producto, catalogQuery consulta automaticamente el conocimiento guardado desde el panel. Un resultado vacio o un error no significa que el producto no se venda. Para diagnosticar sin enviar mensajes: POST autenticado a /admin/kb/test con formulario query; devuelve respuesta del modelo principal y resultados de las herramientas de solo lectura.


### Identidad del negocio desde el panel

Nombre del negocio, nombre del bot y zona horaria se administran en Configuracion > Identidad del negocio y se guardan en D1 settings. Tienen prioridad sobre las variables de entorno heredadas y se aplican sin desplegar. El prompt manual conserva su texto; Cal.com conserva una zona explicita si esta configurada. Consulta [Identidad y configuracion](docs/identidad-y-configuracion.md).


La vista Mi Agente > Flujo > Agente muestra el prompt base, no toda la solicitud al modelo. El modo automatico combina la plantilla y los ajustes; conocimiento, memoria e historial se agregan por turno. Vease [Prompt automatico](docs/prompt-automatico.md).


La recopilacion comercial reconocida en espanol usa preguntas controladas de un dato pendiente por turno y conserva los datos confirmados por conversacion. Consulta [Recopilacion de contacto](docs/recopilacion-de-contacto.md) para limites, preferencias de canal y diagnostico sin escrituras. Los avisos comerciales y las pausas siguen siendo un flujo separado.


### Avisos al equipo (Resend y Telegram)

En Conexiones > Avisos al equipo se configuran destinatario/remitente, Telegram, alcance comercial o general y pausa opcional. Un interesado con datos completos y autorizacion de aviso genera lead, ticket y un intento por canal. La preferencia inicial es seguir respondiendo hasta la intervencion del asesor. RESEND_API_KEY y TELEGRAM_BOT_TOKEN se guardan como secretos de Cloudflare; no se muestran en el panel. La bandeja persiste estados y evita repetir envios aceptados. Vease [Avisos y handoff](docs/avisos-y-handoff.md).
