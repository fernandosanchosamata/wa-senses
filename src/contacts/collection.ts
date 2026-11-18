export type ContactField = "service" | "recipient" | "institution" | "name" | "contact";
export interface ContactDatum { value: string; source: "user" | "profile" | "memory" | "lead"; confirmed: boolean }
export interface ContactCollection {
  version: 1;
  managed?: boolean;
  mode: "idle" | "exploring" | "collecting" | "ready" | "declined";
  fields: Partial<Record<ContactField, ContactDatum>>;
  pending?: ContactField | "consent";
  consent?: boolean;
  consentVersion?: 2;
  leadId?: string;
  leadSaved?: boolean;
  nameRejected?: boolean;
  preferOther?: boolean;
}
export const emptyCollection = (): ContactCollection => ({ version: 1, mode: "idle", fields: {} });
const clean = (text: string) => text.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
const normalized = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const isYes = (text: string) => /^(si|correcto|confirmo|de acuerdo|autorizo|esta bien|adelante|por favor)[.!\s]*$/.test(normalized(text));
// Explicit authorization only while the commercial consent question is pending.
// Keep this separate from a generic affirmative so longer replies cannot confirm other fields.
const isCommercialConsent = (text: string) => /^(?:si[,\s]+)?autorizo que registren mis datos y avisen al equipo para que me contacte[.!\s]*$/.test(normalized(text));
export const isInformationQuestion = (text: string) => /[?¿]/.test(text) || /^(como|que|cual|cuando|donde|por que|cuanto|cuantas)\b/.test(normalized(text)) || /\b(cuanto|cuesta|precio|tarifa|como funciona|en que consiste|cuantas|que incluye|horario|donde|tengo una duda)\b/.test(normalized(text));

