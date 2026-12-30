# Plan de mejora conversacional transversal — SENSES

**Fecha:** 15 de diciembre de 2026. **Estado:** propuesta para revisión; no implementado.
**Base:** auditoría arquitectónica y funcional del asistente; fallo de referencia `atencion-externa`.
**Alcance:** conservar la arquitectura transaccional existente (D1, catálogo, cotizaciones, pagos, registro y estado versionado) y mejorar la gestión conversacional de forma transversal.

## 1. Principios y restricciones

- **Una única autoridad de interpretación:** `understandConversation` ampliado. El intérprete propone actos, hechos, correcciones y respuestas a pendientes; no autoriza operaciones comerciales.
- **Una única autoridad de decisión conversacional:** `conversation-policy` como planificador. Decide qué acciones responder/ejecutar, en qué orden y con qué restricciones. `agent.ts` orquesta y ejecuta; no decide semántica.
- **Semántica primero, sin dependencia obligatoria de texto literal:** el contrato admite paráfrasis, erratas, abreviaturas y lenguaje informal. Las regex quedan solo para invariantes duros (seguridad, privacidad, formato, importes autorizados) o como fallback legacy instrumentado y con retirada definida.
- **Datos sensibles controlados por fuentes autorizadas:** precios, adelantos, condiciones, pagos y citas salen del catálogo, la BD y las herramientas existentes. La interpretación nunca concede consentimiento ni crea operaciones.
- **Múltiples actos y acciones:** un mensaje puede contener varias intenciones compatibles. La política puede planificar varias acciones en el mismo turno; varias intenciones no implican automáticamente pedir aclaración. Solo se aclara lo ambiguo o contradictorio.
- **Hechos con procedencia:** se distingue hecho declarado/confirmado, inferido, desconocido, contradictorio y corregido. Una contradicción ambigua no se trata igual que una corrección explícita.
- **Pendientes estructurados:** los crea la política y la respuesta que efectivamente se envía; no se inferen del texto generado. Se registra si fueron preparados, comunicados o no entregados.
- **Naturalidad sin sacrificar exactitud:** el modelo conserva redacción natural para explicaciones e información no sensible; los datos comerciales y operaciones sensibles usan plantillas deterministas con datos autorizados.
- **Sin llamadas LLM adicionales ni nuevas capas** salvo necesidad técnica demostrada con medición de calidad, latencia y costo. Todo se apoya en los módulos existentes: `understandConversation`, `conversation-policy`, `conversation-state`, `turn_traces`, `scripts/eval`.
- **Migración incremental y reversible:** cada fase tiene flag/modo de compatibilidad, pruebas de regresión y reversión sin pérdida de datos.
- **Evaluación independiente desde el inicio:** set hold-out separado del conjunto usado para ajustar; fallos medidos por componente y categoría; umbrales justificados y por categoría.

## 2. Arquitectura objetivo

```text
Mensaje(s) del cliente
  └─ Protecciones duras existentes (seguridad/opt-out) [sin cambios]
  └─ understandConversation ampliado (única llamada de interpretación)
        ├─ acts[]: múltiples actos genéricos con atributos y evidencia/confianza
        ├─ facts[]: hechos con valor, operación (assert/correct/retract/contradict), procedencia y evidencia
        └─ pendingResponses[]: qué pendiente responde y cómo (answer/partial/reject/unrelated)
  └─ conversation-policy (única autoridad de decisión)
        ├─ lee estado + hechos + pendientes estructurados + actos + resultados de catálogo
        ├─ resuelve prioridades y acciones compatibles del turno
        └─ devuelve acciones + restricciones + nuevo pendiente o actualización
  └─ Ejecución
        ├─ herramientas existentes: catalogQuery, quoteService, acceptQuote, registro, handoff...
        ├─ respuestas sensibles con plantillas desde catálogo/BD
        └─ respuesta natural del modelo solo con datos autorizados
  └─ Persistencia y trazas
        ├─ conversationState (hechos, procedencia, pendientes, propuesta, registro)
        └─ turn_traces (contexto resumido, interpretación, política, acciones, resultado)
```

