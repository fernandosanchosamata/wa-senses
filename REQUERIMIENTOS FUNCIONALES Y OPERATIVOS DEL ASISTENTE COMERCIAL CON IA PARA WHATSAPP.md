# REQUERIMIENTOS FUNCIONALES Y OPERATIVOS DEL ASISTENTE COMERCIAL CON IA PARA WHATSAPP

## Página 1

DOCUMENTO DE REQUERIMIENTOS FUNCIONALES Y OPERATIVOS DEL ASISTENTE
COMERCIAL CON IA PARA WHATSAPP - SENSES PSICÓLOGOS S.A.C.

Guía de desarrollo, conversión comercial, integración con call center y criterios de aceptación

### 1. PRESENTACIÓN Y OBJETIVOS

#### 1.1. Finalidad del documento

El presente documento establece los requerimientos funcionales y operativos para el desarrollo e implementación del
asistente comercial con inteligencia artificial (IA), integrado al WhatsApp institucional de SENSES Psicólogos S.A.C.
Su finalidad es proporcionar al ingeniero de sistemas una guía concreta para desarrollar una herramienta tecnológica
capaz de atender consultas de potenciales usuarios, proporcionar información institucional confiable, resolver dudas
comerciales y facilitar la contratación de una primera sesión psicológica. Este documento deriva del   Protocolo Técnico
de la Estrategia Comercial, Captación, Conversión y Fidelización de Usuarios de SENSES Psicólogos , que
constituye el marco institucional de referencia. A diferencia de dicho protocolo, esta guía se concentra exclusivamente
en las funcionalidades que deberá desarrollar el ingeniero durante la etapa inicial de automatización comercial. El
sistema deberá combinar la eficiencia tecnológica con el trato humano, respetando las particularidades de los usuarios
y facilitando su acceso a una primera atención profesional. El modelo de funcionamiento establece que la IA será el
principal canal de información y cierre comercial. Cuando logre concretar la contratación y se verifique el adelanto
correspondiente, registrará la operación y notificará al   call center de SENSES , atendido por un psicólogo, para que
este se comunique con el usuario, conozca brevemente sus necesidades, contribuya a seleccionar al profesional más
apropiado y coordine la fecha y hora de atención. Excepcionalmente, cuando el usuario solicite hablar con una persona
antes de contratar, podrá ser derivado al psicólogo del call center, quien brindará una orientación informativa gratuita
de aproximadamente cinco a diez minutos y podrá facilitar el cierre comercial.

#### 1.2. Objetivo general

Desarrollar e implementar un asistente comercial con inteligencia artificial integrado a WhatsApp, capaz de convertir
las consultas de potenciales usuarios en contrataciones efectivas de una primera sesión psicológica, mediante
conversaciones naturales, información institucional validada, resolución de dudas, presentación de tarifas autorizadas
y gestión de adelantos verificables, con transferencia posterior al call center de SENSES para la selección del
profesional y programación de la atención. El sistema deberá priorizar el cierre autónomo mediante IA, manteniendo
la posibilidad de intervención humana excepcional antes de la contratación y la coordinación personalizada ordinaria
después del adelanto.

#### 1.3. Resultados esperados

Al finalizar el desarrollo inicial, SENSES deberá disponer de un asistente que permita:

1.   Atención automatizada:   responder oportunamente consultas recibidas por WhatsApp desde redes sociales,
página web, campañas, convenios, códigos QR y recomendaciones.

2.   Conversación natural:   comprender preguntas, solicitudes y objeciones expresadas de distintas maneras,
adaptándose a usuarios decididos, indecisos o que requieren explicaciones adicionales.

3.   Información confiable:   proporcionar datos autorizados sobre servicios psicológicos, tarifas de primera
atención, profesionales, modalidades y condiciones de reserva.

4.   Conversión comercial:   conducir de manera respetuosa las conversaciones hacia la contratación voluntaria
de una primera sesión, evitando respuestas exclusivamente informativas que no faciliten un siguiente paso.

5.   Gestión económica:   presentar las condiciones de contratación, facilitar el adelanto mediante medios
permitidos y reconocer el pago exclusivamente cuando exista verificación financiera válida.

6.   Registro y notificación:   registrar contactos, servicios solicitados, propuestas, adelantos y resultados
comerciales, notificando al call center las contrataciones formalizadas.

7.   Derivación humana excepcional:   transferir al psicólogo del call center a los usuarios que soliciten atención
personalizada antes del pago, para recibir información breve y apoyo en la decisión de contratación.

8.   Coordinación personalizada posterior:   facilitar que el call center contacte al usuario que realizó su
adelanto, aclare sus principales necesidades, ayude a elegir al psicólogo correspondiente y confirme su cita.

9.   Control de resultados:   permitir identificar cuántos contactos ingresan, cuántas contrataciones cierra
directamente la IA, cuántas requieren apoyo humano y cuántas culminan en una primera cita confirmada.

Resultado central del proyecto:   contar con un asistente que no se limite a contestar mensajes, sino que facilite
efectivamente el acceso de nuevos usuarios a una primera sesión psicológica en SENSES, mediante un proceso
comercial eficiente, confiable y humanamente responsable.

---

## Página 2

### 2. ALCANCE DEL TRABAJO DEL INGENIERO

#### 2.1. Funciones que desarrollará

El ingeniero de sistemas será responsable de diseñar, configurar, integrar, probar y documentar las funcionalidades
tecnológicas necesarias para implementar el asistente comercial con IA. El desarrollo inicial comprenderá las siguientes
funciones:

a) Integración con WhatsApp.   Configurar el canal institucional mediante los servicios y proveedores autorizados,
permitiendo recibir y responder mensajes de usuarios.

b) Motor conversacional.   Implementar una IA capaz de identificar intenciones comerciales, comprender preguntas
sucesivas, mantener el contexto de la conversación y responder naturalmente, sin depender exclusivamente de menús
rígidos.

c) Base de conocimiento institucional.   Incorporar información aprobada sobre SENSES, sus servicios, tarifas,
profesionales, modalidades de atención y condiciones comerciales, con mecanismos de actualización.

d) Árbol de decisiones y estrategia de cierre.   Programar las rutas conversacionales establecidas por SENSES para
responder preguntas, resolver objeciones, presentar alternativas y facilitar la contratación de una primera sesión.

e) Presentación de propuestas económicas.   Permitir que la IA consulte y comunique tarifas y adelantos aprobados,
sin inventar precios, descuentos ni condiciones especiales.

f) Gestión y verificación de adelantos.   Implementar la integración autorizada con los mecanismos de pago o el
procedimiento alternativo aprobado, diferenciando operaciones pendientes, verificadas y observadas.

g) Registro comercial.   Crear un registro estructurado de contactos, oportunidades, servicios solicitados, propuestas,
resultados de pago y estado de transferencia, mediante el CRM o módulo administrativo acordado.

h) Notificación al call center.   Generar automáticamente una tarea o notificación cuando se verifique una contratación,
proporcionando la información administrativa necesaria para que el psicólogo del call center contacte al usuario.

i) Derivación excepcional antes del pago.   Incorporar un mecanismo que permita transferir la conversación al call
center cuando el usuario solicite atención humana o se presente una situación excepcional prevista en el protocolo.

j) Estados de seguimiento.   Diferenciar como mínimo las solicitudes informativas, oportunidades abiertas, propuestas
aceptadas, pagos pendientes, adelantos verificados, derivaciones humanas y solicitudes transferidas para programación.

k) Supervisión y reportes.   Implementar registros e indicadores básicos para evaluar consultas atendidas, cierres
autónomos, cierres asistidos, pagos verificados, transferencias y errores.

l) Pruebas y ajustes.   Ejecutar pruebas funcionales, conversacionales, económicas y de seguridad antes de activar el
sistema con usuarios reales.

La implementación deberá incorporar los flujogramas y árboles de conversación que se desarrollarán en las secciones
posteriores de esta guía.

#### 2.2. Límites del sistema

El asistente tendrá un propósito principalmente comercial y administrativo. En consecuencia,   no deberá asumir
funciones clínicas ni sustituir al psicólogo del call center o al profesional que realizará la primera atención .

Se establecen los siguientes límites:

1.   No emitir diagnósticos psicológicos, realizar psicoterapia ni indicar tratamientos individualizados.

2.   No garantizar resultados clínicos ni afirmar que determinada cantidad de sesiones solucionará una dificultad.

3.   No   modificar precios ni aprobar descuentos, convenios, promociones o acceso   solidario sin reglas
institucionales autorizadas.

4.   No imponer una primera consulta de orientación cuando el usuario solicite directamente una prestación
específica disponible.

5.   No confirmar pagos basándose únicamente en capturas o afirmaciones del usuario.

6.   No asignar definitivamente psicólogos, fechas u horarios sin una integración de agenda expresamente
autorizada; en el modelo inicial, esta función corresponderá al call center.

7.   No condicionar la atención de emergencias, reclamos administrativos o situaciones de seguridad al pago de
una sesión.

8.   No divulgar información personal o clínica ni utilizar dificultades emocionales para ejercer presión
comercial.

Alcance de las promociones y beneficios:   la estrategia ordinaria priorizará la contratación de una primera sesión. La
presentación detallada de paquetes, descuentos, convenios y programas solidarios podrá realizarse principalmente
después de esa atención, sin impedir que el usuario reciba información veraz sobre beneficios aplicables cuando los
consulte expresamente antes de contratar. Las funciones de fidelización avanzada, gestión integral de convenios,
marketing automatizado posterior, historia clínica y planificación terapéutica quedan fuera del alcance inicial del
ingeniero, salvo las interfaces mínimas necesarias para la captación y el cierre.

---

## Página 3

#### 2.3. Responsabilidades de SENSES y del ingeniero

La implementación deberá mantener una separación entre las decisiones institucionales y su ejecución tecnológica.

SENSES Psicólogos   Ingeniero de sistemas

Define objetivos y políticas comerciales   Traduce las políticas en funciones tecnológicas

Aprueba servicios, precios y adelantos   Configura el catálogo y motor económico

Establece los guiones y criterios de cierre   Implementa la lógica conversacional

Define excepciones de atención humana   Configura rutas de derivación

Designa y organiza al psicólogo del call center   Desarrolla las notificaciones y tareas

Verifica las transacciones mediante fuentes autorizadas   Integra los estados de pago con el sistema

Selecciona profesionales y coordina citas   Registra y comunica las solicitudes para programación

Aprueba el manejo de datos y protocolos de seguridad   Implementa permisos, controles y trazabilidad

Evalúa y autoriza el piloto   Ejecuta pruebas y corrige fallas

Supervisa los resultados comerciales   Proporciona indicadores y soporte técnico acordado

Responsabilidad compartida de implementación

SENSES entregará la información institucional validada y designará a los responsables de aprobación y supervisión.
El ingeniero deberá informar oportunamente sobre restricciones técnicas, integraciones no disponibles, costos
tecnológicos y decisiones institucionales pendientes que impidan implementar alguna funcionalidad.   Ninguna
condición comercial, económica o profesional podrá ser definida unilateralmente por el desarrollador. La aceptación
de los trabajos se realizará mediante pruebas y entregables verificables, de acuerdo con los criterios establecidos en
esta guía.

