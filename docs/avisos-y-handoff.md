# Avisos al equipo, Resend y atención humana

Etapa 4, 9 de noviembre de 2026.

## Flujo comercial

1. El bot resuelve dudas. Una consulta de precio o «estoy interesado» no confirma una contratación.
2. Ante una solicitud explícita, el controlador recopila los datos pendientes, uno por respuesta.
3. La confirmación solicita autorización para registrar nombre, contacto y servicio y avisar al equipo para que contacte al interesado.
4. Con los datos confirmados se guarda el lead y se crea o reutiliza un ticket comercial.
5. Se intenta avisar por los canales habilitados y se registra el resultado por canal.

Las autorizaciones anteriores que solo permitían registrar datos no se convierten retroactivamente en permiso de aviso. El estado debe tener la nueva autorización (`consentVersion=2`). Si el cliente retira su autorización, un reintento manual comercial vuelve a comprobarla antes de enviar.

El aviso comercial incluye nombre, contacto preferido, servicio solicitado, destinatario e institución si corresponde, más un enlace a la conversación. No incluye el historial, documentos ni relatos clínicos. Registrar interés no confirma disponibilidad, una reserva ni una contratación.

## Configuración

Entrar en **Configuración → Avisos al equipo** (`/admin/notifications`). Los ajustes no secretos se guardan en D1 `settings` sin desplegar:

| Ajuste | Clave |
|---|---|
| Correo habilitado | `notice_email_enabled` |
| Destinatario del equipo | `notice_email_to` |
| Remitente | `notice_email_from` |
| Telegram habilitado | `notice_telegram_enabled` |
| Chat ID | `notice_telegram_chat` |
| Alcance | `notice_scope` |
| Pausa comercial | `commercial_pause_minutes` |

El alcance inicial de esta instalación es **solo interesados comerciales confirmados**. También se puede elegir avisar por solicitudes de atención humana. Los otros tickets siguen disponibles en el panel aunque no se envíe un aviso externo. Las alertas operativas del watchdog utilizan los canales habilitados independientemente del alcance comercial.

Se conserva compatibilidad con `OWNER_EMAIL`, `RESEND_FROM`, `OWNER_TELEGRAM_CHAT_ID` y la configuración previa de WhatsApp mediante Twilio y plantilla aprobada. Los ajustes del panel tienen prioridad. El envío por Twilio continúa reservado al plan Pro del bot, distinto del plan de Cloudflare.

Guardar ajustes no envía mensajes. La pantalla muestra si los secretos están presentes, no sus valores. Presencia de una clave no equivale a credencial válida ni a dominio verificado.

## Resend en Cloudflare

El Worker llama a la API de Resend; no se crea un buzón en Cloudflare. El destinatario recibe en su correo habitual.

1. Crear una cuenta en Resend y obtener una API key para envío.
2. Desde el proyecto ejecutar `pnpm exec wrangler secret put RESEND_API_KEY` e introducir la clave cuando se solicite. No guardarla en Git, documentos o `wrangler.toml`.
3. En Avisos al equipo, habilitar correo e ingresar destinatario y remitente.
4. Para pruebas, `onboarding@resend.dev` permite enviar únicamente al correo asociado a la cuenta de Resend. Para producción, verificar un dominio controlado en Resend, agregar los registros DNS solicitados y usar un remitente de ese dominio, por ejemplo `avisos@tudominio.com`.
5. Guardar y usar **Enviar prueba a los destinos configurados**. Esa acción sí envía mensajes. Se deduplica una prueba por canal por minuto. Revisar estados y bandeja de entrada, incluida la carpeta de correo no deseado.