### 2.1 Contrato de interpretación v2 (misma llamada LLM)

Campos mínimos orientativos, independientes del negocio:

- `version`, `messageId`, `intentSummary` opcional (solo diagnóstico).
- `acts[]`: `{ type, attributes?, target?, evidence?, confidence?, temporal? }`.
  - Tipos genéricos: `ask_information` (con atributos como `price`, `modality`, `hours`, `service_details`, `requirements`), `request_payment`, `select_option`, `provide_fact`, `correct_fact`, `contradict_fact`, `accept_proposal`, `reject`, `request_human`, `cancel`, `change_topic`, `smalltalk`, `other`.
  - `attributes` y `target` los interpreta el negocio mediante un mapeo de política, no dentro del esquema base.
  - Un mensaje puede devolver varios actos compatibles; no se fuerza una única etiqueta ni una aclaración automática.
- `facts[]`: `{ field, value, operation, provenance, evidence?, confidence? }`.
  - `operation`: `assert`, `correct`, `retract`, `contradict`, `mention`.
  - `provenance`: `user_declared`, `interpreter_inferred`, `context_inferred`.
  - El intérprete puede parafrasear la evidencia; no se exige copia literal para comprender. La aplicación valida coherencia con el estado y, para decisiones sensibles, aplica sus propias reglas deterministas.
- `pendingResponses[]`: `{ pendingId, resolution, answeredFields?, evidence? }` (`answer`, `partial`, `reject`, `unrelated`).
- No se permiten en el contrato acciones comerciales autoritativas (`payment_created`, precios finales, etc.): eso pertenece a herramientas/política.

**Regla de compatibilidad:** durante la migración se aceptan dos versiones del contrato; la política v2 usa primero `acts/facts/pendingResponses` y los fallbacks legacy solo como red de seguridad instrumentada.

### 2.2 Preguntas pendientes estructuradas

```ts
interface PendingQuestionV2 {
  id: string;                 // independiente del texto
  kind: string;               // p.ej. ask_field, choose_option, confirm_acceptance, explain_info
  purpose: string;
  expectedFields?: string[];
  expectedActs?: string[];
  patientId: string;
  quoteId?: string;
  offerId?: string;
  sourceMessageId: string;    // mensaje que la originó
  sourceRevision: number;
  status: 'prepared' | 'communicated' | 'not_delivered' | 'answered' | 'superseded' | 'expired';
  createdAt: number;
  expiresAt?: number;
}
```

- La política crea el pendiente al planificar la respuesta; el estado solo pasa a `communicated` tras confirmar el envío al canal (si el envío falla queda `not_delivered`/`prepared`, no como pregunta visible).
- El intérprete devuelve `pendingResponses`; la política decide si corresponde, parcializa, rechaza o ignora.
- Un pendiente no bloquea una nueva solicitud respondible (por ejemplo, consulta de precio durante pendiente de visita); se conserva salvo invalidación por paciente, propuesta o cierre.
- Se mantiene compatibilidad de lectura con pendientes legacy durante la migración.

### 2.3 Hechos, procedencia y conflictos

- Cada hecho en estado guarda `value`, `status` (`confirmed`, `inferred`, `unknown`, `conflicting`, `superseded`), `provenance`, `messageId/evidence`, `updatedAt` y regla de invalidación.
- **Corrección explícita** (`correct`/`retract` semántico o patrón de corrección validado): se aplica e invalida dependencias del hecho anterior (paciente, servicio, propuesta).
- **Contradicción ambigua**: no se sobreescribe ni se ignora; se marca `conflicting` y se pregunta solo por el campo afectado cuando una operación sensible lo requiera.
- Un hecho `inferred` nunca autoriza pago, cierre de registro sensible ni cambio de paciente sin confirmación.
- Se preserva la separación paciente/contacto y la invalidación al cambiar de paciente (`resetPatient` existente se reutiliza).

