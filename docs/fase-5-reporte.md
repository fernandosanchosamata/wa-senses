# Fase 5 — Estado unificado y política conversacional

Fecha: 10 de diciembre de 2026. Base: `7c19df226a2accd92b82ab91d4b8128f314605c3`.

La Fase 4 fue aprobada explícitamente por el usuario el 9 de diciembre, tras la revisión
de otro agente. Su aprobación queda registrada en el [plan](../PLAN-IMPLEMENTACION-CONVERSACIONAL.md)
y en el [reporte de Fase 4](./fase-4-reporte.md).

## Estado de entrega

- **Implementado:** sí, en el worktree de esta conversación.
- **Probado:** ver resultados abajo; datos aislados en D1 local y salida capturada.
- **Validado por el usuario:** sí. El 10 de diciembre de 2026 el usuario aprobó cerrar la Fase 5 y autorizó integrar los cambios a `main` y publicarlos en GitHub.
- **Desplegado:** sí, autorizado por el usuario para probar el 10 de diciembre de 2026. Ver detalle abajo. No se enviaron mensajes de prueba a clientes, no se modificaron tarifas y no se avanzó a la Fase 6.

## Cambios

### Estado persistente versionado y migración compatible

[conversation-state.ts](../src/commerce/conversation-state.ts) añade `metadata.conversationState`,
versión 1, con revisión, episodio, identidad del paciente, contacto, interpretación con evidencia,
recomendación, registro administrativo, pregunta pendiente, referencia a propuesta y responsable.

Las tablas comerciales siguen siendo la autoridad sobre importes, pagos y citas: el estado
conversacional **no almacena una segunda verdad financiera**. La continuación consulta esas tablas.

La migración se realiza al cargar una conversación SENSES, sin cambiar el esquema SQL ni borrar
mensajes. Conserva una copia inicial de los tres estados heredados en `conversationStateMigration`.
Las claves anteriores siguen presentes como proyecciones compatibles para los lectores existentes.
Un registro de otra propuesta conserva su contacto, pero no se importa como identidad del paciente
actual. Una versión de estado desconocida se rechaza sin sobrescribirla.

### Preguntas tipadas y política del servidor

[conversation-policy.ts](../src/commerce/conversation-policy.ts) separa la decisión de acción del
texto y del canal. La pregunta pendiente tiene tipo, propósito, mensaje de origen, paciente y
propuesta; la confirmación de alcance de un paquete también se vincula a su servicio.

- El servidor registra el propósito desde los diagnósticos de las rutas deterministas de registro,
  primera atención, dudas y confirmación de alcance. La clasificación por texto permanece para
  mensajes heredados o generados libremente; no se afirma haber eliminado toda heurística.
- Un «sí» sobre datos, dudas o alcance de un paquete no acepta el pago de una propuesta.
- Un identificador incorrecto, evidencia de otro turno, una negativa o una propuesta de otro
  paciente no obtiene autorización comercial aunque el intérprete proponga una acción.
- Las preguntas informativas se atienden antes de retomar el registro; se conserva la consulta
  explícita de catálogo y la solicitud explícita de datos de pago cuando falta el intérprete.
- Los controles económicos, de presentación, vigencia y elegibilidad siguen ejecutándose en
  [CommerceRepo](../src/commerce/repo.ts), además de la política conversacional.

### Continuidad, cambio de paciente e invalidaciones

- «Quiero sacar una cita» y un saludo en una conversación con propuesta retoman el servicio y
  la primera atención conocidos. No crean un pago ni vuelven a cotizar una propuesta vigente.
- Si la propuesta venció y todavía no existe un pago, el ejecutor obtiene y presenta una
  actualización del mismo servicio, sin volver a pedir destinatario o antecedentes conocidos.
- Un pago existente se consulta antes de decidir si hace falta actualizar la propuesta. Un
  comprobante recibido, un pago verificado y una cita confirmada producen mensajes distintos.
