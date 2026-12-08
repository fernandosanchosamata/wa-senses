import { Db } from '../db/client';
import type { Offer, CommerceRepo } from './repo';
import { audienceRequest, audienceStatus } from './audience';
import { publicDescription } from './public-offers';
import type { ConversationUnderstanding } from './understanding';

export const normalize = (s:string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const regular = (o:Pick<Offer,'name'>) => normalize(o.name)==='consulta o sesion regular';
export const askDoubtPrompt='Claro 😊. ¿Qué te gustaría aclarar?';
export const doubtsClearedPrompt='Perfecto 💙. Si más adelante surge otra duda, puedes escribirme por aquí.';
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
const questionStarters=/^(?:(?:a|y|pero|entonces|oye|hola|disculpa|disculpe)\s+)?(?:por ?que|porque|para que|que|cual|quien|como|cuando|donde|cuanto|cuanta|cuantos|cuantas|hay|puedo|podria|tienen|tienes|seria|incluye|sirve|funciona|dime|explica|explicame|necesito saber|quisiera saber|me gustaria saber)\b/;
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
export function subjectIn(s:string):string|undefined {
 const relative=s.match(/\bpara mi (hijo|hija|pareja|madre|padre|hermano|hermana)\b/);
 if(relative)return relative[1];
 if(/\bno (?:es |seria )?para mi\b/.test(s))return;
 if(/\bpara mi(?: mism[oa])?(?:\s*$|\s*[,;.!]|\s+(?:presencial|virtual|ya te (?:dije|habia dicho))\b)/.test(s))return 'self';
}
function visitAnswer(text:string):Advice['visit'] {
 const s=normalize(text).replace(/[.!]/g,'').trim();
 if(/^(?:(?:es|seria) )?(?:(?:mi|su|la) )?primera(?: vez| consulta| atencion)?$/.test(s)||/^(?:no|nunca|no nunca)$/.test(s))return 'new';
 if(/^(?:si|si ya|ya me atendi|ya recib[ií] atencion)$/.test(s))return 'returning';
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
  visit?:'new'|'returning'; unsure?:boolean; askedVisit?:boolean; pendingQuery?:string; patientSubject?:string;
  audience?:string; age?:number; priceConcern?:'explicit'|'undecided'; consultedService?:string;
  juniorRequested?:boolean; specializationRequested?:boolean; returningTicketId?:string; declined?:boolean; understandingOfferId?:string; understoodOfferId?:string;
  evidenceMessageId?:string; followupSentAt?:number;
}
export async function advice(db:Db,id:string):Promise<Advice> {
  const row=await db.first<{metadata:string|null}>('SELECT metadata FROM conversations WHERE id=?',[id]);
  return adviceFromMetadata(row?.metadata);
}
export function adviceFromMetadata(metadata:string|null|undefined):Advice {
  try { const value=JSON.parse(metadata??'{}').commercialAdvice;return value&&typeof value==='object'&&!Array.isArray(value)?value:{}; } catch { return {}; }
}
export async function saveAdvice(db:Db,id:string,state:Advice) {
  await db.run("UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.commercialAdvice',json(?)) WHERE id=?",[JSON.stringify(state),id]);
}
export const visitQuestion='¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊';
export function visitQuestionFor(state:Advice):string {
  if(state.patientSubject==='self')return visitQuestion;
  const relatives:Record<string,string>={hijo:'tu hijo',hija:'tu hija',pareja:'tu pareja',madre:'tu madre',padre:'tu padre',hermano:'tu hermano',hermana:'tu hermana'};
  const relative=relatives[state.patientSubject??''];
  return relative?`¿${relative.charAt(0).toUpperCase()+relative.slice(1)} ya ha recibido atención en SENSES o sería su primera consulta? 😊`:state.patientSubject==='other'?'¿La persona que recibirá la atención ya se atendió en SENSES o sería su primera consulta? 😊':'¿La atención sería para ti? 😊';
}

/** Advance only a request for care or an answer to a pending commercial question. */
export async function firstAttentionStep(db:Db,id:string,text:string,state:Advice,understanding?:ConversationUnderstanding):Promise<{question?:string;query?:string;reason:string}|null>{
 const s=normalize(text);
 if(state.visit==='returning'||state.declined)return null;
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
 if(asksPrice&&!state.juniorRequested&&!state.specializationRequested&&state.patientSubject&&(state.visit||state.unsure)&&
  !(await db.first("SELECT id FROM commercial_quotes WHERE conversation_id=? AND status IN ('presented','accepted') LIMIT 1",[id]))){
  state.pendingQuery='consulta sesion regular senior';
  await saveAdvice(db,id,state);
  return {query:state.pendingQuery,reason:'price_requested'};
 }
 if(understanding?.intent==='information')return null;
 if(understanding?.action&&understanding.action.kind!=='none')return null;
 if(!understanding&&(/[?¿]/.test(s)||/\b(explica|explicame|como|donde|horario|incluye|consiste|humano|asesor|cancelar|reprogramar|paquete|pareja|familiar)\b/.test(s)))return null;
 const request=/\b(?:quiero|necesito|busco|quisiera)\b.{0,60}\b(?:atencion|consulta|sesion|ansiedad|depresion|terapia)\b/.test(s)||/\b(?:atencion para|para depresion|para ansiedad)\b/.test(s);
 const answer=!!state.pendingQuery&&(/^(?:si|no|(?:es |seria )?(?:mi |la )?primera(?: vez| consulta| atencion)?|para mi|es para mi|son para mi|para mi (?:hijo|hija)|no se)[.!\s]*$/.test(s));
 const contextualAnswer=understanding?.intent==='care_request'||(understanding?.intent==='answer'&&['recipient','visit'].includes(understanding.answeredField));
 if(understanding?!contextualAnswer:!request&&!answer&&!subjectIn(s))return null;
 if(await db.first("SELECT id FROM commercial_quotes WHERE conversation_id=? AND status IN ('presented','accepted') LIMIT 1",[id]))return null;
 state.pendingQuery='consulta sesion regular senior';
 await saveAdvice(db,id,state);
 if(!state.patientSubject)return {question:'¿La atención sería para ti? 😊',reason:'recipient_missing'};
 if(!state.visit&&!state.unsure)return {question:visitQuestionFor(state),reason:'visit_missing'};
 return {query:state.pendingQuery,reason:'ready_for_quote'};
}
export const commercialGuidance=`Regla comercial prioritaria: Junior, Senior y Máster son categorías INTERNAS. Nunca menciones esos nombres al cliente ni describas la oferta inicial como de especialización media o intermedia, aunque aparezcan en documentos o mensajes anteriores. Primera oferta: Consulta o sesión regular, tarifa interna Senior. Solo si hay una objeción económica explícita o pide una opción más económica, consulta la tarifa Junior y preséntala como una consulta de menor precio, siempre que corresponda al paciente. Si solicita mayor especialización, consulta Máster y explica que puede atenderlo un profesional de mayor especialización; comunica únicamente el precio real del catálogo, sin asumir que es superior. No infieras presupuesto por el nombre, forma de escribir o datos personales. El resumen registra hechos comerciales, no etiquetas personales. El silencio no prueba rechazo por precio. Si dice que lo pensará, no presiones ni ofrezcas una tarifa menor; deja la puerta abierta a resolver dudas. Pregunta si el PACIENTE recibió atención antes; conocer la marca no equivale a ser continuador. Si es o fue cliente, deriva inmediatamente al call center mediante handoffHuman (si el estado ya contiene returningTicketId, la derivacion ya fue registrada y no debes repetir avisos); no cotices, negocies, apliques descuentos ni pidas aceptar una propuesta. El equipo decide sus promociones. Puedes seguir respondiendo información complementaria de cualquier servicio, sin negociar el caso de un continuador. Informar sobre un servicio distinto no obliga a recomendarlo ni a contratarlo. Para nuevos o indecisos, la recomendación inicial sigue siendo la consulta regular. Un paquete específicamente solicitado puede contratarse tras explicar y confirmar su alcance. Respeta las validaciones del catálogo y quoteService. No inventes precios, capacidades, disponibilidad ni descuentos.`;

/** Evidence comes from actual customer messages, never a model-supplied profile. */
export async function observeAdvice(db:Db,id:string,text:string):Promise<Advice> {
  const state=await advice(db,id),s=normalize(text).replace(/[\u00bf?\u00a1!,]/g," ").replace(/\s+/g," ").trim();
  let subject=subjectIn(normalize(text));
  if(!subject&&!state.patientSubject){
    const history=await db.all<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 40",[id]);
    for(const message of history){subject=subjectIn(normalize(message.content));if(subject)break;}
  }
  if(subject&&state.patientSubject&&subject!==state.patientSubject){
    delete state.visit;delete state.age;delete state.audience;delete state.understoodOfferId;delete state.understandingOfferId;delete state.juniorRequested;delete state.specializationRequested;delete state.unsure;
  }
  if(subject)state.patientSubject=subject;
  const recoveredVisit=!state.visit?await recoverVisit(db,id):undefined;
  if(recoveredVisit)state.visit=recoveredVisit;
  if((subject||recoveredVisit)&&state.visit==='new'&&!state.pendingQuery)state.pendingQuery='consulta sesion regular senior';
  const last=await db.first<{id:string}>("SELECT id FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  const audience=audienceRequest(text);
  if(audience.audience)state.audience=audience.audience;
  if(audience.age!==undefined)state.age=audience.age;
  if(state.age===undefined && /^\d{1,3}(?:\s+anos)?[.!]?$/.test(s) && /edad/.test((await db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",[id]))?.content??''))state.age=parseInt(s,10);
  if(/\b(primera (?:vez|consulta|atencion)|(?:soy|somos|es) nuev[oa]s?|nunca (?:he|ha|hemos) (?:ido|recibido|llevado)|no (?:he|ha|hemos) (?:ido|recibido|llevado)|no (?:soy|somos|es|era|he sido|ha sido) (?:un |una )?(?:paciente|cliente))\b/.test(s))state.visit='new';
  else if(/\b(ya (?:he|ha|hemos) (?:recibido|llevado|tenido) (?:atencion|terapia|sesiones|consultas?|un paquete)|ya (?:he|ha|hemos) ido|ya (?:me|se) (?:atendio|atendieron)|(?:soy|es|somos|era|fui|fue|he sido|ha sido) (?:un |una )?(?:paciente|cliente)|ya (?:fui|fue|fuimos)|ya (?:recibi|recibio|lleve|llevo) (?:atencion|terapia|sesiones|un paquete))\b/.test(s))state.visit='returning';
  if(/\b(no se|no estoy segur[oa]|no sabe|no tenemos claro|no tengo claro)\b/.test(s))state.unsure=true;
  if(explicitPriceConcern(text)){state.priceConcern='explicit';state.juniorRequested=true;state.specializationRequested=false;}
  else if(/\b(lo (?:voy a )?pensar[eé]?|lo pensare|ah ya gracias)\b/.test(s))state.priceConcern='undecided';
  if(/\b(junior)\b/.test(s) && !/\bno\b/.test(s))state.juniorRequested=true;
  if(/\b(mayor (?:grado de )?especializacion|mas especializad[oa]|mas experiencia|mas experto|mayor experiencia|master)\b/.test(s)&&!/\bno (?:quiero|necesito|busco)\b/.test(s)){state.specializationRequested=true;state.juniorRequested=false;}
  if(/\b(menor (?:precio|costo)|mas (?:barato|economico))\b/.test(s))state.specializationRequested=false;
  if(/\b(no (?:quiero|deseo|me interesa)|no me (?:escribas|contactes)|no (?:me )?(?:envien|manden)|ya no|dejar de recibir)\b/.test(s))state.declined=true;
  if(/\b(quiero continuar|si me interesa|si quiero contratar)\b/.test(s))state.declined=false;
  const previous=await db.first<{tool_calls:string|null}>("SELECT tool_calls FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  // A yes only answers a specific, server-generated question in the immediately preceding turn.
  let calls:Array<{toolName:string;status?:string;offerId?:string}>=[];try{calls=JSON.parse(previous?.tool_calls??'[]');}catch{}
  if(state.understandingOfferId && calls.some(c=>c.status==='package_understanding_required') && /^(si|si lo conozco|si conozco el paquete|si entiendo|lo conozco|ya lo conozco|si deseo continuar)[.!\s]*$/.test(s.replace(/,/g,'')))state.understoodOfferId=state.understandingOfferId;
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
  const category=state.specializationRequested?'master':state.juniorRequested?'junior':'senior';
  const namedService=/\b(evaluacion|paquete|terapia|pareja|familiar|informe|certificado|lenguaje|orientacion|psicopedagog|consulta|sesion regular)\b/.test(normalize(query));
  const informationOnly=/\b(otros|que servicios|cuales servicios|muestrame|catalogo|lista|informacion|en que consiste|que incluye|cuantas|ofrecen|tienen)\b/.test(s);
  // Information is unrestricted. Only generic guidance redirects to the first consultation.
  if(namedService||informationOnly||state.visit==='returning')return {query:/^(?:otros(?: servicios)?|\*)$/.test(normalize(query))?'*':query,state,category};
  const explicitPackage=/\b(paquete|6 sesiones|8 sesiones)\b/.test(s)||!!state.understoodOfferId;
  if(!state.unsure&&explicitPackage)return {query,state,category};
  if(!state.visit && !state.juniorRequested&&!state.unsure){
    state.askedVisit=true;state.pendingQuery=query;await saveAdvice(repo.db,id,state);
    return {query,state,message:visitQuestionFor(state)};
  }
  return {query:'consulta sesion regular',state,category};
}

export async function quoteAdvice(repo:CommerceRepo,id:string,offer:Offer):Promise<{error:string;message:string}|null> {
  const state=await advice(repo.db,id);
  if(state.visit==='returning'){
    const {handoffReturning,returningMessage}=await import('./returning');
    return {error:'returning_handoff_required',message:(await handoffReturning(repo.env,id))??returningMessage};
  }
  if(/\b(pareja|familiar)\b/.test(normalize(offer.name))){
    const last=await repo.db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
    const request=normalize(last?.content??'');
    if(state.understoodOfferId===offer.id)return null;
    if(!/\bno\b/.test(request)&&/\b(ambos|ambas|l[oa]s (?:dos|2)|nosotr[oa]s(?: (?:dos|2))?|mi pareja y yo|yo y mi pareja|junt[oa]s|terapia de pareja|terapia familiar)\b/.test(request)){
      state.understoodOfferId=offer.id;await saveAdvice(repo.db,id,state);return null;
    }
    return {error:'participants_clarification_required',message:'Claro 💙. ¿Buscas una sesión para ti, para conversar sobre lo que estás viviendo con tu pareja, o desean asistir los dos?'};
  }
  const tier=normalize(offer.category);
  const allowed=state.specializationRequested?'master':state.juniorRequested?'junior':'senior';
  if(['senior','junior','master'].includes(tier)&&tier!==allowed)return {error:'first_consultation_required',message:'Revisemos primero la Consulta o sesión regular. Si buscas otro servicio, puedo mostrarte las opciones del catálogo.'};
  if(regular(offer)) {
    if(normalize(offer.category)==='senior'){
      if(state.visit||state.unsure)return null;
      state.askedVisit=true;state.pendingQuery='consulta sesion regular senior';await saveAdvice(repo.db,id,state);
      return {error:'visit_required',message:visitQuestionFor(state)};
    }
    if(tier==='junior'&&state.juniorRequested)return state.age===undefined&&(offer.age_min!=null||offer.age_max!=null)?{error:'patient_age_required',message:'¿Qué edad tiene el paciente? Así puedo comprobar si la consulta de menor precio corresponde a su edad.'}:null;
    if(tier==='master'&&state.specializationRequested)return null;
    return {error:'first_consultation_required',message:'Como primera opción, revisemos la Consulta o sesión regular. Si buscas otro servicio, puedo mostrarte las opciones del catálogo.'};
  }
  if(state.understoodOfferId===offer.id)return null;
  const last=await repo.db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  const request=normalize(last?.content??'');
  const requested=/\b(paquete|6 sesiones|8 sesiones|evaluacion psicologica)\b/.test(request);
  if(requested&&!/\b(no|nunca)\b/.test(request)&&/\b(conozco|conocemos|se (?:de que trata|en que consiste))\b/.test(request)){
    state.understoodOfferId=offer.id;state.unsure=false;await saveAdvice(repo.db,id,state);return null;
  }
  if(!requested&&state.understandingOfferId!==offer.id){
    state.pendingQuery='consulta sesion regular senior';state.askedVisit=!state.visit;await saveAdvice(repo.db,id,state);
    return {error:'first_consultation_required',message:state.visit?'Como primera opción, podemos revisar la Consulta o sesión regular. ¿Quieres que te presente la propuesta? 😊':`Como primera opción, podemos revisar la Consulta o sesión regular. ${visitQuestionFor(state)}`};
  }
  state.understandingOfferId=offer.id;await saveAdvice(repo.db,id,state);
  return {error:'package_understanding_required',message:`${offer.name}\n${publicDescription(offer.description,offer.category)}${offer.sessions?`\nIncluye ${offer.sessions} sesiones.`:''}\n¿Conoces en qué consiste este servicio y deseas contratarlo directamente? Si no tienes claro qué necesitas, podemos comenzar con la Consulta o sesión regular.`};
}
