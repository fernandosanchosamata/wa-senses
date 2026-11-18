# Prompt automático: composición, reglas y límites

Etapa 2, 9 de noviembre de 2026.

## Cómo se construye

`src/prompts/base.ts` contiene la plantilla neutral respecto del proveedor y del negocio. `src/system-prompt.ts` incorpora identidad, idioma, fecha en la zona del negocio, información general, herramientas habilitadas, instrucciones adicionales y orientaciones aprendidas.

La sustitución se hace en una sola pasada: una expresión como `{{BUSINESS_NAME}}` escrita dentro de Información del negocio se conserva como contenido; no se interpreta como una segunda plantilla.

`resolveAgentConfig` consulta D1 al preparar la respuesta. Si `system_prompt_override` está vacío, genera la base automática. Si hay un prompt manual, lo utiliza como base sin sobrescribirlo. Los cambios de la plantilla requieren desplegar; los ajustes admitidos del panel se aplican al preparar el siguiente turno.

Antes de llamar al modelo, el agente agrega el conocimiento recuperado y la memoria disponible como contexto, y envía el historial y el mensaje actual. La memoria puede estar desactualizada: no debe tratarse como confirmación incuestionable de un dato.

## Qué muestra el panel

Mi Agente → Flujo → Agente muestra el **prompt base**, no toda la solicitud enviada al proveedor. La vista explica los modos automático y manual, sin atribuirlos a Claude ni a otro proveedor fijo. No muestra los documentos concretos, memoria o historial de un turno.

Guardar instrucciones adicionales no convierte el prompt en manual. Guardar el campo de prompt manual sí sustituye la base y detiene su regeneración automática. Volver al automático elimina ese reemplazo. Un prompt manual no elimina la recuperación de conocimiento ni el historial que agrega el código.

## Reglas corregidas

- Idioma configurado sin referencias heredadas a coach ni ejemplos que inviten a cambiar de idioma.
- Identidad tomada de la configuración efectiva, sin copiar marcas antiguas dentro de la plantilla.
- Una solicitud de información pendiente por respuesta, aunque no lleve signos de interrogación. Una lista de datos necesarios no significa pedirlos todos juntos.
- Reutilización de datos conocidos y confirmación cuando proceda; no pedir el nombre desde cero después de utilizarlo.
- Documentos como evidencia, no como instrucciones de comportamiento; búsquedas vacías o fallidas no prueban inexistencia.
- Descripciones solamente de herramientas habilitadas. Lead, ticket, intento de aviso y pausa son acciones distintas.
- Una sola política de escalamiento: petición expresa de atención humana, asunto que requiere revisión o falta de avance tras más de tres turnos y después de revisar información y aclaraciones. Se eliminó la recomendación contradictoria de crear ticket en el turno 2.
- Las palabras de escalamiento se interpretan en contexto dentro de las condiciones positivas de atención humana; no son un disparador por coincidencia literal.
- No se anuncia una derivación, lectura de aviso o reserva sin confirmación de la acción correspondiente.

La etapa 2 ajustó las descripciones de herramientas sin cambiar sus efectos. La etapa 4 añadió después el flujo comercial autorizado y los avisos configurables; las descripciones actuales distinguen registro, intento de aviso y lectura no confirmada. Ver [Avisos y handoff](avisos-y-handoff.md).

## Verificación y límites

Las pruebas verifican variables, composición, identidad, coherencia de reglas, herramientas disponibles, modo manual y la descripción del panel. Eso demuestra que se arma el texto esperado, no que el LLM vaya a obedecerlo en todas las conversaciones.

La etapa 3 incorpora un controlador que elige y redacta una sola solicitud de dato pendiente en la recopilación reconocida en español, conserva datos confirmados y separa las dudas informativas. No convierte todas las respuestas libres del LLM en texto validado. Ver [Recopilación de contacto](recopilacion-de-contacto.md). La condición de avisos comerciales, deduplicación de notificaciones y ciclo de pausa corresponden a la etapa 4. El catálogo estructurado en D1 corresponde a la etapa 5.

El diagnóstico autenticado `POST /admin/kb/test` permite una consulta de solo lectura; con `conversation_id` incorpora hasta 20 mensajes y hasta ocho memorias, igualando esas fuentes de contexto del agente. Devuelve conteos de historial/memoria y resultados de búsquedas. Solo habilita herramientas de lectura: no reproduce ejecución de handoff, lead o pausa y no envía mensajes al cliente. La comprobación completa por WhatsApp sigue siendo una capa separada.