- «Ahora es para mi otro hijo» abre un nuevo episodio e identidad aunque el parentesco sea igual.
  Limpia datos y permisos comerciales del paciente anterior; conserva el contacto confirmado.
- Las propuestas anteriores quedan fuera del alcance del nuevo paciente **sin alterar ni eliminar
  sus registros financieros**. Las consultas implícitas de pago y asociación de comprobantes se
  restringen a la propuesta del episodio actual.
- Una nueva propuesta invalida la pregunta anterior y los permisos de otros servicios, pero conserva
  los datos confirmados del mismo paciente. Una corrección de nombre no se trata como otro paciente.

### Revisión y orden de eventos

- Actualizaciones mediante compare-and-swap de metadata: una revisión obsoleta no sobrescribe otra.
- La interpretación debe pertenecer al último mensaje de usuario y a la revisión que leyó.
- La inicialización repetida del mismo turno y el registro repetido de su salida no vuelven a
  aplicar la transición. Una salida antigua no sustituye la pregunta de una salida más reciente.
- Las inserciones normales de mensajes y propuestas usan un orden temporal monotónico por
  conversación, incluso cuando el reloj no avanza. Los timestamps explícitos de fixtures se respetan.

Esto no equivale a deduplicar webhooks ni a garantizar entrega exactamente una vez: esas tareas,
la bandeja de salida y la recuperación integral siguen perteneciendo a la Fase 7.

### Separación de responsabilidades

El [orquestador](../src/agent.ts) coordina interpretación, persistencia y decisión; el módulo de
política decide; las herramientas existentes ejecutan operaciones; y
[conversation-response.ts](../src/commerce/conversation-response.ts) prepara la respuesta desde
datos autoritativos. La interpretación validada y el estado se guardan conjuntamente. El resto
de los flujos se integra progresivamente, sin reescribir todo el agente ni duplicar pagos o citas.

## Pruebas

