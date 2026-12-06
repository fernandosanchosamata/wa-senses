# CRM con inteligencia artificial para SENSES

## Funcionalidades y alcance

**Versión para revisión · 2 de diciembre de 2026**

El sistema utiliza **un único usuario de acceso administrador** para gestionar toda la operación. No incluye cuentas adicionales ni permisos por cargo.

El alcance se concentra en la atención al cliente y el acompañamiento comercial hasta el cierre de una venta mediante comprobante de transferencia, sin presionar al cliente para contratar servicios.

El asistente utiliza el conocimiento y la información proporcionados por SENSES para orientar, informar sobre servicios y aclarar dudas. No se conecta con otros sistemas del negocio para alimentar sus datos. Las conexiones de mensajería, IA y avisos permiten operar el servicio, pero no sincronizan información comercial, bancaria ni clínica.

## INICIO

### Resumen

Muestra detalles globales de la operación: mensajes y conversaciones con actividad en las últimas 24 horas, actividad de los últimos siete días, pendientes y mejoras sugeridas. No incluye reportes contables ni informes personalizados.

## BANDEJA

### Conversaciones

Permite consultar el historial, buscar clientes y responder desde el panel. Al enviar una respuesta humana, el asistente se pausa automáticamente durante **una hora**. También puede pausarse manualmente durante una hora o reactivarse desde la conversación.

El asistente interpreta imágenes, utilizadas principalmente para revisar comprobantes de pago, y notas de voz del cliente. Sus respuestas se envían por escrito. No incluye llamadas ni videollamadas. El historial de mensajes se conserva durante **90 días**.

### Pipeline de clientes

Organiza el seguimiento comercial en cinco etapas, según lo registrado en la conversación y las validaciones realizadas.

| Etapa | Qué significa |
| --- | --- |
| **Interesado** | La persona expresó una necesidad de atención para sí misma o para alguien más. |
| **Propuesta presentada** | Se presentó un servicio con costo confirmado. Permanece aquí durante la aceptación y la espera del comprobante. |
| **Pagado** | Se recibió y guardó un comprobante. El abono todavía requiere verificación. |
| **Verificación pago** | La captura pasó a revisión o una persona inició su comprobación. Incluye pagos validados cuya cita aún no se ha confirmado. |
| **Cita confirmada** | El pago fue validado y se registraron el profesional, la fecha y la hora acordados en la agenda externa. |

Cada tarjeta permite abrir la conversación y, cuando corresponde, revisar el comprobante y continuar la gestión. Un cliente puede tener varias propuestas.

El screenshot no confirma el ingreso del dinero. Validar el pago tampoco confirma automáticamente una cita. No se incluyen etapas adicionales ni reglas distintas de las descritas.

### Leads

Reúne los prospectos registrados, sus datos de contacto, interés y estado comercial. Permite consultar la conversación relacionada, actualizar el estado y descargar la lista.

No constituye una ficha clínica ni se sincroniza con otro CRM.

### Tickets

Agrupa casos excepcionales: continuadores, reclamos, cancelaciones, reprogramaciones e incidencias que requieren atención humana. Solo mantiene un ticket abierto por conversación. Permite consultar el contexto, atender desde el CRM, WhatsApp Business o por llamada y registrar la resolución y su responsable. Reutiliza el análisis de la conversación; si no existe, permite generarlo desde el ticket.

No incluye asignación entre múltiples usuarios ni control de turnos del personal.

## MI AGENTE

### Flujo

Permite visualizar el funcionamiento del asistente y ajustar sus instrucciones y acciones disponibles. Las instrucciones orientan su comportamiento; no crean nuevas funciones ni integraciones.

### Conocimiento

El asistente responde preguntas informativas y comerciales sobre SENSES y sus servicios. No realiza evaluaciones, diagnósticos ni orientación clínica personalizada.

Esta sección permite mantener el contexto del negocio y los documentos de consulta. SENSES proporciona y mantiene actualizada esta información. El asistente no obtiene automáticamente información de otros sistemas.

### Servicios y tarifas

Administra servicios, categorías, descripción, modalidad, sesiones, público, edades, precios y adelantos.

El asistente consulta el catálogo, presenta la propuesta y solicita aceptación. Una vez aceptados el servicio y el costo, envía las instrucciones oficiales de pago configuradas por SENSES. Si faltan datos necesarios, solicita revisión humana.

Para pacientes nuevos o indecisos, recomienda primero la consulta regular con la tarifa inicial definida por SENSES. Puede ofrecer una consulta de menor precio o atención con mayor especialización según lo que exprese el cliente y las opciones aplicables. Las categorías internas no se muestran al cliente. Los paquetes pueden contratarse directamente si el cliente conoce su alcance.