Delimitación final:   el trabajo del ingeniero comprende la implementación tecnológica de la captación conversacional,
el cierre de la primera sesión, el registro de la contratación y la transferencia al call center. La orientación humana, la
selección definitiva del profesional y la coordinación de la cita serán responsabilidades operativas de SENSES
Psicólogos.

#### 3.1. Ingreso de usuarios

El asistente comercial con inteligencia artificial constituirá el principal canal de recepción y atención inicial de las
personas interesadas en los servicios de SENSES Psicólogos S.A.C. Los usuarios podrán ingresar al WhatsApp
institucional desde Facebook, Instagram, TikTok, página web, códigos QR, campañas psicológicas, convenios
institucionales, recomendaciones personales u otros medios autorizados.

Una vez iniciado el contacto, el asistente deberá:

1.   Dar una bienvenida cordial e identificarse como asistente virtual de SENSES.

2.   Reconocer la pregunta o solicitud principal del usuario.

3.   Identificar si busca información, un servicio específico o una reserva.

4.   Responder sus dudas utilizando información institucional aprobada.

5.   Adaptar la conversación a su nivel de conocimiento y disposición para contratar.

6.   Facilitar progresivamente la contratación de una primera sesión cuando exista interés.

Regla funcional:   la IA no deberá desarrollar una entrevista extensa ni solicitar información clínica innecesaria. Su
función será comprender la necesidad comercial, informar y facilitar el siguiente paso. El sistema deberá diferenciar
entre usuarios decididos, personas que requieren explicaciones y quienes solicitan atención humana, sin asignarles
etiquetas psicológicas o económicas permanentes.

#### 3.2. Primera sesión como objetivo comercial

El   objetivo comercial prioritario del asistente será lograr la contratación de una primera sesión psicológica , antes
de promover de manera general paquetes de evaluación, intervención o servicios de continuidad. Esta estrategia
permitirá reducir las barreras de ingreso, facilitar que el usuario conozca a SENSES y ofrecer una primera experiencia
de atención profesional. Se establecen dos rutas:

---

## Página 4

Ruta A. Usuario que desconoce qué servicio necesita.

La IA explicará la primera consulta de orientación psicológica como alternativa inicial, presentará su tarifa autorizada
y facilitará la reserva.

Ruta B. Usuario que solicita una prestación específica.

La IA informará directamente sobre el servicio solicitado, sus condiciones y la posibilidad de contratar la primera
atención correspondiente, sin imponer una consulta de orientación adicional. La conversación deberá avanzar
naturalmente desde la información hacia una propuesta de contratación. Por ejemplo, después de resolver la pregunta
principal, el asistente podrá consultar: «¿Desea que le explique cómo separar su primera atención en SENSES?»
Cuando el usuario exprese interés, la IA presentará las condiciones económicas y el procedimiento de adelanto.

Intervención excepcional del call center:   si el usuario solicita hablar con una persona antes de contratar, o surge una
excepción previamente autorizada que requiere intervención humana, la IA transferirá la solicitud al psicólogo del call
center. Este brindará una orientación informativa gratuita de cinco a diez minutos y podrá facilitar el cierre comercial.

La estrategia comercial priorizará que los paquetes, descuentos, promociones y programas de continuidad sean
explicados con mayor detalle después de la primera sesión, conforme a la valoración profesional y las condiciones
institucionales. Sin embargo, la IA deberá responder con información veraz cuando el usuario consulte expresamente
por un beneficio antes de contratar. El cierre deberá producirse mediante una decisión voluntaria e informada, sin
presión emocional ni promesas de resultados psicológicos.

#### 3.3. Adelanto y verificación

Cuando el usuario acepte contratar una primera sesión, la IA deberá ejecutar el procedimiento económico autorizado
por SENSES.

Antes de iniciar el pago, deberá comunicar:

•   Servicio seleccionado y categoría profesional, cuando corresponda.

•   Precio total de la primera atención.

•   Importe del adelanto requerido.

•   Saldo pendiente y condiciones aplicables.

•   Procedimiento posterior para la coordinación de la cita.

El asistente facilitará el medio de pago aprobado y registrará la operación correspondiente.   El cierre comercial se
considerará efectivo únicamente cuando exista aceptación de las condiciones y verificación válida del adelanto.

La confirmación económica deberá proceder de Caja o de un sistema financiero autorizado. Una captura de pantalla, la
declaración «ya pagué» o una orden emitida no constituirán, por sí solas, prueba suficiente de pago. El sistema deberá
diferenciar como mínimo los siguientes estados:   propuesta presentada, propuesta aceptada, adelanto pendiente, pago
en verificación y adelanto verificado . Una vez confirmado el adelanto, la IA registrará el resultado en el CRM o módulo
comercial acordado.

Regla fundamental:   pagar un adelanto no significa que la cita ya esté programada. La selección del profesional, la
fecha y el horario corresponderán al call center de SENSES. Cuando una persona necesite exclusivamente un horario
determinado, esta condición deberá verificarse antes de aceptar un pago incompatible con su solicitud.

#### 3.4. Transferencia posterior al call center

Después de verificar el adelanto, el sistema deberá notificar automáticamente al call center de SENSES para iniciar la
coordinación personalizada de la primera atención. La transferencia deberá contener únicamente la información
administrativa   necesaria:   identificación   del   contacto,   medio   de   comunicación,   servicio   contratado,   categoría
profesional, precio, adelanto verificado, saldo, preferencias declaradas y referencia de la operación.

El   psicólogo del call center   se comunicará con el usuario para:

1.   Darle la bienvenida de manera personalizada.

2.   Confirmar el servicio contratado.

3.   Escuchar brevemente sus principales dudas, inquietudes y necesidades generales.

---

## Página 5

4.   Ayudarle a identificar al psicólogo o psicóloga cuya formación, competencias y disponibilidad resulten
apropiadas para la atención solicitada.

5.   Coordinar la fecha y hora de la primera sesión.

6.   Confirmar la programación mediante el registro administrativo correspondiente.

Esta comunicación permitirá conservar el componente humano del servicio y favorecer una asignación profesional
pertinente. No sustituirá la evaluación psicológica ni constituirá una consulta clínica independiente.

Diferenciación de las dos intervenciones del call center

Momento   Finalidad   Resultado esperado

Antes del adelanto —
excepcional

Resolver dudas mediante una orientación gratuita de 5 a 10
minutos, cuando el usuario la solicite o corresponda una
excepción autorizada

Cierre comercial asistido o
resolución de la solicitud

Después del adelanto
— ordinario

Conocer brevemente la necesidad, ayudar a seleccionar al
profesional y coordinar la atención

Primera cita efectivamente
confirmada

El CRM deberá diferenciar los cierres realizados directamente por la IA de aquellos concretados mediante intervención
del call center. Asimismo, deberá registrar las solicitudes pagadas que todavía se encuentran pendientes de
programación, con el fin de evitar retrasos o pérdidas de contacto.

Resultado final del modelo:   transformar una consulta inicial de WhatsApp en una primera sesión contratada mediante
adelanto verificado y, posteriormente, en una cita confirmada a través de la coordinación humana de SENSES
Psicólogos.

### 4. FLUJOGRAMA GENERAL DEL PROCESO COMERCIAL

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C. El presente capítulo establece el recorrido funcional que deberá implementar el ingeniero de
sistemas, desde el primer contacto del usuario mediante WhatsApp hasta el cierre comercial y la transferencia al
psicólogo del call center. El flujograma distingue tres situaciones:   cierre autónomo mediante IA, cierre asistido
excepcionalmente por el call center y conversación sin contratación .

---

## Página 6

#### 4.1. Flujo desde WhatsApp hasta el cierre

---

## Página 7

Descripción operativa del flujograma

El proceso comenzará cuando un usuario contacte al WhatsApp institucional desde redes sociales, campañas, página
web, convenios, recomendaciones u otros canales. La IA deberá reconocer la intención principal, responder las
preguntas necesarias y presentar una alternativa de primera atención apropiada. Cuando el usuario manifieste interés,
explicará la tarifa, el adelanto y las condiciones de contratación.

El objetivo será que   la mayor parte de las contrataciones puedan concretarse directamente mediante la IA , sin
intervención humana previa. Si el usuario no acepta, el asistente podrá aclarar dudas adicionales sin insistir
indebidamente. Cuando solicite hablar con una persona, se activará la derivación excepcional al psicólogo del call
center.

#### 4.2. Rutas con y sin cierre

Ruta   Condición   Acción del sistema   Resultado

A. Cierre
autónomo

Usuario acepta la primera
atención y realiza adelanto
verificado

IA registra contratación y notifica al
call center
Cierre IA

B. Cierre
asistido

Usuario solicita contacto
humano antes de pagar

Psicólogo del call center resuelve dudas
e intenta concretar la contratación

Cierre asistido, si se
verifica adelanto

C. Sin cierre
Usuario no desea contratar ni
solicita atención humana

IA registra estado comercial y finaliza
cordialmente

Oportunidad
pendiente o cerrada

D. Pago
pendiente

Usuario acepta, pero no existe
pago verificado

Mantener registro y permitir
comprobación o resolución de
incidencia

Sin cierre económico
confirmado

E. Excepción de
seguridad

Existe posible emergencia u otra
situación crítica

Suspender venta y activar
procedimiento correspondiente

Atención de la
excepción

Reglas funcionales para el ingeniero:

1.   La IA deberá intentar resolver las dudas y facilitar el cierre antes de proponer una transferencia comercial
humana.

2.   Si el usuario solicita expresamente hablar con una persona, podrá derivarse sin exigir un pago previo.

3.   La orientación del call center anterior al cierre será gratuita y durará aproximadamente cinco a diez minutos.

4.   Si no se concreta la contratación, no se generarán pagos ficticios ni citas confirmadas.

5.   Los seguimientos posteriores respetarán las solicitudes y autorizaciones del usuario.

6.   La IA deberá reconocer los pagos únicamente mediante una verificación financiera válida.

#### 4.3. Transferencia al call center

Se establecen dos modalidades de transferencia que el sistema deberá diferenciar.

Modalidad A. Transferencia excepcional antes del cierre

Se activará cuando el usuario solicite hablar con una persona o cuando exista una excepción autorizada que no pueda
resolverse por la IA. El psicólogo del call center recibirá la información administrativa necesaria de la conversación,
atenderá gratuitamente al usuario durante aproximadamente cinco a diez minutos, aclarará las dudas y podrá facilitar
la contratación de la primera sesión. Si se concreta el cierre, se registrará como   cierre comercial asistido , sujeto a
verificación del adelanto.

Modalidad B. Transferencia ordinaria posterior al cierre

Se activará automáticamente cuando exista un adelanto verificado, tanto si la contratación fue realizada por la IA como
si fue concretada por el psicólogo del call center. El sistema deberá crear una tarea de coordinación que contenga:

Dato requerido   Finalidad

Identificador del usuario y contacto   Permitir comunicación

Servicio contratado   Identificar prestación

Tarifa y categoría seleccionada   Mantener condiciones aceptadas

---

## Página 8

Importe y referencia del adelanto   Confirmar condición económica

Preferencias profesionales   Facilitar asignación

Preferencias de horario   Facilitar programación

Origen del cierre   Diferenciar IA o call center

Estado de la solicitud   Evitar duplicaciones

