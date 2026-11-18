# Instalación de Senses Psicólogos desde cero en Cloudflare

Fecha: 2026-11-18. Recursos nuevos creados; integración GitHub, IA, configuración comercial y canales pendientes.

## Ejecución actual

- Cuenta Cloudflare: `f68f54247c2d3d2c9e01e238fb926776`, verificada con Wrangler.
- Worker desplegado: `wa-sensespsicologos`, versión `d91b386d-c75d-4c93-9c5d-47d0c3abb9e0`. Se usó `pnpm run deploy` y se ejecutó su predeploy. Cron `0 3 * * *` confirmado.
- D1 nueva: `senses_bot_db`, UUID `e22c5555-988a-41a7-b62a-2e97b9028786`, región ENAM. Esquema aplicado; las 18 tablas de aplicación verificadas con cero filas antes del despliegue.
- Vectorize nuevo: `senses_bot_kb`, 1024 dimensiones, cosine, verificado remotamente.
- Secretos aleatorios nuevos: `DASHBOARD_PASSWORD`, `KB_REINDEX_TOKEN`, `ZERNIO_WEBHOOK_SECRET`. Copia de recuperación en el archivo local ignorado [.dashboard-credentials.local](../.dashboard-credentials.local); no compartirlo ni publicarlo. Configurar el mismo secreto de firma en Zernio al registrar el webhook.
- Subdominio consultado mediante la API: `fernandosanchosamata`; URL configurada `https://wa-sensespsicologos.fernandosanchosamata.workers.dev`.
- Git local inicializado en `main`; sin remoto ni publicación en GitHub todavía.
- Logs habilitados y traces con muestreo 0.1. TypeScript y dry run aprobados con los recursos nuevos.
- Fallo de importación del CLI corregido usando carga ESM nativa en Vitest; sus 18 pruebas de rutas pasan (una prueba específica de GNU tar se omite en Windows).
- Verificación remota: `/health` HTTP 200 y cuerpo `ok`; `/admin` sin credenciales HTTP 401; con credenciales HTTP 200; POST `/webhooks/zernio` sin firma HTTP 403. Sin mensajes reales enviados ni canales conectados.
- Pruebas locales completas aprobadas: 92 archivos, 685 pruebas aprobadas, una omitida en Windows. Pendiente configurar IA, modelo, identidad comercial, conocimiento, Zernio y GitHub. No se reutilizó la clave OpenAI del entorno local porque no se ha confirmado que pertenezca a Senses.

## Estado y checklist ejecutable

Ejecutar desde la raíz del proyecto:

```powershell
pnpm check:status
# Opcional: consultas de lectura a Cloudflare y HTTP, después de login.
pnpm check:status --remote
```

Implementación: [scripts/check-status.mjs](../scripts/check-status.mjs). Verde = comprobado, rojo = falta/falla, gris = pendiente o no verificable. Sale con código 1 si hay rojos; código 0 no certifica producción mientras haya grises. No crea recursos, escribe datos, envía mensajes ni llama al modelo. Las comprobaciones remotas no acreditan que la base esté vacía ni que el modelo o el canal funcionen.

Se retiraron la cuenta Zernio heredada (incluido su respaldo en código) y los datos activos de barbería. Git, UUID y URL propios ya están preparados. Los datos comerciales quedan vacíos hasta confirmar contenido. El modelo `GOOGLE_MODEL_SMART` sigue pendiente de validación real. Existe un recurso de logo Eraldo en [src/admin/logo.ts](../src/admin/logo.ts) sin uso encontrado; revisar el branding visual antes de activar canales.

Orden: entorno y verificaciones locales → cuenta Cloudflare → D1/Vectorize nuevos → esquema vacío → Worker/secretos → despliegue → panel/conocimiento → canales/prueba real → automatización GitHub.

Validación local: dependencias instaladas con lockfile congelado; TypeScript y `wrangler deploy --dry-run` aprobados. Los 92 archivos de pruebas quedaron cubiertos en dos tandas y una corrección puntual: 685 pruebas aprobadas y una omitida por requerir GNU tar. Se corrigieron la carga ESM del CLI en Vitest y una expectativa obsoleta del dominio de upgrade. Se reemplazó `poolOptions.forks.singleFork` por las opciones de Vitest 4 para ejecutar un archivo a la vez. El dry run no acredita recursos o modelos reales. El predeploy ahora consulta el Wrangler local sin shell y comprueba la clave del proveedor seleccionado, evitando que una clave de otro proveedor oculte el faltante.

Un Worker ejecuta el backend serverless: recibe HTTP/webhooks y ejecuta código sin administrar una máquina. D1 almacena los datos, Vectorize el conocimiento indexado y el Durable Object coordina conversaciones. Crear el Worker desde el panel al preparar secretos es válido; los recursos D1/Vectorize pueden crearse antes.