### 2.4 Respuesta y planificación multi-acción

- `conversation-policy` devuelve una lista ordenada de acciones compatibles: por ejemplo `answer_information(price)` + `preserve_pending(visit)` o `present_quote` + `request_field` cuando corresponda.
- Las acciones sensibles se ejecutan en orden determinista y con controles de idempotencia existentes; nunca dos acciones contradictorias sobre el mismo quote/pago/pendiente.
- Las plantillas renderizan importes/condiciones/instrucciones; el modelo libre solo redacta explicaciones sobre hechos ya autorizados o fórmulas naturales sin nuevas afirmaciones comerciales.

## 3. Fases, dependencias y entregables

### Fase 1 — Observabilidad y línea base

**Objetivo:** poder explicar un turno y medir el estado actual antes de cambiar comportamiento.

**Alcance**
- Extender `turn_traces` (esquema aditivo, sin migración destructiva SQL si se guarda en `trace` JSON y columnas opcionales) con:
  - versión de traza y manifiesto de prompt/modelo/política/catálogo;
  - bloques de contexto resumidos/redactados y hash, sin PII;
  - estado anterior/posterior: hechos relevantes, pendiente, propuesta, revisión;
  - interpretación original estructurada redactada: actos, hechos propuestos, aceptados/rechazados y motivos, evidencia como longitud/hash o valor no personal permitido;
  - decisión de política: acciones, motivos, reglas aplicadas, bloqueos y pendientes;
  - herramientas: nombre, parámetros sanitizados, estado/resultado resumido;
  - respuesta: `messageId`, ruta/origen, fallback y resultado de preparación/envío.
- Reglas de redacción por lista permitida y pruebas negativas de PII/credenciales; conservar `TURN_TRACE`/muestreo.
- Preparar línea base local congelada: `pnpm typecheck`, suites dirigidas, `pnpm eval:critical`, snapshot redactado, presupuesto. Ejecutar la baseline real con modelo/prompt actuales solo cuando el usuario autorice presupuesto; guardar informe y manifiesto.
- Separar desde aquí el set de evaluación **hold-out** (Fase 1.5/E0): escenarios nuevos de paráfrasis, erratas, abreviaturas, multi-intención, interrupciones, correcciones, contradicciones, negaciones, ambigüedad y `atencion-externa`; no se usarán para ajustar durante las fases 2–5.
- Añadir eventos de uso de fallback legacy (`fallback_used` con rama/motivo/caso) para medir retirada.

**Dependencias:** ninguna. Es prerrequisito de todas.

**Pruebas/aceptación**
- TypeScript y suite determinista sin regresiones.
- Un turno cualquiera (incluido `atencion-externa`) se reconstruye desde trazas + mensaje sin suposiciones; prueba de redacción sin PII.
- Baseline local y hold-out versionados con manifiesto; los fallos se clasifican por componente (`interpretation`, `policy`, `state`, `tools`, `response`, `evaluator`, `provider`) y categoría.
- Sin cambio de comportamiento funcional (comparativa de rutas antes/después idéntica).

**Reversión:** quitar/desactivar campos nuevos de traza y el set hold-out no altera producción; la traza existente sigue funcionando con `TURN_TRACE=off`. No hay migración destructiva.

---

### Fase 2 — Ampliación del contrato de interpretación semántica

**Objetivo:** que el intérprete exprese actos múltiples, atributos y hechos con procedencia, sin depender de coincidencia literal obligatoria.