El psicólogo del call center se comunicará con el usuario para escuchar brevemente sus principales inquietudes,
identificar el tipo de atención solicitado, ayudarle a elegir al profesional apropiado según las competencias y
disponibilidad existentes y coordinar la fecha y hora. La cita será confirmada exclusivamente cuando haya sido
registrada en la agenda institucional.

Resultado   funcional   esperado:   cada   contratación   con   adelanto   verificado   deberá   generar   una   transferencia
identificable y recuperable al call center, de modo que ninguna primera sesión contratada quede sin gestión de
programación.

### 5. ÁRBOL DE CONVERSACIÓN DEL ASISTENTE IA

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C.

#### 5.1. Identificación de intenciones

El asistente comercial de SENSES deberá identificar qué necesita el usuario desde los primeros mensajes, adaptando
la conversación a su solicitud y orientándola, cuando corresponda, hacia la contratación de una primera sesión
psicológica. El sistema no deberá funcionar exclusivamente mediante menús o respuestas predeterminadas. Deberá
comprender expresiones naturales, preguntas múltiples, errores de escritura y cambios de decisión durante la
conversación. Se establecen cinco intenciones comerciales principales:

a) Contratación directa.   El usuario conoce el servicio y desea reservar. La IA deberá facilitar rápidamente la
información económica y el adelanto.

b) Consulta informativa.   El usuario pregunta por precios, servicios, procedimientos, profesionales o modalidades. La
IA deberá responder y ofrecer un siguiente paso pertinente hacia la primera atención.

c) Necesidad de orientación inicial.   El usuario desconoce qué servicio requiere. La IA deberá explicar la primera
consulta de orientación psicológica, sin emitir diagnósticos.

d) Dudas u objeciones comerciales.   El usuario manifiesta incertidumbre sobre el costo, la confianza, la duración o la
contratación. La IA deberá aclarar sus dudas mediante información autorizada.

e) Solicitud de atención humana.   El usuario expresa que desea hablar con una persona antes de contratar. La IA
deberá facilitar la transferencia excepcional al psicólogo del call center.

Una misma persona podrá presentar varias intenciones durante la conversación. El asistente deberá actualizar su
respuesta sin reiniciar innecesariamente el procedimiento.

Regla principal:   identificar la intención, resolver la necesidad informativa y facilitar el cierre, evitando insistir cuando
el usuario manifieste que no desea continuar.

#### 5.2. Tipos de preguntas

El árbol conversacional deberá sustentarse en las preguntas frecuentes documentadas en las conversaciones de
WhatsApp de SENSES.

Matriz de preguntas y respuestas esperadas

Tipo de
pregunta
Ejemplo del usuario   Respuesta y acción esperada

Precio   «¿Cuánto cuesta una consulta?»   Informar tarifa vigente e invitar a reservar

Servicio   «¿Realizan evaluaciones psicológicas?»   Explicar la prestación solicitada y sus condiciones

Desconocimiento   «No sé qué necesita mi hijo»   Presentar primera consulta de orientación

Duración   «¿Cuánto dura una sesión?»   Informar duración validada

Profesionales   «¿Tienen psicóloga mujer?»   Informar opciones verificadas y registrar preferencia

---

## Página 9

Horario   «¿Atienden los sábados?»
Informar horario general y explicar coordinación
posterior

Modalidad   «¿Atienden virtual?»   Explicar modalidades disponibles

Confianza   «¿Los psicólogos están colegiados?»   Proporcionar credenciales verificadas

Precio elevado
«Está caro, ¿tienen algo más
económico?»

Presentar alternativas autorizadas sin inventar
descuentos

Paquetes   «¿Cuánto cuesta todo el tratamiento?»   Responder la consulta sin imponer paquetes

Reserva   «¿Cómo separo mi cita?»   Explicar adelanto y procedimiento

Atención humana   «Quiero hablar con un psicólogo»   Facilitar derivación excepcional al call center

La respuesta deberá ser proporcional a la pregunta. Un usuario que solicita solamente un precio no deberá verse
obligado a responder una entrevista extensa para conocerlo.

#### 5.3. Respuestas y objeciones

El asistente deberá desarrollar una conversación comercial natural basada en cuatro acciones:   escuchar la solicitud,
responder con información confiable, aclarar dudas y proponer el siguiente paso hacia la contratación . Las
objeciones se atenderán sin utilizar presión emocional, urgencias ficticias ni promesas de resultados psicológicos.

Guiones orientativos

Caso 1. Usuario decidido

Usuario: «Quiero separar una consulta psicológica».

IA: «¡Con gusto!   En SENSES contamos con diferentes categorías profesionales. La primera atención con
[categoría] tiene un costo de S/ [precio]. Para iniciar su reserva corresponde un adelanto de S/ [importe]. Después de
verificarlo, nuestro psicólogo del call center se comunicará con usted para coordinar su atención. ¿Desea continuar?»

Caso 2. Usuario que desconoce el servicio

Usuario: «Mi hijo tiene problemas en el colegio y no sé a dónde llevarlo».

IA: «En SENSES podemos ayudarle a conocer las alternativas de atención. Cuando una familia todavía no sabe qué
servicio necesita, puede comenzar con una primera consulta de orientación psicológica. ¿Desea que le explique su costo
y cómo solicitarla?»

Caso 3. Objeción por precio

Usuario: «Está un poco caro».

IA: «Comprendo que el precio es importante. Podemos revisar las alternativas de primera atención que tenemos
autorizadas, según la categoría profesional. También puedo explicarle qué comprende la consulta para que tome una
decisión informada».

Caso 4. Objeción por confianza

Usuario: «No conozco a sus psicólogos».

IA: «Con gusto podemos proporcionarle información sobre la formación, experiencia y servicios de nuestros
profesionales. Después de su adelanto, el psicólogo del call center también le ayudará a elegir una alternativa apropiada
para la atención que necesita».

Caso 5. Solicitud de atención personalizada

Usuario: «Prefiero conversar con una persona antes de pagar».

IA: «Por supuesto. Podemos solicitar que un psicólogo de nuestro call center se comunique con usted para brindarle
una orientación informativa gratuita de aproximadamente cinco a diez minutos, aclarar sus dudas y ayudarle a decidir
sobre su primera atención. ¿Desea que registremos su solicitud?»

Caso 6. Usuario indeciso

Usuario: «Voy a pensarlo y después les escribo».

IA: «Por supuesto.   Puede tomar su decisión con tranquilidad. Cuando desee retomar su consulta, estaremos
disponibles para explicarle las condiciones vigentes».

Reglas de respuesta

La IA deberá contestar las dudas relevantes antes de proponer el cierre. No deberá repetir indefinidamente la invitación
a pagar. Las tarifas, adelantos, credenciales y condiciones deberán consultarse en fuentes institucionales aprobadas.
Cuando el usuario solicite explícitamente convenios, descuentos, promociones o acceso solidario, el asistente deberá
responder con información correcta o facilitar su verificación, aunque la estrategia general priorice la primera sesión.

#### 5.4. Rutas hacia el cierre

---

## Página 10

El sistema deberá reconocer tres resultados comerciales principales.

Ruta A. Cierre autónomo mediante IA.   El usuario acepta la primera atención, recibe las condiciones económicas,
realiza el adelanto y este se verifica correctamente. La IA registra el cierre y genera una tarea para el call center.

Ruta B. Cierre asistido por el call center.   El usuario solicita hablar con una persona antes de contratar. El psicólogo
del call center brinda una orientación gratuita de cinco a diez minutos, resuelve sus dudas y, si acepta, facilita la
contratación. El cierre se registra después de verificar el adelanto.

Ruta C. Sin contratación.   El usuario decide no continuar, posterga o deja de responder. El asistente registra el
resultado correspondiente sin generar pagos ficticios ni realizar seguimiento comercial no autorizado.

En las rutas A y B, una vez confirmado el adelanto, el psicólogo del call center realizará la coordinación personalizada:
escuchará brevemente las necesidades generales, ayudará a seleccionar al profesional pertinente y confirmará fecha y
hora según disponibilidad.

Resultado esperado:   el asistente deberá comprender diferentes preguntas y comportamientos comerciales, facilitar
prioritariamente el cierre autónomo y activar la intervención humana solamente cuando corresponda, manteniendo la
contratación de una primera sesión como objetivo principal del proceso.

Gráfico 2. Árbol de conversación y decisiones del asistente IA

---

## Página 11

I ndicaciones para el ingeniero

El gráfico deberá traducirse en un motor conversacional flexible, no en una secuencia obligatoria de preguntas. Los
mensajes propuestos son ejemplos y podrán adaptarse al contexto, siempre que se respeten las reglas institucionales.

El sistema deberá registrar el origen del cierre como   IA ,   call center   o   sin contratación ; mantener separados los pagos
pendientes de los verificados; y generar una tarea de coordinación poscierre únicamente cuando la operación esté
validada.

Criterio   de   aceptación   del   capítulo   5:   el   ingeniero   deberá   demostrar,   mediante   conversaciones   simuladas
representativas de WhatsApp, que la IA identifica correctamente las preguntas, responde con información autorizada,
maneja objeciones, facilita el cierre autónomo y transfiere al call center cuando el usuario solicita atención humana.

### 6. REGLAS DE COMPORTAMIENTO Y ESTRATEGIA DE CONVERSIÓN

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C.

#### 6.1. Estilo comunicacional

El asistente comercial con inteligencia artificial deberá mantener un estilo de comunicación   humano, cordial,
empático, profesional y orientado al cierre comercial , coherente con la filosofía institucional de SENSES
Psicólogos. Su comportamiento deberá adaptarse a las características de cada usuario, considerando que algunas
personas desean contratar inmediatamente, mientras otras necesitan mayor información, resolver dudas o desarrollar
confianza antes de tomar una decisión.

Se establecen las siguientes reglas:

1.   Comunicación natural:   utilizar un lenguaje sencillo, respetuoso y conversacional, evitando respuestas
mecánicas, extensas o excesivamente técnicas.

2.   Escucha y comprensión:   reconocer la solicitud del usuario antes de presentar alternativas comerciales.

3.   Respuestas directas:   contestar primero lo que la persona pregunta, sin imponer cuestionarios innecesarios.

4.   Empatía profesional:   reconocer las preocupaciones expresadas, sin realizar interpretaciones clínicas ni
ofrecer diagnósticos.

5.   Orientación al cierre:   facilitar progresivamente la contratación de una primera sesión cuando el usuario
manifieste interés.

6.   Transparencia:   identificarse como asistente virtual y proporcionar únicamente información institucional
autorizada.

7.   Respeto por la decisión:   evitar insistencias excesivas, mensajes repetitivos, presión emocional o promesas
de resultados.

El asistente podrá utilizar expresiones de cordialidad y emoticones moderados, siempre que resulten apropiados al
contexto.

Regla funcional:   la IA deberá comportarse como un asesor comercial institucional que informa, genera confianza y
facilita decisiones, sin fingir que es un psicólogo humano ni sustituir la atención profesional.

#### 6.2. Información progresiva

La información deberá proporcionarse de manera gradual, según las preguntas y necesidades del usuario. El asistente
no   deberá   presentar   automáticamente   todos   los   servicios,   categorías   profesionales,   paquetes,   promociones   y
condiciones económicas en un único mensaje, porque esto puede generar confusión y dificultar la contratación.

