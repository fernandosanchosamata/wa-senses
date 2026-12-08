# Reinicio de conversaciones de prueba — SENSES

## Objetivo y autorización

Procedimiento operativo para que otro agente deje el CRM listo para una prueba desde cero, sin eliminar los datos del negocio ni cambiar el comportamiento del bot.

Ejecutar únicamente cuando el usuario solicite borrar o reiniciar las conversaciones de prueba. La existencia de este documento no autoriza una limpieza por sí sola. Este procedimiento borra todas las conversaciones del proyecto: si existen clientes reales, delimitar primero el alcance autorizado y adaptar las consultas; no aplicar el borrado global.

No ejecutar tests, evaluaciones, mensajes de WhatsApp ni correos de prueba como parte de la limpieza. Las lecturas de verificación y los despliegues temporales de mantenimiento no son pruebas conversacionales.

## Recursos que deben comprobarse antes de operar

Estos identificadores corresponden a las limpiezas realizadas en diciembre de 2026. Confirmar los valores actuales en [wrangler.toml](./wrangler.toml) y en los proveedores antes de utilizarlos.

| Recurso | Valor registrado |
|---|---|
| Worker | `wa-sensespsicologos` |
| URL | `https://wa-sensespsicologos.fernandosanchosamata.workers.dev` |
| Cuenta Cloudflare | `f68f54247c2d3d2c9e01e238fb926776` |
| D1 | `senses_bot_db` |
| ID D1 | `e22c5555-988a-41a7-b62a-2e97b9028786` |
| Durable Object | Binding `AGENT`, clase `SupportAgent` |
| Vectorize — conservar | `senses_bot_kb` |
| Cuenta WhatsApp en Zernio | `6ad0e26189d4b73baaf2fdcb` |
| Webhook de SENSES | `6afe2a8affc437819093187e` |
| Cron registrados | `0 3 * * *` y `*/15 * * * *` |

No modificar el proyecto antiguo `wa-eraldo`, sus datos, su webhook ni su configuración.

## Qué se limpia y qué se conserva

La limpieza incluye historial, metadata completa de las conversaciones, memoria del cliente, leads, propuestas, solicitudes de pago, comprobantes, coordinación, tickets y registros operativos derivados de estas pruebas.

Se conservan:

- Catálogo, tarifas y modalidades: `commercial_offers`.
- Conocimiento: `kb_docs` e índice Vectorize, sin reindexarlo ni vaciarlo.
- Contexto del negocio, instrucciones, pagos, identidad y preferencias: `settings`.
- Accesos y administración: `admin_emails`, `magic_links` y secretos del Worker.
- Conexiones, cuenta de WhatsApp y comportamiento del código.

El cambio temporal de `settings.bot_paused` debe restaurarse al valor original al terminar, junto con su `updated_at` si se utiliza la comparación íntegra de tablas.

No se borra el historial del teléfono del cliente ni el historial remoto de WhatsApp/Zernio. Tampoco se reinicia artificialmente la ventana de 24 horas de Meta. El nuevo mensaje entrante iniciará el nuevo historial local.

## Por qué no basta con borrar `messages`

El estado está repartido entre D1 y los Durable Objects:

- `conversations.metadata` contiene `commercialAdvice`, `conversationUnderstanding`, `commercialRegistration`, teléfono y otros datos del flujo.
- Las tablas relacionadas conservan pagos, comprobantes, tickets, memoria y análisis.
- Cada `SupportAgent` conserva estado, mensajes en búfer, tareas programadas y una alarma.

Hay que limpiar los agentes **antes de borrar `conversations`**, porque esa tabla permite localizar sus instancias por `channel` y `channel_user_id`.

## Credenciales y herramientas

Usar las credenciales operativas disponibles sin imprimirlas ni copiarlas al documento o a Git:

- Wrangler autenticado o un token Cloudflare con acceso a los recursos afectados.
- API key de Zernio para consultar y pausar únicamente el webhook de SENSES.
- Acceso administrativo del CRM para el endpoint temporal autenticado.

En esta máquina se utilizó [.dashboard-credentials.local](./.dashboard-credentials.local), archivo ignorado por Git, para la contraseña administrativa. Los helpers locales antiguos leían la API key de Zernio desde otro proyecto y el token OAuth de Wrangler desde el perfil del equipo: **son dependencias locales históricas, no requisitos de la aplicación**. Si no existen, utilizar las credenciales autorizadas actuales; no migrar claves a D1.

Los scripts y respaldos de operaciones anteriores están bajo [.wrangler/](./.wrangler/), que está ignorado por Git. Pueden no existir en otro checkout. No importar un helper sin revisarlo: algunos scripts de pausa se ejecutan inmediatamente al cargarlos con `require()`.

## Secuencia completa

### 1. Preparar una operación nueva

Crear un directorio único, por ejemplo `.wrangler/reset-senses-AAAAMMDD-HHMM/`. No reutilizar ni sobrescribir una carpeta de una limpieza anterior.

Guardar en él:

- Copias exactas del código que se modificará temporalmente, incluyendo cambios no confirmados en Git.
- Estado original del webhook, cron y `bot_paused`.
- Respaldo SQL de D1.
- Conteos iniciales, huellas de tablas preservadas, snapshots de agentes y reporte de resultado.