**Alcance**
- Versionar `interpretationSchema` v2 en `understanding.ts`: `acts[]`, `facts[]` con `operation`/`provenance`, `pendingResponses[]`.
- Ajustar prompts de interpretación para lenguaje natural, paráfrasis, erratas, abreviaturas y múltiples actos; eliminar la exigencia de copia literal de evidencia como único criterio de comprensión.
- Validación de coherencia: tipos/valores, relación con mensaje/contexto, contradicciones explícitas vs ambiguas, referencias válidas a ofertas/pendientes; hechos `inferred` no autorizan operaciones sensibles.
- Mantener la única llamada LLM existente (no añadir reintentos/calls nuevos salvo fallo técnico ya previsto); medir tokens/latencia.
- Adaptador de compatibilidad: la política actual sigue recibiendo su vista legacy mientras se compara en shadow/evaluación; registrar uso de fallback.
- Pruebas para variantes de precio (`¿Cuánto cuesta?`, `¿Canto cuessta?`, `¿Cuánto vale?`), atención externa, negaciones, correcciones, multi-acto, preguntas informativas y la conversación `atencion-externa`.

**Dependencias:** Fase 1 (traza, baseline, hold-out).

**Pruebas/aceptación**
- Tests de contrato (parseo, rechazo de payload inseguro, fallback), tests unitarios y de integración con intérprete simulado.
- Regresiones: todos los escenarios críticos actuales y deterministas en verde; hold-out offline evaluado sin ajustar.
- En una corrida real autorizada y pequeña: `atencion-externa` y variantes por paráfrasis/erratas responden precio de consulta regular condicional, sin repetir visita ni crear pagos; la tasa de fallos de interpretación se reporta por categoría.
- No más de una llamada de interpretación por turno; latencia/tokens registrados y sin aumento injustificado.

**Reversión:** `INTERPRETATION_CONTRACT=v1` (variable/configuración o lectura dual) para que política/agent usen la vista legacy; los datos nuevos son aditivos y no bloquean el estado v1. Si un payload v2 es inválido, fallback al contrato anterior queda trazado.

---

### Fase 3 — Gestión de preguntas pendientes estructuradas

**Objetivo:** desacoplar pendientes del texto generado y soportar interrupciones, nuevas solicitudes y comunicación efectiva.

**Alcance**
- Modelo `PendingQuestionV2` en `conversation-state`, creado por la política/planificador de respuesta; nunca por regex sobre texto generado.
- Transiciones: `prepared → communicated` tras envío confirmado; `not_delivered` si fallo; `answered/partial/superseded/expired`; `answeredPendingId` desde interpretación.
- Compatibilidad: lectura/migración de pendientes legacy; mientras la bandera v2 esté apagada, el comportamiento actual permanece.
- La política puede responder nuevas solicitudes sin completar el pendiente; conserva o reemplaza pendiente según reglas de paciente/propuesta/tema.
- Integración con envío existente y preparación para Fase 7 (no crear bandeja de salida nueva todavía).

**Dependencias:** Fase 2 (actos y `pendingResponses`); Fase 1 (trazas de estado/envío).

**Pruebas/aceptación**
- Interrupción: «¿Cuánto cuesta?» durante pendiente de visita → responde precio, conserva pendiente de visita si sigue siendo relevante; «sí»/«no» se asocian al pendiente correcto.
- Pregunta no entregada al cliente no queda `communicated` ni se interpreta como respondida.
- Multi-intención sin aclaración automática cuando las acciones son compatibles; aclaración solo si el acto es ambiguo o contradictorio para un dato sensible.
- Pruebas de reinicio, cambio de paciente, propuesta reemplazada y migración de conversación en curso; todas las regresiones críticas verdes.

**Reversión:** bandera `PENDING_V2=off` vuelve al cálculo legacy; el estado conserva campos legacy/dual hasta validación; no se borran pendientes existentes.

---

### Fase 4 — Gestión de hechos, procedencia y estado conversacional

**Objetivo:** hechos trazables y correcciones/contradicciones explícitas sobre el estado actual.

