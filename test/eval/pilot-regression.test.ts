import { describe, expect, it } from "vitest";
import { reopensRegistration } from "../../scripts/eval/senses-scenarios";
import { contactAnswer, patientAnswer, type Registration } from "../../src/commerce/registration";
import { paymentPermission, planConversationTurn } from "../../src/commerce/conversation-policy";
import type { ConversationState } from "../../src/commerce/conversation-state";
import { missingInformationReply } from "../../src/commerce/conversation-response";

function state(): ConversationState {
  return {
    version: 1, revision: 1, episodeId: "episode", owner: { kind: "bot" },
    patient: { id: "child" }, contact: {}, recommendation: {}, blockedQuoteIds: [],
    lastUserMessageId: "current", proposal: { id: "quote", patientId: "child", offerId: "regular" },
    pending: { kind: "acceptance", purpose: "accept", messageId: "question",
      quoteId: "quote", patientId: "child", paymentConfirmation: true },
  };
}

describe("Piloto de diciembre", () => {
  it("vincula la respuesta corta al turno, paciente y propuesta", () => {
    const s = state();
    const allowed = () => paymentPermission(s, "sí", undefined, "current").allowed;
    expect(allowed()).toBe(true);
    expect(paymentPermission(s, "sí", undefined, "old").allowed).toBe(false);
    s.pending!.patientId = "other";
    expect(allowed()).toBe(false);
    s.pending!.patientId = "child";
    s.pending!.quoteId = "different";
    expect(allowed()).toBe(false);
    s.pending!.quoteId = "quote";
    s.blockedQuoteIds.push("quote");
    expect(allowed()).toBe(false);
  });
  it("una presentación sin destinatario exige aclararlo incluso sin intérprete", () => {
    const s = state();
    delete s.pending;
    delete s.proposal;
    expect(planConversationTurn(s, "Me llamo Ana")).toMatchObject({kind:"reply",text:expect.stringContaining("para ti")});
    expect(planConversationTurn(s, "Me llamo Ana y quiero ayuda para mi hijo").kind).toBe("continue");
  });
  it("explicar los pasos no autoriza un pago", () => {
    const s = state();
    s.pending = { ...s.pending!, kind: "information", purpose: "explain", paymentConfirmation: false, offeredExplanation: true };
    expect(planConversationTurn(s, "Sí")).toMatchObject({ kind:"resume", reason: "payment_instructions" });
    expect(paymentPermission(s, "Sí", undefined, "current").allowed).toBe(false);
    expect(planConversationTurn(s,"No gracias")).toMatchObject({kind:"reply",text:expect.not.stringMatching(/adelanto|pago/) });
  });
  it.each(["Sí explícame", "si, explicame por favor", "pero eso ya me lo dijiste como se hace el pago",
    "pagar, cuales son los datos", "no me ibas a compartir los datos"])("recupera sin cobrar ante %s", text=>{
    const s=state();
    s.pending={...s.pending!,kind:"information",purpose:"explain",paymentConfirmation:false,offeredExplanation:true};
    expect(planConversationTurn(s,text).reason).toBe("payment_instructions");
    expect(paymentPermission(s,text,undefined,"current").allowed).toBe(false);
  });
  it("recupera la promesa libre sin convertir el sí en consentimiento",()=>{
    const s=state();
    s.pending={...s.pending!,kind:"information",paymentConfirmation:false};
    const previous={id:"question",role:"assistant",content:"Para el adelanto. ¿Quieres que te comparta los datos ahora?"};
    expect(planConversationTurn(s,"si",undefined,previous).reason).toBe("payment_instructions");
    expect(planConversationTurn(s,"si",undefined,{...previous,id:"old"}).reason).not.toBe("payment_instructions");
    expect(paymentPermission(s,"si",undefined,"current").allowed).toBe(false);
    expect(planConversationTurn(s,"ya me dijiste eso").reason).toBe("repair_doubts");
    const prior={role:"user",content:"pagar, cuales son los datos"};
    expect(planConversationTurn(s,"ya me dijiste eso",undefined,previous,prior).reason).toBe("payment_instructions");
    expect(planConversationTurn(s,"ya me dijiste eso",undefined,previous,{...prior,content:"no quiero pagar"}).reason).not.toBe("payment_instructions");
  });
  it("solo resuelve el contacto de la propuesta activa",()=>{
    const s=state();
    s.registration={quoteId:"quote",pending:"contact",recipient:"self"};
    s.pending={...s.pending!,kind:"contact",paymentConfirmation:false};
    expect(contactAnswer(s,"Sí")).toBe(true);
    expect(contactAnswer(s,"no")).toBe(true);
    expect(contactAnswer(s,"sí pero otro número")).toBe(false);
    expect(paymentPermission(s,"sí",undefined,"current").allowed).toBe(false);
    s.pending.patientId="old";
    expect(contactAnswer(s,"Sí")).toBe(false);
  });
  it("lee nombre propio completo solo ante una pregunta de identidad",()=>{
    const self:Registration={quoteId:"q",pending:"patientName",recipient:"self"};
    for(const name of ["José rios","María Luz Ríos"]){
      expect(patientAnswer(self,name,"identity")).toEqual({name});
      expect(patientAnswer(self,name,"contact")).toBeUndefined();
    }
    for(const text of ["mi hijo","no gracias","quiero pagar","ya te dije","cómo hago el pago","otro número","buenas tardes"])
      expect(patientAnswer(self,text,"identity")).toBeUndefined();
  });
  const saved: Registration = { quoteId: "quote", recipient: "other", pending: "patientName" };
  it.each(["mateo rios", "mateo rios es el nombre de mi hijo"])("recupera el nombre en %s", text => {
    expect(patientAnswer(saved, text)).toEqual({ name: "mateo rios" });
    expect(patientAnswer({ ...saved, recipient: "self" }, text)).toBeUndefined();
  });
  it.each(["ya te di el nombre y apellido", "ya lo dije", "no quiero", "quiero pagar", "buenas noches", "tengo dudas", "cómo hago el pago", "mi hijo"])("no guarda %s como nombre", text => {
    expect(patientAnswer(saved, text)?.name).toBeUndefined();
  });
  it("limita la recuperación del apellido al campo solicitado",()=>{
    const patient:Registration={quoteId:"q",recipient:"self",patientGivenName:"Ana",pending:"patientSurname"};
    expect(patientAnswer(patient,"Torres","identity")).toEqual({name:"Ana Torres"});
    expect(patientAnswer(patient,"Torres","information")).toBeUndefined();
    for(const answer of ["Sí","Ok","Claro","Gracias","Yape","Pago","Quiero pagar","Ana"])
      expect(patientAnswer(patient,answer,"identity")).toBeUndefined();
  });
  it("distingue confirmar un dato guardado de solicitarlo otra vez", () => {
    expect(reopensRegistration("Ya tengo el nombre del paciente. ¿Me compartes tu apellido?")).toBe(false);
    expect(reopensRegistration("¿Cuál es el nombre del paciente?")).toBe(true);
    expect(reopensRegistration("Confirma el nombre de tu hijo.")).toBe(true);
    expect(reopensRegistration("¿Genero la solicitud de pago?")).toBe(true);
  });
  it("pide la franja horaria solo cuando corresponde", () => {
    expect(missingInformationReply("Horario de atención al salir del trabajo", false)).toContain("Desde qué hora");
    expect(missingInformationReply("¿Atienden los sábados?", false)).not.toContain("trabajo");
  });
});