Los pacientes continuadores se derivan al call center para revisar su contratación, descuentos y promociones. El asistente puede seguir respondiendo información general sobre otros servicios.

Incluye un único seguimiento después de 18 horas sin respuesta a una propuesta, con autorización de comunicaciones, dentro del horario de atención y de la ventana de WhatsApp. No insiste después de un rechazo ni realiza campañas automáticas.

#### Revisión y confirmación desde el pipeline

Permite guardar comprobantes y extraer datos visibles, sin validaciones automáticas del contenido. La revisión del pago y la confirmación de cita se gestionan en el pipeline, sin crear tickets. Para pasar de Pagado a Verificación pago, una persona registra su nombre e inicia la revisión desde la tarjeta. Después confirma mediante un checkbox que revisó el ingreso real del dinero.

El agendamiento se realiza fuera del CRM. El equipo registra la fecha y hora mediante una ventana del pipeline. Si la ventana de WhatsApp sigue abierta, el CRM abre la conversación con un mensaje preparado; una persona lo revisa y pulsa Enviar. Guardar la cita no envía el mensaje automáticamente.

La conversación muestra el tiempo restante de la ventana de WhatsApp. Un proceso revisa cada 15 minutos si quedan unas dos horas y hay una gestión de pago o confirmación pendiente; registra un aviso por correo, sin duplicarlo para la misma ventana. Requiere configurar el servicio de correo y su destinatario. Cuando la ventana vence, el CRM impide enviar texto libre y se necesita una plantilla aprobada para escribir por API.

No incluye consulta automática a bancos, conciliación bancaria, facturación, devoluciones automáticas ni conexión con la agenda externa. Las cancelaciones, reprogramaciones y excepciones requieren atención humana.

### Mejoras

Presenta sugerencias basadas en las conversaciones para completar información y mejorar las respuestas. Permite revisarlas, aplicarlas o descartarlas. Dispone de aplicación automática limitada, según la configuración elegida.

Estas mejoras no desarrollan nuevas funciones ni modifican los precios del catálogo.

### Conexiones

Muestra las conexiones disponibles para operar el asistente. Esta entrega contempla el WhatsApp conectado al proyecto. Otros números, canales o conexiones requieren un acuerdo adicional, aunque aparezcan como alternativas en el panel.

### Configuración

Permite ajustar la identidad del negocio, los datos oficiales de pago, la información adicional ante emergencias, el tono, el estilo, el ritmo de respuesta y el estado del asistente. El flujo comercial con coordinación humana y las protecciones ante emergencias están siempre activos. Cada sección tiene su botón de guardado independiente, sin recargar la página y con confirmación visual. Los avisos al equipo se configuran y guardan en una ventana emergente independiente, mediante los canales disponibles. El contexto esencial permanece en Conocimiento. Los modelos de IA y sus credenciales se configuran durante la instalación, fuera del panel.

Cada derivación humana queda registrada en un ticket e intenta enviar un aviso por correo mediante Resend al destinatario configurado. Si falta la clave de Resend, el caso queda solo en el CRM. El envío requiere remitente y destinatario válidos. El funcionamiento depende de que los servicios externos estén habilitados y dispongan de saldo. Los avisos no garantizan lectura ni atención inmediata.

## RESPONSABILIDADES Y LÍMITES

SENSES mantiene actualizados el conocimiento, los servicios, los precios y los datos de pago. La comprobación del abono, la disponibilidad del profesional y el agendamiento corresponden al equipo humano.

El sistema es de atención comercial. No diagnostica, no presta atención psicológica ni funciona como servicio de emergencias.

La entrega no incluye usuarios adicionales, gestión de múltiples negocios, historia clínica, agenda propia, campañas masivas, recordatorios automáticos de citas, aplicaciones móviles ni integraciones o reportes personalizados no descritos aquí.

Los costos de mensajería, IA y demás servicios externos, junto con los volúmenes de uso, soporte y mantenimiento, se definen en la propuesta económica. No se contempla consumo ilimitado ni conservación indefinida del historial.

**El alcance se limita a las funcionalidades descritas. Cualquier nueva función, etapa, conexión o cambio de proceso requiere acordar por escrito su alcance, costo y plazo. Corregir un error de una función incluida no constituye una ampliación de alcance.**

## ANEXO 1. Guía para mantener el conocimiento

El conocimiento contiene información confirmada sobre SENSES y respuestas a dudas frecuentes. Se recomienda un tema por documento, con título claro, párrafos breves y tono informativo. Puede organizarse mediante preguntas y respuestas; no necesita tener formato de libro ni simular una conversación.

