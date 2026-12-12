# Handoff — Fase 5.2 de SENSES, segundo intento

## Punto de partida

Trabajar en la rama y worktree `5.2-implementado-nuevamente-2do-try`, creados desde `main` en `3db4f3f`. Los cambios de 5.2.A–C y sus pruebas están en este worktree, **sin commit ni integración a `main`** al preparar este traspaso. El worktree del primer intento se conserva como referencia; no aplicar su diff completo. El detalle y las marcas por subfase están en el [plan conversacional](./PLAN-IMPLEMENTACION-CONVERSACIONAL.md).

## Estado de entrega

| Subfase | Qué quedó hecho | Estado |
| --- | --- | --- |
| **5.2.A — Regresiones de la base** | Bienvenida fija con emojis en saludos agrupados, reconocimiento del hijo, respuesta contextual sobre visita previa, aceptación vinculada a turno/paciente/propuesta. El punto decimal de «S/ 90.00» ya no corta la pregunta. «Entiendo» y las preguntas de horarios no deben disparar un cierre de pago. | Desplegada para pruebas. El ajuste final de «hola / buenos tardes» se desplegó junto con 5.2.B. |
| **5.2.B — Atención externa y servicios específicos** | Distingue atención externa de continuidad en SENSES. Consulta el catálogo por servicio, público y modalidad; no sustituye un paquete por otro ni inventa precios. Seleccionar un paquete, entenderlo y aceptar una propuesta son pasos distintos. Cambiar de paciente invalida el catálogo previo. | Desplegada para pruebas. |
| **5.2.C — Continuadores y atención humana** | Un continuador sin historial en el bot puede contratar la **Consulta o sesión regular** a la tarifa vigente del catálogo (Senior, categoría interna) o solicitar una llamada opcional con un psicólogo especializado del Call Center. «Sí» ambiguo pide aclaración. La llamada no autoriza un pago, solo pide teléfono si falta y no duplica un ticket activo ya registrado. Si un asesor tomó el caso, el bot no compite en el flujo ordinario. | **Implementada y probada, no desplegada.** |
| **5.2.D — Verificación y entrega** | Reproducir el conjunto completo de escenarios, dejar resultados y preparar validación funcional. | Pendiente; no se inició. |

**Última producción verificada en esta sesión:** Cloudflare Worker `wa-sensespsicologos`, versión `7a9a0927-e9c4-4f9f-908c-72d87670f5a8` (**5.2.A + 5.2.B**). [Ruta de salud](https://wa-sensespsicologos.fernandosanchosamata.workers.dev/health) respondió HTTP 200 `ok` tras publicar. Versión inmediatamente anterior registrada: `2e8f07a6-c14d-4c77-8770-cd9637e44179` (5.2.A). Verificar la versión activa antes de cualquier cambio: el dato es histórico. No se ejecutaron migraciones ni se cambiaron tarifas. La salud del Worker no equivale a validación funcional.

## Código y pruebas para retomar

- **Orquestación y catálogo:** [agent.ts](./src/agent.ts), [welcome.ts](./src/commerce/welcome.ts), [advice.ts](./src/commerce/advice.ts), [catalog-request.ts](./src/commerce/catalog-request.ts), [catalogQuery.ts](./src/tools/catalogQuery.ts).
- **Consentimiento, propuesta y llamada:** [conversation-policy.ts](./src/commerce/conversation-policy.ts), [conversation-state.ts](./src/commerce/conversation-state.ts), [acceptance.ts](./src/commerce/acceptance.ts), [repo.ts](./src/commerce/repo.ts), [returning.ts](./src/commerce/returning.ts) y [registration.ts](./src/commerce/registration.ts).
- **Regresiones:** [5.2.A](./test/commerce/phase-5-2-a.test.ts), [5.2.B](./test/eval/phase-5-2-b.test.ts), [5.2.C](./test/eval/phase-5-2-c.test.ts), [continuidad](./test/eval/senses-continuity.test.ts) y [replay](./test/eval/senses-replay.test.ts).

Última verificación: TypeScript sin errores, **74 pruebas aprobadas** en siete archivos y **3 recorridos de 5.2.C** reejecutados después del ajuste final (conteos solapados). Se usó D1 aislado con salida capturada e interpretación simulada; no se enviaron mensajes por canales productivos. La instalación congelada independiente no se completó en el worktree; las pruebas se ejecutaron con dependencias locales disponibles (Vitest 4.1.7 y Miniflare 4.20260526.0). No presentar esto como verificación reproducible de todo el lockfile ni como evaluación con un modelo real.

## Siguiente paso: 5.2.D

1. Revisar `git status` en este worktree y verificar con dependencias del lockfile: `pnpm install --frozen-lockfile`, `pnpm typecheck` y la suite de regresión. Si el entorno impide completar una prueba, registrar el fallo y el alcance comprobado.
2. Verificar los recorridos: saludo agrupado en una conversación **nueva**; hijo y antecedentes contextuales; atención externa con paquete compatible o tarifa ausente/vencida; consulta informativa sin presión; continuador sin historial que elige sesión; «sí» ambiguo, rechazo de llamada, teléfono faltante, ticket repetido, cambio de paciente y toma del caso por el equipo. No usar conversaciones productivas para pruebas automatizadas.
3. Registrar ejemplos y resultados en el plan. La validación funcional del usuario, el despliegue de 5.2.C y la integración a `main` siguen pendientes y son pasos separados. Este handoff no despliega ni inicia 5.2.D.