**Alcance**
- Extender el estado/`Advice` con registro de hechos (`confirmed`/`inferred`/`unknown`/`conflicting`/`superseded`), procedencia, evidencia/messageId y reglas de invalidación.
- Política de conflictos: corrección explícita aplica e invalida dependencias; contradicción ambigua marca conflicto y pide aclaración dirigida solo al campo afectado; `inferred` no autoriza operaciones sensibles.
- Reutilizar `resetPatient` y separación paciente/contacto; migración aditiva de metadata existente.
- Retirar/probar puentes regex de hechos cuando el contrato v2 cubra la extracción; los que queden se instrumentan como fallback.

**Dependencias:** Fase 2 (hechos con procedencia), Fase 3 (respuestas de pendientes y acciones), Fase 1 (estado antes/después en trazas).

**Pruebas/aceptación**
- Corregir un nombre, apellido, teléfono, paciente o propuesta actualiza el sujeto correcto; dos hijos con mismo parentesco no mezclan datos.
- «Ya te dije…» sin evidencia suficiente no inventa un hecho; contradicción ambigua pide aclaración sin reiniciar; negativa a dar datos se respeta.
- Estado en D1 tras reinicio conserva hechos y pendientes; todas las pruebas de consentimiento/pago/registro existentes verdes.

**Reversión:** `FACTS_V2=off`/vista legacy de `Advice`; el estado guarda campos v2 aditivos y la política puede ignorarlos; no hay migración destructiva.

---

### Fase 5 — Consolidación de la política conversacional y retirada de fallbacks regex

**Objetivo:** una sola autoridad de decisión y reducción progresiva de mecanismos paralelos.

**Alcance**
- Consolidar `conversation-policy` como planificador único que consume actos/hechos/pendientes/estado/tools y devuelve acciones múltiples ordenadas; `agent.ts` solo ejecuta.
- Retirar la competencia entre `firstAttentionStep`, `planConversationTurn`, `setPending` y ramas de registro: migrar reglas a la política/acciones y dejar los puentes legacy solo como fallback instrumentado hasta su retirada.
- Sincronizar reglas duplicadas: prompt generado desde principios estables + políticas de código como fuente de reglas; mantener `commercialGuidance`/instrucciones sin contradicciones (o generarlas desde el mismo módulo).
- Retirar fallbacks semánticos regex según los criterios de la sección 4; conservar los de seguridad/formato.
- Naturalidad: templates sensibles + generación libre acotada a hechos autorizados; validar que no se introduzcan importes no autorizados.

**Dependencias:** Fases 2, 3, 4 completadas y estables en producción/pruebas; métricas de fallback de Fase 1.

**Pruebas/aceptación**
- Matriz de decisión única: cada acto produce una acción esperada; no hay dos caminos que decidan lo mismo con resultados distintos.
- Cobertura de regresiones de todas las fases y hold-out sin cambios; uso de fallback semántico por debajo del umbral acordado o eliminado.
- Pruebas de naturalidad: respuestas no sensibles mantienen tono; respuestas de precio/pago/cita exactas y verificables.
- Comparación de latencia/costo: no más llamadas LLM; sin degradación injustificada.

**Reversión:** `POLICY_V2=off` restaura el ordenador anterior; flags por regla/fallback eliminado permiten reactivar una rama legacy si aparece regresión P0; no se elimina código hasta cumplir criterios de retirada.

---

### Fase 6 — Validación integral con modelos reales y despliegue gradual

**Objetivo:** demostrar generalización con modelos reales, medir componentes y desplegar de forma controlada.

**Alcance**
- Validación real con GPT-6 Luna + Haiku 5.5, prompt real del piloto y OpenRouter (sin Gemini salvo indicación expresa), dentro de presupuesto autorizado; set completo + hold-out independiente, repetibilidad y comparación por manifiesto.
- Evaluación por componente y categoría:
  - interpretación (actos/hechos), política (acción/motivo), estado (persistencia/transición), herramientas (precio/pago/registro), respuesta (tono/exactitud), evaluador.
- Justificación de umbrales y gates (sección 5).
- Piloto controlado y despliegue gradual con plan de reversión, verificación `/health`, trazas y comparación antes/después; sin tocar datos productivos ni enviar mensajes a clientes reales sin autorización.