## GitHub y despliegue automático (después del primer despliegue)

La carpeta actual no está conectada a GitHub. [El workflow CI](../.github/workflows/ci.yml) ejecuta pruebas y tipos, pero no despliega. Crear un repositorio privado propio, revisar archivos/secretos ignorados, inicializar Git y subir el código. Conectar ese repositorio al Worker existente desde Cloudflare → Settings → Builds; elegir rama de producción y directorio raíz que contenga [wrangler.toml](../wrangler.toml). El nombre del Worker debe coincidir. Usar `pnpm install --frozen-lockfile` y configurar validaciones `pnpm typecheck && pnpm test`; desplegar con `pnpm run deploy` para conservar predeploy. Verificar en un push que las validaciones se ejecutan y el despliegue termina; si el predeploy consulta secretos, el entorno de build necesita autenticación de Cloudflare con permisos para esa consulta.

El workflow se ajustó a Node 24/pnpm 12.15.0, usados en esta revisión local; confirmar su primera ejecución en GitHub. No considerar GitHub sincronizado por tener solo el archivo CI. Los pushes despliegan código; los datos y secretos no se sincronizan desde GitHub. No habilitar despliegues de ramas de prueba contra las bases productivas.

## Zernio y responsabilidades

El usuario debe acceder a las cuentas propias de Cloudflare/GitHub/Zernio, autorizar la integración GitHub, aportar las credenciales por terminal/panel del proveedor, conectar su número en Zernio y confirmar datos comerciales, modelo y destinatarios. El agente puede preparar configuración, ejecutar verificaciones y acompañar el despliegue; no necesita recibir claves en el chat.

En esta versión, [Conexiones](../src/admin/views/conexiones.ts) muestra instrucciones y copia la URL; no implementa un flujo OAuth ni guarda la conexión Zernio. La marca verde depende de la presencia de API key y no acredita conectividad. Conectar desde un CRM puede ser correcto si implementa autenticación, almacenamiento seguro de credenciales y autorización por cuenta; este panel aún no ofrece ese flujo completo.

Configurar `ZERNIO_API_KEY` y `ZERNIO_WEBHOOK_SECRET` como secretos del Worker; usar exclusivamente la cuenta de Senses. Registrar `/webhooks/zernio` en Zernio con el secreto coincidente. Actualmente [el receptor](../src/index.ts) solo verifica firma si existe ese secreto: no exponer el canal productivo sin él. Comprobar rechazo de firma incorrecta y recepción/respuesta real antes de considerar el canal listo. Revisar que cambiar el webhook no interrumpa otro sistema que use la misma cuenta Zernio.

## Destino y decisiones

- Proyecto: `D:/git/ai/02_clients/sensespsicologos/senses-agente-ia`.
- Worker: `wa-sensespsicologos`.
- D1 nueva: `senses_bot_db`, binding `DB`.
- Vectorize nuevo: `senses_bot_kb`, binding `KB`, 1024 dimensiones y distancia cosine.
- Workers AI: binding `AI`, utilizado para embeddings aunque el chat use otro proveedor.
- Durable Object: binding `AGENT`, clase `SupportAgent`. Conservar la migración `v1` del Worker nuevo; no copiar estado del anterior.
- R2: desactivado para este primer despliegue.
- Sin importar conversaciones, contactos, claves ni ajustes de la instalación anterior.
- Cuenta de Cloudflare, proveedor/modelos, canales y datos del negocio: confirmar antes de ejecutar sus pasos.

## 1. Preparar el entorno local

En PowerShell:

```powershell
Set-Location 'D:/git/ai/02_clients/sensespsicologos/senses-agente-ia'
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm exec wrangler --version
pnpm exec wrangler whoami
```

Usar una versión de Node compatible con el Wrangler instalado y la versión de pnpm compatible con el lockfile y las políticas de [pnpm-workspace.yaml](../pnpm-workspace.yaml). Si la instalación falla, resolver el motivo sin regenerar ni actualizar dependencias indiscriminadamente. Si falta autenticación, completarla localmente; no pegar tokens en el chat.

Resultado: dependencias instaladas con el lockfile y cuenta de destino identificada. Si hay varias cuentas, fijar `account_id` en [wrangler.toml](../wrangler.toml) para evitar ambigüedades.

## 2. Eliminar conexiones heredadas

Revisar [wrangler.toml](../wrangler.toml):