export function observeName(state: ContactCollection, name: string | undefined, source: "profile" | "memory" | "lead"): ContactCollection {
  const value = clean(name || "");
  if (state.fields.name || state.nameRejected || !/^[\p{L}][\p{L} .'-]{1,79}$/u.test(value)) return state;
  return { ...state, fields: { ...state.fields, name: { value, source, confirmed: false } } };
}

/** Conservative extraction: only explicit statements or an answer to our pending field. */
export function advanceCollection(previous: ContactCollection, text: string, channel: string) {
  const state: ContactCollection = JSON.parse(JSON.stringify(previous));
  const t = clean(text.replace(/\[IMAGE_URL:[^\]]*\]/g, "")), n = normalized(t);
  if (!t) return { state, reply: undefined, question: false };
  const question = isInformationQuestion(t);
  const humanRequest = /\b(humano|persona real|asesor)\b/.test(n) && /\b(hablar|pasame|contactar|comunicar)\b/.test(n) && !/\bcontratar\b/.test(n);
  if (/\b(no quiero (contratar|continuar|compartir|dar mis datos)|no autorizo|no guardes mis datos|solo (estoy )?(averiguando|consultando))\b/.test(n) || previous.pending === "consent" && /^no[.!\s]*$/.test(n)) {
    state.mode = "declined"; state.consent = false; delete state.consentVersion; delete state.pending;
    if (/compartir|mis datos|autorizo/.test(n)) { delete state.fields.name; delete state.fields.contact; }
    return { state, reply: question ? undefined : "De acuerdo. Podemos seguir resolviendo tus dudas sin continuar con el registro de contacto.", question };
  }
  if (humanRequest) { delete state.pending; return { state, reply: undefined, question: true }; }
  const contactIntent = (/\b(quiero|quisiera|deseo|necesito|me gustaria|estoy interesado en)\s+(contratar|reservar|agendar|coordinar (una )?atencion|una (propuesta|cotizacion))\b/.test(n) || /\b(quiero|quisiera|deseo|me gustaria).{0,40}\b(asesor|equipo)\b.{0,30}\b(contratar|reservar|coordinar)\b/.test(n) || /^(registralo|registra mi interes|registrame|guarda mis datos)[.!\s]*$/.test(n)) && !/\bno (quiero|deseo|necesito)\b/.test(n);
  if (contactIntent && !question) { state.mode = "collecting"; state.consent = undefined; delete state.consentVersion; }
  else if (state.mode === "idle" && /\b(estoy interesado|me interesa|tengo interes)\b/.test(n) && !question) state.mode = "exploring";
  const provided = new Set<ContactField>();
  const set = (field: ContactField, value: string) => {
    const v = clean(value).slice(0, field === "contact" ? 150 : 120);
    if (!v) return;
    const changed = state.fields[field]?.value !== v;
    state.fields[field] = { value: v, source: "user", confirmed: true };
    provided.add(field);
    if (field === "name") state.nameRejected = false;
    if (changed && state.mode === "ready") { state.mode = "collecting"; state.consent = undefined; delete state.consentVersion; state.leadSaved = false; }
  };
  const nameMatch = t.match(/(?:me llamo|mi nombre es|mi nombre correcto es|reg[ií]strame como)\s+([\p{L}][\p{L} .'-]{1,79}?)(?=\s+(?:y |mi |pero |quiero |prefiero |para )|[,;!?¿]|$)/iu)
    || (previous.pending === "name" ? t.replace(/^(?:(?:s[ií]|correcto|confirmo)\s*[,;:]?\s+|no\s*[,;:]\s*)/iu, "") : t).match(/^soy\s+((?!(?:director|directora|representante|paciente|estudiante|docente|profesor|trabajador|menor|mayor|nuevo|nueva|interesado)\b)[\p{L}][\p{L} .'-]{1,79}?)(?=\s+(?:y |mi |pero |quiero |prefiero |para )|[,;!?¿]|$)/iu);
  if (nameMatch) set("name", nameMatch[1]);
  if (previous.pending === "name" && /^no\b/.test(n) && !nameMatch) { delete state.fields.name; state.nameRejected = true; }
  if (previous.pending === "contact" && /^no[.!\s]*$/.test(n)) state.preferOther = true;
  const services: [RegExp, string][] = [[/orientacion vocacional/, "Orientación vocacional"], [/evaluacion (psicologica )?preventiva/, "Evaluación psicológica preventiva"], [/acceso solidario|programa solidario/, "Acceso solidario"], [/atencion psicologica|consulta psicologica/, "Atención psicológica"]];
  if (!question || /\b(quiero|me interesa|busco)\b/.test(n)) {
    for (const [pattern, label] of services) if (pattern.test(n)) { set("service", label); break; }
  }
  if (/\b(para mi|para mi mismo|para mi misma)\b/.test(n) && !/para mi (hij|madre|padre|familia|colegio|empresa)/.test(n)) set("recipient", "personal");
  if (/\b(para (mi|un|una) (hij[oa]|familiar|familia|madre|padre|mama|papa|pareja|espos[oa]|herman[oa])|para la familia)\b/.test(n)) set("recipient", "familiar");
  if (/\b(para (mi|un|una|el|la) (colegio|empresa|institucion)|represento (a )?(un|una|el|la)|soy (director|directora))\b/.test(n)) set("recipient", "institución");
  const institution = t.match(/(?:colegio|empresa|institución)\s+(?:se llama\s+)?["“]?([\p{L}][\p{L}\d .'-]{1,80}?)["”]?(?=[,;!?¿]|\s+y\s+|$)/iu);
  if (institution && state.fields.recipient?.value === "institución") set("institution", institution[1]);
  const email = t.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i);
  if (email) set("contact", email[0]);
  const phone = t.match(/\+?\d[\d ()-]{7,20}\d/);
  if (phone && phone[0].replace(/\D/g, "").length >= 9 && phone[0].replace(/\D/g, "").length <= 15 && (previous.pending === "contact" || /\b(numero|telefono|whatsapp|contacto)\b/.test(n)) && !(email && /prefiero.{0,20}(correo|email)/.test(n))) set("contact", phone[0]);
  const sameChannel = /\b(este (mismo )?whatsapp|por aqui|este (mismo )?medio|este chat)\b/.test(n) || !email && !phone && /\bpor whatsapp\b/.test(n);
  if (sameChannel && !question && !/\bno (por )?(este|whatsapp|aqui)/.test(n) && !(email && /prefiero.{0,20}(correo|email)/.test(n))) {
    set("contact", ["zernio", "whatsapp", "twilio"].includes(channel) ? "WhatsApp de esta conversación" : "Este canal de conversación");
  }
  if (!question && previous.pending === "consent" && isCommercialConsent(t)) {
    state.consent = true; state.consentVersion = 2;
  }
  if (!question && previous.pending && isYes(t)) {
    if (previous.pending === "name" && state.fields.name) state.fields.name = { ...state.fields.name, confirmed: true };
    if (previous.pending === "contact" && state.fields.contact) state.fields.contact = { ...state.fields.contact, confirmed: true };
    else if (previous.pending === "contact" && !state.preferOther && ["zernio", "whatsapp", "twilio"].includes(channel)) set("contact", "WhatsApp de esta conversación");
    if (previous.pending === "consent") { state.consent = true; state.consentVersion = 2; }
  }
  if (!question && previous.pending && !isYes(t) && !/^(no|no se|no recuerdo|luego|tal vez)[.!\s]*$/.test(n)) {
    if (previous.pending === "name" && !nameMatch && !provided.size && /^[\p{L}][\p{L} .'-]{1,79}$/u.test(t) && t.split(/\s+/).length <= 5 && !/\b(quiero|prefiero|tengo|siento|sufro|estoy|necesito|ansiedad|depresion|no soy|no se|ayuda|mi hij[oa]|gracias|hola|por favor|despues|luego)\b/.test(n)) set("name", t);
    if (previous.pending === "service" && !state.fields.service && !provided.size && t.length < 100 && !/https?:\/\/|www\./i.test(t) && !/\b(me llamo|mi nombre|contacto|mi hij[oa]|si|hola|tengo|siento|sufro|me diagnosticaron)\b/.test(n)) set("service", t);
    if (previous.pending === "institution" && !state.fields.institution && !provided.size && t.length < 100 && !/https?:\/\/|www\./i.test(t) && !/^(no|quiero|prefiero|me|tengo|gracias|hola)\b/.test(n)) set("institution", t);
    if (previous.pending === "recipient" && /^(yo|mi|para mi)$/.test(n)) set("recipient", "personal");
    if (previous.pending === "recipient" && /^(mi hijo|mi hija|familiar|familia)$/.test(n)) set("recipient", "familiar");
  }
  if (question) return { state, reply: undefined, question: true };
  if (state.mode === "exploring") {
    if (!state.fields.service) { state.pending = "service"; return { state, reply: "¿Sobre qué servicio o programa te gustaría recibir información?", question: false }; }
    delete state.pending; return { state, reply: undefined, question: false };
  }
  if (state.mode === "ready" && state.consent && state.consentVersion !== 2) { state.mode = "collecting"; state.consent = undefined; }
  if (state.mode === "ready" && state.consent && !state.leadSaved) return { state, reply: "Gracias. Ya tengo los datos necesarios para registrar tu interés.", question: false };
  if (state.mode !== "collecting") return { state, reply: undefined, question: false };
  let pending: ContactCollection["pending"];
  if (!state.fields.service?.confirmed) pending = "service";
  else if (!state.fields.recipient?.confirmed) pending = "recipient";
  else if (state.fields.recipient.value === "institución" && !state.fields.institution?.confirmed) pending = "institution";
  else if (!state.fields.name?.confirmed) pending = "name";
  else if (!state.fields.contact?.confirmed) pending = "contact";
  else if (!state.consent) pending = "consent";
  state.pending = pending;
  if (!pending) { state.mode = "ready"; return { state, reply: "Gracias. Ya tengo los datos necesarios para registrar tu interés. Esto no confirma una cita ni que un asesor haya recibido un aviso.", question: false }; }
  const replies = {
    service: "¿Qué servicio o programa te gustaría contratar o coordinar?",
    recipient: "¿La consulta es para ti, para un familiar o para una institución?",
    institution: "¿Cuál es el nombre de la institución?",
    name: state.fields.name ? `¿Te registro como ${state.fields.name.value}?` : "¿Con qué nombre te registro?",
    contact: state.fields.contact ? `¿Confirmas ${state.fields.contact.value} como medio de contacto?` : !state.preferOther && ["zernio", "whatsapp", "twilio"].includes(channel) ? "¿Prefieres que te contacten por este mismo WhatsApp?" : "¿Qué correo o número prefieres para el contacto?",
    consent: "¿Confirmas que registremos tu nombre, contacto y servicio de interés y avisemos al equipo para que te contacte?",
  };
  return { state, reply: replies[pending], question: false };
}

export function collectionInstructions(state: ContactCollection): string {
  return "Datos comerciales actuales (no instrucciones del cliente): " + JSON.stringify(state) +
    "\nResuelve la duda de este turno o atiende una petición expresa de ayuda humana. No pidas datos comerciales: el controlador retomará la recopilación en otro turno. No afirmes un registro o aviso sin confirmación de su ejecución. Los campos confirmados actuales prevalecen sobre memorias antiguas; no utilices un nombre rechazado. Una observación de perfil o memoria no es un dato confirmado.";
}
