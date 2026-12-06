# Respaldo de contenidos de producción

Estos archivos contienen una copia de los contenidos leídos de D1. La fecha exacta, los identificadores, los títulos y las huellas SHA-256 se guardan en [el manifiesto](./respaldo-manifiesto.json).

| Respaldo | Origen en el panel |
| --- | --- |
| [Conocimientos](./conocimiento/) | Conocimiento → Documentos del negocio. Un archivo por documento; el manifiesto conserva su título e identificador. |
| [Contexto esencial](./contexto-esencial.txt) | Conocimiento → Contexto esencial del negocio. |
| [Instrucciones del asistente](./instrucciones-del-agente.txt) | Configuración → Preferencias de atención → Indicaciones del negocio para el asistente. |
| [Instrucciones oficiales de pago](./instrucciones-oficiales-pago.txt) | Configuración → Instrucciones oficiales de pago. |
| [Destinatario esperado](./destinatario-esperado.txt) | Configuración → Destinatario del pago. |
| [Información adicional ante emergencias](./mensaje-seguridad.txt) | Configuración → Atención ante emergencias. Es un complemento opcional, no el protocolo completo. |
| [Configuración del asistente](./configuracion-asistente.txt) | Valores no secretos que complementan la construcción del prompt y la operación. Formato JSON dentro del archivo de texto. |
| [Estado del prompt](./estado-prompt.txt) | Indica si existe un prompt manual. Si existe, su contenido se incluye en la configuración respaldada. |

El prompt automático se reconstruye mediante el código y la configuración vigente. Este respaldo debe conservarse junto con la versión correspondiente del proyecto. No representa una copia de cada prompt enviado al modelo, que también depende del contexto de la conversación.

El respaldo no contiene claves API, contraseñas, comprobantes ni conversaciones. No es un respaldo completo de la base de datos ni del catálogo de servicios.

## Actualizar el respaldo

Desde la raíz del proyecto, ejecutar `node scripts/backup-business-content.cjs` con acceso autorizado a Cloudflare. El proceso lee producción, actualiza las copias locales y verifica su contenido. No escribe en D1 ni modifica Vectorize. No realiza envíos ni ejecuta tests.

Los cambios del panel no actualizan estos archivos automáticamente. Volver a ejecutar la exportación cuando se necesite una copia vigente. Desplegar el Worker tampoco carga estos textos: restaurarlos exige una operación explícita.

El archivo `instrucciones-oficiales-pago-PENDIENTE.txt` es una plantilla histórica y no representa la configuración vigente. Para pagos, usar exclusivamente el respaldo indicado en la tabla. Otros documentos históricos de la carpeta superior pueden corresponder a versiones anteriores.
