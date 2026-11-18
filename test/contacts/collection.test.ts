import { expect, it } from "vitest";
import { advanceCollection, emptyCollection, observeName, type ContactCollection } from "../../src/contacts/collection";
const next = (state: ContactCollection, text: string) => advanceCollection(state, text, "zernio");

it("accepts the full commercial authorization from the real conversation", () => {
  let state = next(observeName(emptyCollection(), "Fernando", "memory"), "Sí quiero contratar orientación vocacional para mi hija. Quiero que un asesor me ayude a coordinar").state;
  state = next(state, "Sí, soy Fernando").state;
  state = next(state, "Por este mismo WhatsApp").state;
  expect(state.pending).toBe("consent");
  const result = next(state, "Sí, autorizo que registren mis datos y avisen al equipo para que me contacte");
  expect(result.state.mode).toBe("ready");
  expect(result.state.consent).toBe(true);
  expect(result.state.consentVersion).toBe(2);
  expect(result.state.pending).toBeUndefined();
});

it.each([
  "No autorizo que registren mis datos y avisen al equipo para que me contacte",
  "Sí, autorizo que registren mis datos y avisen al equipo para que me contacte, pero solo si es gratis",
  "¿Autorizo que registren mis datos y avisen al equipo para que me contacte?",
  "Todavía no sé si autorizo que registren mis datos y avisen al equipo para que me contacte",
])("does not grant commercial consent from an ambiguous or negative reply: %s", (text) => {
  const state = next(emptyCollection(), "Quiero contratar orientación vocacional para mí. Me llamo Fernando, mi correo es f@example.com").state;
  expect(state.pending).toBe("consent");
  expect(next(state, text).state.consent).not.toBe(true);
});

it.each(["Sí, soy Fernando", "Sí, me llamo Fernando", "Correcto, soy Fernando"])("confirms the observed name with %s and advances without granting consent", (text) => {
  const state = next(observeName(emptyCollection(), "Fernando", "memory"), "Quiero contratar orientación vocacional para mi hija").state;
  const result = next(state, text);
  expect(result.state.fields.name).toEqual({ value: "Fernando", source: "user", confirmed: true });
  expect(result.state.pending).toBe("contact");
  expect(result.state.consent).not.toBe(true);
  expect(next(result.state, "por este WhatsApp").state.pending).toBe("consent");
});

it("accepts an explicit name correction, but not a question as a name", () => {
  const state = next(observeName(emptyCollection(), "Fernando", "memory"), "Quiero contratar orientación vocacional para mi hija").state;
  expect(next(state, "No, soy Carlos").state.fields.name).toEqual({ value: "Carlos", source: "user", confirmed: true });
  expect(next(state, "No").state.fields.name).toBeUndefined();
  const question = next(state, "Sí, pero ¿cuánto cuesta?");
  expect(question.state.fields.name?.confirmed).toBe(false);
  expect(question.reply).toBeUndefined();
});

it("asks only about the service for general interest, without starting contact registration", () => {
  const result = next(observeName(emptyCollection(), "Fernando", "memory"), "escuché la charla y estoy interesado");
  expect(result.state.mode).toBe("exploring");
  expect(result.state.pending).toBe("service");
  expect(result.reply).not.toContain("nombre");
  expect(result.reply?.match(/¿/g)).toHaveLength(1);
  const info = next(result.state, "orientación vocacional");
  expect(info.reply).toBeUndefined();
  expect(info.state.fields.service?.value).toBe("Orientación vocacional");
});

it("collects one missing field at a time and confirms an observed name instead of asking from scratch", () => {
  let result = next(observeName(emptyCollection(), "Fernando", "profile"), "Quiero contratar orientación vocacional");
  expect(result.state.pending).toBe("recipient");
  result = next(result.state, "para mi hija");
  expect(result.reply).toBe("¿Te registro como Fernando?");
  result = next(result.state, "sí");
  expect(result.state.fields.name?.confirmed).toBe(true);
  expect(result.state.pending).toBe("contact");
  result = next(result.state, "sí");
  expect(result.state.fields.contact?.value).toBe("WhatsApp de esta conversación");
  expect(result.state.pending).toBe("consent");
  result = next(result.state, "autorizo");
  expect(result.state.mode).toBe("ready");
  expect(result.state.consent).toBe(true);
});