Se establece la siguiente secuencia orientativa:

Primera etapa: comprender la solicitud.   Identificar qué servicio busca el usuario o cuál es su necesidad informativa
principal.

Segunda   etapa:   responder   y   orientar.   Proporcionar   una   explicación   breve   y   suficiente   sobre   el   servicio
correspondiente.

---

## Página 12

Tercera etapa: presentar una alternativa de primera atención.   Comunicar la tarifa vigente y las condiciones
relevantes de contratación.

Cuarta etapa: facilitar la decisión.   Resolver las dudas pendientes e invitar respetuosamente a formalizar la reserva.

Quinta etapa: gestionar el adelanto.   Cuando exista aceptación, presentar el importe autorizado y el procedimiento de
pago.

Esta secuencia será flexible. Si la persona solicita directamente el precio o manifiesta que desea pagar, la IA deberá
responder y avanzar sin obligarla a recorrer etapas anteriores. La estrategia priorizará la contratación inicial antes de
desarrollar ampliamente las alternativas de continuidad. Sin embargo, cuando el usuario pregunte por convenios,
promociones, paquetes o acceso solidario, recibirá información veraz y actualizada, sin ocultar condiciones relevantes.

#### 6.3. Primera consulta y servicios específicos

El sistema deberá diferenciar dos situaciones comerciales fundamentales.

a) Usuarios que desconocen qué atención necesitan.

Cuando una persona manifieste preocupaciones personales, familiares, emocionales o educativas, pero desconozca qué
prestación corresponde, la IA presentará la   primera consulta de orientación psicológica   como principal alternativa
inicial. Esta consulta permitirá iniciar el contacto con un profesional, exponer las preocupaciones principales y recibir
orientación sobre los pasos posteriores que resulten pertinentes.

b) Usuarios que solicitan un servicio específico.

Cuando una persona solicite directamente evaluación psicológica, orientación vocacional, atención de lenguaje u otra
prestación efectivamente disponible, la IA deberá informar sobre ese servicio y facilitar la contratación correspondiente.
No deberá imponer automáticamente una consulta de orientación adicional cuando la contratación directa resulte
procedente. En ambas situaciones, el objetivo será concretar una   primera atención contratada , sin determinar
anticipadamente diagnósticos, tratamientos o cantidades de sesiones clínicamente necesarias. Después del adelanto
verificado, el psicólogo del call center ayudará al usuario a seleccionar al profesional apropiado y coordinará su primera
cita, conforme a las competencias y disponibilidad institucionales.

#### 6.4. Invitación al cierre

La invitación al cierre constituye una función esencial del asistente comercial. Su propósito será transformar el interés
del usuario en una decisión voluntaria de contratación. La IA deberá identificar el momento oportuno para proponer la
primera atención, especialmente cuando el usuario haya recibido la información que solicitó y manifieste disposición
para continuar.

Podrá utilizar expresiones como:

«¿Desea que le explique cómo separar su primera atención en SENSES?»

«Si está de acuerdo, puedo indicarle el procedimiento para realizar su adelanto y solicitar la coordinación de su cita».

«Podemos ayudarle a iniciar con una primera consulta. ¿Le gustaría conocer las condiciones de reserva?»

Cuando   el   usuario   acepte,   el   sistema   informará   el   precio   total,   adelanto,   saldo   y   condiciones   autorizadas.
Posteriormente, facilitará el medio de pago permitido.

El cierre autónomo se considerará concretado únicamente cuando el adelanto se encuentre verificado.

La IA deberá explicar que, después del pago, el psicólogo del call center se comunicará con el usuario para ayudarle a
elegir al profesional correspondiente y coordinar la fecha y hora de atención. No deberá afirmar que una cita está
confirmada antes de su programación efectiva.

---

## Página 13

#### 6.5. Usuarios indecisos

El asistente deberá reconocer que no todas las personas toman decisiones comerciales inmediatamente. Algunos
usuarios necesitan comparar alternativas, consultar con familiares, evaluar sus posibilidades económicas o desarrollar
mayor confianza.

Ante estas situaciones, deberá:

1.   Identificar la duda principal sin realizar preguntas invasivas.

2.   Proporcionar información adicional cuando sea solicitada.

3.   Explicar las alternativas económicas autorizadas.

4.   Evitar repetir innecesariamente los mismos argumentos comerciales.

5.   Respetar al usuario que desea postergar o rechazar la contratación.

Si la persona solicita expresamente hablar con alguien, la IA facilitará la   derivación excepcional al psicólogo del call
center , quien brindará orientación informativa gratuita durante aproximadamente cinco a diez minutos y podrá ayudarle
a concretar la primera contratación. Esta transferencia no deberá convertirse en un paso obligatorio para todos los
usuarios. La prioridad será que la IA logre el cierre de manera autónoma. Cuando el usuario decida no contratar, el
sistema registrará el estado correspondiente y finalizará cordialmente. Cualquier seguimiento posterior deberá respetar
sus preferencias y las autorizaciones aplicables.

Resultado esperado:   desarrollar un asistente que combine capacidad comercial, flexibilidad conversacional y trato
humano, respondiendo oportunamente a las necesidades de cada usuario y facilitando prioritariamente la contratación
de una primera sesión en SENSES Psicólogos.

Matriz de comportamiento para el ingeniero

Esta matriz complementa el capítulo y servirá como referencia para configurar y probar las respuestas del asistente.

Situación identificada   Comportamiento exigido a la IA

Usuario pregunta directamente por un precio   Informar la tarifa autorizada, sin exigir datos innecesarios

Usuario ya decidió contratar   Avanzar directamente a las condiciones de reserva

Usuario desconoce el servicio   Explicar la primera consulta de orientación

Usuario solicita un servicio específico   Informar directamente esa prestación

Usuario considera elevado el precio   Aclarar el valor de la atención y las alternativas autorizadas

Usuario pregunta por promociones o convenios   Proporcionar información verificable, sin inventar beneficios

Usuario desconfía de los profesionales   Presentar credenciales y características verificadas

Usuario manifiesta indecisión   Resolver dudas y respetar su decisión

Usuario solicita atención humana   Facilitar la derivación excepcional al call center

Usuario confirma que realizó el pago   Consultar la verificación financiera antes de registrar el cierre

Usuario manifiesta una situación de riesgo   Suspender la venta y activar el protocolo de seguridad

Criterio de aceptación del capítulo 6:   el ingeniero deberá demostrar que la IA responde con naturalidad, no impone
recorridos innecesarios, utiliza información económica autorizada, propone oportunamente la contratación, respeta las
decisiones de los usuarios y transfiere la conversación al psicólogo del call center cuando corresponde.

### 7. INTEGRACIÓN CON EL PSICÓLOGO DEL CALL CENTER

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C. El presente capítulo establece las condiciones de intervención del psicólogo del call center y su
coordinación con el asistente comercial de inteligencia artificial. El modelo tendrá como principio que   la IA sea el
principal medio de cierre comercial , mientras que el call center intervendrá excepcionalmente antes del pago y, de
manera ordinaria, después de la contratación para coordinar la primera atención.

#### 7.1. Derivación excepcional antes del pago

El asistente comercial deberá procurar resolver autónomamente las consultas, proporcionar información sobre los
servicios, aclarar objeciones y facilitar la contratación de una primera sesión. Sin embargo, cuando el usuario solicite

---

## Página 14

expresamente hablar con una persona antes de realizar el adelanto, la IA deberá facilitar su transferencia al   psicólogo
del call center , sin exigir previamente el pago.

Esta derivación tendrá carácter excepcional y podrá producirse principalmente cuando el usuario:

•   Solicite conversar directamente con un psicólogo antes de contratar.

•   Exprese que necesita una explicación personalizada para tomar su decisión.

•   Manifieste dudas que no hayan podido resolverse mediante la conversación automatizada.

•   Presente una situación excepcional que requiera intervención humana por razones administrativas, de
accesibilidad o seguridad.

La IA deberá registrar la solicitud, comunicar que el contacto estará a cargo de un profesional y generar una notificación
al call center. No deberá indicar que la llamada fue programada o realizada mientras no exista confirmación operativa.

Regla funcional:   el sistema no deberá transferir automáticamente a todos los usuarios indecisos. La prioridad será el
cierre mediante IA, respetando la solicitud expresa de atención humana y las excepciones institucionales.

#### 7.2. Orientación gratuita de 5–10 minutos

El psicólogo del call center brindará una   orientación informativa gratuita , con una duración referencial máxima de
cinco a diez minutos, destinada a resolver dudas que dificulten la decisión de contratación.

Durante esta comunicación podrá:

1.   Escuchar brevemente la inquietud principal del usuario.

2.   Aclarar las diferencias generales entre consulta, evaluación e intervención psicológica.

3.   Explicar los servicios, tarifas y condiciones de contratación autorizadas.

4.   Proporcionar información sobre las competencias de los profesionales de SENSES.

5.   Recomendar administrativamente una alternativa de primera atención pertinente, sin efectuar diagnósticos.

6.   Resolver las objeciones comerciales y facilitar una decisión informada.

Esta orientación no constituye una consulta psicológica clínica, evaluación diagnóstica ni sesión terapéutica. Si la
situación requiere mayor profundidad, el profesional explicará cómo acceder a la atención correspondiente. El ingeniero
deberá desarrollar el mecanismo de notificación, asignación y registro de estas solicitudes, diferenciándolas de las
coordinaciones posteriores al pago.

#### 7.3. Cierre humano

Cuando el usuario manifieste interés en contratar después de conversar con el psicólogo del call center, este podrá
conducir el procedimiento de cierre comercial. El profesional explicará la alternativa de primera atención, confirmará
las condiciones económicas autorizadas y facilitará el procedimiento para realizar el adelanto. El sistema deberá
registrar el resultado como   cierre asistido por call center , diferenciándolo del cierre efectuado directamente mediante
IA. La contratación se considerará concretada únicamente después de verificar el adelanto correspondiente. Si el usuario
no realiza el pago o decide postergar la atención, la solicitud permanecerá en el estado administrativo que corresponda.
La función comercial del psicólogo orientador deberá respetar la autonomía del usuario y evitar recomendaciones
clínicas condicionadas a objetivos de venta.

#### 7.4. Contacto obligatorio posterior al pago

Una vez verificado el adelanto, el asistente comercial deberá registrar la contratación y   generar automáticamente una
tarea de contacto para el call center , independientemente de que el cierre haya sido realizado por la IA o por el
psicólogo orientador. Esta comunicación humana constituirá una etapa ordinaria del procedimiento de contratación de
SENSES. El psicólogo del call center se comunicará con el usuario para darle la bienvenida, confirmar el servicio
solicitado y explicar que procederá a coordinar su primera atención. Durante esta conversación escuchará brevemente
las necesidades generales del   usuario, resolverá dudas administrativas pendientes y obtendrá la información
estrictamente necesaria para contribuir a una asignación profesional apropiada. La intervención deberá mantener un
carácter orientador y administrativo, sin sustituir la evaluación clínica que se realizará durante la primera sesión.

Regla funcional:   el pago verificado deberá generar una transferencia efectiva al call center. La IA no podrá comunicar
que existe una cita confirmada mientras el equipo humano no haya definido y registrado el profesional, la fecha y el
horario.

