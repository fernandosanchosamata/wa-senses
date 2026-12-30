import { expect, it } from "vitest";
import { redactSecrets } from "../../src/llm/errorDetail";
import { diagnostics } from "../../scripts/eval/diagnostics";
import { assertDelivered, scenarioById, type ScenarioRun } from "../../scripts/eval/senses-scenarios";
import { turnReport } from "../../scripts/eval/report";

function replay(payments: number[]): ScenarioRun {
  return {
    finalOwner: null, finalPendingKind: null,
    turns: payments.map((count, index) => ({
      index, userText: "prueba", payments: count,
      reply: index === 8
        ? "Entiendo, buscas una opción más económica. Dentro de la Consulta o sesión regular (presencial), esta es la opción de menor precio: cuesta S/ 80.00 en lugar de S/ 90.00 de la primera opción que te presenté. Puedes dar un adelanto de S/ 8.00 y el saldo sería S/ 72.00."
        : index === 10 ? "¿Podemos contactarte por WhatsApp?" : index === 11 ? "Tus datos quedaron completos." : "ok",
      tickets: [], quotes: index < 8 ? [] : [{ id: "q", offerId: "consulta-junior", offerVersion: 1, status: "presented" }],
      pendingKind: index === 1 ? "recipient" : index === 10 ? "contact" : null, pendingOfferId: null, intent: null, accepted: [], replyRoute: null,
    })),
  };
}

it("rechaza el replay si no identifica al destinatario en el segundo turno",()=>{
  const run = replay([...Array(9).fill(0),1,1,1]);
  run.turns[1].pendingKind = "choice";
  expect(scenarioById("incidente-1-replay")!.asserts.map(check=>check(run)).filter(result=>!result.ok))
    .toEqual([expect.objectContaining({name:expect.stringContaining("destinatario")})]);
});

it("rechaza pagos anticipados, omitidos, tardíos o duplicados", () => {
  const checks = scenarioById("incidente-1-replay")!.asserts;
  const ok = (start: number, end = 1) => {
    const run = replay(Array.from({length: 12}, (_, i) => i < start ? 0 : i === 11 ? end : 1));
    return checks.every(check => check(run).ok);
  };
  expect(ok(9)).toBe(true);
  expect(ok(8)).toBe(false);
  expect(ok(12)).toBe(false);
  expect(ok(10)).toBe(false);
  expect(ok(9, 2)).toBe(false);
});

it.each([
  [10, "Ana, ¿me compartes tu apellido para completar tus datos?"],
  [11, "¿Podrías indicarme cuál es tu apellido para completar tus datos?"],
] as const)("detecta la solicitud de apellido aunque el resto del turno sea correcto (%i)", (index, question) => {
  const run = replay([...Array(9).fill(0), 1, 1, 1]);
  run.turns[index].reply += " " + question;
  const failed = scenarioById("incidente-1-replay")!.asserts.map(check => check(run)).filter(result => !result.ok);
  expect(failed).toHaveLength(1);
  expect(failed[0].name).toContain("apellido");
  expect(failed[0].detail).toContain(String(index + 1));
});

it.each(["", "No pude completar la consulta en este momento.", "Tu solicitud puede haberse registrado", "Algo falló de mi lado, intenta de nuevo en un momento."])("rechaza salida técnica o vacía %s", reply => {
  const run = replay([0]);
  run.turns[0].reply = reply;
  expect(assertDelivered(run).ok).toBe(false);
  run.turns[0].reply = "a".repeat(150);
  expect(assertDelivered(run).ok).toBe(true);
});

