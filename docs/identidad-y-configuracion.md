# Identidad y configuración del negocio

Etapa 1, 9 de noviembre de 2026. Esta página reemplaza las indicaciones anteriores de editar nombres o zona de `member/config.local.ts` para personalizar esta instalación.

## Panel y almacenamiento

En **Configuración → Identidad del negocio** se editan nombre del negocio, nombre del bot y zona horaria. Se guardan en la tabla D1 `settings`, claves `business_name`, `bot_name` y `business_timezone`. No hay tabla nueva.

**Guardar identidad** valida y guarda los tres valores en un lote atómico y recarga el panel para mostrar el resultado. Los nombres admiten entre 1 y 120 caracteres, sin saltos de línea. La zona debe ser reconocida por `Intl.DateTimeFormat`, por ejemplo `America/Lima`; se permite escribir otras zonas válidas. Un error de validación conserva los valores anteriores. El endpoint requiere autenticación y comprueba `Origin` si está presente. El guardado general de Configuración también admite esos campos.

No se necesita guardar el formulario de modelos ni modificar credenciales para guardar identidad.

## Prioridad y uso

`src/identity.ts` centraliza la resolución. D1 tiene prioridad sobre las variables de entorno heredadas, que se conservan como compatibilidad para otras instalaciones. El entorno no se copia automáticamente a D1. Sin configuración se utilizan **Negocio sin configurar**, **Asistente** y **UTC**, sin identidad ni zona de negocios de ejemplo.

Cada petición autenticada del panel recibe una copia del entorno con la identidad resuelta; no se modifican variables globales compartidas. El agente resuelve D1 al preparar cada respuesta y utiliza esa identidad en el prompt y las herramientas. Las tareas programadas también la resuelven desde D1.

Se aplica a los nombres del panel y selector de proyectos, la identidad y fecha del prompt automático, las fechas de conversaciones/leads/tickets y la identidad utilizada por avisos y tareas programadas. Los textos y logos fijos de Eraldo del diseño se reemplazan por nombres efectivos y un símbolo neutro. No se incorpora subida de logos ni se renombra el Worker, dominio o recursos de Cloudflare.

## Zona general y Cal.com

La zona del panel y del prompt procede de `business_timezone`. Un `CALCOM_TIMEZONE` explícito conserva prioridad para reservas; si no existe, Cal.com utiliza la zona efectiva del negocio. No se cambian reservas existentes ni la configuración remota del calendario. Conviene confirmar ambas zonas antes de activar la agenda.

## Prompt automático y manual

Sin `system_prompt_override`, los nombres y la zona guardados se incorporan al prompt en la siguiente respuesta, sin desplegar. Un prompt manual no se reescribe: puede conservar nombres o fechas escritos a mano y requiere revisión o volver al automático conscientemente. El formulario advierte esta diferencia.

La limpieza de otras reglas de la plantilla corresponde a la etapa 2. Esta etapa no cambia las reglas de handoff, datos comerciales, pausas o selección del modelo.

## Migración de Senses

Se conservó el `bot_name = SENSES` existente. Se agregaron, solo si no existían, `business_name = Senses Psicólogos S.A.C.` y `business_timezone = America/Lima`. Son datos de esta instalación, no valores predeterminados del proyecto. No se alteraron documentos, conversaciones, credenciales ni los demás ajustes.

Se retiraron los nombres del negocio y bot de `wrangler.toml` de esta instalación. El chequeo de despliegue ya no exige `BOT_NAME`. `.dev.vars` sigue siendo local; las variables heredadas actúan como respaldo si falta un dato en la D1 usada en ese entorno. Los futuros cambios de identidad no requieren desplegar.

El catálogo y el respaldo textual de Información del negocio en `member/config.local.ts` siguen pendientes de sus etapas. No se migraron servicios a una tabla de catálogo.

## Verificación

Las pruebas cubren prioridad D1/entorno, valores neutros, validación, escape HTML, guardado autenticado, rechazo de datos inválidos, propagación al prompt, aislamiento del entorno por petición y conservación de una zona explícita de Cal.com.

Prueba manual: guardar identidad, revisar nombres del panel, abrir Mi Agente → Flujo → Agente y comprobar nombres y zona en el prompt automático. Revisar las horas de Conversaciones: la zona cambia su presentación, no las marcas de tiempo almacenadas. No crear reservas reales para probar identidad.