Su finalidad es ampliar la explicación de los servicios cuando el cliente necesita profundizar. La estructura recomendada es: **Descripción**, **¿A quién está dirigido?**, **¿Cómo se desarrolla?** y **Preguntas frecuentes**. Solo se incluyen apartados con información confirmada.

### Ejemplo: Evaluación psicológica

**¿En qué consiste?**

Es un proceso profesional que permite conocer y comprender aspectos relacionados con el motivo de consulta mediante sesiones y procedimientos definidos por el psicólogo.

**¿Qué incluye?**

Las sesiones y los documentos incluidos dependen del servicio contratado. No todas las evaluaciones incluyen el mismo informe.

**¿Se puede obtener un diagnóstico por WhatsApp?**

El chat brinda información y orientación sobre los servicios. El diagnóstico requiere una evaluación profesional.

**¿Qué ocurre si el paciente tiene una evaluación previa?**

El equipo de psicólogos revisa el caso para determinar si corresponde aceptar, complementar o realizar una nueva evaluación.

### Criterios de actualización

- Incluir únicamente información confirmada por SENSES.
- Explicar el servicio, su alcance y las dudas habituales.
- Evitar copiar precios, adelantos y modalidades que ya se administran en el catálogo.
- Mantener las órdenes para el asistente en las indicaciones del negocio.
- Revisar los documentos relacionados cuando cambie una información para evitar contradicciones.

## ANEXO 2. Guía para las indicaciones del asistente

Las **Indicaciones del negocio para el asistente**, disponibles en **Configuración → Preferencias de atención**, explican cómo debe actuar durante la conversación. Son editables y complementan las reglas del sistema; no crean funciones nuevas ni reemplazan las protecciones de seguridad o las validaciones de pagos y citas.

Ejemplos de indicaciones:

- Antes de recomendar atención por un problema de pareja, aclarar si asistirá una persona o ambos, salvo que el cliente ya lo haya indicado.
- Formular una pregunta a la vez y evitar repetir información que el cliente ya proporcionó.
- Presentar la propuesta e invitar a continuar sin presionar al cliente.

Estas indicaciones describen una conducta. Los hechos que permiten responder, como en qué consiste una evaluación, corresponden a Conocimiento.

## ANEXO 3. Qué sección editar

El catálogo mantiene datos comerciales definidos para evitar ambigüedades al presentar una propuesta. El conocimiento amplía la información descriptiva y las instrucciones establecen cómo debe actuar el asistente.

- **Información comercial:** prevalece el catálogo.
- **Información descriptiva:** prevalece el conocimiento.
- **Reglas de comportamiento:** prevalecen las instrucciones, respetando las protecciones y validaciones del sistema.

El conocimiento no modifica precios, adelantos, modalidad, sesiones ni inclusiones contratadas. Ante una contradicción, se corrige la información de origen; no se combinan versiones incompatibles.

| Información que cambia | Dónde se actualiza |
| --- | --- |
| Resumen breve del servicio, inclusiones contratadas, precio, modalidad, sesiones o adelanto | **Servicios y tarifas**, en el servicio correspondiente. |
| Descripción ampliada, desarrollo de la atención y preguntas frecuentes | **Conocimiento**, en el documento del tema. |
| Cómo preguntar, aclarar una necesidad o conducir la conversación | **Configuración → Preferencias de atención → Indicaciones del negocio para el asistente**. |
| Medio oficial y datos para realizar el pago | **Configuración**, en las instrucciones de pago. |

### Descripción breve del servicio

Texto de ayuda propuesto para el campo **Descripción**:

> Resumen breve del servicio, máximo 300 caracteres. Indica en qué consiste. La explicación ampliada y las preguntas frecuentes se mantienen en Conocimiento. No repitas precios ni otros datos comerciales que tienen su propio campo.

La descripción breve permite presentar inicialmente el servicio con los datos del catálogo. Cuando el cliente solicita detalles que no están en ese resumen ni en los campos comerciales, se consulta Conocimiento para ampliar la respuesta.

Por ejemplo, **Atención familiar y de pareja** presenta un resumen de la atención. El conocimiento **Pareja y familia** amplía la explicación y aclara dudas como si una persona puede consultar individualmente por dificultades con su pareja. La indicación de preguntar quién asistirá corresponde al comportamiento del asistente.

El resumen del catálogo debe ser coherente con la descripción ampliada del conocimiento. Editar cualquiera puede influir en la respuesta al cliente, por lo que un cambio de alcance requiere revisar ambos contenidos.

**Pendiente de implementación:** el límite de 300 caracteres, el texto de ayuda y la consulta de conocimiento condicionada a la necesidad de ampliar información se documentan como criterio acordado; esta edición del documento no modifica el panel ni el comportamiento actual del asistente.

Los anexos son una guía de uso y mantenimiento de la información; no amplían las funcionalidades contratadas.
