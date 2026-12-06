import { Db } from '../db/client';
import type { Offer, CommerceRepo } from './repo';
import { audienceRequest, audienceStatus } from './audience';
import { publicDescription } from './public-offers';

export const normalize = (s:string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const regular = (o:Pick<Offer,'name'>) => normalize(o.name)==='consulta o sesion regular';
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
export const visitQuestion='¿El paciente ya recibió atención en SENSES o sería su primera consulta? Si buscas un paquete específico que ya conoces, también puedes indicármelo.';
export const commercialGuidance=`Regla comercial prioritaria: Junior, Senior y Máster son categorías INTERNAS. Nunca menciones esos nombres al cliente ni describas la oferta inicial como de especialización media o intermedia, aunque aparezcan en documentos o mensajes anteriores. Primera oferta: Consulta o sesión regular, tarifa interna Senior. Si hay una objeción explícita al precio o pide una opción económica, consulta la tarifa Junior y preséntala como una consulta de menor precio, siempre que corresponda al paciente. Si solicita mayor especialización, consulta Máster y explica que puede atenderlo un profesional de mayor especialización; comunica únicamente el precio real del catálogo, sin asumir que es superior. No infieras presupuesto por el nombre, forma de escribir o datos personales. El resumen registra hechos comerciales, no etiquetas personales. El silencio no prueba rechazo por precio. Si dice que lo pensará, ofrece explicar alternativas sin presionar. Pregunta si el PACIENTE recibió atención antes; conocer la marca no equivale a ser continuador. Si es o fue cliente, deriva inmediatamente al call center mediante handoffHuman (si el estado ya contiene returningTicketId, la derivacion ya fue registrada y no debes repetir avisos); no cotices, negocies, apliques descuentos ni pidas aceptar una propuesta. El equipo decide sus promociones. Puedes seguir respondiendo información complementaria de cualquier servicio, sin negociar el caso de un continuador. Informar sobre un servicio distinto no obliga a recomendarlo ni a contratarlo. Para nuevos o indecisos, la recomendación inicial sigue siendo la consulta regular. Un paquete específicamente solicitado puede contratarse tras explicar y confirmar su alcance. Respeta las validaciones del catálogo y quoteService. No inventes precios, capacidades, disponibilidad ni descuentos.`;

/** Evidence comes from actual customer messages, never a model-supplied profile. */
export async function observeAdvice(db:Db,id:string,text:string):Promise<Advice> {
  const state=await advice(db,id),s=normalize(text).replace(/[\u00bf?\u00a1!,]/g," ").replace(/\s+/g," ").trim();
  const subject=s.match(/\bpara mi (hijo|hija|pareja|madre|padre|hermano|hermana)\b/)?.[1]??(/\bpara mi(?: mismo| misma)?[.!\s]*$/.test(s)?'self':undefined);
  if(subject&&state.patientSubject&&subject!==state.patientSubject){
    delete state.visit;delete state.age;delete state.audience;delete state.understoodOfferId;delete state.understandingOfferId;delete state.juniorRequested;delete state.specializationRequested;delete state.unsure;
  }
  if(subject)state.patientSubject=subject;
  const last=await db.first<{id:string}>("SELECT id FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  const audience=audienceRequest(text);
  if(audience.audience)state.audience=audience.audience;
  if(audience.age!==undefined)state.age=audience.age;
  if(state.age===undefined && /^\d{1,3}(?:\s+anos)?[.!]?$/.test(s) && /edad/.test((await db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",[id]))?.content??''))state.age=parseInt(s,10);
  if(/\b(primera (?:vez|consulta|atencion)|(?:soy|somos|es) nuev[oa]s?|nunca (?:he|ha|hemos) (?:ido|recibido|llevado)|no (?:he|ha|hemos) (?:ido|recibido|llevado)|no (?:soy|somos|es|era|he sido|ha sido) (?:un |una )?(?:paciente|cliente))\b/.test(s))state.visit='new';
  else if(/\b(ya (?:he|ha|hemos) (?:recibido|llevado|tenido) (?:atencion|terapia|sesiones|consultas?|un paquete)|ya (?:he|ha|hemos) ido|ya (?:me|se) (?:atendio|atendieron)|(?:soy|es|somos|era|fui|fue|he sido|ha sido) (?:un |una )?(?:paciente|cliente)|ya (?:fui|fue|fuimos)|ya (?:recibi|recibio|lleve|llevo) (?:atencion|terapia|sesiones|un paquete))\b/.test(s))state.visit='returning';
  if(/\b(no se|no estoy segur[oa]|no sabe|no tenemos claro|no tengo claro)\b/.test(s))state.unsure=true;
  if(/\b(esta caro|muy caro|es caro|no me alcanza|no (?:puedo|podemos) pagar|mas (?:barato|barata|economico|economica)|menor (?:precio|costo)|fuera de mi presupuesto)\b/.test(s)){state.priceConcern='explicit';state.juniorRequested=true;}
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
  if(calls.some(c=>c.toolName==='commercialFollowup'&&!!c.offerId)&&/^(si|si por favor|claro|muestrame)[.!\s]*$/.test(s))state.juniorRequested=true;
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
  if(regular(offer)&&['senior','master'].includes(normalize(offer.category))&&offer.age_min==null&&offer.age_max==null )return audienceStatus(offer,{audience:state.audience});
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
    return {query,state,message:visitQuestion};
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
  if(['senior','junior','master'].includes(tier)&&tier!==allowed)return {error:'first_consultation_required',message:'Revisemos primero la consulta regular. Si prefieres una opción de menor precio o buscas mayor especialización, puedes indicármelo para consultar la alternativa que corresponda.'};
  if(regular(offer)) {
    if(normalize(offer.category)==='senior'){
      if(state.visit||state.unsure)return null;
      state.askedVisit=true;state.pendingQuery='consulta sesion regular senior';await saveAdvice(repo.db,id,state);
      return {error:'visit_required',message:visitQuestion};
    }
    if(tier==='junior'&&state.juniorRequested)return state.age===undefined?{error:'patient_age_required',message:'¿Qué edad tiene el paciente? Así puedo comprobar si la consulta de menor precio corresponde a su edad.'}:null;
    if(tier==='master'&&state.specializationRequested)return null;
    return {error:'first_consultation_required',message:'Como primera opción, revisemos la Consulta o sesión regular. Si prefieres una alternativa de menor costo, puedo comprobar si corresponde al paciente.'};
  }
  if(state.understoodOfferId===offer.id)return null;
  const last=await repo.db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
  const request=normalize(last?.content??'');
  const requested=/\b(paquete|6 sesiones|8 sesiones|evaluacion psicologica)\b/.test(request);
  if(requested&&!/\b(no|nunca)\b/.test(request)&&/\b(conozco|conocemos|se (?:de que trata|en que consiste))\b/.test(request)){
    state.understoodOfferId=offer.id;state.unsure=false;await saveAdvice(repo.db,id,state);return null;
  }
  if(!requested&&state.understandingOfferId!==offer.id)return {error:'first_consultation_required',message:`Para una primera atención o si todavía no tienes claro qué necesitas, comencemos con la Consulta o sesión regular. ${visitQuestion}`};
  state.understandingOfferId=offer.id;await saveAdvice(repo.db,id,state);
  return {error:'package_understanding_required',message:`${offer.name}\n${publicDescription(offer.description,offer.category)}${offer.sessions?`\nIncluye ${offer.sessions} sesiones.`:''}\n¿Conoces en qué consiste este servicio y deseas contratarlo directamente? Si no tienes claro qué necesitas, podemos comenzar con la Consulta o sesión regular.`};
}
