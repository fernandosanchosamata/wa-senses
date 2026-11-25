# Plan y operación del asistente comercial SENSES

24 de noviembre de 2026. Este documento ajusta el alcance del [análisis original](./analisis-arquitectura-conocimiento-senses.md) a las decisiones posteriores de la conversación.

## Decisiones vigentes

- Los datos contenidos en los PDF se consideran aprobados por instrucción del responsable del proyecto. Datos ausentes siguen pendientes y contradicciones no se resuelven por suposición.
- Contexto breve e instrucciones se administran desde el panel. Los documentos explican servicios. Las tarifas proceden exclusivamente de D1 mediante herramientas.
- No se crean fichas individuales de profesionales. La elección se coordina en sucursal o durante contacto humano.
- Cambios de modalidad, horario o servicio reservado, cancelaciones, devoluciones y fraccionamientos se derivan a humanos.
- Las reglas de privacidad y seguridad se mantienen disponibles permanentemente y se acompañan de controles del servidor.
- Se mantiene la búsqueda RAG por turno. No se incorpora un selector adicional de fuentes en esta etapa.
- Convenios/promociones y datos incompletos se completan mediante el [cuestionario para Gerencia](./cuestionario-gerencia-senses.md). No se generan beneficios automáticos sin alcance definido.

## Organización de los datos

| Información | Administración | Almacenamiento |
|---|---|---|
| Identidad y contexto esencial | Configuración / Conocimiento | D1 settings |
| Instrucciones de SENSES | Mi Agente → Flujo → Agente → Instrucciones | D1 settings, añadidas al prompt automático |
| Servicios y preguntas frecuentes | Conocimiento → Documentos | D1 original + fragmentos Vectorize |
| Ofertas, categorías, precios, sesiones e informes | Servicios y tarifas | D1 commercial_offers |
| Adelantos y términos | Servicios y tarifas → editar oferta | D1, incluidos en cotización versionada |
| Medios oficiales y mensaje de seguridad | Servicios y tarifas → Condiciones generales y pago | D1 settings |
| Cotizaciones y solicitudes de pago | Herramientas comerciales | D1 commercial_quotes / commercial_payments |
| Verificación financiera | Caja y coordinación, autenticado | D1, referencia y responsable |
| Tarea y cita registrada por humanos | Caja y coordinación | D1 commercial_coordination y ticket |
| Preferencias promocionales | Expresión explícita del usuario | D1 communication_preferences |

## Preparación y puesta en marcha

1. Revisar respuestas del cuestionario. La primera orientación no tiene tarifa propia confirmada en los PDF; no se sustituye por la tarifa regular.
2. Aplicar el esquema D1 actualizado antes de desplegar este código. El esquema contiene tablas nuevas creadas de forma idempotente, sin borrar datos existentes.
3. Desplegar y abrir Servicios y tarifas. Crear manualmente servicios y variantes por categoría, usando como referencia los [textos preparados](./conocimiento-senses/textos-para-panel/LEEME.md). Los PDF no son una entrada del sistema.
4. Pegar contexto e instrucciones en sus campos de Conocimiento/Flujo. Si existe un prompt manual, volver al automático. Activar «Flujo comercial con coordinación humana» desde Servicios y tarifas; esta opción no carga textos.
5. Crear doce documentos temáticos en Conocimiento, pegando el contenido de cada .txt y pulsando Guardar e indexar. Sus revisiones se administran desde el panel, sin modificar archivos ni código.
6. Completar condiciones generales e instrucciones oficiales de pago. Las condiciones generales son una plantilla para editar cada oferta: no reescriben automáticamente las ofertas ni contrataciones existentes.
7. Editar cada oferta: sesiones/inclusiones, modalidad/sede, precio, adelanto y condiciones. Una oferta puede estar activa para consulta pero bloqueada para cotizar si faltan datos. El panel explica el bloqueo.
8. Resolver la contradicción Máster antes de eliminar su bloqueo. Mantener convenios y programa solidario inactivos para no ofrecerlos como tarifas generales; un beneficio individual requiere gestión humana.
9. Probar preguntas, cotización, aceptación explícita en un turno posterior, pago pendiente, verificación manual por Caja y coordinación. Solo el panel autenticado verifica pagos, nunca una herramienta del modelo.
10. Caja debe comprobar importe y moneda en fuente financiera oficial y registrar referencia única y responsable. Se crea una tarea de coordinación de forma atómica con la verificación. Un fallo de aviso externo no elimina el pago ni la tarea.
11. El equipo registra profesional, fecha, hora y zona solo después de confirmar la cita en su agenda oficial. Esta pantalla es un registro manual, no una sincronización nueva con un proveedor de agenda.
12. Revisar privacidad, datos mínimos, seguridad y mensajes fuera de horario antes del piloto. Probar el aviso humano real y definir recursos externos. No prometer plazos no configurados.