Inspeccionar el esquema actual y sus claves foráneas. La lista de tablas de este documento corresponde al esquema usado anteriormente; ajustar si hay nuevas tablas o dependencias.

### 2. Habilitar mantenimiento temporal de agentes

Normalmente **no está desplegado** el endpoint usado para limpiar agentes. Se añadió temporalmente y se retiró después de cada operación. Un HTTP 404 en esa ruta no significa que se hayan limpiado los agentes.

Archivos implicados:

- [src/agent.ts](./src/agent.ts): clase `SupportAgent`.
- [src/admin/routes.ts](./src/admin/routes.ts): ruta administrativa protegida por la autenticación existente.
- [src/agentStub.ts](./src/agentStub.ts): resolución del agente por nombre.

El método temporal utilizado fue equivalente a:

```ts
async temporaryTestReset(action: 'snapshot' | 'reset') {
  const before = {
    state: this.state,
    schedules: this.getSchedules(),
    alarm: await this.ctx.storage.getAlarm(),
  };

  if (action === 'reset') {
    for (const schedule of this.getSchedules()) {
      await this.cancelSchedule(schedule.id);
    }
    await this.ctx.storage.deleteAlarm();
    this.setState({ ...this.initialState });
  }

  return {
    before,
    pendingMessages: this.state.pendingMessages.length,
    schedules: this.getSchedules().length,
    alarm: await this.ctx.storage.getAlarm(),
  };
}
```

La ruta temporal `POST /admin/maintenance/test-reset-agents` debe:

1. Quedar detrás del middleware administrativo existente; nunca ser pública.
2. Exigir una confirmación explícita de mantenimiento y aceptar solo `snapshot` o `reset`.
3. Comprobar que `settings.bot_paused = '1'` antes de actuar.
4. Consultar `SELECT channel, channel_user_id FROM conversations`.
5. Resolver cada instancia con `getAgentStub(env, channel + ':' + channel_user_id)`.
6. Invocar el método anterior y devolver los resultados para guardarlos localmente.

Los scripts históricos enviaban `{ "action": "reset", "confirmation": "RESET_SENSES_TESTS_20261206" }`; ese texto era una confirmación adicional, no una credencial.

Desplegar el mantenimiento conservando variables y secretos:

```powershell
pnpm run deploy --keep-vars
```

Revisar el resultado real del despliegue antes de seguir. No cambiar otras funcionalidades ni ejecutar pruebas.

### 3. Pausar entradas y trabajos

Guardar primero los valores originales; después:

1. Desactivar únicamente el webhook de SENSES en Zernio.
2. Establecer `settings.bot_paused = '1'`.
3. Suspender temporalmente los cron del Worker.
4. Asegurarse de que no queda una generación en curso que pueda escribir después de la limpieza. No confiar solo en `bot_paused`: una ejecución iniciada antes puede haber pasado esa comprobación.

APIs utilizadas en las operaciones anteriores:

| Operación | API |
|---|---|
| Consultar webhook | `GET https://zernio.com/api/v1/webhooks/settings` |
| Pausar/restaurar webhook | `PUT https://zernio.com/api/v1/webhooks/settings`, con `webhookId` e `isActive` |
| Consultar cron | `GET /accounts/{account}/workers/scripts/wa-sensespsicologos/schedules` en API Cloudflare |
| Suspender/restaurar cron | `PUT` sobre la misma ruta; `[]` suspende los cron |
| Consultar/actualizar D1 | `POST /accounts/{account}/d1/database/{database}/query`, con SQL y parámetros |

Usar los valores guardados para restaurar, no asumir que los cron o el webhook siguen iguales a los de esta guía.

### 4. Respaldar D1 y los agentes

Con la recepción pausada, exportar D1 a la carpeta nueva:

```powershell
node node_modules/wrangler/bin/wrangler.js d1 export senses_bot_db --remote --output .wrangler/reset-senses-AAAAMMDD-HHMM/senses-before-reset.sql
```

Verificar que el archivo existe, tiene contenido SQL y guardar su tamaño y SHA-256. No publicar el enlace temporal de descarga ni subir el respaldo a Git: contiene datos personales.

Registrar conteos de tablas a limpiar y huellas SHA-256 de `SELECT * ... ORDER BY 1` sobre `kb_docs`, `commercial_offers`, `settings`, `admin_emails` y `magic_links`. Estas huellas se toman con el bot ya pausado y se comparan antes de restaurar `bot_paused`.

Invocar el mantenimiento con `action: snapshot` y guardar el resultado completo antes de reiniciar los agentes.

### 5. Reiniciar agentes y borrar datos relacionados

Invocar `action: reset` y comprobar para cada agente:

- `pendingMessages = 0`.
- `schedules = 0`.
- `alarm = null`.

Si esto falla, no continuar con el borrado de D1 hasta resolverlo.

Eliminar los datos en orden hijo → padre. Este fue el orden usado en las limpiezas anteriores:

```sql
DELETE FROM notification_jobs;
DELETE FROM notification_events;
DELETE FROM commercial_coordination;
DELETE FROM commercial_receipt_reviews;
DELETE FROM payment_receipt_images;
DELETE FROM payment_receipts;
DELETE FROM commercial_payments;
DELETE FROM commercial_quotes;
DELETE FROM commercial_pipeline_interests;
DELETE FROM communication_preferences;
DELETE FROM conversation_analysis_locks;
DELETE FROM conversation_insights;
DELETE FROM customer_facts;
DELETE FROM followup_sends;
DELETE FROM tracked_links;
DELETE FROM keyword_hits;
DELETE FROM conv_labels;
DELETE FROM template_sends;
DELETE FROM improvement_suggestions;
DELETE FROM tickets;
DELETE FROM leads;
DELETE FROM messages;
DELETE FROM conversations;
DELETE FROM sqlite_sequence WHERE name IN ('keyword_hits', 'template_sends');
```

Este SQL es global, no filtra por teléfono. Usarlo solo si todas las filas afectadas pertenecen al reinicio autorizado. No ejecutar un bucle que borre todas las tablas del esquema ni desactivar claves foráneas para ocultar dependencias.

Antes de usar un archivo SQL con Wrangler, revisar que apunte a `senses_bot_db --remote`. Con API D1, comprobar tanto el estado HTTP como `success` en cada resultado. Si el cliente no garantiza atomicidad del conjunto, registrar qué pasos terminaron y verificar todos los conteos tras un error antes de reintentar.

### 6. Verificar la limpieza

Sin mensajes ni tests:

- Todas las tablas de datos de prueba listadas deben tener cero filas.
- Las huellas de las cinco tablas preservadas deben coincidir.
- El índice Vectorize y los secretos no se modificaron.
- Guardar `reset-report.json` con conteos antes/después, agentes reiniciados y `verified: true` solo si las comprobaciones terminaron correctamente.

### 7. Retirar mantenimiento y restaurar la operación

1. Restaurar las copias **de esta operación** de los archivos modificados temporalmente. No usar un `git checkout` que descarte cambios previos del proyecto.
2. Confirmar que ya no aparecen el método ni la ruta temporal en el código.
3. Desplegar de nuevo con `pnpm run deploy --keep-vars` y esperar la confirmación.
4. Consultar y restaurar los cron originales: un despliegue puede volver a aplicar los de Wrangler.
5. Restaurar el valor y el `updated_at` originales de `bot_paused`.
6. Restaurar `isActive` del webhook al valor original, conservando su cuenta y URL.
7. Leer nuevamente estado de bot, webhook y cron para confirmar que quedaron restaurados.

No detenerse después del borrado dejando el sistema pausado. No declarar terminado el trabajo hasta completar la restauración.

## Si la ejecución se interrumpe

- **Antes de borrar:** revisar el reporte y las pausas. Si se abandona la operación, retirar el mantenimiento y restaurar el estado original sin borrar nada.
- **Durante el borrado:** mantener la recepción pausada, consultar los conteos y revisar el resultado real. No repetir todo a ciegas ni crear un respaldo “antes” encima del original.
- **Después de borrar:** no ejecutar otra limpieza; continuar con retiro del mantenimiento, despliegue y reactivación.
- **Despliegue sin resultado o proceso perdido:** consultar los deployments del Worker y su versión activa antes de repetirlo. Un proceso interrumpido puede haber terminado en el proveedor.
- **HTTP 404 de mantenimiento:** la ruta temporal no está desplegada o no es la versión esperada; comprobarlo antes de borrar D1.
- **HTTP 409 por bot activo:** pausar primero; no quitar la comprobación para forzar el borrado.
- **Restauración de respaldo necesaria:** no importar automáticamente sobre datos nuevos. Determinar qué se perdió y el alcance de recuperación antes de sobrescribir datos; el respaldo contiene tanto información del negocio como conversaciones.

## Referencias locales de la última operación documentada

Si siguen presentes en este equipo:

- [.wrangler/reset-senses-next/](./.wrangler/reset-senses-next/): respaldo, copias de código, snapshots y reporte.
- [.wrangler/freeze-reset-next.cjs](./.wrangler/freeze-reset-next.cjs): pausa de entradas y trabajos.
- [.wrangler/execute-test-reset-next.cjs](./.wrangler/execute-test-reset-next.cjs): snapshots, reinicio, borrado y verificaciones. Aunque el nombre contiene `test`, no ejecuta la suite de tests.
- [.wrangler/resume-reset-next.cjs](./.wrangler/resume-reset-next.cjs): restauración operativa.

Estos scripts tienen identificadores y carpetas fijos, y **no deben ejecutarse sin adaptarlos a una operación nueva**. El endpoint temporal no forma parte del despliegue normal. Los archivos originales de código guardados en una operación antigua tampoco deben restaurarse sobre una versión posterior.

## Cierre al usuario

Informar brevemente qué registros se eliminaron, que configuración/catálogo/conocimiento se conservaron, que bot y conexión quedaron restaurados y que no se ejecutaron tests ni se enviaron mensajes. Si falta alguna restauración, indicarlo expresamente y continuar hasta resolverla.