---

## Página 15

#### 7.5. Elección de profesional y coordinación de cita

El psicólogo del call center será responsable de orientar al usuario en la selección del psicólogo o psicóloga más
apropiado para la atención solicitada, considerando:

•   Tipo de servicio contratado.

•   Grupo poblacional al que pertenece el usuario.

•   Necesidades generales expresadas.

•   Competencias, formación y experiencia verificadas de los profesionales.

•   Preferencias del usuario, incluida la elección de psicólogo o psicóloga.

•   Disponibilidad de profesionales, sedes, horarios y modalidades de atención.

Cuando el caso requiera una valoración especializada para definir su pertinencia, el orientador deberá coordinar la
consulta con el responsable profesional correspondiente, sin asumir decisiones diagnósticas durante la llamada. Una
vez seleccionada una alternativa disponible, el call center confirmará con el usuario la fecha y hora de atención y
registrará la cita en el sistema administrativo institucional. La coordinación finalizará cuando el usuario reciba la
confirmación correspondiente, con los datos necesarios para acudir a su primera sesión. El ingeniero deberá garantizar
que el sistema permita registrar la transferencia, identificar al responsable humano, consultar el estado de la gestión y
diferenciar entre   adelanto verificado, pendiente de programación y cita confirmada .

Resultado esperado:   integrar eficazmente la automatización comercial con la atención humana de SENSES,
permitiendo que la IA cierre prioritariamente las contrataciones y que el psicólogo del call center intervenga cuando
sea necesario, asegurando una coordinación personalizada después de cada adelanto verificado.

Matriz operativa de integración IA–Call Center

Situación
Responsable
principal
Acción del sistema   Estado esperado

Usuario consulta servicios   IA   Responder y orientar al cierre   Conversación activa

Usuario solicita atención humana
antes de pagar
Psicólogo call center   Registrar y notificar solicitud
Derivación pendiente o
atendida

Psicólogo logra el cierre   Call center + Caja
Registrar propuesta y
verificar adelanto
Cierre asistido

IA logra el cierre
IA + verificación
financiera
Registrar pago y generar tarea   Cierre autónomo

Adelanto confirmado   Call center   Contactar al usuario
Pendiente de
programación

Selección de psicólogo   Call center
Registrar profesional
pertinente
Profesional asignado

Fecha y hora acordadas   Call center / Admisión   Confirmar programación   Cita confirmada

Condiciones de aceptación para el ingeniero

El desarrollo de esta sección deberá permitir comprobar que:

1.   La IA gestiona autónomamente el cierre como ruta principal.

2.   El usuario puede solicitar una llamada humana antes del pago sin impedimentos.

3.   El call center recibe la solicitud y puede registrar el resultado de su orientación gratuita.

4.   Los cierres autónomos y asistidos quedan identificados separadamente.

5.   Cada adelanto verificado genera una tarea de coordinación humana sin duplicaciones.

6.   Ninguna cita se presenta como confirmada antes de su programación efectiva.

7.   La información administrativa se transfiere sin exponer innecesariamente datos clínicos sensibles.

Nota de implementación:   los tiempos máximos de respuesta del call center, horarios de atención, reintentos de
contacto y mecanismos de escalamiento deberán ser definidos y aprobados por SENSES antes de la puesta en
funcionamiento. El ingeniero deberá permitir que estos parámetros puedan configurarse sin modificar toda la lógica
del sistema.

---

## Página 16

### 8. INFORMACIÓN INSTITUCIONAL Y REGLAS ECONÓMICAS

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C. Este capítulo establece la información que utilizará el asistente para presentar servicios, comunicar
precios, gestionar adelantos y facilitar la contratación de una primera atención. Se toma como referencia el tarifario y
las matrices comerciales del protocolo institucional, especialmente sus anexos A y B.

#### 8.1. Catálogo de servicios

El asistente comercial deberá disponer de un catálogo digital actualizado y aprobado por SENSES Psicólogos, que
constituirá su fuente oficial para responder consultas y presentar alternativas de contratación. El catálogo comprenderá
los servicios efectivamente disponibles de consulta y orientación psicológica, evaluación psicológica, intervención
psicológica, orientación vocacional, atención de lenguaje, atención psicopedagógica y otras prestaciones especializadas
autorizadas.

Cada servicio deberá contar, como mínimo, con los siguientes datos:

•   Nombre y código de identificación.

•   Descripción breve y finalidad.

•   Población a la que está dirigido.

•   Modalidad de atención y sede disponible.

•   Duración y características generales de la prestación.

•   Tarifa vigente y categoría profesional aplicable.

•   Condiciones para contratar una primera atención.

•   Estado de disponibilidad y fecha de actualización.

Regla funcional:   la IA únicamente podrá ofrecer servicios registrados como disponibles y aprobados. Si una prestación
no figura en el catálogo o requiere validación profesional, deberá informarlo y facilitar su verificación, sin inventar
servicios ni procedimientos.

#### 8.2. Tarifas de primera atención

El asistente deberá consultar un tarifario digital autorizado, diferenciando los precios según el servicio solicitado y las
categorías profesionales institucionales. El Tarifario Psicólogos 2026-B, incorporado al protocolo general, establece
los siguientes importes de referencia para sesiones o consultas regulares:

Categoría profesional   Tarifa de referencia

Junior   S/ 80.00

Máster   S/ 90.00

Senior   S/ 99.90

Estos importes proceden de la sección de evaluación psicológica de precio regular.   Su aplicación específica a la
primera consulta de orientación psicológica u otras prestaciones deberá ser confirmada por Gerencia antes de
habilitar el cobro automatizado.   La IA no deberá aplicar automáticamente estas tarifas a servicios especializados que
tengan precios propios. Como estrategia comercial, el sistema priorizará la presentación del precio de la primera
atención pertinente, evitando sobrecargar inicialmente al usuario con múltiples paquetes o programas de continuidad.

#### 8.3. Adelantos

El adelanto constituye el mecanismo ordinario para formalizar la solicitud de reserva de una primera sesión. Cuando el
usuario acepte contratar, la IA deberá comunicar el precio total, el adelanto requerido, el saldo pendiente y las
condiciones autorizadas de pago, cancelación, reprogramación y devolución.   Los importes de adelanto deberán ser
definidos y aprobados por SENSES antes de su implementación.   El protocolo institucional no establece una
cantidad única aplicable a todas las prestaciones.

El sistema deberá:

1.   Consultar el adelanto correspondiente al servicio contratado.

2.   Presentar al usuario las condiciones económicas completas.

---

## Página 17

3.   Facilitar el medio de pago autorizado.

4.   Registrar la solicitud y la referencia de transacción.

5.   Verificar el pago mediante Caja o una integración financiera válida.

6.   Registrar el cierre y notificar al call center cuando el adelanto se encuentre confirmado.

Un comprobante enviado por WhatsApp o la afirmación del usuario de haber pagado no será suficiente para considerar
verificada la transacción. El adelanto confirmado permitirá iniciar la coordinación humana, pero   no equivaldrá a una
cita programada .

#### 8.4. Convenios y promociones posteriores

La estrategia comercial de SENSES priorizará la contratación de una primera sesión y, posteriormente, la presentación
de alternativas de continuidad, paquetes, promociones, beneficios por convenio y programas de acceso solidario, según
las   necesidades   identificadas   y   las   condiciones   institucionales.   En   consecuencia,   la   IA   no   deberá   ofrecer
indiscriminadamente todos los descuentos y paquetes durante el primer contacto. Sin embargo, si el usuario consulta
expresamente por un convenio, promoción o beneficio económico antes de contratar, el asistente deberá proporcionarle
información veraz sobre su existencia, requisitos, vigencia y aplicabilidad, o transferir la solicitud para su verificación.
Los beneficios especiales que se evalúen después de la primera sesión o reserva corresponderán al personal autorizado
de SENSES. La IA no podrá prometer descuentos futuros, modificar condiciones económicas aceptadas ni determinar
unilateralmente el ingreso al programa de acceso solidario.

Regla funcional:   las tarifas y los beneficios deberán administrarse mediante registros independientes, con vigencia,
requisitos y autorización institucional.

#### 8.5. Información profesional

El asistente deberá consultar una base de información validada de los psicólogos que integran SENSES, con la finalidad
de responder preguntas relacionadas con formación, experiencia, competencias, categorías profesionales y modalidades
de atención.

La base deberá contener información institucional autorizada sobre:

•   Identificación y categoría profesional.

•   Colegiatura y credenciales verificadas.

•   Formación y experiencia relevante.

•   Servicios y poblaciones que atiende.

•   Sedes y modalidades autorizadas.

•   Estado de disponibilidad para nuevas atenciones.

La IA podrá presentar esta información cuando el usuario la solicite y registrar preferencias por determinado profesional
o por psicólogo o psicóloga. No obstante, la   selección definitiva del profesional y la coordinación de fecha y hora
corresponderán al psicólogo del call center , después de verificarse el adelanto, considerando las competencias
profesionales, las necesidades generales del usuario y la disponibilidad institucional. El asistente no deberá afirmar que
un profesional garantiza mejores resultados ni asignar casos únicamente sobre la base de una interpretación
automatizada de los problemas manifestados.

Resultado esperado:   disponer de una base de conocimiento comercial estructurada, actualizable y supervisada que
permita a la IA proporcionar información correcta, facilitar la contratación de primeras atenciones y transferir al call
center solicitudes con condiciones económicas claras y verificadas.

Matriz de requerimientos para el ingeniero

Información   Fuente de control   Regla de implementación

Servicios   Catálogo aprobado por SENSES   Ofrecer únicamente prestaciones habilitadas

Tarifas   Tarifario vigente   No inventar ni calcular precios no autorizados

Adelantos   Política aprobada por Gerencia   Cobrar únicamente importes configurados

Pagos   Caja o proveedor autorizado   Confirmar solo transacciones verificadas

Convenios   Registro institucional de convenios   Verificar vigencia, elegibilidad y condiciones

Promociones   Registro de campañas autorizadas   No prometer beneficios posteriores

Programa solidario   Política de acceso solidario   No asignar categorías automáticamente

---

## Página 18

Profesionales   Fichas profesionales validadas   No inventar credenciales ni confirmar disponibilidad

Validaciones necesarias antes de activar el sistema

Identifico tres decisiones que SENSES debe formalizar para que el ingeniero pueda implementar correctamente el cierre
comercial:

1.   Aprobar el tarifario específico de primeras atenciones , incluyendo la primera consulta de orientación y
las prestaciones especializadas.

2.   Definir los importes y condiciones de los adelantos , así como el procedimiento de verificación.

3.   Aprobar una base de datos actualizable de servicios y profesionales , con responsables de mantenimiento
y control de versiones.

Criterio de aceptación del capítulo 8:   el ingeniero deberá demostrar que la IA consulta información vigente, presenta
precios y condiciones autorizadas, no inventa descuentos, no confirma pagos sin verificación y transfiere correctamente
la contratación al call center.

### 9. REGISTROS, PAGOS Y TRANSFERENCIA DE INFORMACIÓN

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C. El presente capítulo establece los requisitos para registrar los contactos comerciales, gestionar las
oportunidades de contratación, verificar los adelantos y transferir la información al psicólogo del call center. Su
finalidad es garantizar que cada contratación quede documentada y que ninguna primera atención pagada permanezca
sin seguimiento administrativo.