El plan Free de Resend consultado el 9 de noviembre de 2026 publica 3000 correos al mes y 100 al día; comprobar las cuotas vigentes en [Resend](https://resend.com/pricing). La integración y la restricción del remitente de prueba están documentadas por [Cloudflare](https://developers.cloudflare.com/workers/tutorials/send-emails-with-resend/) y [Resend](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain).

No se verifica automáticamente la propiedad del dominio desde este panel. Un rechazo por dominio, destinatario o credencial debe corregirse en Resend/configuración y luego reintentarse desde un aviso rechazado.

## Telegram

1. Crear un bot con [BotFather](https://t.me/BotFather), abrirlo e iniciar el chat.
2. Obtener el chat ID del destinatario mediante la API `getUpdates` si el bot no tiene webhook. No eliminar un webhook existente solo para obtenerlo.
3. Guardar el token mediante `pnpm exec wrangler secret put TELEGRAM_BOT_TOKEN`.
4. Habilitar Telegram e ingresar el chat ID en el panel. Los grupos pueden tener ID negativo.
5. Enviar una prueba desde el botón explícito del panel.

Si ese token ya se usa como canal de clientes, no sustituirlo sin revisar esa conexión: la instalación reutiliza el mismo secreto. Para solo enviar avisos no se necesita configurar un webhook. Telegram recibe un aviso con enlace; no permite responder desde Telegram al cliente de WhatsApp.

## Registro y deduplicación

Se agregan dos tablas mediante `src/db/migrations/2026-11-09-notifications.sql`: `notification_events` agrupa cada solicitud y `notification_jobs` registra cada canal. El esquema de instalaciones nuevas también las incluye.

Para actualizar otra instalación existente, aplicar antes de desplegar: `pnpm exec wrangler d1 execute senses_bot_db --remote --file=src/db/migrations/2026-11-09-notifications.sql`, adaptando el nombre de base de datos. La migración es idempotente ; en Senses nueva se usa el esquema completo; no borra tablas ni registros anteriores.

El evento comercial utiliza el ID del lead y el ticket comercial tiene ID estable. Repetir la misma solicitud no crea nuevos tickets o correos. El handoff adicional del modelo puede reutilizar ese ticket en lugar de duplicarlo. Un lead vendido o perdido permite comenzar una nueva recopilación y una nueva solicitud; no se reutiliza automáticamente como oportunidad abierta.

Las solicitudes humanas no comerciales reutilizan un ticket abierto de esa conversación. Tras resolverlo, una nueva solicitud puede crear otro. El envío general usa un texto genérico con enlace, sin copiar el resumen potencialmente sensible al aviso externo.

Los jobs conservan la instantánea del mensaje para el envío. No contienen API keys, tokens ni encabezados de autorización. Una reclamación atómica del job impide que dos ejecuciones lo envíen simultáneamente. Resend recibe además una clave de idempotencia; su ventana documentada es de 24 horas. El registro persistente de la aplicación evita repetir jobs aceptados después de esa ventana. Ver [idempotencia de Resend](https://resend.com/docs/dashboard/emails/idempotency-keys).

## Estados y reintentos

| Estado | Interpretación |
|---|---|
| `pending` | Todavía no se ha enviado. |
| `sending` | Ejecución reclamada; si persiste, comprobar proveedor. |
| `sent` | El proveedor aceptó el mensaje y devolvió identificador. No prueba entrega o lectura. |
| `failed` | Rechazo explícito, por ejemplo HTTP 403. Se permite un reintento manual. |
| `unknown` | Red, timeout, respuesta ambigua o error 5xx. No se reintenta ciegamente. |
| `not_configured` | No había canal listo o se deshabilitó. Configurar y solicitar reintento. |
| `skipped` | Omitido por el alcance, por ejemplo una solicitud general en modo solo comercial. |

El panel permite reintentar solicitudes comerciales y humanas sin repetir los canales ya aceptados. En rechazos conocidos se actualiza la configuración del destino y se conserva el evento. Si existe un canal con resultado desconocido o en proceso, el reintento se bloquea hasta comprobar el proveedor; no hay un botón que fuerce automáticamente otro envío ambiguo. No se afirma una garantía absoluta de entrega única ante todos los fallos externos.

No se implementaron webhooks de entrega, rebote o lectura. La información visible es aceptación o rechazo de la API, con código genérico; no se almacenan cuerpos crudos de errores que puedan revelar credenciales o destinos adicionales.

## Pausa y atención del asesor

La preferencia elegida es **avisar y seguir respondiendo hasta que intervenga el asesor** (`commercial_pause_minutes=0`). Responder manualmente desde el panel conserva la pausa de una hora existente. **Devolver bot** reanuda la conversación con el resumen del asesor. Resolver un ticket no reanuda por sí solo el bot.

Existe una opción de pausa comercial de una hora. Solo se aplica si algún canal fue aceptado. No se extiende al repetir la solicitud, no acorta una pausa previa más larga y no se vuelve a aplicar después de una reanudación humana del mismo evento.

Si no hay canal configurado o fallan los avisos, lead y ticket permanecen en el panel y no se aplica esa pausa automática. El mensaje al cliente no afirma que un asesor haya recibido o leído un aviso no confirmado.

## Verificación

Las pruebas usan D1 local y proveedores simulados: autorización, idempotencia, rechazo, respuesta ambigua, estados independientes por canal, alcance comercial/general, ticket reutilizado, pausa y reanudación, guardado autenticado y ausencia de claves en HTML. Las pruebas de producción de esta implementación no envían correos, Telegram o WhatsApp ni crean clientes ficticios. La entrega real requiere que el administrador configure sus credenciales/destinos y pulse el botón de prueba.
