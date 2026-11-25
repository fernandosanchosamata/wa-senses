# Carga manual desde el panel

Los PDF fueron fuentes para preparar estos textos. El sistema no los lee ni los requiere para funcionar. Si cambia la información, se actualiza desde el panel. Estos archivos son una entrega inicial; no se sincronizan con D1.

| Archivo | Dónde ingresarlo |
|---|---|
| [Servicios y tarifas](./servicios-y-tarifas.txt) | Servicios y tarifas → Nuevo servicio / tarifa. Crear una variante por combinación de servicio y categoría. Es una referencia para completar campos, no un documento RAG. |
| [Contexto esencial](./contexto-esencial.txt) | Conocimiento → Contexto esencial del negocio |
| [Instrucciones del agente](./instrucciones-del-agente.txt) | Mi Agente → Flujo → Agente → Instrucciones, con prompt automático |
| [Documentos explicativos](./conocimiento/) | Conocimiento → Nuevo documento. Usar el nombre del archivo como referencia para el título y pegar su contenido. Un documento por tema. |
| [Condiciones generales](./condiciones-generales.txt) | Servicios y tarifas → Condiciones generales de contratación |
| [Pago pendiente de completar](./instrucciones-oficiales-pago-PENDIENTE.txt) | Completar con medios oficiales y quitar las indicaciones internas antes de pegar en Instrucciones oficiales de pago. No publicar los marcadores. |
| [Mensaje de seguridad](./mensaje-seguridad.txt) | Servicios y tarifas → Mensaje de seguridad |

En Conocimiento se escribe o pega texto plano y se pulsa Guardar e indexar. No hace falta subir un .txt; es un formato cómodo para entregar y editar el texto. Al guardar, el sistema conserva el original en D1 y genera los fragmentos de Vectorize.

Las categorías se escriben libremente en cada variante; no hay que modificar un array ni el código. Los precios y adelantos exactos se guardan en campos estructurados del catálogo.

Activar «Flujo comercial con coordinación humana» desde Servicios y tarifas cuando corresponda. Esta opción controla la coordinación, la exclusión de agenda autónoma y las reglas del flujo; no carga contenido ni cambia el contexto o las instrucciones.

Las condiciones generales sirven como plantilla al editar ofertas: no reescriben condiciones particulares ni cotizaciones ya aceptadas. El texto entregado contiene lo documentado y las derivaciones acordadas; no es un contrato completo. Faltan adelantos, momento de pago del saldo, vigencias y otras condiciones identificadas en el [cuestionario de Gerencia](../../cuestionario-gerencia-senses.md).

El mensaje de seguridad es una propuesta breve basada en las reglas acordadas. El servidor ya antepone un mensaje sobre peligro inmediato y límites del canal. SENSES debe definir responsables, cobertura y recursos locales antes del piloto; no se inventaron teléfonos ni plazos.

En Servicios y tarifas, configurar también el nombre del destinatario esperado para comparar las capturas. Las capturas de Yape, Plin o bancos se guardan con sus datos visibles en Caja y coordinación. Un dato ausente, monto no mayor a S/1, operación repetida o discrepancia se señala para revisión. No confundir comprobante recibido con pago verificado. Límite por captura: 5 MB, PNG/JPEG/WebP; imagen privada guardada en D1 por fragmentos. No se indexa como conocimiento ni se publica mediante un enlace de WhatsApp.

Las tarifas con contradicción o acceso restringido se mantienen bloqueadas o inactivas según la referencia. La primera orientación no hereda automáticamente el precio de una consulta regular.