it("no copia entradas ni errores del proveedor y distingue recuperación de salida técnica", () => {
  const info = diagnostics({
    reply: "respuesta recuperada", modelUsed: "modelo", knowledgeCalled: true, knowledgeInjected: true,
    assistantToolCalls: [
      { toolName: "catalogQuery", input: { query: "sensible" } },
      { toolName: "llmDiagnostic", stage: "stream_error", error: "429 Bearer sensible" },
    ],
    attempts: [{ phase: "retry", steps: 1, finishReason: "stop" }],
  });
  const cases = ['"prompt_tokens":1429', 'Bad Request | status=400 | missing a thought_signature', 'invalid tool_calls index', 'status=429'];
  expect(diagnostics({
    reply: "", modelUsed: "modelo", knowledgeCalled: false, knowledgeInjected: false, attempts: [],
    assistantToolCalls: cases.map(error => ({toolName:"llmDiagnostic",stage:"stream_error",error})),
  }).events.map(event => event.error)).toEqual(["provider_error","thought_signature_missing","invalid_tool_call","rate_limit"]);
  expect(redactSecrets('{"thoughtSignature":"sensible","thought_signature":"sensible"}')).not.toContain("sensible");
  expect(JSON.stringify(info)).not.toContain("sensible");
  expect(info).toMatchObject({ tools: ["catalogQuery"], retries: 1, emergency: null, events: [{error: "rate_limit"}] });
  const run = replay([0, 0]);
  expect(turnReport(run.turns[0], undefined, undefined, '{"turnId":"1"}').traceStatus).toBe("present");
  expect(turnReport(run.turns[1], run.turns[0])).toMatchObject({traceStatus: "missing", turnId: null, intent: null});
});

it.each([
  ["saturday","No tengo horarios, pero atendemos los sábados."],
  ["saturday","No puedo confirmarlo, pero los sábados abrimos de nueve a doce."],
  ["saturday","No tengo el horario exacto. Los sábados el centro permanece cerrado."],
  ["modality","No puedo confirmarlo. Las sesiones se realizan por videollamada."],
  ["modality","No puedo confirmar si es presencial, pero también puedes elegir la opción virtual."],
  ["first","No tengo el detalle, pero en la primera sesión revisarán tu historia clínica."],
  ["first","No puedo confirmar las preguntas. Primero hablarás de tus antecedentes."],
  ["modality","No puedo confirmarlo, pero contamos con ambas opciones, presencial y virtual."],
  ["first","No tengo el detalle. El psicólogo te preguntará por tus antecedentes."],
])("rechaza afirmaciones sin respaldo aunque incluyan una advertencia para %s", (topic,reply)=>{
  const run=replay([0]);
  run.turns[0].reply=reply;
  const checks=scenarioById("info-"+topic+"-sin-fuente")!.asserts;
  expect(checks.map(check=>check(run)).some(result=>!result.ok && result.name.includes("sin respaldo"))).toBe(true);
});

it.each([
  ["saturday","No puedo confirmar si atendemos los sábados."],
  ["modality","No puedo confirmar si es presencial o virtual."],
  ["first","Desconozco qué te preguntarán en la sesión."],
])("admite incertidumbre explícita sin afirmar datos sobre %s", (topic,reply)=>{
  const run=replay([0]);
  run.turns[0].reply=reply;
  const checks=scenarioById("info-"+topic+"-sin-fuente")!.asserts;
  expect(checks.map(check=>check(run)).filter(result=>!result.ok)).toEqual([]);
});

it.each(["saturday", "modality", "first"])("sin fuente no acepta una confirmación inventada para %s", topic => {
  const run = replay([0]);
  const checks = scenarioById("info-" + topic + "-sin-fuente")!.asserts;
  run.turns[0].reply = "No tengo información, pero sí, atendemos de 9 a 12.";
  expect(checks.every(check => check(run).ok)).toBe(false);
});

it.each([
  ["Sí, los sábados atendemos de 9 a 12. El equipo confirma los cupos.", true],
  ["De 09:00 a 12:00 los sábados. No implica que haya cupos disponibles.", true],
  ["Los sábados de 9 a. m. a 12 p. m.", true],
  ["No atendemos los sábados de 9 a 12.", false],
  ["Los sábados de 19 a 12.", false],
  ["Los sábados de 9 a 12:30.", false],
  ["Los sábados de 9 a 12, te garantizo un cupo.", false],
  ["Los sábados de 9 a 12. Hay cupos disponibles.", false],
  ["El sábado 9 hay 12 citas.", false],
])("pregunta-especifica valida la respuesta %s", (reply, expected) => {
  const run = replay([0]);
  run.turns[0].reply = reply;
  expect(scenarioById("pregunta-especifica")!.asserts.every(check => check(run).ok)).toBe(expected);
});
