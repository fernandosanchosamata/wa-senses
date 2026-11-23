# Deploy de un bot desde cero

GitHub → Cloudflare → panel del bot → Zernio → prueba final.

## 1. Pre-requisitos

1. Proyecto listo, con `package.json`, `pnpm-lock.yaml`, `wrangler.toml` y esquema D1.
2. Git, Node 24 y pnpm 12.15.0 instalados.
3. Acceso a GitHub, Cloudflare y Zernio.
4. API key de Zernio y API key de OpenRouter.
5. Número conectado en Zernio o sandbox activo con tu celular autorizado.
6. Contraseña del panel y dos secretos nuevos: firma del webhook y reindexación de conocimiento. Guardarlos en un gestor de contraseñas.

Elegir nombres propios. Ejemplo para otro bot:

| Recurso | Nombre de ejemplo |
|---|---|
| Repositorio privado | `wa-nuevo-bot` |
| Worker | `wa-nuevo-bot` |
| D1 | `nuevo_bot_db` |
| Vectorize | `nuevo_bot_kb` |

Para cada bot: Worker, D1, Vectorize, contraseña y secreto de webhook independientes. No copiar datos ni IDs del bot anterior.

## 2. Instalando en GitHub

1. Preparar una copia limpia del proyecto, sin `.git`, `.wrangler`, `node_modules` ni archivos de credenciales de otra instalación.
2. Revisar `.gitignore`: excluir `.dev.vars`, `.env*`, `.wrangler/` y archivos locales de credenciales.
3. Cambiar en `wrangler.toml` el nombre del Worker, D1, Vectorize y `LLM_PROVIDER = "openrouter"`. Retirar UUID, URL y cuenta Zernio heredados.
4. Cambiar los comandos D1 de `package.json` al nombre de la base nueva.
5. Limpiar datos del negocio anterior en `member/`; cargar después los datos reales desde el panel.
6. Crear en GitHub un repositorio **privado y vacío**, sin README inicial.
7. Desde la carpeta del proyecto:

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
git init -b main
git add -A
git commit -m "chore: iniciar bot"
git remote add origin https://github.com/TU-USUARIO/wa-nuevo-bot.git
git push -u origin main
```

No continuar con pruebas fallidas. Si la copia ya tiene historial Git, preparar una carpeta nueva sin ese historial antes de `git init`.

## 3. Instalando en Cloudflare

### Crear Worker y recursos

1. Cloudflare → **Workers & Pages → Create application** → crear un Worker básico con el nombre elegido. Todavía sin conectar GitHub.
2. En la terminal del proyecto:

```powershell
pnpm exec wrangler login
pnpm exec wrangler whoami
pnpm exec wrangler d1 list
pnpm exec wrangler vectorize list
pnpm exec wrangler d1 create nuevo_bot_db
pnpm exec wrangler vectorize create nuevo_bot_kb --dimensions=1024 --metric=cosine
```

Si esos recursos ya existen, elegir otros nombres; no reutilizar ni borrar los de otro bot.

3. En `wrangler.toml`, colocar `account_id`, el UUID D1 nuevo y la URL `https://wa-nuevo-bot.TU-SUBDOMINIO.workers.dev` en `DASHBOARD_BASE_URL`.
4. Mantener bindings `DB`, `KB`, `AI`, `AGENT`, clase `SupportAgent`, migración `v1` y cron `0 3 * * *`. Dejar R2 desactivado.
5. Inicializar únicamente la D1 nueva:

```powershell
pnpm exec wrangler d1 execute nuevo_bot_db --remote --file=src/db/schema.sql
```

### Guardar secretos y desplegar

1. Worker → **Settings → Variables and Secrets** → añadir como **Secret**:

| Nombre | Valor |
|---|---|
| `DASHBOARD_PASSWORD` | Contraseña elegida para el panel |
| `KB_REINDEX_TOKEN` | Token nuevo para reindexar conocimiento |
| `ZERNIO_WEBHOOK_SECRET` | Secreto nuevo; usar el mismo al crear el webhook en Zernio |
| `ZERNIO_API_KEY` | API key de Zernio |
| `OPENROUTER_API_KEY` | API key de OpenRouter |

2. Guardar y aplicar los cambios. Estos secretos van en el **Worker**, no en las variables de build.
3. Ejecutar:

```powershell
pnpm typecheck
pnpm test
pnpm exec wrangler deploy --dry-run
pnpm run deploy
```

4. Abrir la URL `/health`: debe mostrar `ok`.
5. Abrir `/admin`: usuario `admin` y la contraseña de `DASHBOARD_PASSWORD`.

### Conectar GitHub con Cloudflare

1. Subir la configuración definitiva:

```powershell
git add -A
git commit -m "chore: configurar recursos del bot"
git push
```

2. Worker → **Settings → Builds → Connect** → autorizar GitHub y seleccionar el repositorio.
3. Configurar:

