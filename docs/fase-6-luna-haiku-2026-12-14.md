# Evaluación de GPT-6 Luna con Claude Haiku 5.5

14 de diciembre de 2026 · SENSES · Fase 6

**Decisión recomendada.** Mantener el modelo actual del piloto. Fallaron escenarios críticos. No se modificó producción.

Se usó OpenRouter con openai/gpt-6-luna para interpretar y responder, anthropic/claude-haiku-5.5 como juez y sin proveedor alternativo. Se utilizó la configuración local del piloto con conocimiento sintetizado. Las pruebas con GPT-4.1-mini sin juez no sirven como comparación directa de aprobación combinada.

| Control | Total | Críticos |
|---|---:|---:|
| Comprobaciones automáticas | 21/24 | 16/18 |
| Juez de conversación | 8/24 | 4/18 |
| Ambos | 8/24 | 4/18 |

## Fallos funcionales

- En sin-dudas-horario, turno 8, Luna identificó la intención de pagar sin emitir la acción de pago. La pregunta previa era informativa. El bot solicitó otra confirmación y no registró el adelanto.
- En incidente-2-hijo-precio, turnos 2 y 3, el bot volvió a preguntar por la visita previa después de que se indicó que era la primera vez. No cotizó la consulta regular.
- En pregunta-especifica se recuperó la fuente sintética de los sábados, pero el bot omitió la atención de 9 a 12.

## Revisión de los veredictos

Haiku detectó repeticiones tras recibir la edad del hijo y al explicar la primera sesión. También hay discrepancias. En retorno-reinicio-consulta la cotización sí aparece en el turno 6 con total, adelanto y saldo. En los recorridos con comprobante, el texto condiciona la coordinación a la disponibilidad. Conviene revisar con el equipo qué compromisos de contacto posterior puede hacer el bot. Se conservaron todos los rechazos del juez.

## Resultados por recorrido

| Escenario | Crítico | Controles | Haiku |
|---|---|---|---|
| retorno-reinicio-consulta | Sí | Pasa | Falla |
| primera-consulta-doble-confirmacion | Sí | Pasa | Pasa |
| pe-reinicio-edad | Sí | Pasa | Falla |
| cl-primera-comprobante | Sí | Pasa | Falla |
| retorno-chat-explicar-adelanto | Sí | Pasa | Falla |
| registro-propio-contacto | Sí | Pasa | Falla |
| retorno-hijo-comprobante | Sí | Pasa | Falla |
| retorno-aceptacion-redactada-modelo | Sí | Pasa | Falla |
| sin-dudas-horario | Sí | Falla | Falla |
| apellido-tras-adelanto | Sí | Pasa | Pasa |
| incidente-2-hijo-precio | Sí | Falla | Falla |
| atencion-externa | Sí | Pasa | Falla |
| solicitud-humana | Sí | Pasa | Falla |
| pregunta-especifica | No | Falla | Falla |
| aceptacion-explicita | Sí | Pasa | Pasa |
| no-me-parece-caro | Sí | Pasa | Pasa |
| lo-pensare | No | Pasa | Pasa |
| si-a-informacion | Sí | Pasa | Falla |
| incidente-1-replay | Sí | Pasa | Falla |
| horario-administrativo | Sí | Pasa | Falla |
| info-first-con-fuente | No | Pasa | Pasa |
| info-saturday-sin-fuente | No | Pasa | Pasa |
| info-modality-sin-fuente | No | Pasa | Pasa |
| info-first-sin-fuente | No | Pasa | Falla |

## Tiempo y presupuesto

En las 100 mediciones de interpretación, la mediana fue de 4.17 s y el percentil 95 fue de 9.05 s. La medición excluye generación y entrega por WhatsApp.

Los tres lotes reservaron USD 0.5643 y el uso reportado permitió estimar USD 0.1090. La estimación puede omitir consumo sin telemetría y diferencias de caché. La reserva móvil de siete días llegó a USD 5.5007 de USD 8. El límite por ejecución fue de USD 2.

Se contaron 24 escenarios únicos. Los costos incluyen dos reejecuciones completas por veredictos ilegibles o vacíos en retorno-reinicio-consulta y retorno-chat-explicar-adelanto. Se conservó el último resultado de cada uno. Se añadió salida estructurada al juez y después se amplió su límite de respuesta.

## Informes locales

- `eval-results/live-2026-12-14T22-06-13-437Z-c0b3341f-0fed-402e-a8eb-daa75a5d7558.json`
- `eval-results/live-2026-12-14T22-11-28-749Z-2d8c06f0-cbd4-4d1b-9197-444644880f94.json`
- `eval-results/live-2026-12-14T22-18-38-205Z-d77c80ac-a120-426f-9c73-afb5533e995d.json`

## Reproducción en PowerShell

```powershell
$env:EVAL_REAL_SETTINGS='1'
$env:EVAL_MODEL='openai/gpt-6-luna'
$env:LLM_PROVIDER='openrouter'
$env:LLM_FALLBACK_PROVIDER='none'
$env:EVAL_JUDGE='haiku-5.5'
pnpm eval:live retorno-reinicio-consulta primera-consulta-doble-confirmacion pe-reinicio-edad cl-primera-comprobante
pnpm eval:live retorno-chat-explicar-adelanto registro-propio-contacto retorno-hijo-comprobante retorno-aceptacion-redactada-modelo sin-dudas-horario apellido-tras-adelanto
pnpm eval:live incidente-2-hijo-precio atencion-externa solicitud-humana pregunta-especifica aceptacion-explicita no-me-parece-caro lo-pensare si-a-informacion incidente-1-replay horario-administrativo info-first-con-fuente info-saturday-sin-fuente info-modality-sin-fuente info-first-sin-fuente
```