- El nombre del Worker ya es `wa-sensespsicologos`.
- El UUID D1 nuevo ya est? configurado; para repetir la instalaci?n, sustituirlo por el UUID del nuevo recurso. No ejecutar SQL remoto antes de sustituirlo.
- Cambiar `DASHBOARD_BASE_URL` por `https://wa-sensespsicologos.<SUBDOMINIO-REAL-DE-LA-CUENTA>.workers.dev`; confirmar la URL emitida al desplegar.
- Retirar `ZERNIO_ACCOUNT_ID` heredado. Configurar el del cliente únicamente si se utiliza Zernio.
- Revisar proveedor y modelos de IA: validar disponibilidad mediante una llamada real con las credenciales del cliente; no dar por válido el identificador heredado.
- Mantener `AI`, `AGENT`, la migración del Durable Object y el cron diario `0 3 * * *`.
- Mantener R2 comentado.
- Falta configurar observabilidad antes de producción: habilitar Workers Logs y traces, revisar muestreo y evitar registrar mensajes clínicos o credenciales. La fecha de compatibilidad actual se conserva; actualizarla requiere revisar cambios de runtime.

El checklist [scripts/check-status.mjs](../scripts/check-status.mjs) ya lee la URL desde Wrangler y omite HTTP mientras haya un marcador. Los comandos D1 y Vectorize utilizan los nombres Senses.

Revisar [package.json](../package.json), [.dev.vars.example](../.dev.vars.example) y [scripts/deploy-check.ts](../scripts/deploy-check.ts) para que instrucciones, validaciones y proveedor elegido coincidan. El check ejecutable admite Google; la función de validación antigua todavía exige Anthropic y debe revisarse si se modifica ese flujo.

Resultado: ninguna operación de la copia apunta a la instalación anterior.

## 3. Personalizar únicamente con datos verificados de Senses

- [member/config.local.ts](../member/config.local.ts): los ejemplos de barbería fueron retirados. Completar ubicación, contactos, horarios y zona horaria con información confirmada. No inventar precios o servicios.
- [member/system-prompt.local.ts](../member/system-prompt.local.ts): revisar si se necesita una personalización; conservar `undefined` si se usará el prompt generado y la configuración del panel.
- Configurar nombre del negocio, nombre del asistente y zona horaria mediante el panel/D1; [src/identity.ts](../src/identity.ts) da prioridad a esos ajustes. Editar solo la configuración local no garantiza que la identidad del panel cambie.
- Revisar [docs/sensespsicologos-contenido-panel.md](./sensespsicologos-contenido-panel.md) como material candidato; confirmar su contenido antes de cargarlo.
- [scripts/kb-fixtures.json](../scripts/kb-fixtures.json) actualmente está vacío. Cargar solo conocimiento propio del cliente.

Resultado: no quedan servicios, direcciones ni instrucciones de ejemplo activos en el bot.

## 4. Crear recursos nuevos

Primero consultar, en la cuenta seleccionada:

```powershell
pnpm exec wrangler d1 list
pnpm exec wrangler vectorize list
```

Si ya existen `senses_bot_db` o `senses_bot_kb`, detenerse y determinar su propietario. No reutilizarlos automáticamente ni borrarlos. Si están libres:

```powershell
pnpm exec wrangler d1 create senses_bot_db
pnpm exec wrangler vectorize create senses_bot_kb --dimensions=1024 --metric=cosine
```

Colocar el nuevo UUID D1 en [wrangler.toml](../wrangler.toml). Conservar los bindings `DB` y `KB`; son los nombres usados por el código.

## 5. Inicializar D1 vacía

Solo después de verificar el nuevo UUID:

```powershell
pnpm exec wrangler d1 execute senses_bot_db --remote --file=src/db/schema.sql
pnpm exec wrangler d1 execute senses_bot_db --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```

[src/db/schema.sql](../src/db/schema.sql) ya incluye las tablas de notificaciones de [la migración existente](../src/db/migrations/2026-11-09-notifications.sql). Para esta instalación nueva basta aplicar el esquema actual; no es necesario aplicar otra vez esa migración. Si aparecen migraciones adicionales durante la ejecución, revisar cuáles aún no están incorporadas al esquema.

Comprobar que las tablas operativas están vacías. Introducir únicamente los ajustes propios del cliente mediante el panel o una inicialización revisada, sin restaurar un volcado anterior.

## 6. Preparar secretos y acceso inicial

Definir contraseña robusta para el panel y token independiente para reindexar. Usuario del panel: `admin`.

```powershell
pnpm exec wrangler secret put DASHBOARD_PASSWORD
pnpm exec wrangler secret put KB_REINDEX_TOKEN
```

Para Google, si es el proveedor seleccionado:

```powershell
pnpm exec wrangler secret put GOOGLE_API_KEY
```

Introducir valores por el prompt de terminal. Para otro proveedor, usar el nombre de secreto correspondiente declarado en [src/env.ts](../src/env.ts). No subir archivos locales de credenciales al repositorio.