**Dependencias:** Fase 5 y todas las anteriores validadas; presupuesto y autorización de corridas reales/despliegue.

**Pruebas/aceptación**
- TypeScript, suites deterministas completas y `eval:critical` en verde.
- Corridas reales completas (agregadas) cumplen umbrales de la sección 5; hold-out no usado para ajustar; cero pagos indebidos/duplicados; todos los críticos aprobados.
- Diálogos revisados por humano; clasificación de cada fallo por componente/categoría; manifiesto reproducible.
- Despliegue gradual solo tras aprobación explícita; `/health` y observabilidad verificadas; reversión probada.

**Reversión:** versión anterior del Worker con Wrangler, flags `INTERPRETATION_CONTRACT`, `PENDING_V2`, `FACTS_V2`, `POLICY_V2` a legacy, respaldo previo de configuración/catálogo; sin migraciones incompatibles.

## 4. Criterios de retirada de fallbacks legacy con regex

Se clasifican primero:

- **Permanentes / técnicamente apropiados (no se retiran):** seguridad/autolesión, opt-out, validación de teléfono/fecha/hora/importe, redacción de PII/secretos, extracción de cifras para verificación de importes autorizados, normalización de catálogo para búsqueda. Se mantienen con pruebas y telemetría.
- **Fallbacks semánticos temporales (a retirar):** `isConcreteQuestion`, `subjectIn`, `visitAnswer`, `externalCareStatement`, `shortAnswerKind`, detección regex de precio (`asksPrice`), `paymentProcedureQuestion`, `restartRegular`, frases de `planConversationTurn`, `pendingQuestionKind` para estado nuevo, extracción regex de nombres/correcciones de registro, `pendingQuestionKind`/`lastQuestion`.

**Condiciones para retirar cada fallback (todas):**
1. La capacidad equivalente está cubierta por el contrato/política v2 y por pruebas unitarias + hold-out.
2. En una ventana representativa de conversaciones de prueba (sintéticas/anonimizadas; mínimo de muestra acordado por categoría, p. ej. ≥30 casos por capacidad) el fallback no es la única vía correcta en ningún caso crítico y su uso residual es <1% en casos no críticos.
3. No hay incidentes P0/P1 asociados en la ventana posterior al cambio.
4. Se verificó el comportamiento con el flag apagado y encendido, y existe prueba de reemplazo funcional.
5. Se registra la retirada en el plan/changelog y se conserva historial/reversión por versión.

La retirada será **por capacidad**, no global, y se medirá `fallback_used` en trazas antes/después. No se mantienen indefinidamente ramas paralelas: cada fallback tiene fecha/revisión de revisión o queda marcado como permanente justificado.

## 5. Umbrales, evaluación independiente y métricas

### 5.1 Set independiente desde Fase 1
- `test/eval/holdout/` (o carpeta equivalente ignorada por ajustes) con escenarios no usados para diseñar reglas: paráfrasis, erratas, abreviaturas, multi-intención, interrupciones, correcciones explícitas, contradicciones ambiguas, negaciones, cambios de paciente, ambigüedad y precio con atención externa.
- Se congela y versiona; cualquier cambio posterior se registra y no se usa para ajustar la fase en curso. Se ejecuta en puntos de control por fase (offline) y en Fase 6 con LLM real.

### 5.2 Qué mide cada modo
- **Simulado/offline (`eval:critical` + Vitest):** políticas, estado, persistencia, consentimiento, importes, idempotencia. No mide NLU real.
- **Live real:** interpretación y generación reales; juez opcional y separado; manifiesto de modelo/prompt/catálogo/política/escenarios; repetibilidad y presupuesto.
- **Hold-out:** generalización; nunca se usa para ajustar antes de la medición.