| Campo | Valor |
|---|---|
| Production branch | `main` |
| Root directory | Raíz del repositorio |
| Build command | `pnpm typecheck && pnpm test` |
| Deploy command | `pnpm run deploy` |
| Preview command | Dejar el predeterminado; desactivar builds de otras ramas por ahora |
| Build variable `NODE_VERSION` | `24` |
| Build variable `PNPM_VERSION` | `12.15.0` |

4. Confirmar que el Worker conectado coincide con `name` en `wrangler.toml`.
5. Ejecutar un build y verificar **pruebas y deploy en verde**. El token de build debe permitir desplegar y consultar secretos, porque el predeploy usa `wrangler secret list`.

Desde ahora, cada push a `main` debe iniciar un despliegue. GitHub no copia bases de datos ni secretos.

## 4. Configurando el panel del bot

1. Entrar en `/admin` → **Configuración → Modelo de IA**.
2. Seleccionar **OpenRouter**, elegir los modelos y guardar. La clave ya está en el secreto del Worker; no hace falta duplicarla en el panel.
3. Ejecutar la prueba del modelo y confirmar una respuesta válida.
4. Configurar nombre del negocio, nombre del asistente, zona horaria, servicios, horarios e instrucciones.
5. Cargar conocimiento propio y configurar destinatarios de avisos, si se utilizan.

## 5. Configurando Zernio

1. Activar el sandbox para tu celular o conectar el número del negocio.
2. Zernio → **Webhooks → crear webhook**:

| Campo | Valor |
|---|---|
| Nombre | Nombre del bot |
| URL | `https://wa-nuevo-bot.TU-SUBDOMINIO.workers.dev/webhooks/zernio` |
| Evento | Solo `message.received` |
| Secret | Mismo valor de `ZERNIO_WEBHOOK_SECRET` |
| Estado | Activo |
| Delivery scope → Accounts | Solo la cuenta del número de este bot |

3. Revisar los webhooks de los otros bots: cada uno debe tener únicamente su cuenta. Evitar **All accounts**.
4. Se puede dejar **All profiles** si el filtro de cuenta ya está definido.
5. Enviar un evento de prueba desde Zernio y comprobar respuesta HTTP 2xx en sus logs.

### Si el sandbox no aparece en Accounts

Aplicar su filtro por API. En PowerShell, introducir la clave oculta y consultar IDs:

```powershell
$secureKey = Read-Host 'ZERNIO_API_KEY' -AsSecureString
$key = [System.Net.NetworkCredential]::new('', $secureKey).Password
$headers = @{ Authorization = "Bearer $key" }
$api = 'https://zernio.com/api/v1'
(Invoke-RestMethod "$api/accounts?includeSandbox=true&platform=whatsapp" -Headers $headers).accounts |
  Select-Object _id, username
(Invoke-RestMethod "$api/webhooks/settings" -Headers $headers).webhooks |
  Select-Object _id, name, url, accountIds
```

Identificar el sandbox por su número y el webhook por la URL del Worker nuevo. Aplicar solo a ese webhook:

```powershell
$webhookId = Read-Host 'ID del webhook NUEVO'
$accountId = Read-Host 'ID de la cuenta sandbox'
$body = @{ webhookId = $webhookId; accountIds = @($accountId) } | ConvertTo-Json
$null = Invoke-RestMethod "$api/webhooks/settings" -Method Put -Headers $headers -ContentType 'application/json' -Body $body
(Invoke-RestMethod "$api/webhooks/settings" -Headers $headers).webhooks |
  Select-Object _id, name, accountIds
$headers.Clear()
$key = $null
$secureKey.Dispose()
```

Confirmar que `accountIds` contiene solo el ID elegido. El script `zernio-routing-check.ps1` de esta instalación tiene IDs de Senses: no usar su opción de actualización para otro bot.

## 6. Prueba final

- [ ] `/health` responde `ok`.
- [ ] `/admin` pide contraseña y permite entrar.
- [ ] Prueba de OpenRouter correcta.
- [ ] Webhook activo, firma coincidente y cuenta filtrada.
- [ ] Un mensaje nuevo a este número aparece y recibe respuesta en este bot.
- [ ] Un mensaje al número del bot anterior llega únicamente al bot anterior.
- [ ] Un push a `main` termina con build y deploy aprobados.

Si no aparece el mensaje: revisar logs del webhook en Zernio. HTTP 403: revisar firma/secreto. Si aparece pero no responde: revisar IA y logs del Worker (`pnpm exec wrangler tail`).

## Referencias

- [Configuración de Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).
- [Versiones de Node y pnpm en Cloudflare](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/).
- [Webhooks y filtros de Zernio](https://docs.zernio.com/webhooks#routing-by-profile-or-account).
- [Sandbox de WhatsApp](https://docs.zernio.com/platforms/whatsapp/sandbox).
- [Actualizar filtros por API](https://docs.zernio.com/webhooks/update-webhook-settings).