Comandos de esquema (elegir el entorno explícitamente):

```powershell
# Desarrollo local
pnpm exec wrangler d1 execute senses_bot_db --local --file src/db/schema.sql
# Producción, antes de desplegar el código nuevo
pnpm exec wrangler d1 execute senses_bot_db --remote --file src/db/schema.sql
```

Un push de código o un deploy de Worker no aplica por sí mismo estas tablas D1.

## Herramientas

- `catalogQuery`: consulta catálogo D1, sin respaldo de precios desde RAG.
- `quoteService`: genera propuesta con precio, adelanto, saldo y condiciones completas. Condiciones ausentes, vencidas o contradictorias bloquean.
- `acceptQuote`: comprueba que una respuesta previa presentó los importes y condiciones y que el usuario aceptó expresamente en otro turno. Genera solicitud pendiente con instrucciones de pago oficiales.
- `getPaymentStatus`: consulta solo pagos de la conversación. No puede verificarlos ni consultar pagos ajenos.
- `submitPaymentReceipt`: guarda la imagen actual (PNG/JPEG/WebP, hasta 5 MB) y datos visibles de Yape/Plin/bancos para revisión humana. Monto mayor a S/1, destino parcial, fecha, hora, operación, medio y moneda. Vincula la última solicitud pendiente de la conversación si existe, y señala faltantes, discrepancias u operación repetida. No verifica pagos automáticamente. Capturas privadas almacenadas en D1 por fragmentos acotados; R2 no estaba habilitado en la cuenta al implementar este flujo. Se revisan desde Caja y coordinación, sin publicarse ni convertirse en RAG.
- `handoffHuman`: gestiones humanas y alertas de seguridad. La recepción de un aviso no acredita lectura ni disponibilidad.

El modo SENSES deshabilita la herramienta de agenda autónoma y evita que el registro comercial genérico intercepte el flujo antes de cotizar. Los seguimientos promocionales requieren un permiso específico en D1 y se excluyen conversaciones con un ticket de seguridad abierto.

## Qué todavía necesita una decisión o integración externa

- Tarifas ausentes, adelantos, términos de contratación, datos generales y medios de pago deben completarse; no se inventan para demostrar un cierre.
- No se ha elegido ni integrado una pasarela financiera. El camino disponible es verificación manual autenticada por Caja.
- No se realiza transferencia bancaria, devolución, fraccionamiento ni reserva automática de agenda.
- La autenticación de Caja utiliza la del panel existente. El nombre de responsable se registra como declaración administrativa; no sustituye cuentas individuales/roles si SENSES necesita esa trazabilidad.
- Este alcance no desarrolla una gestión integral de convenios o promociones por elegibilidad. Esos casos se explican cuando exista información y se derivan para validar condiciones.
- El conocimiento y las mejoras automáticas requieren supervisión. No utilizar el modo copiloto para autorizar cambios económicos o de seguridad.