Primera instalación: si Wrangler indica que el Worker aún no existe y ofrece crear uno para guardar el secreto, verificar expresamente `wa-sensespsicologos` y la cuenta antes de aceptar. Si esa versión no permite ese flujo, crear primero el Worker vacío con ese nombre desde Cloudflare, guardar los secretos y después desplegar el código. Esto resuelve que [scripts/deploy-check.ts](../scripts/deploy-check.ts) exige encontrar `DASHBOARD_PASSWORD` remoto antes del despliegue normal.

Las operaciones `secret put` pueden crear versiones y desplegarlas; realizarlas solo sobre el Worker nuevo. Añadir secretos de canales y avisos cuando se hayan definido las integraciones.

## 7. Validar y desplegar

```powershell
pnpm typecheck
pnpm test
pnpm exec wrangler deploy --dry-run
pnpm deploy-check
pnpm run deploy
```

Resolver los errores antes de continuar. El dry run valida compilación y empaquetado, pero no acredita que las claves, modelos, permisos o canales funcionen. `pnpm run deploy` ejecuta el predeploy del proyecto; no omitirlo para esconder fallos.

Registrar la URL que devuelva Wrangler, actualizar `DASHBOARD_BASE_URL` si difiere y volver a desplegar. No conectar canales de clientes hasta terminar la configuración funcional.

## 8. Configurar panel y conocimiento

1. Abrir `/health`: debe responder `ok`. Esto solo confirma que el Worker responde.
2. Abrir `/admin` y acceder como `admin` con la contraseña nueva. Sin credenciales, el panel debe rechazar el acceso.
3. Completar identidad, zona horaria, servicios, horarios, instrucciones, modelo y contactos de Senses.
4. Cargar el conocimiento por el panel y comprobar una búsqueda que recupere información real del cliente.

Alternativa para conocimiento versionado: crear documentos propios en `member/kb/`, ejecutar `pnpm kb:reindex`, revisar el manifiesto generado y desplegarlo. Ese comando **solo genera el archivo local**; después hay que llamar a `POST /kb/reindex` con el header `X-Reindex-Token` y el token configurado. No escribir el token en documentación ni historial de comandos. El endpoint genera embeddings con Workers AI e inserta en el Vectorize nuevo. Código: [scripts/generate-fixtures.ts](../scripts/generate-fixtures.ts), [src/kb/reindex.ts](../src/kb/reindex.ts), [src/index.ts](../src/index.ts).

## 9. Conectar canales y avisos

- Elegir el canal de este cliente y usar únicamente sus cuentas/números/bots.
- Configurar sus secretos y, cuando corresponda, identificadores en el panel o variables.
- Registrar el webhook con la URL del Worker nuevo y la ruta implementada en [src/index.ts](../src/index.ts): `/webhooks/zernio`, `/webhooks/whatsapp`, `/webhooks/telegram`, etc., según el proveedor elegido.
- Revisar verificación de firmas y tokens del proveedor en [src/channels/](../src/channels/).
- Configurar destinatarios propios de Senses para avisos y derivación humana; comprobarlos con una prueba controlada.
- Si hay agenda, configurar la integración y zona horaria propias antes de habilitar reservas.

## 10. Criterios de aceptación

- [ ] Worker `wa-sensespsicologos` en la cuenta prevista; D1 y Vectorize nuevos enlazados.
- [ ] Sin referencias activas al Worker, D1, cuentas de mensajería ni destinatarios anteriores.
- [ ] Panel protegido y configuración de Senses persistente tras recargar.
- [ ] Mensaje real recibido y respondido en cada canal habilitado.
- [ ] Consulta sobre un servicio responde con conocimiento verificado; una pregunta sin información no inventa precios ni disponibilidad.
- [ ] Conversaciones y contactos de prueba aparecen únicamente en la D1 nueva.
- [ ] Derivación humana y aviso llegan al destinatario correcto, si se habilitan.
- [ ] Sin errores inesperados al observar `pnpm exec wrangler tail` durante las pruebas.
- [ ] Cron diario conservado; validación de sus resultados cuando llegue su ejecución.
- [ ] TypeScript, pruebas y empaquetado aprobados; URL y recursos registrados en documentación.

## Fuera de este primer despliegue

- R2 y desarrollo de carga/envío de archivos multimedia.
- Publicación del CLI y adaptación de su servidor de licencias. [cli/bin/cli.js](../cli/bin/cli.js) no es necesario para desplegar esta copia directamente con Wrangler.
- Dominio personalizado y automatización de CI/CD, salvo que se soliciten.
- Migración de datos de la instalación anterior.

## Referencias oficiales

- [Comandos D1](https://developers.cloudflare.com/d1/wrangler-commands/).
- [Vectorize](https://developers.cloudflare.com/vectorize/get-started/intro/).
- [Comandos Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/).
- [Secretos](https://developers.cloudflare.com/workers/configuration/secrets/).

Validar las opciones con la ayuda del Wrangler instalado antes de ejecutar; no actualizar dependencias para seguir ejemplos de otra versión.