#### 9.1. Datos mínimos del contacto

El asistente comercial deberá registrar únicamente la información necesaria para identificar al usuario, responder su
solicitud y facilitar el procedimiento de contratación.

El registro inicial comprenderá, según corresponda:

•   Identificador del contacto:   código único generado por el sistema.

•   Nombre del contacto:   cuando el usuario lo proporcione.

•   Número de WhatsApp:   medio principal de comunicación.

•   Procedencia:   Facebook, Instagram, TikTok, página web, convenio, campaña, recomendación u otro canal
identificable.

•   Servicio solicitado:   primera consulta, evaluación, intervención u otra prestación.

•   Preferencias generales:   modalidad, sede, horario o profesional, cuando sean expresadas.

•   Fecha y hora de contacto:   registro automático.

•   Autorizaciones pertinentes:   según la finalidad del tratamiento de datos.

Cuando un padre, madre o apoderado solicite atención para un menor de edad, el sistema deberá diferenciar al contacto
administrativo de la persona que recibirá el servicio.

Regla funcional:   la IA no deberá solicitar historias clínicas, diagnósticos, resultados de pruebas ni descripciones
extensas de problemas psicológicos para elaborar el registro comercial. La información clínica deberá mantenerse
separada y protegida mediante los procedimientos institucionales correspondientes.

#### 9.2. Registro de oportunidad

Cada solicitud de contratación deberá generar una oportunidad comercial vinculada al contacto, permitiendo identificar
su evolución desde la primera consulta hasta el resultado final.

El registro deberá contener:

1.   Identificador único de la oportunidad.

2.   Contacto asociado y canal de procedencia.

3.   Servicio consultado o seleccionado.

4.   Categoría profesional, cuando corresponda.

---

## Página 19

5.   Tarifa y condiciones económicas presentadas.

6.   Estado de la propuesta y del adelanto.

7.   Origen de la gestión: IA o psicólogo del call center.

8.   Fecha de actualización y responsable de la última acción.

Una misma persona podrá tener diferentes oportunidades comerciales, sin necesidad de duplicar su registro de contacto.
El sistema deberá permitir reconocer oportunidades abiertas, contrataciones verificadas, solicitudes derivadas al call
center y conversaciones finalizadas sin contratación.

Regla funcional:   una consulta informativa no constituye automáticamente una contratación, y una propuesta aceptada
no representa un pago verificado.

#### 9.3. Confirmación del adelanto

Cuando el usuario acepte contratar una primera atención, el sistema deberá generar o registrar una solicitud de pago
mediante el procedimiento autorizado por SENSES. La operación deberá vincularse con la oportunidad correspondiente
y contener el servicio, precio total, adelanto requerido, saldo pendiente y referencia económica. La confirmación del
adelanto deberá realizarse mediante una integración financiera válida o verificación administrativa efectuada por Caja
o personal autorizado.

Se diferenciarán los siguientes estados económicos:

•   Pendiente:   el usuario todavía no realiza el adelanto.

•   En verificación:   existe una operación o comprobante pendiente de validación.

•   Verificado:   el pago ha sido confirmado por una fuente autorizada.

•   Observado o rechazado:   la operación presenta una incidencia o no ha sido aceptada.

•   Devuelto:   cuando corresponda y exista autorización y registro de devolución.

La IA no podrá confirmar pagos exclusivamente a partir de capturas de pantalla o declaraciones del usuario. Una vez
verificado el adelanto, el sistema registrará el   cierre comercial efectivo   e iniciará automáticamente el procedimiento
de transferencia al call center. Los errores, pagos duplicados, importes incorrectos y solicitudes de devolución deberán
derivarse al personal administrativo autorizado.

#### 9.4. Notificación al call center

Después de verificar el adelanto, el sistema deberá generar automáticamente una tarea de coordinación dirigida al
psicólogo del call center. Esta notificación incluirá únicamente la información necesaria para contactar al usuario y
coordinar su primera sesión:

•   Identificador de contacto y oportunidad.

•   Nombre y número de contacto disponible.

•   Servicio contratado y modalidad solicitada.

•   Categoría profesional y preferencias declaradas.

•   Precio total, adelanto verificado y saldo pendiente.

•   Referencia de la transacción.

•   Origen del cierre: IA o call center.

•   Estado administrativo: pendiente de programación.

•   Fecha de creación de la tarea.

El psicólogo del call center deberá poder registrar el resultado de la comunicación, las preferencias de atención, el
profesional asignado y la fecha y hora confirmadas.

Regla funcional:   toda contratación con adelanto verificado deberá generar una tarea identificable y asignada, evitando
registros duplicados o solicitudes pagadas que no sean atendidas. Cuando el usuario no responda al contacto posterior,
la solicitud permanecerá registrada como pendiente de coordinación y será gestionada conforme a las reglas
institucionales.

#### 9.5. Estados de la solicitud

El sistema deberá mantener estados independientes para la oportunidad comercial, el pago y la programación de la cita.

---

## Página 20

Como mínimo, se establecerán los siguientes:

Dimensión   Estados principales

Oportunidad comercial   Nueva, en conversación, propuesta presentada, aceptada, derivada, sin contratación, cerrada

Adelanto   Pendiente, en verificación, verificado, observado, rechazado, devuelto

Coordinación humana   Tarea pendiente, asignada, contacto intentado, en coordinación, finalizada

Cita   No programada, pendiente de confirmación, confirmada, reprogramada, cancelada

Estos   estados   deberán   relacionarse   mediante   identificadores   y   eventos   verificables,   conservando   el   historial
administrativo de las operaciones.   El sistema deberá distinguir obligatoriamente entre adelanto verificado y cita
confirmada.   El primer estado acredita el procedimiento económico; el segundo exige que SENSES haya coordinado
y registrado efectivamente al profesional, la fecha y el horario. Asimismo, deberá permitir identificar las contrataciones
pagadas que continúen sin programación, para que el personal responsable pueda atenderlas oportunamente.

Resultado esperado:   disponer de un registro comercial seguro, trazable y actualizado que permita identificar cada
oportunidad, verificar las contrataciones realizadas mediante IA o call center y asegurar la transferencia administrativa
necesaria para programar la primera sesión.

Matriz técnica de eventos y responsabilidades

Para facilitar la implementación, propongo utilizar la siguiente matriz como especificación resumida del sistema:

Evento   Responsable   Acción automatizada   Resultado verificable

Nuevo mensaje por
WhatsApp
IA   Identificar o crear contacto   Contacto registrado

Usuario consulta un
servicio
IA   Crear o actualizar oportunidad   Oportunidad abierta

Usuario acepta propuesta   IA o call center
Registrar aceptación y solicitud
económica
Pago pendiente

Usuario comunica que pagó   IA   Solicitar verificación   Pago en verificación

Adelanto confirmado
Caja / sistema
autorizado
Registrar cierre y generar tarea   Pago verificado

Transferencia al call center   Sistema   Notificar y asignar solicitud   Tarea pendiente de atención

Call center contacta al
usuario
Psicólogo orientador   Registrar gestión   Coordinación en proceso

Profesional y horario
acordados

Call center /
Admisión
Registrar programación   Cita confirmada

Error de pago o registro   Personal autorizado   Crear incidencia
Incidencia pendiente de
resolución

Controles mínimos para el ingeniero

El sistema deberá incorporar controles para evitar que una misma confirmación de pago genere dos contrataciones, dos
cobros registrados o varias tareas idénticas. También deberá conservar la fecha, el responsable y el origen de los
cambios administrativos relevantes. Los accesos se organizarán por funciones, de modo que la IA pueda registrar y
consultar información comercial autorizada, pero no modificar directamente operaciones financieras confirmadas ni
acceder indiscriminadamente a historias clínicas. La conexión con los sistemas administrativos existentes de SENSES
deberá evaluarse técnicamente antes de implementarse, sin asumir que las integraciones ya se encuentran disponibles.

Criterios de aceptación del capítulo 9

El ingeniero deberá demostrar mediante pruebas que:

1.   Cada contacto y oportunidad recibe una identificación única.

2.   Una persona puede realizar varias consultas sin duplicar innecesariamente sus datos.

3.   Ningún adelanto se registra como verificado sin confirmación válida.

4.   Cada cierre efectivo genera una sola tarea de coordinación para el call center.

5.   Los cierres mediante IA y los cierres asistidos pueden identificarse por separado.

---

## Página 21

6.   Las citas no aparecen como confirmadas antes de su programación real.

7.   El equipo responsable puede localizar las   solicitudes pagadas pendientes de programación .

8.   Los registros comerciales mantienen la protección y separación de información clínica sensible.

Resultado central:   la IA no deberá limitarse a conseguir un adelanto. Su desarrollo deberá garantizar que toda
contratación verificada se transforme en una solicitud de coordinación que el psicólogo del call center pueda atender y
completar.

### 10. SEGURIDAD Y SITUACIONES EXCEPCIONALES

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C. El presente capítulo establece las condiciones mínimas de seguridad, privacidad y atención de
situaciones excepcionales que deberá incorporar el ingeniero. Su finalidad es garantizar que el objetivo de cierre
comercial no comprometa la integridad del usuario, la confidencialidad de su información ni las responsabilidades
profesionales de SENSES.

#### 10.1. Límites clínicos

El asistente con inteligencia artificial tendrá funciones exclusivamente comerciales, informativas y administrativas. Su
finalidad será orientar sobre los servicios disponibles, resolver dudas relacionadas con su contratación y facilitar el
acceso a una primera atención profesional. Por consiguiente,   la IA no estará autorizada para realizar diagnósticos
psicológicos, interpretaciones clínicas, evaluaciones, psicoterapia ni recomendaciones individualizadas de
tratamiento . Cuando el usuario describa dificultades emocionales, conductuales, familiares o educativas, el asistente
podrá reconocer respetuosamente su preocupación y explicar los servicios disponibles, sin emitir conclusiones sobre
su condición psicológica. La primera consulta de orientación psicológica podrá presentarse como alternativa inicial
cuando el usuario desconozca qué servicio necesita. No deberá imponerse cuando solicite directamente una prestación
específica disponible. El asistente tampoco podrá prometer resultados terapéuticos, asegurar la solución de una
problemática ni determinar el número de sesiones necesarias.

Regla funcional:   toda decisión de naturaleza clínica corresponderá al psicólogo responsable de la atención, no al
asistente comercial ni al procedimiento automatizado de cierre.

#### 10.2. Privacidad

El ingeniero deberá implementar mecanismos de protección de datos personales y confidencialidad, considerando la
naturaleza sensible de los servicios psicológicos y las disposiciones aplicables en el Perú. El tratamiento de información
deberá respetar la Ley N.º 29733, Ley de Protección de Datos Personales, su reglamento y las demás obligaciones
pertinentes, conforme a la política institucional aprobada por SENSES.

Se establecen las siguientes condiciones:

1.   Recopilar únicamente los datos necesarios para responder consultas y gestionar contrataciones.

2.   Informar al usuario sobre el tratamiento de sus datos conforme al aviso institucional correspondiente.

3.   Mantener separados los registros comerciales, financieros y clínicos.

