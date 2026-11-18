# Recopilación de datos de contacto

Etapa 3, 9 de noviembre de 2026.

## Alcance

Se incorpora un controlador de recopilación en español al flujo del agente cuando `captureLead` está habilitada. No crea tablas: utiliza el apartado `contactCollection` de `conversations.metadata` en D1 y conserva los demás metadatos válidos. No usa `Agent.setState` para estos datos porque ese estado puede sincronizarse con clientes conectados.

No se borra el historial ni se reinician conversaciones. Las conversaciones anteriores comienzan sin recopilación y se incorporan al recibir nuevos mensajes. No se marca el nombre del perfil ni una memoria antigua como confirmados automáticamente.

## Estados y datos

Se distinguen `idle`, `exploring`, `collecting`, `ready` y `declined`. Cada dato lleva valor, origen y confirmación. Se mantienen únicamente servicio solicitado, destinatario personal/familiar/institucional, institución si corresponde, nombre y contacto preferido, más el estado del registro y su confirmación. No se solicita historia clínica ni se copia el mensaje completo en esta estructura.

Las observaciones pueden proceder del perfil, de una memoria de nombre o de un lead abierto previo de esa conversación. Los datos expresamente declarados por el cliente se consideran confirmados; un dato observado necesita confirmación antes del registro. La memoria no prueba que un dato siga vigente.

Cuando hay un nombre confirmado o se rechazó una observación, se omiten de ese turno las memorias antiguas con el patrón «Se llama …». No se borran esas memorias ni mensajes; el dato actual queda disponible para la respuesta del modelo.

Si ya existe un lead abierto (`new` o `contacted`), se puede reutilizar su identificador y confirmar los datos observados; no se copia su intención antigua como si fuera el nuevo servicio solicitado. No se reutilizan automáticamente leads vendidos o cerrados.

## Comportamiento

- «Estoy interesado» abre exploración: se pregunta por el servicio, sin pedir nombre y contacto juntos ni registrar una contratación.
- Una intención explícita reconocida como «quiero contratar», «quisiera reservar» o «quiero una propuesta» abre recopilación.
- El código determina el siguiente dato: servicio, destinatario, institución si corresponde, nombre, contacto y confirmación de registro. Las preguntas de recopilación son textos controlados, una solicitud por respuesta.
- Si existe un nombre observado, se pregunta «¿Te registro como Fernando?» en vez de pedir el nombre desde cero. Si lo rechaza o lo corrige, no se restaura automáticamente la observación rechazada.
- Si el cliente aporta varios datos juntos, se conservan los reconocidos y se pregunta solo lo pendiente.
- Los marcadores de imágenes se excluyen de la extracción; una imagen sin texto sigue al flujo multimedia. Una URL no se usa como nombre de servicio o institución.
- Para WhatsApp se ofrece el mismo canal. La preferencia se guarda como «WhatsApp de esta conversación» y se vincula al identificador del canal. Un ID de Zernio con `::` no se interpreta como un número de teléfono.
- Si prefiere otro medio, puede proporcionar correo o número. Un contacto antiguo de un lead se ofrece para confirmación, no se da por vigente.
- Una pregunta informativa reconocida devuelve el turno al modelo con el estado de recopilación como contexto. Se le indica resolver la duda sin solicitar datos comerciales; la recopilación se retoma en un turno posterior.
- Una petición explícita de hablar con una persona por motivos no comerciales no se obliga a completar el formulario: sigue el flujo normal de atención humana.
- La negativa detiene la recopilación. Si rechaza compartir datos, se retiran nombre y contacto del estado de recopilación; esto no promete borrar mensajes, memorias o leads previamente guardados.

El reconocimiento es conservador y utiliza expresiones y formatos en español; no es un extractor universal de lenguaje natural. Una frase ambigua no debe inventar valores. Las preguntas redactadas por el controlador sí tienen una única solicitud de dato; las respuestas informativas del LLM siguen sujetas a instrucciones, no a una garantía general sobre toda frase que genere.

## Registro del lead

Una vez completos los datos y confirmado el registro, se guarda el lead con sus valores confirmados, destinatario e institución si corresponde. Se conserva un identificador antes de guardar para que reintentar el mismo registro utilice la misma fila. Una corrección posterior requiere nueva confirmación y actualiza el registro asociado.

`captureLead` reconoce las conversaciones gestionadas por el controlador: si faltan datos o confirmación, devuelve `contact_details_pending`. Si el registro ya existe, devuelve su ID y no sustituye el nombre confirmado por otro inferido por el modelo. Las invocaciones anteriores sin recopilación gestionada conservan compatibilidad.

Un fallo de almacenamiento durante un registro no debe presentarse como éxito. La entrega del mensaje no se reintenta mediante el LLM si falla el adaptador del canal.

Se reconoce también «regístralo» como petición de iniciar o continuar la recopilación, sin asumir que ya están completos los datos. Si el modelo intenta ejecutar `captureLead` y recibe un rechazo, el agente sustituye cualquier texto posterior por una explicación de que el registro no se completó. Llamar una herramienta no es prueba de que haya tenido éxito.

La etapa 4 conecta la recopilación completa con el ticket comercial y el aviso autorizado. La confirmación ahora incluye registrar datos y avisar al equipo; los consentimientos anteriores no se convierten retroactivamente en permiso de aviso. No reserva una cita. La preferencia actual es seguir respondiendo hasta que intervenga el asesor. Ver [Avisos y handoff](avisos-y-handoff.md).

## Diagnóstico sin escrituras

`POST /admin/kb/test` permite `collection_preview=1`, `conversation_id`, `query` inicial y `collection_inputs` como array JSON de hasta 20 respuestas, de 500 caracteres cada una. Requiere autenticación y valida el origen. Usa los datos existentes de esa conversación como observaciones y ejecuta el mismo controlador, sin persistir su estado, llamar al LLM, crear leads, enviar mensajes ni ejecutar handoff.

Devuelve `preview=true`, `writes=false` y los pasos propuestos. No debe confundirse la vista previa «ready» con un lead realmente registrado. Una prueba completa por WhatsApp sigue verificando recepción, pausas y entrega del canal.

## Pruebas

Se prueban flujo de datos pendientes, confirmación de nombre observado, corrección, datos múltiples, contacto alternativo, negativa, preguntas intercaladas, solicitud humana, aislamiento por conversación, conservación de otros metadatos, persistencia entre instancias del repositorio, rechazo de captura incompleta y registro idempotente. La integración del agente verifica que la recopilación usa respuestas controladas sin llamar al modelo y no duplica la respuesta si falla el envío.
# Corrección de confirmación del nombre (9 de noviembre de 2026)

La autorización pendiente también acepta «Sí, autorizo que registren mis datos y avisen al equipo para que me contacte» (con o sin el «sí» inicial). Esta regla es independiente de la confirmación del nombre y solo aplica al paso de consentimiento. Las negativas, preguntas y frases condicionales no conceden automáticamente autorización. El reconocimiento sigue siendo conservador: no interpreta todas las paráfrasis posibles del español.

Cuando el controlador está esperando el nombre, reconoce respuestas como «Sí, soy Fernando», «Sí, me llamo Fernando» y «Correcto, soy Fernando». Guarda el nombre como declarado por el usuario y confirmado, y avanza al contacto pendiente. «No, soy Carlos» corrige el nombre; «No soy Fernando» rechaza el propuesto. Las preguntas informativas no se guardan como nombres. Confirmar el nombre no concede la autorización comercial final. No se requiere borrar conversaciones ni editar manualmente D1. Las pruebas verifican también la persistencia entre turnos.