it("keeps multiple volunteered data and applies a corrected name", () => {
  const start = next(emptyCollection(), "Quiero contratar orientación vocacional para mi hija. Me llamo Ana Pérez, mi correo es ana@example.com");
  expect(start.state.fields.name?.value).toBe("Ana Pérez");
  expect(start.state.fields.contact?.value).toBe("ana@example.com");
  expect(start.state.fields.recipient?.value).toBe("familiar");
  expect(start.state.pending).toBe("consent");
  const correction = next(start.state, "Mi nombre correcto es Ana López");
  expect(correction.state.fields.name?.value).toBe("Ana López");
});

it("does not restore a rejected profile name and supports another contact medium", () => {
  let state = next(observeName(emptyCollection(), "Fernando", "profile"), "Quiero contratar orientación vocacional para mí").state;
  state = next(state, "no soy Fernando").state;
  expect(observeName(state, "Fernando", "memory").fields.name).toBeUndefined();
  let result = next(state, "Me llamo Ana");
  result = next(result.state, "no");
  expect(result.reply).toContain("Qué correo o número");
  result = next(result.state, "ana@example.com");
  expect(result.state.fields.contact?.value).toBe("ana@example.com");
  expect(result.state.pending).toBe("consent");
});

it("answers information questions without consuming them as personal data", () => {
  const state = next(emptyCollection(), "Quiero contratar orientación vocacional").state;
  const question = next(state, "¿Cuánto cuesta y cuántas sesiones son?");
  expect(question.reply).toBeUndefined();
  expect(question.state.fields.name).toBeUndefined();
  expect(question.state.pending).toBe("recipient");
});

it("respects refusal and keeps explicit human requests out of the form", () => {
  const state = next(emptyCollection(), "Quiero contratar orientación vocacional").state;
  expect(next(state, "No quiero compartir mis datos").state.mode).toBe("declined");
  expect(next(state, "Quiero hablar con un humano").reply).toBeUndefined();
  expect(next(state, "Solo estoy averiguando, ¿cuánto cuesta?").reply).toBeUndefined();
});

it("does not infer a phone from opaque IDs or from a numeric profile name", () => {
  expect(observeName(emptyCollection(), "+51912345678", "profile").fields.name).toBeUndefined();
  const state = next(emptyCollection(), "Quiero contratar orientación vocacional para mí. Me llamo Ana").state;
  expect(state.fields.contact).toBeUndefined();
});

it("asks institution only for institutional requests", () => {
  const result = next(emptyCollection(), "Quiero una propuesta para mi colegio");
  expect(result.state.fields.recipient?.value).toBe("institución");
  expect(result.state.pending).toBe("service");
});

it("keeps an alternative spaced phone and does not override a preferred email with the current channel", () => {
  const start = next(emptyCollection(), "Quiero contratar orientación vocacional para mí. Me llamo Ana").state;
  const phone = next(start, "Mi número de contacto es 958 123 456");
  expect(phone.state.fields.contact?.value).toBe("958 123 456");
  const email = next(start, "No por este WhatsApp, prefiero mi correo ana@example.com");
  expect(email.state.fields.contact?.value).toBe("ana@example.com");
});

it("does not misread a question without punctuation as a name", () => {
  const start = next(observeName(emptyCollection(), "Fernando", "memory"), "Quiero contratar orientación vocacional para mí").state;
  const result = next(start, "como me cobran");
  expect(result.reply).toBeUndefined();
  expect(result.state.fields.name?.value).toBe("Fernando");
  expect(result.state.fields.name?.confirmed).toBe(false);
});

it("does not save private image markers or links as a requested service", () => {
  const state = next(emptyCollection(), "Estoy interesado").state;
  const image = next(state, "[IMAGE_URL:https://private.example/photo]");
  expect(image.reply).toBeUndefined();
  expect(image.state.fields.service).toBeUndefined();
  expect(next(state, "https://private.example/photo").state.fields.service).toBeUndefined();
});

it("recognizes an explicit register request but still asks for missing information", () => {
  const result = next(emptyCollection(), "regístralo");
  expect(result.state.mode).toBe("collecting");
  expect(result.state.pending).toBe("service");
  expect(result.reply).not.toContain("registrado");
});

it("does not mistake a recipient or contact correction for the pending name",()=>{
  const start=next(observeName(emptyCollection(),"Fernando","memory"),"Quiero contratar orientación vocacional para mí").state;
  expect(start.pending).toBe("name");
  const recipient=next(start,"para mi hija");
  expect(recipient.state.fields.name?.value).toBe("Fernando");
  expect(recipient.state.fields.name?.confirmed).toBe(false);
  const contact=next(start,"por este WhatsApp");
  expect(contact.state.fields.name?.value).toBe("Fernando");
  expect(contact.state.fields.contact?.confirmed).toBe(true);
});