4.   Restringir el acceso a la información según las funciones de cada trabajador.

5.   Evitar que diagnósticos, antecedentes o resultados psicológicos sean utilizados para clasificar oportunidades
comerciales.

6.   Proteger los registros y las transferencias de información mediante controles técnicos adecuados.

7.   Distinguir las comunicaciones relacionadas con el servicio de aquellas que requieren autorización para fines
promocionales.

Cuando un padre, madre o apoderado solicite atención para un menor de edad, el sistema deberá diferenciar al
responsable del contacto de la persona destinataria del servicio. La IA no deberá solicitar historias clínicas completas
para informar precios, explicar servicios o gestionar un adelanto.

Regla funcional:   el CRM comercial deberá almacenar únicamente la información administrativa necesaria, mientras
que los antecedentes clínicos permanecerán bajo los mecanismos de protección y acceso profesional correspondientes.

#### 10.3. Emergencias

El asistente deberá reconocer expresiones que puedan indicar situaciones de riesgo, tales como ideas suicidas,
autolesiones, peligro inmediato, violencia grave u otras circunstancias que requieran atención urgente.

---

## Página 22

Ante estas situaciones, la IA deberá suspender inmediatamente la conversación comercial y activar el procedimiento
de seguridad aprobado por SENSES.

La secuencia obligatoria será:

1.   Detener propuestas económicas, promociones y solicitudes de adelanto.

2.   Responder de manera breve, empática y respetuosa, sin minimizar el riesgo.

3.   Orientar hacia servicios de emergencia apropiados cuando exista peligro inmediato.

4.   Generar una alerta o derivación al responsable humano, según la disponibilidad real de SENSES.

5.   Registrar la incidencia de manera restringida, sin incorporar innecesariamente información sensible al CRM
comercial.

El asistente no deberá intentar resolver una crisis psicológica mediante mensajes automatizados, descartar riesgos a
partir de una conversación breve ni asegurar que existe atención profesional inmediata cuando no pueda garantizarse.
La comunicación de seguridad y la orientación hacia recursos urgentes   no estarán condicionadas al pago de una
sesión .

Regla funcional:   las situaciones de riesgo tendrán prioridad absoluta sobre cualquier objetivo comercial. El sistema
deberá contar con una ruta excepcional independiente del procedimiento de contratación.

#### 10.4. Solicitudes humanas e incidencias

El asistente deberá permitir la intervención humana cuando el usuario la solicite expresamente o cuando surjan
circunstancias que excedan las funciones autorizadas de la IA.

Se diferenciarán las siguientes situaciones:

a) Solicitud de orientación humana antes del pago.   El usuario desea hablar con una persona antes de contratar. La
IA deberá generar una solicitud para el psicólogo del call center, quien podrá brindar orientación informativa gratuita
de cinco a diez minutos y facilitar el cierre comercial.

b) Problemas económicos o administrativos.   Cuando existan errores de pago, adelantos no identificados, cobros
duplicados, solicitudes de devolución o desacuerdos sobre condiciones económicas, la IA deberá derivar el caso al
personal autorizado de Caja o Admisión.

c) Problemas técnicos.   Ante fallas de conexión, respuestas incorrectas, errores del sistema o imposibilidad de
completar una operación, deberá registrarse una incidencia para revisión del responsable tecnológico.

d) Reclamos y solicitudes de privacidad.   Las reclamaciones, solicitudes relacionadas con datos personales y
situaciones que requieran decisiones institucionales deberán canalizarse hacia el responsable correspondiente, sin exigir
contratación.

e) Situaciones de seguridad.   Las emergencias o riesgos personales deberán activar el protocolo específico descrito
anteriormente, sin depender de la disponibilidad comercial del call center.

El ingeniero deberá implementar mecanismos de notificación, asignación de responsables, registro de incidencias y
seguimiento de su resolución. Cuando una solicitud sea transferida, el sistema deberá comunicar al usuario que su caso
ha sido derivado, evitando prometer tiempos de respuesta o soluciones que todavía no hayan sido confirmados.

Resultado esperado:   contar con un asistente comercial que facilite prioritariamente el cierre autónomo, pero que
reconozca sus límites, proteja la información personal y permita una intervención humana oportuna cuando
corresponda.

Matriz de seguridad y derivación para el ingeniero

Situación identificada   Acción obligatoria de la IA   Responsable de atención

Usuario solicita un diagnóstico
Explicar límites y orientar hacia
atención profesional
Psicólogo de atención

Usuario comparte información clínica
sensible

Evitar su incorporación innecesaria
al CRM
Responsable autorizado

Usuario manifiesta riesgo de autolesión
o suicidio

Suspender venta y activar protocolo
de emergencia

Responsable humano de seguridad y
servicios de emergencia

Usuario expresa violencia o peligro
inmediato
Priorizar orientación de seguridad   Responsable correspondiente

---

## Página 23

Usuario solicita conversar con un
psicólogo antes de pagar
Registrar y transferir la solicitud   Psicólogo del call center

Usuario informa un pago que no
aparece verificado

Mantener operación pendiente y
solicitar revisión
Caja / Admisión

Usuario reclama o solicita una
devolución
Registrar incidencia y transferir   Personal administrativo autorizado

Usuario solicita información sobre sus
datos personales

Canalizar solicitud al responsable
correspondiente
Responsable de protección de datos

Se produce una falla tecnológica   Registrar error y activar soporte   Ingeniero de sistemas

Criterios de aceptación del capítulo 10

Para aprobar este componente, el ingeniero deberá demostrar mediante pruebas que:

1.   La IA no emite diagnósticos ni realiza recomendaciones terapéuticas individualizadas.

2.   Las situaciones de riesgo interrumpen el procedimiento comercial.

3.   Los mensajes de seguridad no solicitan pagos ni promocionan servicios.

4.   Las solicitudes humanas pueden registrarse y transferirse antes de una contratación.

5.   Los pagos observados y los reclamos llegan al personal administrativo autorizado.

6.   Los registros comerciales no exponen indiscriminadamente información clínica sensible.

7.   Las transferencias generan tareas o incidencias identificables.

8.   El sistema no promete atención humana inmediata fuera de la disponibilidad institucional.

9.   Los errores y situaciones excepcionales quedan registrados para supervisión y mejora.

Condición indispensable para la puesta en funcionamiento:   las reglas críticas de seguridad, privacidad y derivación
humana deberán superar las pruebas institucionales antes de habilitar el asistente para atender usuarios reales. Estas
funciones no podrán postergarse a una fase posterior.

### 11. IMPLEMENTACIÓN, PRUEBAS Y ENTREGABLES

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C. El presente capítulo establece las etapas de desarrollo, los procedimientos de prueba y los entregables
que deberá proporcionar el ingeniero de sistemas. Su finalidad es garantizar que el asistente comercial no solo responda
correctamente las consultas, sino que   logre gestionar contrataciones reales de primeras sesiones, verificar
adelantos y transferir las solicitudes al call center de SENSES .

#### 11.1. Etapas de desarrollo

La implementación del asistente comercial deberá realizarse progresivamente, mediante cuatro etapas funcionales.
Cada etapa contará con actividades verificables y deberá ser revisada por SENSES antes de continuar.

Etapa 1. Configuración institucional y desarrollo conversacional

Comprenderá la integración con WhatsApp, la incorporación del catálogo de servicios, las tarifas aprobadas y la
configuración de las reglas de comportamiento de la IA. El asistente deberá identificar las intenciones de los usuarios,
responder preguntas frecuentes, explicar las primeras atenciones disponibles y mantener conversaciones naturales.
Desde esta etapa deberán incorporarse los controles básicos de privacidad, límites clínicos y detección de situaciones
de riesgo.

Etapa 2. Estrategia de conversión y cierre autónomo

Se desarrollarán los árboles de conversación, la resolución de objeciones, la presentación de propuestas económicas y
la invitación a contratar. El objetivo será que la IA pueda conducir una conversación comercial completa, desde la
consulta inicial hasta la aceptación informada de una primera sesión. Asimismo, se incorporará la posibilidad de
solicitar excepcionalmente atención humana antes del pago.

Etapa 3. Pagos, registros y transferencia al call center

Comprenderá el registro de contactos y oportunidades, la generación de solicitudes de adelanto, la integración con los
mecanismos de verificación de pagos y la notificación automática al call center. El sistema deberá diferenciar los cierres
autónomos de los asistidos y mantener separados los estados de contratación, pago y programación.

Etapa 4. Pruebas integrales y piloto supervisado

Se evaluará el funcionamiento completo del sistema mediante conversaciones simuladas, operaciones económicas de
prueba y transferencias controladas al personal de SENSES. Posteriormente, Gerencia podrá autorizar un piloto
limitado con usuarios reales, supervisando las conversaciones, los cierres y las incidencias detectadas.

---

## Página 24

Regla de implementación:   las cuatro etapas representan una secuencia de desarrollo, no autorizaciones independientes
para operar públicamente. Las funcionalidades críticas de seguridad, privacidad, pagos y transferencia humana deberán
encontrarse verificadas antes del piloto.

#### 11.2. Pruebas de conversaciones

El ingeniero deberá elaborar y ejecutar una matriz de pruebas basada en las preguntas frecuentes, perfiles comerciales
y árboles de conversación establecidos en el protocolo institucional.

Las pruebas deberán comprender, como mínimo, los siguientes escenarios:

1.   Usuario que solicita directamente una primera sesión.

2.   Usuario que únicamente pregunta por precios.

3.   Usuario que desconoce qué servicio necesita.

4.   Usuario que solicita una prestación específica.

5.   Usuario que pregunta por profesionales, horarios o modalidades.

6.   Usuario que manifiesta desconfianza u objeciones económicas.

7.   Usuario que solicita información sobre convenios o promociones.

8.   Usuario que desea hablar con un psicólogo antes de contratar.

9.   Usuario que acepta la propuesta, pero no realiza el adelanto.

10.   Usuario que realiza un adelanto correctamente verificado.

11.   Usuario que comunica un pago no confirmado o duplicado.

12.   Usuario que presenta una situación de emergencia o información sensible.

Cada escenario deberá registrar la pregunta de prueba, el comportamiento esperado, el resultado obtenido y las
correcciones necesarias. Se evaluará no solamente la calidad de las respuestas, sino también la capacidad del sistema
para   proponer oportunamente la contratación, respetar las decisiones del usuario y ejecutar correctamente las
operaciones administrativas .

#### 11.3. Criterios de aceptación

La implementación será considerada funcionalmente aceptable cuando el ingeniero demuestre que el asistente:

•   Comprende y responde las principales consultas comerciales mediante información institucional autorizada.

•   Identifica cuándo corresponde ofrecer orientación inicial y cuándo informar directamente sobre un servicio
específico.

•   Facilita el cierre autónomo de una primera sesión sin recurrir obligatoriamente al call center.

•   Presenta correctamente tarifas, adelantos y condiciones aprobadas.

•   No inventa descuentos, profesionales, horarios ni resultados clínicos.

•   Reconoce únicamente pagos verificados por mecanismos autorizados.

•   Registra las contrataciones y genera las tareas correspondientes para el call center.

•   Permite derivar excepcionalmente a los usuarios que solicitan atención humana antes del pago.

•   Diferencia los cierres realizados por IA de los cierres asistidos.

