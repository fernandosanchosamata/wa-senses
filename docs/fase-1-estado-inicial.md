# Fase 1 — Estado inicial registrado

Fecha: 8 de diciembre de 2026.

## Código

| Dato | Valor |
|---|---|
| Repositorio | `wa-senses` |
| Rama | `main` |
| Commit local | `8393ca0` (`feat(senses): consolidar flujo comercial y comprension de conversacion`) |
| Remoto | `origin/main` en el mismo commit |
| Árbol de trabajo | limpio antes de empezar la Fase 1 |
| Typecheck | `pnpm typecheck` → sin errores |

No se descartó ningún cambio previo. La Fase 1 trabaja solo con código y pruebas locales; no toca producción, D1 remoto, Vectorize ni el Worker desplegado.

## Pruebas de referencia

Comando ejecutado (el mismo del diagnóstico):

```powershell
pnpm exec vitest run test/commerce test/llm/runTurn.test.ts test/llm/knowledge-context.test.ts test/tools/searchKb.test.ts test/tools/handoffHuman.test.ts test/scripts/eval-bot-live.test.ts test/eval/eval-scenarios.test.ts
```

Resultado al iniciar la Fase 1:

| Métrica | Valor |
|---|---:|
| Archivos | 11 |
| Archivos que pasan | 9 |
| Archivos que fallan | 2 |
| Pruebas | 88 |
| Pasan | 71 |
| Fallan | 17 |

Este resultado coincide con el registrado en el diagnóstico. La suite no se considera una barrera verde al inicio de la Fase 1.

## Clasificación de los 17 fallos

### 1. Fixtures que ya no llegan a la rama que querían probar (9)

La prueba no prepara el estado comercial previo (`commercialAdvice.visit` / `juniorRequested`), por lo que `quoteAdvice()` bloquea antes de la validación que la prueba quería ejercitar.

- `preserves audience data, rejects invalid ages, and blocks unknown eligibility`
- `resolves a category or number against the last actual listing only`
- `delivers payment instructions saved in the admin panel through the registered tool`
- `archives the screenshot atomically, preserves visible fields and never verifies payment`
- `does not quote missing advances or conflicting/expired tariffs`
- `requires presentation and subsequent explicit acceptance, never a model boolean`
- `creates one pending payment, isolates it, and coordinates only after verification`
- `rejects a changed offer before acceptance`
- `does not let one transaction confirm two orders and rolls back task creation`

Además, `acceptedRequest()` no adjunta la llamada `quoteService` al mensaje donde presenta la propuesta; el contrato actual de `accept()` exige esa evidencia estructurada.

### 2. Expectativas obsoletas (5)

La prueba exige un texto o comportamiento anterior a una decisión vigente:

- Mostrar `Junior` / `Máster` en el catálogo (hoy son categorías internas).
- Apagar el modo comercial de SENSES al guardar ajustes vacíos (hoy es permanente).
- Marcar un comprobante de S/ 1 o sin fecha (la interpretación financiera quedó en manos del equipo humano).
- Exigir la frase literal «guardé tu comprobante».
- Exigir categorías internas en el listado de opciones.

### 3. Defectos reales pendientes (3 pruebas, 2 causas)

- `quoteService` entrega importes sin advertir que el pago no confirma la cita.
- `acceptQuote` entrega instrucciones de pago sin indicar que el pago queda pendiente de verificación ni que no confirma la cita.

Estos defectos no se corrigen en la Fase 1. Quedan marcados como regresiones conocidas para las fases siguientes.

## Fuera del alcance de la Fase 1

- Limpieza de los 4 Durable Objects con estado.
- Reanudación del bot (`bot_paused = "1"`).
- Cualquier despliegue o cambio en producción.
- Modificación de tarifas o del catálogo remoto.

## Decisiones del usuario para esta fase

- Reglas e importes confirmados: Consulta regular presencial S/ 90, adelanto S/ 50, saldo S/ 40; alternativa de menor precio S/ 80, adelanto S/ 8, saldo S/ 72.
- «No me parece caro», «lo pensaré» y el silencio no activan una alternativa económica; «¿hay algo más económico?» sí la permite.
- El replay se reconstruye desde la tabla del diagnóstico, porque la conversación original ya fue eliminada. Las correcciones deben cubrir variaciones del chat, no solo la frase exacta del ejemplo.
