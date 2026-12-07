# Traslado del número de WhatsApp a Senses

Realizado el 6 de diciembre de 2026. Configuración final verificada a las 19:15:55 UTC.

## Resultado

- Número: **+51 924 332 770**.
- Cuenta conectada de Zernio: `6ad0e26189d4b73baaf2fdcb`.
- Destino: `wa-sensespsicologos`.
- Webhook de Senses: `6afe2a8affc437819093187e`, activo, renombrado a **Senses WhatsApp** y limitado al número indicado.
- URL: `https://wa-sensespsicologos.fernandosanchosamata.workers.dev/webhooks/zernio`.
- Evento: `message.received`.
- El sandbox `6a180a034c7f364ffded3c9c` dejó de estar asignado al webhook de Senses. Su cuenta no fue eliminada.
- Webhook anterior `6ad1025a33311de82ceecd86`, dirigido a `wa-eraldo`, desactivado.
- `wa-eraldo` conserva `bot_paused=1`. Ya estaba pausado; se reafirmó ese valor.
- Cron anterior `0 3 * * *` de `wa-eraldo` retirado. En el proyecto anterior también se dejó `crons = []` para evitar reactivarlo en un futuro despliegue.
- Senses conserva `bot_paused=0` y sus tareas programadas existentes.

No se importaron ni eliminaron conversaciones, leads, pagos, tickets ni memorias. No se cambiaron conocimientos, instrucciones, prompt, catálogo ni datos de pago. No se desplegó código del otro proyecto ni se ejecutaron tests o envíos de prueba.

## Configuración anterior

| Webhook | Estado anterior | Filtro anterior |
| --- | --- | --- |
| Senses Sandbox (`6afe2a8affc437819093187e`) | Activo | Sandbox `6a180a034c7f364ffded3c9c` |
| wa-eraldo bot (`6ad1025a33311de82ceecd86`) | Activo | Número `6ad0e26189d4b73baaf2fdcb` |

El Worker anterior ya tenía la pausa global activa, pero conservaba el webhook y su cron diario.

## API utilizadas

### Zernio

Base: `https://zernio.com/api`. Autenticación Bearer con la API key existente en el archivo local `.dev.vars` del proyecto anterior. La clave se leyó en memoria: no se copió al informe ni se mostró en consola.

| Método y endpoint | Uso |
| --- | --- |
| `GET /v1/accounts?includeSandbox=true&platform=whatsapp` | Identificar y verificar el número, su cuenta conectada y su estado activo. |
| `GET /v1/webhooks/settings` | Leer los filtros y destinos antes del cambio, verificar la desactivación anterior y comprobar el resultado final. |
| `PUT /v1/webhooks/settings` | Desactivar el webhook anterior y cambiar el filtro y nombre del webhook de Senses. |

Primer cambio:

```json
{"webhookId":"6ad1025a33311de82ceecd86","isActive":false}
```

Segundo cambio:

```json
{"webhookId":"6afe2a8affc437819093187e","name":"Senses WhatsApp","accountIds":["6ad0e26189d4b73baaf2fdcb"],"isActive":true}
```

No se enviaron campos de secreto, URL ni eventos en estas actualizaciones: conservaron sus valores existentes. No se rotaron claves ni secretos de firma. Tampoco se invocaron endpoints de envío de mensajes, redelivery o pruebas de webhook.

Documentación: [actualizar webhook](https://docs.zernio.com/webhooks/update-webhook-settings).

### Cloudflare

Base: `https://api.cloudflare.com/client/v4`. Cuenta: `f68f54247c2d3d2c9e01e238fb926776`. Se utilizó la sesión OAuth existente de Wrangler; no se crearon ni publicaron tokens.

| Método y endpoint | Uso |
| --- | --- |
| `GET /accounts/{account}/workers/scripts/wa-sensespsicologos/settings` | Verificar la presencia de los nombres de secretos requeridos, sin recuperar sus valores. |
| `GET /accounts/{account}/workers/scripts/wa-eraldo/schedules` | Respaldar y comprobar las tareas programadas del Worker anterior. |
| `PUT /accounts/{account}/workers/scripts/wa-eraldo/schedules` | Enviar `[]` para desactivar sus cron triggers. |
| `POST /accounts/{account}/d1/database/{database}/query` | Leer el estado de pausa anterior y reafirmar `bot_paused=1` en la base anterior. Leer `bot_paused=0` en Senses. |

Bases involucradas: `horizontes_bot_db` (`d10874ed-a9cf-4868-afbe-9e6657311b82`) para la pausa del bot anterior; `senses_bot_db` (`e22c5555-988a-41a7-b62a-2e97b9028786`) solo para lectura del estado de pausa de Senses.

La única modificación SQL fue sobre la clave `bot_paused` de la base anterior:

```sql
INSERT INTO settings(key,value,updated_at) VALUES('bot_paused','1',?)
ON CONFLICT(key) DO UPDATE SET value='1',updated_at=excluded.updated_at;
```

También se utilizó `wrangler whoami` para renovar/verificar la sesión administrativa y sus permisos; `wrangler d1 execute` realizó la consulta de lectura en Senses.

Documentación: [cron triggers por API](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/schedules/methods/update/) y [consultas D1](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/).

## Archivos y respaldo de la operación

- Proyecto anterior: `D:/git/ai/others/wa-horizontes/forja`.
- Archivo modificado allí: `wrangler.toml`, únicamente la línea de cron triggers. No se desplegaron sus otros cambios pendientes ni se creó un commit en ese proyecto.
- Respaldo local de la configuración anterior y resultado: `.wrangler/transfer-zernio-20261206/before.json`, `operations.json` y `wa-eraldo-wrangler-before.toml` en el proyecto Senses. Esa carpeta está excluida de Git.
- El `ZERNIO_ACCOUNT_ID` de Senses no se cambió: el adaptador obtiene la cuenta del evento entrante y la utiliza al responder. El filtro activo está en Zernio.

## Cómo revertir el enrutamiento

1. Desactivar temporalmente el webhook de Senses mientras se prepara el retorno.
2. Restaurar su nombre `Senses Sandbox`, filtro `accountIds=["6a180a034c7f364ffded3c9c"]` y estado activo.
3. Restaurar el webhook anterior a `isActive=true`, conservando su filtro del número real.
4. Si se desea volver a ejecutar sus procesos programados, restaurar `[{"cron":"0 3 * * *"}]` mediante la API de schedules y la línea equivalente en su configuración local.
5. Mantener `bot_paused=1` para volver al estado exacto anterior. Reactivarlo para atender requiere cambiarlo expresamente a `0`; eso sería una acción adicional.
6. Consultar de nuevo ambos webhooks y comprobar que el número real tiene un solo destino activo.

## Límite de la verificación

Se verificó la configuración mediante lecturas posteriores a los cambios. No se comprobó la entrega de un mensaje real ni la respuesta del modelo. Para hacerlo, el responsable puede escribir al número real; la conversación nueva será atendida por Senses sin importar el historial del otro proyecto. Los historiales existentes de Senses siguen conservados.