Comandos sobre las dependencias locales del worktree:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vitest/vitest.mjs run test/commerce test/eval/senses-replay.test.ts test/eval/senses-continuity.test.ts test/db/messages.test.ts test/llm/runTurn.test.ts test/llm/knowledge-context.test.ts test/tools/searchKb.test.ts test/tools/handoffHuman.test.ts test/scripts/eval-bot-live.test.ts test/eval/eval-scenarios.test.ts
```

Resultados de la ejecución final: **20 archivos y 177 pruebas aprobadas, sin fallos ni fallos
esperados**. De ellas, 29 son nuevas pruebas de Fase 5 (24 de estado/política y 5 de continuidad
con la orquestación real). TypeScript termina sin errores y `git diff --check` no detecta
problemas de whitespace. Estos resultados corresponden al código final de esta entrega.

Nuevas pruebas en [conversation-state.test.ts](../test/commerce/conversation-state.test.ts) y
[senses-continuity.test.ts](../test/eval/senses-continuity.test.ts): migración, revisión obsoleta,
escrituras concurrentes, orden de eventos, sujetos, alcance de paquetes, vigencia de propuestas,
reinicio del agente, interrupción del registro y continuidad después de recibir un comprobante.

El replay usa la orquestación real, D1 local y captura de envíos; la interpretación y la generación
del LLM están simuladas. Verifica decisiones y continuidad, **no la calidad de un LLM real**.
Las evaluaciones con modelo real y trazas ampliadas siguen pendientes para la Fase 6.

### Fallos preexistentes comprobados por separado

También se ejecutó [agent.media.test.ts](../test/agent.media.test.ts): **13 pasan y 7 fallan**.
Para verificar su origen se extrajo el commit de partida a una carpeta temporal y se ejecutó
allí la misma suite, con las mismas versiones de dependencias: **las mismas 7 pruebas fallan**.
La causa compartida es `TypeError: this.d1.prepare is not a function`: su fixture usa `DB: {}`
y no prepara las consultas comerciales. No se modificaron ni se ocultaron esos tests.
No se ejecutó la suite completa del repositorio ni se declara que esté en verde.

## Ejemplos de salida determinista verificados

**Propuesta conocida, aún sin aceptación:**

> Claro 😊, retomemos la Consulta o sesión regular que conversamos para tu primera atención en
> SENSES. Para avanzar, falta confirmar que deseas continuar con la propuesta presentada.
> Después podrás realizar el adelanto y enviarnos el comprobante por aquí para que el equipo
> revise el pago y coordine contigo el día y la hora. ¿Deseas continuar con esta propuesta?

**Comprobante recibido, pendiente de revisión:**

> Claro 😊, retomemos la Consulta o sesión regular que conversamos para tu primera atención en
> SENSES. Ya recibimos tu comprobante y está pendiente de revisión. No necesitas volver a pagar.
> Una vez validado, el equipo coordinará contigo el día y la hora de la cita.

**Cambio a otro hijo:** vuelve a preguntar si ese paciente ya recibió atención en SENSES;
no recupera los antecedentes ni la propuesta del hermano.

No se añade la promesa «avisaremos inmediatamente» sin comprobar un resultado de entrega.
Esta fase no implementa una nueva notificación al equipo ni verifica el historial productivo
del número mencionado previamente; incorpora el escenario de continuidad a pruebas aisladas.

## Despliegue autorizado para pruebas — 10 de diciembre de 2026

El usuario autorizó: «despliegalo, quiero probar». Se desplegó directamente desde este worktree,
sin commit, push ni integración a `main`.

- Worker: `wa-sensespsicologos`, entorno de producción.
- Versión activa al 100 %: `3b009508-a37a-4156-80ca-de0edf0a7bcf`.
- Deployment ID: `93268cc3-eeb9-4729-8555-07cf80e94443`.
- Fecha: `2026-12-10T14:46:45.143142Z` (09:46 de Perú/Bogotá).
- Versión anterior registrada: `e367c367-99be-498f-9d6a-d808dac3e867`.
- Compilación: `wrangler deploy --dry-run --keep-vars`, correcta.
- Publicación: `pnpm run deploy --keep-vars --message "Fase 5: estado conversacional unificado; prueba autorizada desde worktree"`.
- El predeploy pasó y las variables configuradas coincidían con las de la versión remota anterior.
  Se conservaron variables y secretos remotos; no hubo migración SQL.
- `wrangler deployments status --json` confirmó la nueva versión al 100 %.
- [Health del Worker](https://wa-sensespsicologos.fernandosanchosamata.workers.dev/health): HTTP 200, `ok`.
- Consulta de solo lectura: `bot_paused=0`; no se modificó el estado de pausa.

La comprobación de health no sustituye las pruebas conversacionales del usuario. Posteriormente, el 10 de diciembre de 2026, el usuario aprobó cerrar la Fase 5 y autorizó integrar esta entrega a `main` y publicarla en GitHub.

## Revisión del usuario y despliegue

- [X] El usuario validó el cierre de la Fase 5 el 10 de diciembre de 2026 y autorizó su integración y publicación.
- [X] Despliegue autorizado por separado para pruebas el 10 de diciembre de 2026.
- [X] Despliegue realizado; versión activa al 100 % y health verificado. Fase 5 aprobada y completa por confirmación explícita del usuario.

No se requiere una migración SQL para esta fase. La reversión del código conserva los campos
heredados actualizados y los registros financieros. Una reversión y posterior reactivación de la
nueva versión debe reconciliar los cambios que hubiera escrito una versión antigua solo en esos
campos: no debe asumirse que el estado canónico siguió actualizándose durante ese intervalo.

Pendientes fuera del alcance: Fase 6, entrega y handoff completos de Fase 7, memoria larga de
Fase 8 y limpieza de Durable Objects previamente pausada. No se autoriza esa limpieza aquí.