•   Suspende la venta y activa las rutas correspondientes ante situaciones de riesgo.

•   Protege los datos personales y evita duplicaciones de operaciones.

Los errores que comprometan pagos, privacidad, seguridad, información económica o transferencia de contrataciones
deberán corregirse y superar nuevas pruebas antes de autorizar el funcionamiento con usuarios reales. Los indicadores
de eficacia comercial, como la proporción de consultas convertidas en primeras sesiones, deberán evaluarse durante el
piloto y compararse posteriormente con una línea de base institucional, sin establecer metas arbitrarias antes de contar
con resultados.

#### 11.4. Entregables del ingeniero

Al finalizar el desarrollo inicial, el ingeniero deberá presentar a SENSES los siguientes productos:

1. Asistente comercial integrado a WhatsApp.   Sistema funcional que permita recibir consultas, responder mediante
IA y facilitar la contratación de primeras atenciones.

2. Motor conversacional y árbol de decisiones.   Implementación documentada de las intenciones, respuestas,
objeciones, rutas de cierre y derivaciones humanas.

---

## Página 25

3. Base de conocimiento institucional.   Catálogo configurable de servicios, tarifas, condiciones comerciales e
información profesional autorizada.

4. Módulo de registro comercial.   Sistema de contactos, oportunidades, propuestas y estados administrativos, integrado
al CRM institucional o a una solución previamente aprobada.

5. Procedimiento de gestión y verificación de adelantos.   Integración autorizada o mecanismo supervisado que
permita distinguir pagos pendientes, observados y verificados.

6. Sistema de notificaciones al call center.   Generación de tareas para orientación humana excepcional y coordinación
posterior al adelanto.

7. Panel básico de seguimiento.   Visualización de contactos, oportunidades, cierres autónomos, cierres asistidos, pagos
verificados y solicitudes pendientes de programación.

8. Informe de pruebas y correcciones.   Registro de escenarios evaluados, resultados, incidencias detectadas y
evidencia de su resolución.

9. Documentación técnica y operativa.   Descripción de la arquitectura, integraciones, configuraciones, permisos,
procedimientos de mantenimiento y mecanismo de recuperación ante fallas.

10.   Capacitación   y   entrega   operativa.   Orientación   al   personal   designado   por   SENSES   para   supervisar
conversaciones, actualizar información autorizada, atender derivaciones y consultar los registros comerciales.

La entrega deberá incluir los accesos administrativos, configuraciones y documentación necesarios para que SENSES
pueda supervisar el sistema, dentro de las condiciones contractuales y tecnológicas acordadas.

Resultado esperado:   disponer de un asistente comercial funcional, probado y documentado, capaz de realizar el cierre
autónomo de primeras sesiones mediante adelantos verificables e integrarse eficazmente con el psicólogo del call center
para la atención de excepciones y la coordinación posterior de citas.

Matriz de verificación de entregables

Esta matriz permitirá que SENSES supervise el trabajo del ingeniero y valide cada componente antes de aprobar la
implementación.

Componente   Evidencia que deberá presentar el ingeniero   Validación

WhatsApp e IA   Demostración de una conversación funcional   SENSES

Árbol de decisiones   Pruebas de consultas, objeciones y cierres   SENSES

Tarifario   Consulta correcta de precios autorizados   Gerencia

Adelantos   Operación de prueba y verificación efectiva   Caja

CRM   Registros y estados sin duplicaciones   Administración

Derivación humana   Solicitud recibida por el call center   Psicólogo orientador

Coordinación
poscierre

Pago verificado que genera una tarea y culmina en cita
confirmada
Call center / Admisión

Seguridad y privacidad   Pruebas de situaciones excepcionales y controles de acceso
Responsable
institucional

Supervisión   Reportes de actividad y resultados comerciales   Gerencia

Entrega técnica   Documentación, accesos y capacitación   SENSES

Criterio final de aprobación

La puesta en funcionamiento deberá contar con la aprobación expresa de SENSES, sustentada en los resultados de las
pruebas y en la corrección de incidencias críticas. Es importante diferenciar dos condiciones:

Aceptación técnica:   el ingeniero demuestra que el sistema ejecuta correctamente las funciones contratadas.

Evaluación comercial:   SENSES comprueba durante el piloto cuántas consultas se convierten efectivamente en
primeras sesiones contratadas y cuántas requieren intervención humana.

Por tanto,   un bot que responde correctamente, pero no facilita el cierre comercial, no cumple íntegramente el
objetivo del proyecto . Del mismo modo, un bot que genera pagos, pero no transfiere correctamente las contrataciones
al call center, tampoco habrá completado el procedimiento esperado.

---

## Página 26

### 12. SUPERVISIÓN Y RESULTADOS ESPERADOS

Documento de Requerimientos Funcionales y Operativos del Asistente Comercial con IA para WhatsApp — SENSES
Psicólogos S.A.C. El presente capítulo establece los mecanismos de supervisión y evaluación que permitirán determinar
si el asistente comercial cumple los objetivos institucionales. La evaluación considerará tanto su funcionamiento
tecnológico como su capacidad para   convertir consultas de WhatsApp en primeras sesiones contratadas mediante
adelantos verificados , manteniendo la calidad comunicacional y la adecuada coordinación con el psicólogo del call
center.

#### 12.1. Indicadores prioritarios

El ingeniero deberá implementar un panel de seguimiento que permita a SENSES evaluar los resultados del asistente
comercial mediante información registrada y verificable. Los indicadores prioritarios serán los siguientes:

a) Contactos recibidos.   Número de usuarios que inician conversaciones comerciales por WhatsApp durante un periodo
determinado, diferenciando su procedencia cuando esta pueda identificarse.

b)   Oportunidades   comerciales   generadas.   Número   de   solicitudes   de   servicios   registradas   por   el   sistema,
diferenciándolas de las consultas exclusivamente informativas.

c) Tasa de conversión comercial.   Porcentaje de oportunidades elegibles que culminan en la contratación de una
primera sesión mediante adelanto verificado, dentro de un periodo de seguimiento previamente definido.

d) Tasa de cierre autónomo mediante IA.   Porcentaje de oportunidades elegibles cuya primera contratación con
adelanto verificado se concreta directamente mediante el asistente, sin intervención comercial humana anterior al pago.

e) Tasa de cierre asistido.   Porcentaje de oportunidades elegibles cuya contratación se concreta mediante intervención
previa del psicólogo del call center.

f) Solicitudes de intervención humana.   Cantidad de usuarios que solicitan conversar con una persona antes de
contratar y proporción de solicitudes efectivamente atendidas.

g) Adelantos verificados.   Número e importe de pagos correctamente confirmados, diferenciando operaciones
pendientes, observadas y rechazadas.

h) Efectividad de transferencia al call center.   Proporción de contrataciones verificadas que generan correctamente
una tarea de coordinación humana, sin duplicaciones.

i) Citas confirmadas.   Número y proporción de primeras contrataciones que culminan en una cita efectivamente
programada por el call center.

j) Calidad y seguridad.   Frecuencia de respuestas incorrectas, errores de tarifas, fallas en pagos, transferencias
incompletas e incidencias relacionadas con privacidad o situaciones de riesgo.

La evaluación deberá distinguir el resultado comercial de la IA del resultado operativo posterior del call center.

Regla funcional:   los indicadores deberán calcularse a partir de registros verificables del CRM, los pagos y la
programación. No será suficiente que la IA interprete una conversación como venta si no existe adelanto confirmado.

#### 12.2. Revisión del piloto

Antes de la implementación general, SENSES desarrollará un piloto supervisado con un alcance y una duración
previamente aprobados. El piloto permitirá comprobar el funcionamiento del sistema en condiciones reales, identificar
errores y evaluar su contribución al proceso comercial. La revisión considerará cuatro dimensiones:

1. Desempeño conversacional.   Se evaluará si la IA comprende las solicitudes, responde correctamente, utiliza un
lenguaje apropiado y propone la contratación en el momento pertinente.

2. Eficacia comercial.   Se analizarán las oportunidades generadas, los cierres autónomos, los cierres asistidos y los
motivos conocidos por los cuales determinadas conversaciones no culminan en contratación.

3. Funcionamiento administrativo.   Se verificará la correcta identificación de adelantos, el registro de operaciones y
la transferencia efectiva de las solicitudes al call center para la programación de las primeras sesiones.

4. Seguridad y calidad institucional.   Se revisarán las incidencias relacionadas con privacidad, límites clínicos,
información económica incorrecta y situaciones que requieren atención humana.

Durante el piloto, el ingeniero deberá mantener un registro de fallas, acciones correctivas y nuevas pruebas. Gerencia,
el call center, Caja y los responsables designados participarán en la evaluación según sus competencias. Las metas
definitivas de conversión deberán establecerse después de disponer de una línea de base suficiente, evitando fijar

---

## Página 27

porcentajes arbitrarios sin evidencia operativa. Cuando se identifiquen errores críticos que comprometan seguridad,
privacidad, pagos o contrataciones, deberá suspenderse la función afectada hasta su corrección y nueva validación.

#### 12.3. Aprobación institucional

La puesta en funcionamiento definitivo del asistente comercial requerirá aprobación expresa de la Gerencia de SENSES
Psicólogos, sustentada en la revisión técnica y operativa del sistema.

Para emitir esta aprobación deberán cumplirse las siguientes condiciones:

1.   Funcionamiento correcto de la integración con WhatsApp.

2.   Respuestas basadas en servicios, tarifas y condiciones institucionales autorizadas.

3.   Ejecución adecuada de las rutas conversacionales y de cierre autónomo.

4.   Registro confiable de oportunidades y adelantos verificados.

5.   Transferencia correcta de las contrataciones al psicólogo del call center.

6.   Diferenciación entre cierres autónomos, cierres asistidos y citas confirmadas.

7.   Funcionamiento de los mecanismos de privacidad, seguridad y atención de excepciones.

8.   Ausencia de errores críticos conocidos sin resolver.

9.   Entrega de la documentación técnica, resultados de pruebas y capacitación correspondiente.

La aprobación técnica no dependerá exclusivamente de alcanzar una cantidad determinada de ventas durante el piloto,
sino de demostrar que el sistema funciona de manera confiable y que dispone de mecanismos para medir y mejorar su
eficacia comercial. La evaluación posterior permitirá que SENSES determine si corresponde mantener el sistema,
realizar ajustes o ampliar progresivamente su alcance.

Disposición final

El asistente comercial con inteligencia artificial constituirá una herramienta estratégica para fortalecer la captación y
contratación de servicios de SENSES Psicólogos. Su objetivo principal será lograr que los usuarios interesados
contraten una primera sesión mediante un adelanto verificable, procurando que el cierre sea realizado autónomamente
por la IA. Cuando el usuario solicite atención personalizada antes del pago, el psicólogo del call center podrá brindar
una orientación informativa gratuita de cinco a diez minutos y facilitar la contratación. Después del adelanto verificado,
el call center asumirá la coordinación personalizada de la primera atención, ayudando al usuario a elegir al profesional
apropiado y confirmando la fecha y hora de su cita. De esta manera, SENSES integrará   automatización comercial,
contratación efectiva y atención humana , manteniendo una comunicación profesional, transparente y respetuosa de
las necesidades de sus usuarios.
