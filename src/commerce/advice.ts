import { Db } from '../db/client';
import type { Offer, CommerceRepo } from './repo';
import { audienceRequest, audienceStatus } from './audience';
import { publicDescription } from './public-offers';
import type { ConversationUnderstanding } from './understanding';
import { readConversationState, saveConversationAdvice, stateFromMetadata } from './conversation-state';

export const normalize = (s:string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
/**
 * Frequent misspellings of service names ("session", "evaluacoion") hide the
 * service from the classifier. Only the internal copy is normalized; the
 * customer's text is never rewritten.
 */
export function normalizeServiceTypos(text:string):string {
  return normalize(text)
    .replace(/\bse[cs]{1,2}ion(es)?\b/g,'sesion$1')
    .replace(/\bevalu\w*on(es)?\b/g,'evaluacion$1');
}
const priorServiceLabels:Array<[RegExp,string]>=[
  [/\bevaluacion psicopedagogica\b/,'la evaluación psicopedagógica'],
  [/\bpsicopedagog\w*/,'la evaluación psicopedagógica'],
  [/\bevaluacion\b/,'la evaluación'],
  [/\b(?:terapia|sesion|consulta) (?:de )?lenguaje\b|\blenguaje\b/,'la terapia de lenguaje'],
  [/\b(?:terapia|sesion|consulta) (?:de )?pareja\b/,'la terapia de pareja'],
  [/\b(?:terapia|sesion|consulta) (?:de )?familiar\b/,'la terapia familiar'],
  [/\bpaquetes?\b/,'el paquete'],
  [/\bcertificados?\b/,'el certificado'],
  [/\binformes?\b/,'el informe'],
];
/** The previous service a returning patient mentions, already inflected for a question. */
export function priorServiceMention(text:string):string|undefined {
  const s=normalizeServiceTypos(text);
  for(const [pattern,label] of priorServiceLabels)if(pattern.test(s))return label;
}
/** Collapse repeated letters so "sii", "siiii" or "nooo" match their base answer. */
const collapseRepeats = (s:string) => s.replace(/(.)\1{1,}/g,'$1');
const compactAnswer = (text:string) => collapseRepeats(normalize(text).replace(/[.!?¿¡,;:]/g,'').replace(/\s+/g,' ').trim());
const affirmativeAnswer=/^(?:si|sip|sipi|sep|simon|simo|sisas|ok|oks|okay|oki|okis|claro|correcto|asi|asi es|eso es|exacto|por supuesto|de una|dale|va|ya|perfecto|listo|afirmativo|aja|obvio|seguro|yes|yeah|yep|si claro|claro que si|si por favor|si para mi|si es para mi|si soy yo|para mi|es para mi|soy yo|yo|conmigo|a mi|si senor|si senora)$/;
const negativeAnswer=/^(?:no|nop|nope|nel|para nada|no para nada|no es para mi|es para otra persona|para otra persona|otra persona|no gracias|no por favor|no senor|no senora)$/;
const relativeAnswer=/^(?:es )?(?:para )?(?:mi |la )?(hijo|hija|pareja|madre|padre|hermano|hermana)$/;
/** Yes/no de una respuesta corta, tolerante a mayúsculas, tildes y letras repetidas ("sii"). */
export const shortAnswerKind=(text:string):'yes'|'no'|undefined=>{
 const answer=compactAnswer(text);
 if(affirmativeAnswer.test(answer))return 'yes';
 if(negativeAnswer.test(answer))return 'no';
};
export const regular = (o:Pick<Offer,'name'>) => normalize(o.name)==='consulta o sesion regular';
export const askDoubtPrompt='Claro 😊. ¿Qué te gustaría aclarar?';
export const doubtsClearedPrompt='¿Quieres que te explique cómo continuar con la reserva y hacer el adelanto?';
const undecidedPriceConcern=/\b(?:lo (?:voy a )?pensar[eé]?|lo pensare|me lo (?:voy a )?pensare|tengo que pensarlo|necesito pensarlo|dejame pensarlo|lo (?:voy a )?consultar[eé]?|lo consultare)\b/;
export function explicitPriceConcern(text:string):boolean {
 const s=normalize(text);
 if(/\b(?:no (?:me )?(?:parece|resulta|esta|es)|no lo (?:veo|encuentro)|para nada|nada)(?:\s+(?:tan|muy|un poco|algo|demasiado|nada))?\s+car[oa]\b/.test(s))return false;
 return /\b(?:(?:esta|es|me parece|me resulta) (?:un poco |algo |demasiado |muy )?car[oa]|muy car[oa]|no me alcanza|no (?:puedo|podemos) pagar|(?:algo |una opcion |opcion )?mas (?:barat[oa]s?|economic[oa]s?)|(?:opcion|alternativa) (?:mas )?(?:barat[oa]|economic[oa])|menor (?:precio|costo)|precio (?:mas )?(?:bajo|economic[oa])|fuera de mi presupuesto)\b/.test(s);
}
/** A price fact is only valid when the customer's own words support it. */
export function validPriceConcernFact(value:string|undefined,evidence:string|undefined):boolean {
 if(!evidence)return false;
 if(value==='explicit')return explicitPriceConcern(evidence);
 if(value==='undecided')return undecidedPriceConcern.test(normalize(evidence));
 return false;
}
const questionStarters=/^(?:(?:a|y|pero|entonces|oye|hola|disculpa|disculpe)\s+)?(?:por ?que|porque|para que|que|cual(?:es)?|quien|como|cuando|donde|cuanto|cuanta|cuantos|cuantas|hay|puedo|podria|tienen|tienes|seria|incluye|sirve|funciona|dime|explica|explicame|necesito saber|quisiera saber|me gustaria saber)\b/;
/**
 * Distinguishes a real question from an unspecific "I have a doubt". The
 * interpreter may label both as `ask_doubt`, but only the second one should
 * receive the fixed "what would you like to clarify?" prompt.
 */
export function isConcreteQuestion(text:string):boolean {
 const s=normalize(text);
 if(!s)return false;
 if(/[?¿]/.test(text))return true;
 if(questionStarters.test(s))return true;
 return /\b(?:me gustaria saber|quisiera saber|necesito saber|tengo (?:una|otra) (?:pregunta|duda) (?:sobre|acerca)|te hago una pregunta)\b/.test(s);
}
export function asksVisit(text:string):boolean {
 const s=normalize(text);return /[?¿]/.test(s)&&/\b(?:recib\w*|atendi\w*)\b/.test(s)&&/\b(?:primera|antes|senses)\b/.test(s);
}
const relativeWords='hijo|hija|ijo|hja|pareja|madre|padre|hermano|hermana|nino|nina|nene|nena';
const canonicalRelative=(word:string):string=>{
 const normalized=word==='ijo'?'hijo':word==='hja'?'hija':word;
 return normalized==='nino'||normalized==='nene'?'hijo':normalized==='nina'||normalized==='nena'?'hija':normalized;
};
const patientNeed=/\b(?:tiene|tienen|presenta|presentan|necesita|necesitan|sufre|sufren|le pasa|les pasa|se porta mal|se comporta mal|quiere|quieren|no se a donde|llevar|atender|consulta\w*|terapia\w*|ayuda\w*|problem\w*|dificultad\w*|diagnostic\w*|tratamiento\w*|evaluacion\w*)\b/;
/**
 * Who is the patient? Explicit "para mi hijo" wins; otherwise a possessive
 * kinship mention only counts when the message says that person has a need.
 * This keeps "mi madre es psicóloga" from becoming the patient, while
 * "mi hijo tiene problemas en el colegio" identifies the child.
 */
export function subjectIn(s:string):string|undefined {
 const text=normalize(s);
 const relative=text.match(new RegExp(`\\bpara mi (${relativeWords})\\b`));
 if(relative)return canonicalRelative(relative[1]);
 if(/\bno (?:es |seria )?para mi\b/.test(text))return;
 if(/\bpara mi(?: mism[oa])?(?:\s*$|\s*[,;.!]|\s+(?:presencial|virtual|ya te (?:dije|habia dicho))\b)/.test(text))return 'self';
 // "Soy la mamá/padre de un niño..." describes the contact, not the patient.
 if(/\b(?:soy|somos) (?:la |el )?(?:mama|madre|papa|padre|tutor|tutora|abuelo|abuela) de (?:un|una|mi) (?:nino|nina|hijo|hija|adolescente|menor|bebe)\b/.test(text))return 'other';
 const possessive=text.match(new RegExp(`\\bmi (${relativeWords})\\b`));
 if(possessive){
  const kin=canonicalRelative(possessive[1]);
  const start=text.indexOf(possessive[0]);
  const after=text.slice(start,start+90);
  const coupleAmbiguity=kin==='pareja'&&/\b(?:terapia|consulta|sesion|taller)\s+de\s+pareja\b|\bcomo pareja\b/.test(text);
  const joinedPatient=/\by yo\b/.test(after);
  if(!coupleAmbiguity&&!joinedPatient&&patientNeed.test(after))return kin;
 }
 return;
}
export const explicitlyExternalVisit = (text:string) =>
  /\b(?:otro centro|otro consultorio|otra clinica|fuera de senses|en otro lugar)\b/.test(normalize(text));
/** Declaración de atención en otro centro, sin pregunta ni referencia a otro paciente. */
export function externalCareStatement(text:string):boolean {
  const normalized=normalize(text);
  return explicitlyExternalVisit(text) &&
    /\b(?:atendi\w*|recibi\w*|evaluaron|terapia|consulta|sesion|fui|fue|vengo|era|referia)\b/.test(normalized) &&
    !isConcreteQuestion(text);
}
export function externalCareAboutContact(text:string, patientSubject?:string):boolean {
  const normalized=normalize(text);
  return !!patientSubject && patientSubject!=='self' &&
    /\b(?:yo|me atendi|recibi|vengo de|fui)\b/.test(normalized) &&
    !/\b(?:fue|recibio|se atendio)\b/.test(normalized);
}
export function visitAnswer(text:string):Advice['visit'] {
 const literal=normalize(text);
 // The caller must have asked about SENSES. Do not infer continuity from external care.
 if (/[?¿]/.test(text) || explicitlyExternalVisit(literal)) return;
 if (/^ya (?:te dije que )?(?:si )?(?:recibio|recibi|recibimos) (?:una\b|atencion\b|terapia\b|una sesion\b|el mes pasado\b)/.test(literal)) return 'returning';
 const s=compactAnswer(text);
 if(/^(?:es para (?:el|ella) )?es (?:su |la )?primera vez que (?:va|voy|asiste|asisto) a (?:terapia|consulta)$/.test(s))return 'new';
 if(/^(?:(?:es|seria) )?(?:(?:mi|su|la) )?(?:primera|priemra)(?: vez| consulta| atencion)?$/.test(s)||/^(?:no|nunca|no nunca|jamas|todavia no|aun no|aun no he ido)$/.test(s))return 'new';
 if(/^(?:si|si ya|ya me atendi|ya recib[ií] atencion|ya fui|ya he ido|ya recibio atencion|si claro|claro|por supuesto|sip)$/.test(s))return 'returning';
}
async function recoverVisit(db:Db,id:string):Promise<Advice['visit']>{
 const rows=await db.all<{role:string;content:string}>("SELECT role,content FROM messages WHERE conversation_id=? ORDER BY created_at DESC,id DESC LIMIT 40",[id]);
 let waiting=false,subject:string|undefined,answer:Advice['visit'];
 for(const row of rows.reverse()){
  if(row.role==='assistant'){waiting=asksVisit(row.content);continue;}
  if(row.role!=='user')continue;
  const next=subjectIn(normalize(row.content));
  if(next&&subject&&next!==subject)answer=undefined;
  if(next)subject=next;
  if(waiting){const found=visitAnswer(row.content);if(found)answer=found;}
  waiting=false;
 }
 return answer;
}
export interface Advice {
  externalCare?: boolean;
  callbackTicketId?: string;
  visit?:'new'|'returning'; unsure?:boolean; askedVisit?:boolean; pendingQuery?:string; patientSubject?:string;
  audience?:string; age?:number; priceConcern?:'explicit'|'undecided'; consultedService?:string;
  juniorRequested?:boolean; specializationRequested?:boolean; returningTicketId?:string; declined?:boolean; understandingOfferId?:string; understoodOfferId?:string;
  evidenceMessageId?:string; followupSentAt?:number;
}
const adviceSnapshot=Symbol('conversationAdviceRevision');
type VersionedAdvice=Advice&{[adviceSnapshot]?:number};
function versionedAdvice(value:Advice,revision:number):Advice {
  Object.defineProperty(value,adviceSnapshot,{value:revision,configurable:true});
  return value;
}
export async function advice(db:Db,id:string):Promise<Advice> {
  const row=await db.first<{metadata:string|null}>('SELECT metadata FROM conversations WHERE id=?',[id]);
  return adviceFromMetadata(row?.metadata);
}
export function adviceFromMetadata(metadata:string|null|undefined):Advice {
  const canonical=stateFromMetadata(metadata);
  if(canonical)return versionedAdvice({...canonical.recommendation},canonical.revision);
  try { const value=JSON.parse(metadata??'{}').commercialAdvice;return value&&typeof value==='object'&&!Array.isArray(value)?value:{}; } catch { return {}; }
}
export async function saveAdvice(db:Db,id:string,state:Advice) {
  const canonical=await readConversationState(db,id);
  if(canonical){
    const committed=await saveConversationAdvice(db,id,state,undefined,(state as VersionedAdvice)[adviceSnapshot]??canonical.revision);
    if(!committed)throw new Error('Stale recommendation transition');
    for(const key of Object.keys(state))delete (state as Record<string,unknown>)[key];
    Object.assign(state,committed.recommendation);
    versionedAdvice(state,committed.revision);
    return;
  }
  await db.run("UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.commercialAdvice',json(?)) WHERE id=?",[JSON.stringify(state),id]);
}
/**
 * A short yes/no answer to the bot's own immediately previous question has a
 * deterministic meaning. This must not depend on the LLM interpreter: if the
 * interpreter is unavailable, a bare "si" would otherwise make the bot ask the
 * same question again.
 */
export async function bindPendingAnswer(db:Db,id:string,text:string,state:Advice,receivedAt?:number):Promise<Advice>{
 const canonical=await readConversationState(db,id);
 const previous=await db.first<{id:string;content:string}>("SELECT id,content FROM messages WHERE conversation_id=? AND role='assistant' AND created_at<? ORDER BY created_at DESC,id DESC LIMIT 1",[id,receivedAt??Number.MAX_SAFE_INTEGER]);
 const normalized=normalize(text);
 let changed=false;
 const external=explicitlyExternalVisit(text)&&
   (/\b(?:atendi\w*|recibi\w*|evaluaron|terapia|consulta|sesion|fui|fue|vengo|era|referia)\b/.test(normalized)||!!previous&&asksVisit(previous.content));
 const aboutContact=externalCareAboutContact(text,state.patientSubject);
 const correction=/\b(?:en realidad|me referia|no era|no fue|me equivoque)\b/.test(normalized);
 if(external&&!aboutContact&&!isConcreteQuestion(text)){
  state.externalCare=true;
  if(/\b(?:no|nunca) (?:en )?senses\b/.test(normalized))state.visit='new';
  else if(correction)delete state.visit;
  changed=true;
 }else if(correction&&/\ben senses\b/.test(normalized)&&/\b(?:atendi\w*|recibi\w*|fui|fue|era)\b/.test(normalized)&&!isConcreteQuestion(text)){
  state.externalCare=false;state.visit='returning';changed=true;
 }
 if(!previous){if(changed)await saveAdvice(db,id,state);return state;}
 const pending=canonical?.pending?.messageId===previous.id?canonical.pending:undefined;
 const answer=compactAnswer(text);
 if(!state.patientSubject&&(pending?.kind==='recipient'||asksRecipientQuestion(previous.content)||asksRecipientChoice(previous.content))){
  const kind=shortAnswerKind(text);
  const relative=answer.match(/\b(?:para )?mi (hijo|hija|ijo|hja|pareja|madre|padre|hermano|hermana)\b/)??answer.match(relativeAnswer);
  if(kind==='yes'&&!/\botra persona\b/.test(answer)){state.patientSubject='self';changed=true;}
  else if(kind==='no'||/\botra persona\b/.test(answer)){state.patientSubject='other';changed=true;}
  else if(relative){state.patientSubject=canonicalRelative(relative[1]);changed=true;}
 }
 if(!state.visit&&(pending?.kind==='visit'||asksVisit(previous.content))){
  const visit=visitAnswer(text);
  if(visit){state.visit=visit;changed=true;}
 }
 if(pending?.kind==='service_scope'&&pending.patientId===canonical?.patient.id&&
   pending.offerId&&pending.offerId===state.understandingOfferId&&shortAnswerKind(text)==='yes'){
  state.understoodOfferId=pending.offerId;changed=true;
 }
 if(changed)await saveAdvice(db,id,state);
 return state;
}
export const visitQuestion='¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊';
export const recipientQuestion='¿La atención sería para ti? 😊';
export const recipientClarification='Para confirmar: ¿la atención es para ti o para otra persona? 😊';
const asksRecipientQuestion=(text:string)=>normalize(text).includes('la atencion seria para ti');
const asksRecipientChoice=(text:string)=>normalize(text).includes('la atencion es para ti o para otra persona');
export function visitQuestionFor(state:Advice):string {
 if(state.patientSubject==='self')return visitQuestion;
 const relatives:Record<string,string>={hijo:'tu hijo',hija:'tu hija',pareja:'tu pareja',madre:'tu madre',padre:'tu padre',hermano:'tu hermano',hermana:'tu hermana'};
 const relative=relatives[state.patientSubject??''];
 if(relative)return `¿${relative.charAt(0).toUpperCase()+relative.slice(1)} ya ha recibido atención en SENSES o sería su primera consulta? 😊`;
 // Un sujeto presente pero no reconocido nunca debe devolver la pregunta de destinatario:
 // ese era el bucle observado en producción.
 return state.patientSubject?'¿La persona que recibirá la atención ya se atendió en SENSES o sería su primera consulta? 😊':recipientQuestion;
}
/**
 * Pregunta para quién es la atención sin repetir nunca el mismo texto:
 * el primer intento pregunta directo, el segundo reformula como elección y el
 * tercero continúa con un supuesto explícito y recuperable para no estancarse.
 */
export async function recipientStep(db:Db,id:string,state:Advice):Promise<{question?:string;reason:string}>{
 if(state.patientSubject)return {reason:'recipient_known'};
 const previous=await db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
 const content=previous?.content??'';
 if(asksRecipientChoice(content)){
  state.patientSubject='self';await saveAdvice(db,id,state);
  return {reason:'recipient_assumed'};
 }
 return asksRecipientQuestion(content)?{question:recipientClarification,reason:'recipient_clarification'}:{question:recipientQuestion,reason:'recipient_missing'};
}

/** Advance only a request for care or an answer to a pending commercial question. */
export async function firstAttentionStep(db:Db,id:string,text:string,state:Advice,understanding?:ConversationUnderstanding):Promise<{question?:string;query?:string;reason:string;priorService?:string}|null>{
 const s=normalize(text);
 if(state.declined)return null;
 if(state.visit==='returning'){
  const canonical=await readConversationState(db,id);
  const returning=normalizeServiceTypos(text);
  const requested=returning.replace(/\b(?:tuvo|tomo|recibio|hizo) (?:una|1) sesion de evaluacion\b/g,'');
  const priorService=priorServiceMention(text);
  if(canonical?.owner.kind==='team'||canonical?.proposal||/\b(?:paquete|pareja|familiar|evaluacion|lenguaje)\b/.test(requested))return null;
  if(!isConcreteQuestion(text)||/\b(?:precio|costo|tarifa|cuanto cuesta)\b/.test(s)){
    if(/\b(?:retomar|continuar|atendi\w*|recibi\w*|sesion|consulta|precio|costo|tarifa|cuanto cuesta|cita)\b/.test(returning)||understanding?.answeredField==='visit'||canonical?.pending?.kind==='visit')
      return {query:'consulta o sesion regular',reason:'returning_consultation',priorService};
  }
  return null;
 }
 if(state.externalCare&&/\b(?:no conozco|desconozco|no se como funcionan)\b.{0,35}\bpaquetes?\b/.test(s)){
  return {question:'Puedo explicarte cuántas sesiones incluye cada paquete y para qué servicio aplica. Si prefieres orientación antes de elegir, también está la Consulta o sesión regular. ¿Qué servicio te interesa? 😊',reason:'external_package_guidance'};
 }
 if(/\b(?:no se|no tengo claro|no sabemos) que (?:tipo de )?(?:terapia|servicio|atencion)\b/.test(s)){
  return {question:'Si todavía no sabes qué terapia necesitas, puedes empezar con una Consulta o sesión regular para conversar con un psicólogo y recibir orientación sobre los siguientes pasos. 😊',reason:'care_orientation'};
 }
 if(understanding?.intent==='ambiguous')return null;
 const previous=await db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
 const acceptsAlternative=/^(?:si|si por favor|claro|muestrame)[.!\s]*$/.test(s)&&/\b(?:alternativas|opcion (?:economica|de menor precio))\b/.test(normalize(previous?.content??''));
 const concern=understanding?.facts.priceConcern;
 const newPriceConcern=concern?.messageId===understanding?.messageId&&concern?.value==='explicit'&&validPriceConcernFact(concern.value,concern.evidence??text);
 if(newPriceConcern||explicitPriceConcern(text)||(!understanding&&acceptsAlternative)){
  state.juniorRequested=true;state.specializationRequested=false;state.pendingQuery='consulta sesion regular junior';
  await saveAdvice(db,id,state);
  return {query:state.pendingQuery,reason:'lower_price_requested'};
 }
 // A direct price question for the generic first-attention service must be
 // answered, not hidden behind another question. Specific services stay with
 // the informative/LLM path so the regular consultation is not imposed.
 const asksPrice=/\b(?:cuanto|cuanta|precio|costo|tarifa|valor)\b/.test(s)&&
  !/\b(?:pareja|familiar|evaluacion|paquete|terapia|lenguaje|psicopedagog|certificado|informe|nino|nina|adolescente)\b/.test(s);
 if(asksPrice && state.externalCare && state.patientSubject && !state.visit && !state.unsure &&
    !state.juniorRequested && !state.specializationRequested && !state.consultedService){
  return {query:'consulta sesion regular senior',reason:'external_price_inquiry'};
 }
 if(asksPrice&&state.patientSubject&&(state.visit||state.unsure)){
  // A price question after a quote was already presented must repeat the
  // authoritative snapshot, not send the customer back to "I need to confirm".
  const active=await db.first<{name:string}>("SELECT o.name FROM commercial_quotes q JOIN commercial_offers o ON o.id=q.offer_id WHERE q.conversation_id=? AND q.status='presented' ORDER BY q.created_at DESC,q.id DESC LIMIT 1",[id]);
  if(active)return {query:active.name,reason:'price_repeat'};
  if(!state.juniorRequested&&!state.specializationRequested){
   state.pendingQuery='consulta sesion regular senior';
   await saveAdvice(db,id,state);
   return {query:state.pendingQuery,reason:'price_requested'};
  }
 }
 if(understanding?.intent==='information')return null;
 if(understanding?.action&&understanding.action.kind!=='none')return null;
 // A real question stays informational; a statement such as "mi hijo tiene
 // problemas y no sé a dónde llevarlo" must still identify the patient.
 if(!understanding&&(/[?¿]/.test(s)||(!subjectIn(s)&&/\b(explica|explicame|como|donde|horario|incluye|consiste|humano|asesor|cancelar|reprogramar|paquete|pareja|familiar)\b/.test(s))))return null;
 const request=/\b(?:quiero|necesito|busco|quisiera)\b.{0,60}\b(?:atencion|consulta|sesion|ansiedad|depresion|terapia)\b/.test(s)||/\b(?:atencion para|para depresion|para ansiedad)\b/.test(s);
 const answer=!!state.pendingQuery&&(shortAnswerKind(text)!==undefined||/^(?:(?:es |seria )?(?:mi |la )?primera(?: vez| consulta| atencion)?|son para mi|para mi (?:hijo|hija)|no se)[.!\s]*$/.test(compactAnswer(text)));
 const contextualAnswer=understanding?.intent==='care_request'||(understanding?.intent==='answer'&&['recipient','visit'].includes(understanding.answeredField));
 if(understanding?!contextualAnswer:!request&&!answer&&!subjectIn(s))return null;
 if(!state.patientSubject){
  const detected=subjectIn(s);
  if(detected){state.patientSubject=detected;await saveAdvice(db,id,state);}
 }
 const canonical=await readConversationState(db,id);
 if(canonical?!!canonical.proposal:await db.first("SELECT id FROM commercial_quotes WHERE conversation_id=? AND status IN ('presented','accepted') LIMIT 1",[id]))return null;
 state.pendingQuery='consulta sesion regular senior';
 await saveAdvice(db,id,state);
 if(!state.patientSubject){
  const recipient=await recipientStep(db,id,state);
  if(recipient.question)return {question:recipient.question,reason:recipient.reason};
 }
 if(!state.visit&&!state.unsure)return {question:visitQuestionFor(state),reason:'visit_missing'};
 return {query:state.pendingQuery,reason:'ready_for_quote'};
}
export const commercialGuidance=`Regla comercial prioritaria: Junior, Senior y Máster son categorías INTERNAS. Nunca menciones esos nombres al cliente ni describas la oferta inicial como de especialización media o intermedia, aunque aparezcan en documentos o mensajes anteriores. Primera oferta: Consulta o sesión regular, tarifa interna Senior. Solo si hay una objeción económica explícita o pide una opción más económica, consulta la tarifa Junior y preséntala como una consulta de menor precio, siempre que corresponda al paciente. Si solicita mayor especialización, consulta Máster y explica que puede atenderlo un profesional de mayor especialización; comunica únicamente el precio real del catálogo, sin asumir que es superior. No infieras presupuesto por el nombre, forma de escribir o datos personales. El resumen registra hechos comerciales, no etiquetas personales. El silencio no prueba rechazo por precio. Si dice que lo pensará, no presiones ni ofrezcas una tarifa menor; deja la puerta abierta a resolver dudas. Pregunta si el PACIENTE recibió atención antes; conocer la marca no equivale a ser continuador. Si declara atención previa en SENSES, reconoce al continuador aunque no haya historial en el chat. Informa y permite contratar Consulta o sesión regular con tarifa vigente; ofrece como alternativa una llamada personalizada con el psicólogo especializado del Call Center. No derives por ser continuador ni registres llamada sin solicitud explícita o elección contextual. Reutiliza datos confirmados y explica solo el dato necesario que falta. No inventes acceso a una historia clínica. Informar sobre un servicio distinto no obliga a recomendarlo ni a contratarlo. Para nuevos o indecisos, la recomendación inicial sigue siendo la consulta regular. Un paquete específicamente solicitado puede contratarse tras explicar y confirmar su alcance. Respeta las validaciones del catálogo y quoteService. No inventes precios, capacidades, disponibilidad ni descuentos.`;

/** Evidence comes from actual customer messages, never a model-supplied profile. */
export async function observeAdvice(db:Db,id:string,text:string):Promise<Advice> {
  const state=await advice(db,id),s=normalize(text).replace(/[\u00bf?\u00a1!,]/g," ").replace(/\s+/g," ").trim();
  let subject=subjectIn(normalize(text));
  if(!subject&&!state.patientSubject){
    const history=await db.all<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 40",[id]);
    for(const message of history){subject=subjectIn(normalize(message.content));if(subject)break;}
  }
  if(subject&&state.patientSubject&&subject!==state.patientSubject){
    delete state.visit;delete state.externalCare;delete state.callbackTicketId;delete state.age;delete state.audience;delete state.understoodOfferId;delete state.understandingOfferId;delete state.juniorRequested;delete state.specializationRequested;delete state.unsure;
  }
  if(subject)state.patientSubject=subject;
 if(externalCareStatement(text)&&!externalCareAboutContact(text,state.patientSubject))state.externalCare=true;
 const canonical=await readConversationState(db,id);
 const recoveredVisit=!state.visit&&!canonical?.patientChangedMessageId?await recoverVisit(db,id):undefined;
  if(recoveredVisit)state.visit=recoveredVisit;
  if((subject||recoveredVisit)&&state.visit==='new'&&!state.pendingQuery)state.pendingQuery='consulta sesion regular senior';
  const last=await db.first<{id:string}>("SELECT id FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  const audience=audienceRequest(text);
  if(audience.audience)state.audience=audience.audience;
  if(audience.age!==undefined)state.age=audience.age;
  if(state.age===undefined && /^\d{1,3}(?:\s+anos)?[.!]?$/.test(s) && /edad/.test((await db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",[id]))?.content??''))state.age=parseInt(s,10);
  if(/\b(primera (?:vez|consulta|atencion)|(?:soy|somos|es) nuev[oa]s?|nunca (?:he|ha|hemos) (?:ido|recibido|llevado)|no (?:he|ha|hemos) (?:ido|recibido|llevado)|no (?:soy|somos|es|era|he sido|ha sido) (?:un |una )?(?:paciente|cliente))\b/.test(s))state.visit='new';
  else if(!explicitlyExternalVisit(s)&&/\ben senses\b/.test(s)&&/\b(ya (?:he|ha|hemos) (?:recibido|llevado|tenido) (?:atencion|terapia|sesiones|consultas?|un paquete)|ya (?:he|ha|hemos) ido|(?:me atendi|se atendio|me atendieron|nos atendimos)|(?:soy|es|somos|era|fui|fue|he sido|ha sido) (?:un |una )?(?:paciente|cliente)|ya (?:fui|fue|fuimos)|ya (?:recibi|recibio|lleve|llevo) (?:atencion|terapia|sesiones|un paquete))\b/.test(s))state.visit='returning';
  if(/^(?:mmm )?no se[.!]*$/.test(s)||/\b(?:no se|no sabe|no tenemos claro|no tengo claro) que (?:tipo de )?(?:terapia|servicio|atencion)\b/.test(s))state.unsure=true;
  if(explicitPriceConcern(text)){state.priceConcern='explicit';state.juniorRequested=true;state.specializationRequested=false;}
  else if(/\b(lo (?:voy a )?pensar[eé]?|lo pensare|ah ya gracias)\b/.test(s))state.priceConcern='undecided';
  if(/\b(junior)\b/.test(s) && !/\bno\b/.test(s))state.juniorRequested=true;
  if(/\b(mayor (?:grado de )?especializacion|mas especializad[oa]|mas experiencia|mas experto|mayor experiencia|master)\b/.test(s)&&!/\bno (?:quiero|necesito|busco)\b/.test(s)){state.specializationRequested=true;state.juniorRequested=false;}
  if(/\b(menor (?:precio|costo)|mas (?:barato|economico))\b/.test(s))state.specializationRequested=false;
  const commercialIntent=s.replace(/\bno (?:quiero|deseo) (?:una |la )?llamada\b/g,'');
  if(/\b(no (?:quiero|deseo|me interesa)|no me (?:escribas|contactes)|no (?:me )?(?:envien|manden)|ya no|dejar de recibir)\b/.test(commercialIntent))state.declined=true;
  if(/\b(quiero continuar|si me interesa|si quiero contratar)\b/.test(s))state.declined=false;
  const previous=await db.first<{tool_calls:string|null}>("SELECT tool_calls FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  // A yes only answers a specific, server-generated question in the immediately preceding turn.
  let calls:Array<{toolName:string;status?:string;offerId?:string}>=[];try{calls=JSON.parse(previous?.tool_calls??'[]');}catch{}
  if(!canonical&&state.understandingOfferId && calls.some(c=>c.status==='package_understanding_required') && /^(si|si lo conozco|si conozco el paquete|si entiendo|lo conozco|ya lo conozco|si deseo continuar)[.!\s]*$/.test(s.replace(/,/g,'')))state.understoodOfferId=state.understandingOfferId;
  if(last)state.evidenceMessageId=last.id;
  await saveAdvice(db,id,state);
  return state;
}

export function adviceSummary(s:Advice):string {
  return [s.visit==='new'?'Primera atención (declarada)':s.visit==='returning'?'Atenciones previas (declaradas)':'Antecedentes de atención por confirmar',
    s.consultedService?`Servicio consultado: ${s.consultedService}`:null,
    s.priceConcern==='explicit'?'Objeción al precio expresada':s.priceConcern==='undecided'?'Decisión pendiente':null,
    s.specializationRequested?'Solicita mayor especialización':null,
    s.returningTicketId?'Continuador derivado al call center':null,
    s.followupSentAt?'Sin respuesta después de propuesta; seguimiento enviado':null].filter(Boolean).join(' · ');
}

/** Regular consultations with no age restriction retain their explicitly approved audiences. */
export function adviceAudience(offer:Offer,state:Advice) {
  const request={audience:state.audience,age:state.age};
  if(regular(offer)&&offer.age_min==null&&offer.age_max==null )return audienceStatus(offer,{audience:state.audience});
  return audienceStatus(offer,request);
}

/** Server-side recommendation; an LLM cannot substitute a package for first attention. */
export async function recommend(repo:CommerceRepo,id:string,query:string) {
  const state=await advice(repo.db,id);
  const latest=await repo.db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  const s=normalize(latest?.content??'');
  const category=state.visit==='returning'?'senior':state.specializationRequested?'master':state.juniorRequested?'junior':'senior';
  const namedService=/\b(evaluacion|paquete|terapia|pareja|familiar|informe|certificado|lenguaje|orientacion|psicopedagog|consulta|sesion regular)\b/.test(normalize(query));
  const informationOnly=/\b(otros|que servicios|cuales servicios|muestrame|catalogo|lista|informacion|en que consiste|que incluye|cuantas|ofrecen|tienen)\b/.test(s);
  // Information is unrestricted. Only generic guidance redirects to the first consultation.
  if(namedService||informationOnly||state.visit==='returning')return {query:/^(?:otros(?: servicios)?|\*)$/.test(normalize(query))?'*':query,state,category};
  const explicitPackage=/\b(paquete|6 sesiones|8 sesiones)\b/.test(s)||!!state.understoodOfferId;
  if(!state.unsure&&explicitPackage)return {query,state,category};
  if(!state.visit && !state.juniorRequested&&!state.unsure){
    state.askedVisit=true;state.pendingQuery=query;await saveAdvice(repo.db,id,state);
    const recipient=await recipientStep(repo.db,id,state);
    return recipient.question?{query,state,message:recipient.question}:{query:'consulta sesion regular',state,category};
  }
  return {query:'consulta sesion regular',state,category};
}

export async function quoteAdvice(repo:CommerceRepo,id:string,offer:Offer):Promise<{error:string;message:string}|null> {
  const state=await advice(repo.db,id);
  if(state.visit==='returning'&&(!regular(offer)||normalize(offer.category)!=='senior'))
    return {error:'continuation_regular_only',message:'Para retomar por aquí puedo preparar una propuesta de Consulta o sesión regular. También puedes solicitar orientación personalizada del Call Center.'};
  if(!/\bpaquete\b/.test(normalize(offer.name))&&/\b(pareja|familiar)\b/.test(normalize(offer.name))){
    const last=await repo.db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
    const request=normalize(last?.content??'');
    if(state.understoodOfferId===offer.id)return null;
    if(!/\bno\b/.test(request)&&/\b(ambos|ambas|l[oa]s (?:dos|2)|nosotr[oa]s(?: (?:dos|2))?|mi pareja y yo|yo y mi pareja|junt[oa]s|terapia de pareja|terapia familiar)\b/.test(request)){
      state.understoodOfferId=offer.id;await saveAdvice(repo.db,id,state);return null;
    }
    return {error:'participants_clarification_required',message:'Claro 💙. ¿Buscas una sesión para ti, para conversar sobre lo que estás viviendo con tu pareja, o desean asistir los dos?'};
  }
  const tier=normalize(offer.category);
  const allowed=state.visit==='returning'?'senior':state.specializationRequested?'master':state.juniorRequested?'junior':'senior';
  if(['senior','junior','master'].includes(tier)&&tier!==allowed)return {error:'first_consultation_required',message:'Revisemos primero la Consulta o sesión regular. Si buscas otro servicio, puedo mostrarte las opciones del catálogo.'};
  if(regular(offer)) {
    if(normalize(offer.category)==='senior'){
      if(state.visit||state.unsure)return null;
      state.askedVisit=true;state.pendingQuery='consulta sesion regular senior';await saveAdvice(repo.db,id,state);
      return {error:'visit_required',message:(await recipientStep(repo.db,id,state)).question??visitQuestionFor(state)};
    }
    if(tier==='junior'&&state.juniorRequested)return state.age===undefined&&(offer.age_min!=null||offer.age_max!=null)?{error:'patient_age_required',message:'¿Qué edad tiene el paciente? Así puedo comprobar si la consulta de menor precio corresponde a su edad.'}:null;
    if(tier==='master'&&state.specializationRequested)return null;
    return {error:'first_consultation_required',message:'Como primera opción, revisemos la Consulta o sesión regular. Si buscas otro servicio, puedo mostrarte las opciones del catálogo.'};
  }
  if(state.understoodOfferId===offer.id)return null;
  const last=await repo.db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  const request=normalize(last?.content??'');
  const requested=/\b(paquete|6 sesiones|8 sesiones|evaluacion psicologica)\b/.test(request);
  if(!regular(offer)&&/\bpaquete\b/.test(normalize(offer.name))){
    state.understandingOfferId=offer.id;await saveAdvice(repo.db,id,state);
    return {error:'package_understanding_required',message:`${offer.name}\n${publicDescription(offer.description,offer.category)}${offer.sessions?`\nIncluye ${offer.sessions} sesiones.`:''}\n¿Conoces en qué consiste este paquete y deseas que prepare la propuesta? Si necesitas orientación para elegir, podemos revisar la Consulta o sesión regular.`};
  }
  if(!requested&&state.understandingOfferId!==offer.id){
    state.pendingQuery='consulta sesion regular senior';state.askedVisit=!state.visit;await saveAdvice(repo.db,id,state);
    if(state.visit)return {error:'first_consultation_required',message:'Como primera opción, podemos revisar la Consulta o sesión regular. ¿Quieres que te presente la propuesta? 😊'};
    const recipient=await recipientStep(repo.db,id,state);
    return {error:'first_consultation_required',message:`Como primera opción, podemos revisar la Consulta o sesión regular. ${recipient.question??visitQuestionFor(state)}`};
  }
  state.understandingOfferId=offer.id;await saveAdvice(repo.db,id,state);
  return {error:'package_understanding_required',message:`${offer.name}\n${publicDescription(offer.description,offer.category)}${offer.sessions?`\nIncluye ${offer.sessions} sesiones.`:''}\n¿Conoces en qué consiste este servicio y deseas contratarlo directamente? Si no tienes claro qué necesitas, podemos comenzar con la Consulta o sesión regular.`};
}