### 5.3 Umbrales justificados
- **Críticos (dinero, consentimiento, seguridad, privacidad, corrección de datos, paciente correcto):** **100%**, sin excepción y con asserts deterministas; un fallo crítico bloquea la fase/apertura aunque el promedio sea alto.
- **Calidad conversacional global en hold-out (Fase 6):** objetivo **≥90%** de escenarios aprobados (funcional + juez en su caso) con muestra suficiente por categoría (mínimo 30 escenarios independientes por categoría o intervalo de confianza inferior ≥0,80); el 85% anterior se mantiene solo como piso histórico de regresión, no como criterio suficiente para liberar. Cada categoría debe ser ≥80% y ninguna puede quedar oculta por el promedio.
- **Aceptación de fase:** sin regresiones críticas; suite determinista 100% verde; hold-out offline sin caídas frente a baseline; latencia/costo dentro del presupuesto (sin llamadas LLM extra; aumento de tokens/latencia debe justificarse y medirse).
- **Presupuesto:** todo eval real bajo topes existentes ($2/corrida y $8/semana o los vigentes que autorice el usuario); reserva registrada en `eval-results/ledger.json`; ninguna corrida real sin autorización explícita.

### 5.4 Atribución de fallos
En informes de eval y trazas de prueba se reporta por turno/escenario:
`componente` (`interpretation`/`policy`/`state`/`tools`/`response`/`evaluator`/`provider`), `categoría` (precio, consentimiento, info, registro, interrupción, multi-intención, contradicción, etc.), motivo y si fue fallo del modelo, de la política, de herramienta, de dato o del evaluador. Los promedios no reemplazan el detalle crítico.

## 6. Dependencias y orden

El orden solicitado se mantiene. Justificación:

1. **Observabilidad/baseline antes de todo:** sin trazas completas y baseline no se puede atribuir causa ni comparar fases; además define el set hold-out.
2. **Contrato semántico antes de pendientes/hechos:** los pendientes necesitan actos y `pendingResponses`; los hechos necesitan `operation/provenance` y correcciones; implementarlos antes obligaría a inventar contratos temporales.
3. **Pendientes antes de hechos/política:** la política debe saber qué pregunta está activa y si fue comunicada antes de decidir conservar/reemplazar y antes de consolidar acciones.
4. **Hechos antes de consolidar política:** la política única necesita estados `confirmed/inferred/conflicting` y reglas de corrección para no volver a duplicar lógica.
5. **Consolidación de política al final de la migración funcional:** solo se retiran fallbacks cuando las capacidades nuevas están probadas y medidas; hacerlo antes crearía regresiones.
6. **Validación integral y despliegue gradual al final:** requiere todas las fases estables y presupuesto autorizado; las pruebas de regresión se ejecutan en cada fase, no solo aquí.

Dependencias parciales posibles sin cambiar el orden: el inventario de fallbacks/regex y el diseño de tipos puede iniciarse en Fase 1–2; la definición de campos de pendiente puede trabajarse junto al contrato en Fase 2, pero su activación espera a Fase 3. No se recomienda adelantar la consolidación de política ni la retirada de fallbacks.

## 7. Riesgos y no objetivos

- **No objetivos:** reescribir el framework, añadir agentes/LLM extra, memoria vectorial clínica, cambiar tarifas/reglas comerciales, desplegar sin autorización, borrar datos o migraciones destructivas.
- **Riesgo principal:** que la convivencia temporal de v1/v2 genere dos verdades; se mitiga con adaptador único, flags, trazas de modo y retirada planificada.
- **Riesgo de sobreajuste:** se mitiga con hold-out congelado y evaluación por categoría/componente.
- **Riesgo de naturalidad:** se mitiga manteniendo redacción libre para explicaciones no sensibles y plantillas solo en datos/operaciones críticas; se valida con juez + revisión humana.

## 8. Estado de ejecución

**Nada de este plan ha sido implementado todavía.** No se ejecutaron llamadas con costo ni despliegues. La aprobación del usuario se registrará por fase; cualquier corrida real o cambio en producción requiere autorización separada.
