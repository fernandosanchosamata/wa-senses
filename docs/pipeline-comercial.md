# Pipeline de clientes

Ubicación: **Bandeja → Pipeline de clientes**, debajo de Conversaciones.

El tablero muestra una tarjeta por propuesta. Antes de existir una propuesta,
se muestra una tarjeta de interés con la frase del cliente que lo originó.
Los estados se calculan desde registros de negocio, sin pedir al LLM que
adivine si un cliente pagó o tiene cita.

| Etapa | Evidencia | Siguiente acción |
| --- | --- | --- |
| Interesado | Expresión de necesidad para sí mismo o un tercero | Presentar una propuesta |
| Propuesta presentada | Cotización y mensaje con servicio y costo | Aceptar y enviar instrucciones de pago |
| Pagado | Imagen guardada como comprobante | Revisar datos del screenshot |
| Verificación pago | Captura sin observaciones, revisión humana iniciada o abono verificado | Caja valida el dinero y el equipo registra la agenda |
| Cita confirmada | Pago verificado y profesional, fecha, hora y zona registrados | El equipo revisa y envía el mensaje de confirmación |

La aceptación no agrega una sexta etapa. La tarjeta permanece en Propuesta
presentada con la indicación de servicio y costo confirmados hasta recibir la captura.
Un abono verificado sin agenda permanece en Verificación pago.

## Operación

- El comprobante puede abrirse desde la tarjeta. Sus observaciones son visibles.
- Iniciar revisión registra el nombre del responsable y la fecha.
- La validación financiera y la agenda se registran en Caja y coordinación.
- El envío de confirmación es una acción humana, con mensaje editable. Usa el
  canal de la conversación, guarda el mensaje y pausa el bot como el compositor
  habitual del panel. Registrar la agenda no envía mensajes automáticamente.
- Las capturas sin solicitud asociada aparecen por separado y requieren revisión.
- Las propuestas vencidas siguen visibles, pero deben actualizarse antes del pago.
- Buscar filtra por nombre o teléfono. El tablero pagina por 100 conversaciones.
- La migración recupera expresiones de interés del historial. Las propuestas,
  pagos y citas existentes se muestran directamente desde sus tablas originales.

## Aceptación y pago

Se reconoce «sí estoy de acuerdo» además de expresiones explícitas equivalentes.
La aceptación directa usa la última cotización, verifica vigencia, versión,
servicio, categoría, total, adelanto, saldo efectivamente presentados.
Después devuelve `commercial_payment_instructions` desde D1. Nunca inventa datos.
Frases negativas, condicionales o que solo expresan interés no autorizan el pago.
Los diagnósticos comerciales incluyen el resultado o motivo de rechazo.

Si se recibe una imagen mientras existe un pago pendiente, se guarda antes de
invocar el modelo. El modelo puede completar luego los campos del mismo
comprobante. Si falla, la imagen queda disponible para la revisión humana.

## Verificación manual pendiente

No se ejecutaron tests automatizados por indicación del usuario.

1. Expresar una necesidad, elegir servicio y recibir costo.
2. Responder «sí estoy de acuerdo»: recibir instrucciones oficiales y ver la
   aceptación en la tarjeta. Repetir no debe duplicar la solicitud de pago.
3. Adjuntar screenshot: verificar que se guardó la imagen y no se valida el dinero.
4. Revisar sus observaciones e iniciar verificación con un responsable.
5. Verificar el abono en Caja. Sin agenda no debe aparecer Cita confirmada.
6. Registrar profesional, fecha y hora de la agenda externa.
7. Abrir la tarjeta confirmada, revisar el texto y enviarlo manualmente.
