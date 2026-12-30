import { Db } from '../db/client';
import { subjectIn } from './advice';
import type { ConversationUnderstanding } from './understanding';
import { isInformationQuestion } from '../contacts/collection';
import { readConversationState, saveConversationRegistration } from './conversation-state';

type Pending='recipient'|'patientName'|'patientSurname'|'contactName'|'contactSurname'|'relationship'|'contact'|'otherContact';
export interface Registration {
 quoteId:string;recipient?:'self'|'other';patientName?:string;contactName?:string;
 patientGivenName?:string;contactGivenName?:string;
 relationship?:string;contact?:string;contactConfirmed?:boolean;pending?:Pending;done?:boolean;declined?:boolean;
}
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function validPhone(value:unknown):string|undefined {
 if(typeof value!=='string'||!/^\+?[\d ()-]+$/.test(value))return;
 const digits=value.replace(/\D/g,'');
 return /^[1-9]\d{8,14}$/.test(digits)?(value.startsWith('+')?'+':'')+digits:undefined;
}
export async function storeSenderPhone(db:Db,conversationId:string,raw:string){
 const phone=validPhone(raw);if(!phone)return;
 await db.run("UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.senderPhone',?) WHERE id=?",[phone,conversationId]);
}
function fullName(raw:string):string|undefined {
 const value=raw.replace(/^(?:(?:mi (?:hijo|hija|nombre)|el paciente)\s+(?:se llama|es)|me llamo|se llama|soy)\s+/i,'').replace(/[.!]+$/,'').trim();
 if(!/^[\p{L}][\p{L} .'-]{2,99}$/u.test(value)||value.split(/\s+/).length<2)return;
 if(/\b(si|no|gracias|hola|quiero|necesito|prefiero|tengo|estoy|acepto|pago|pendiente|luego)\b/.test(normalize(value)))return;
 return value;
}

function namePart(raw:string):string|undefined {
 const value=raw.replace(/^(?:mi apellido es|mis apellidos son|el apellido es)\s+/i,'').replace(/[.!]+$/,'').trim();
 if(!/^[\p{L}][\p{L} .'-]{1,79}$/u.test(value))return;
 if(/\b(si|no|gracias|hola|quiero|necesito|prefiero|tengo|estoy|acepto|pago|pendiente|luego|para|mi|los|las|ambos|ambas|solo)\b/.test(normalize(value)))return;
 return value;
}

/** Only self-declarations or a name paired with a phone, scoped to this conversation.
 * Never reuse the sender's name as a third party's patient name.
 */
async function declaredContactName(db:Db,conversationId:string):Promise<string|undefined>{
 const messages=await db.all<{role:string;content:string}>("SELECT role,content FROM messages WHERE conversation_id=? ORDER BY created_at DESC,id DESC LIMIT 80",[conversationId]);
 for(const [index,{role,content}] of messages.entries()){
  if(role!=='user')continue;
  const explicit=content.trim().match(/^(?:me llamo|mi nombre es|mi nombre correcto es)\s+([\p{L}][\p{L} .'-]{1,99})(?:[,.!])?$/iu);
  const paired=content.trim().match(/^([\p{L}][\p{L} .'-]{1,99}),\s*(\+?[\d ()-]+)$/u);
  // A customer can answer the welcome's name request and ask a question together.
  // Require that actual preceding request; never extract a name from arbitrary prose.
  const previous=messages[index+1];
  const askedName=previous?.role==='assistant'&&/\btu nombre\b/.test(normalize(previous.content));
  const introduction=askedName?content.trim().match(/^([\p{L}][\p{L}'-]*(?:\s+[\p{L}][\p{L}'-]*){0,4})(?:\s*[,;.!¿?]|$)/u):null;
  const appointment=askedName?content.trim().match(/^([\p{Lu}][\p{L}\x27-]+)\s+quiero (?:una )?(?:cita|consulta)\b/u)?.[1]:undefined;
  const given=appointment&&!/^(hola|buenas|hoy|tambien|yo|solo|ahora|si|manana|disculpa|gracias|entonces|bien|ok|claro)$/.test(normalize(appointment))?appointment:undefined;
  const value=explicit?.[1]??(paired&&validPhone(paired[2])?paired[1]:undefined)??introduction?.[1]??given;
  if(value&&namePart(value))return namePart(value);
 }
}

function completeName(given:string|undefined,answer:string):string|undefined {
 const corrected=answer.trim().match(/^(?:me llamo|mi nombre es|se llama)\s+(.+)$/iu);
 if(corrected)return fullName(corrected[1]);
 const part=namePart(answer);
 if(!given||!part)return;
 // A repeated name alone is not an additional surname.
 if(normalize(part)===normalize(given))return;
 return fullName(normalize(part).startsWith(normalize(given)+' ')?part:`${given} ${part}`);
}

const correctionCue=/\b(?:corrige|corregir|correcci[oó]n|en realidad|me equivoqu[eé]|est[aá] mal|el correcto|la correcta|mi nombre es|me llamo|mi apellido es|mis apellidos son|el paciente es|el nombre del paciente es|mi n[uú]mero es|mi tel[eé]fono es|mi whatsapp es|mi nuevo n[uú]mero es)\b/i;
interface Correction { changes:Partial<Registration>; label:string; incomplete?:boolean }
/** A completed registration can still be corrected; only this turn's facts count. */
function correctionFrom(state:Registration,text:string,facts:ConversationUnderstanding['facts']|undefined,messageId:string|undefined):Correction|undefined {
 if(!messageId||!correctionCue.test(text))return;
 const current=(fact:{messageId?:string}|undefined)=>!!fact&&fact.messageId===messageId;
 const trimmed=text.trim().replace(/^(?:ok[, ]+)?(?:en realidad|corrige(?:lo)?|correcci[oó]n[:,]?|me equivoqu[eé][,:]?|perd[oó]n[:,]?)\s*[,:]?\s+/i,'').trim();
 const patientRename=trimmed.match(/^(?:el nombre (?:correcto )?(?:del paciente )?es|el paciente (?:se llama|es)|me llamo)\s+(.+)$/iu);
 const contactRename=trimmed.match(/^(?:mi nombre (?:correcto )?es|me llamo)\s+(.+)$/iu);
 if(patientRename){
  const full=fullName(patientRename[1]);
  if(full)return {changes:{patientName:full},label:'el nombre del paciente'};
  const given=namePart(patientRename[1]);
  if(given)return {changes:{patientGivenName:given,patientName:undefined},label:'el nombre del paciente',incomplete:true};
 }
 if(contactRename){
  const value=contactRename[1].replace(/[.!]+$/,'').trim();
  const full=fullName(value);
  if(state.recipient==='self'){
   if(full)return {changes:{patientName:full,contactName:full},label:'tu nombre'};
   const given=namePart(value);
   if(given)return {changes:{patientGivenName:given,patientName:undefined,contactName:undefined},label:'tu nombre',incomplete:true};
  }else{
   if(full)return {changes:{contactName:full},label:'tu nombre de contacto'};
   const given=namePart(value);
   if(given)return {changes:{contactGivenName:given,contactName:undefined},label:'tu nombre de contacto',incomplete:true};
  }
 }
 if(current(facts?.patientGivenName)||current(facts?.patientSurname)){
  const given=current(facts?.patientGivenName)?facts!.patientGivenName!.value:undefined;
  const surname=current(facts?.patientSurname)?facts!.patientSurname!.value:undefined;
  if(given&&surname){const full=fullName(`${given} ${surname}`);if(full)return {changes:{patientName:full,patientGivenName:given},label:'el nombre del paciente'};}
  if(given&&namePart(given))return {changes:{patientGivenName:given,patientName:undefined},label:'el nombre del paciente',incomplete:true};
 }
 if(current(facts?.contactGivenName)||current(facts?.contactSurname)){
  const given=current(facts?.contactGivenName)?facts!.contactGivenName!.value:undefined;
  const surname=current(facts?.contactSurname)?facts!.contactSurname!.value:undefined;
  if(given&&surname){const full=fullName(`${given} ${surname}`);if(full)return {changes:{contactName:full,contactGivenName:given},label:'tu nombre de contacto'};}
  if(given&&namePart(given))return {changes:{contactGivenName:given,contactName:undefined},label:'tu nombre de contacto',incomplete:true};
 }
 const resurname=trimmed.match(/^(?:mi apellido es|mis apellidos son|el apellido (?:del paciente|correcto) es)\s+(.+)$/iu);
 if(resurname){
  const part=namePart(resurname[1]);
  if(part){
   const patient=state.recipient!=='other';
   const base=patient?state.patientGivenName:state.contactGivenName;
   const full=completeName(base,part);
   return patient
    ?{changes:full?{patientName:full}:{patientGivenName:part,patientName:undefined},label:'el apellido del paciente',incomplete:!full}
    :{changes:full?{contactName:full}:{contactGivenName:part,contactName:undefined},label:'tu apellido de contacto',incomplete:!full};
  }
 }
 const rephone=trimmed.match(/^(?:mi (?:nuevo |correcto )?(?:n[uú]mero|tel[eé]fono|whatsapp) es)\s+(.+)$/iu);
 if(rephone){const phone=validPhone(rephone[1]);if(phone)return {changes:{contact:phone,contactConfirmed:true},label:'el número de contacto'};}
 if(current(facts?.contactPhone)){const phone=validPhone(facts!.contactPhone!.value);if(phone)return {changes:{contact:phone,contactConfirmed:true},label:'el número de contacto'};}
 if(current(facts?.relationship)&&state.recipient==='other')return {changes:{relationship:facts!.relationship!.value},label:'el parentesco'};
}
/** Patient identity belongs to the quote, not to the sender's profile name. */
// A complaint is never a name.
export function patientAnswer(saved:Registration|undefined,text:string,pendingKind?:string):{name?:string;contactName?:string;reminder?:boolean}|undefined{
 if(saved?.pending==='patientName'&&!saved.declined&&pendingKind==='identity'&&/^(?:si|si por favor)[.! ]*$/.test(normalize(text)))
   return {reminder:true};
 if(saved&&!saved.declined&&pendingKind==='identity'&&/^[\p{Lu}][\p{L}'-]{1,50}$/u.test(text.trim())&&
    !/^(?:ok|vale|dale|bien|listo|correcto|claro|perfecto|despues|manana|buenas|pagar|pague|comprobante|transferencia|yape|plin|ayuda|cancelar|apellido|nombre|contacto|entiendo|horario|precio|cuanto|continuar|agendar|disculpa|dudas|otro|otra)$/.test(normalize(text))){
   if(saved.pending==='patientSurname'){
     const name=completeName(saved.patientGivenName,text);
     if(name)return {name};
   }
   if(saved.pending==='contactSurname'){
     const contactName=completeName(saved.contactGivenName,text);
     if(contactName)return {contactName};
   }
 }
 const selfName=saved?.recipient==='self'&&pendingKind==='identity'&&saved.pending==='patientName';
 if(!saved?.pending||saved.declined||(!selfName&&saved.recipient!=='other'))return;
 const s=normalize(text);
 if(/^ya (?:te |les )?(?:di|dije|pase|envie) (?:el |su )?nombre(?: y apellido)?[. !]*$/.test(s))return {reminder:true};
 const suffix=/\s+es el nombre de mi (?:hijo|hija)[.! ]*$/iu;
 const explicit=suffix.test(text);
 if(selfName&&(explicit||/\b(?:soy|me|mi|hijo|hija|paciente|transferencia|precio|buen|muchas|mas|tarde|despues|acepto|cancelar|cuenta|enviar|datos|necesito|llamar|autorizo|equipo|prefiero|numero|envio|quiero|yape|plin|horarios|atencion)\b/.test(s)))return;
 if(saved.pending!=='patientName'&&!explicit)return;
 const raw=text.replace(suffix,'').trim();
 if(!/^[\p{L}'-]+(?:\s+[\p{L}'-]+){1,3}$/u.test(raw)||
    /\b(?:ya|te|lo|le|me|mi|la|el|en|es|se|hijo|hija|nombre|apellido|como|cuando|donde|que|puedo|podria|pueden|quiero|deseo|pagar|pague|comprobante|adelanto|llamada|horario|consulta|sesion|cita|para|por|favor|buenos|buenas|tardes|dias|noches|otra|vez|duda|mas|informacion|cuanto|cuesta|claro|de acuerdo)\b/.test(normalize(raw)))return;
 const name=fullName(raw);
 if(name&&(!saved.patientName||normalize(saved.patientName)===normalize(name)))return {name};
}

export function contactAnswer(state:Awaited<ReturnType<typeof readConversationState>>,text:string){
 const saved=state?.registration;
 return saved?.pending==='contact' && !saved.declined && state?.owner.kind==='bot' &&
   state.proposal?.id===saved.quoteId && state.proposal.patientId===state.patient.id &&
   state.pending?.kind==='contact' && state.pending.quoteId===saved.quoteId && state.pending.patientId===state.patient.id &&
   /^(?:si|si por favor|correcto|por aqui|este mismo whatsapp|no)[.! ]*$/.test(normalize(text));
}

export async function registrationTurn(db:Db,conversationId:string,text:string,start=false):Promise<string|undefined>{
 const q=await db.first<{id:string}>("SELECT id FROM commercial_quotes q WHERE conversation_id=? AND status='accepted' AND NOT EXISTS(SELECT 1 FROM commercial_quotes newer WHERE newer.conversation_id=q.conversation_id AND newer.created_at>q.created_at) ORDER BY created_at DESC,id DESC LIMIT 1",[conversationId]);
 if(!q)return;
 const canonical=await readConversationState(db,conversationId);
 if(canonical?.blockedQuoteIds.includes(q.id))return;
 const row=await db.first<{metadata:string|null}>('SELECT metadata FROM conversations WHERE id=?',[conversationId]);
 let metadata:Record<string,unknown>={};try{metadata=JSON.parse(row?.metadata??'{}');}catch{/* Legacy metadata. */}
 const saved=canonical?.registration??metadata.commercialRegistration as Registration|undefined;
 let state:Registration=saved?.quoteId===q.id?{...saved}:{quoteId:q.id};
 // Restore only the patient/contact of this exact proposal, not another lead.
 const lead=await db.first<{name:string|null;metadata:string|null}>("SELECT name,metadata FROM leads WHERE id=? AND conversation_id=?",[`quote:${q.id}`,conversationId]);
 let leadData:Record<string,unknown>={};try{leadData=JSON.parse(lead?.metadata??'{}');}catch{}
 const patient=typeof leadData.patient_name==='string'?fullName(leadData.patient_name):fullName(lead?.name??'');
 const contact=typeof leadData.contact_name==='string'?fullName(leadData.contact_name):undefined;
 if(!state.patientName&&patient)state.patientName=patient;
 if(!state.contactName&&contact)state.contactName=contact;
 const storedUnderstanding=canonical?.interpretation??metadata.conversationUnderstanding as ConversationUnderstanding|undefined;
 const latest=await db.first<{id:string}>("SELECT id FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[conversationId]);
 const answer=!start&&canonical?.proposal?.id===q.id&&canonical.proposal.patientId===canonical.patient.id?patientAnswer(state,text,canonical.pending?.kind):undefined;
 if(answer?.contactName)state.contactName=answer.contactName;
 if(answer?.name)state.patientName=answer.name;
 const sameChannel=!start && canonical?.lastUserMessageId===latest?.id && saved?.quoteId===q.id && contactAnswer(canonical,text);
 const understanding=!answer&&!sameChannel&&storedUnderstanding?.messageId===latest?.id?storedUnderstanding:undefined;
 const facts=understanding?.facts;
 if(facts?.registrationDeferred&&facts.registrationDeferred.messageId===latest?.id){
  state.declined=facts.registrationDeferred.value==='true';
  if(state.declined){
   await save(db,conversationId,state,canonical?.revision,latest?.id);
   return 'De acuerdo 💙. Podemos resolver tus dudas y completar los datos más adelante.';
  }
 }
 if(state.declined)return;
 if(facts?.relationship?.value)state.relationship=facts.relationship.value;
 if(facts?.contactPhone&&facts.contactPhone.messageId===latest?.id){
  const phone=validPhone(facts.contactPhone.value);
  if(phone){state.contact=phone;state.contactConfirmed=true;}
 }
 if(state.pending==='contact'&&understanding?.answeredField==='contact'&&facts?.contactConfirmed?.messageId===understanding.messageId){
  if(facts.contactConfirmed.value==='true'){
   state.contact=validPhone(metadata.senderPhone)??'WhatsApp de esta conversación';
   state.contactConfirmed=true;
  }else if(facts.contactConfirmed.value==='false')state.pending='otherContact';
 }
 const contactGiven=facts?.contactGivenName?.value;
 const contactSurname=facts?.contactSurname?.value;
 if(contactGiven&&namePart(contactGiven))state.contactGivenName=contactGiven;
 if(contactGiven&&contactSurname)state.contactName=fullName(`${contactGiven} ${contactSurname}`)??state.contactName;
 const patientGiven=facts?.patientGivenName?.value;
 const patientSurname=facts?.patientSurname?.value;
 if(patientGiven&&namePart(patientGiven))state.patientGivenName=patientGiven;
 if(patientGiven&&patientSurname)state.patientName=fullName(`${patientGiven} ${patientSurname}`)??state.patientName;
 // A different patient must not inherit the previous patient's names or relationship.
 const subjectFact=facts?.patientSubject;
 if(subjectFact&&subjectFact.messageId===latest?.id){
  const next=subjectFact.value==='self'?'self':'other';
  if(state.recipient&&state.recipient!==next){
   delete state.patientName;delete state.patientGivenName;delete state.relationship;state.done=false;
  }
  state.recipient=next;
 }
 // Corrections are still possible after the registration is complete.
 if(state.done&&!state.declined){
  const correction=correctionFrom(state,text,facts,latest?.id);
  if(!correction)return;
  Object.assign(state,correction.changes);
  if(state.recipient==='self'&&state.patientName)state.contactName=state.patientName;
  if(!correction.incomplete){
   await save(db,conversationId,state,canonical?.revision,latest?.id);
   return `Listo 💙. Corregí ${correction.label}. Si hay otro dato por ajustar, dímelo.`;
  }
  state.done=false;
 }
 // Reuse only an explicit self/third-party statement, never infer identity from age.
 if(!state.recipient){
  const subject=(metadata.commercialAdvice as {patientSubject?:string}|undefined)?.patientSubject;
  if(subject)state.recipient=subject==='self'?'self':'other';
 }
 if(!state.recipient){
  const recent=await db.all<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC LIMIT 30",[conversationId]);
  for(const message of recent){const s=normalize(message.content);
   const subject=subjectIn(s);
   if(subject){state.recipient=subject==='self'?'self':'other';break;}
   if(/\bpara mi (?:hijo|hija|pareja|madre|padre|mama|papa|hermano|hermana)\b/.test(s)){state.recipient='other';break;}
   if(/\bpara mi\b/.test(s)&&! /\bpara mi \w+/.test(s.replace(/para mi (?:mismo|misma)/g,'para mi'))){state.recipient='self';break;}
  }
 }
 if(!state.contactName&&!state.contactGivenName){
  const declared=await declaredContactName(db,conversationId);
  if(declared){const full=fullName(declared);if(full)state.contactName=full;else state.contactGivenName=declared;}
 }
 if(state.recipient==='self'){
  if(!state.patientName&&state.contactName)state.patientName=state.contactName;
  if(!state.patientGivenName&&state.contactGivenName)state.patientGivenName=state.contactGivenName;
  if(state.patientName)state.contactName=state.patientName;
 }
 // A surname can arrive by itself after the given name was saved in an earlier turn.
 // Only use this proposal's pending field and the current answer for the same recipient.
 if(!start && understanding?.intent==='answer' && understanding.answeredField==='identity' &&
    saved?.quoteId===q.id && saved.recipient===state.recipient){
  if(state.pending==='patientSurname' && !state.patientName && facts?.patientSurname?.messageId===understanding.messageId){
   state.patientName=completeName(state.patientGivenName,facts.patientSurname.value);
  }
  if(state.pending==='contactSurname' && !state.contactName && facts?.contactSurname?.messageId===understanding.messageId){
   state.contactName=completeName(state.contactGivenName,facts.contactSurname.value);
  }
 }
 if(state.pending==='patientName'&&state.patientGivenName)state.pending='patientSurname';
 if(state.pending==='contactName'&&state.contactGivenName)state.pending='contactSurname';
 const n=normalize(text.replace(/\[IMAGE_URL:[^\]]*\]/g,''));
 if(!start && !state.declined && saved?.quoteId===q.id && state.pending==='patientName' &&
    canonical?.pending?.kind==='identity' && canonical.proposal?.id===q.id &&
    canonical.proposal.patientId===canonical.patient.id && /^(?:si|si por favor)[.! ]*$/.test(n)){
  const payment=await db.first<{amount_minor:number;status:string}>("SELECT amount_minor,status FROM commercial_payments WHERE quote_id=? AND conversation_id=?",[q.id,conversationId]);
  const amount=payment&&Number.isSafeInteger(payment.amount_minor)&&payment.amount_minor>0?` de S/ ${(payment.amount_minor/100).toFixed(2)}`:'';
  const pending=payment?.status==='pending'
    ? `Entendido. El adelanto${amount} sigue pendiente; cuando lo realices, envía el comprobante por aquí. `
    : payment?.status==='verified'?'Entendido. El adelanto figura verificado. ':'Entendido. ';
  const subject=canonical.recommendation.patientSubject;
  const ask=subject==='hijo'||subject==='hija'
    ? `¿cuál es el nombre y apellido de tu ${subject}?`
    : subject==='self'?'¿cuál es tu nombre y apellido?':'¿cuál es el nombre y apellido de la persona que recibirá la atención?';
  return `${pending}Para completar el registro, ${ask}`;
  }
 if(!start&&understanding&&(understanding.intent!=='answer'||!['identity','recipient','contact','relationship'].includes(understanding.answeredField)))return;
 if(!start&&!understanding&&(isInformationQuestion(text)||/\b(muestrame|mostrar|catalogo|opciones|pague|comprobante|cancela|cancelar)\b/.test(n)))return;
 if(!start&&!understanding&&!answer&&saved?.quoteId===q.id&&state.pending){
  if(/\b(no quiero (?:dar|compartir|registrar)|no guardes|no autorizo|despues|mas tarde|luego)\b/.test(n)){
   state.declined=true;
   await save(db,conversationId,state,canonical?.revision,latest?.id);
   return 'De acuerdo 💙. Podemos continuar con tus consultas y completar los datos de coordinación más adelante.';
  }
  if(isInformationQuestion(text)||/\b(muestrame|mostrar|catalogo|opciones|pague|comprobante|cancela|cancelar)\b/.test(n))return;
  const yes=/^(?:si|si por favor|correcto|de acuerdo|por aqui|este mismo whatsapp|por este mismo whatsapp)[.!\s]*$/.test(n);
  switch(state.pending){
   case 'recipient':
    if(/^(?:para )?(?:mi|mi mismo|mi misma|yo)$/.test(n))state.recipient='self';
    else if(/\b(otra persona|alguien mas|otro|otra|mi (?:hijo|hija|pareja|madre|padre|mama|papa|hermano|hermana|sobrino|sobrina|nieto|nieta|amigo|amiga)|familiar)\b/.test(n))state.recipient='other';
    break;
   case 'patientName': {
    const name=fullName(text);if(name)state.patientName=name;
    else {const given=namePart(text);if(given)state.patientGivenName=given;}
    if(state.recipient==='self'&&state.patientName)state.contactName=state.patientName;break;
   }
   case 'patientSurname': {
    const name=completeName(state.patientGivenName,text);if(name){state.patientName=name;if(state.recipient==='self')state.contactName=name;}break;
   }
   case 'contactName': {
    const name=fullName(text);if(name)state.contactName=name;
    else {const given=namePart(text);if(given)state.contactGivenName=given;}break;
   }
   case 'contactSurname': {const name=completeName(state.contactGivenName,text);if(name)state.contactName=name;break;}
   case 'relationship':
    if(/^[\p{L}][\p{L} .'-]{1,59}$/u.test(text.trim())&&!/\b(si|no|gracias|hola|quiero|pago|acepto)\b/.test(n))state.relationship=text.trim();
    break;
   case 'contact':
    if(yes){state.contact=validPhone(metadata.senderPhone)??'WhatsApp de esta conversación';state.contactConfirmed=true;}
    else if(/^(?:no|otro|otro numero|prefiero otro numero)[.!\s]*$/.test(n))state.pending='otherContact';
    else {const contact=validPhone(text.trim());if(contact){state.contact=contact;state.contactConfirmed=true;}}
    break;
   case 'otherContact':{
    const contact=validPhone(text.trim());
    if(contact){state.contact=contact;state.contactConfirmed=true;}
    break;
   }
  }
 }
 if(state.recipient==='self'){
  state.patientName??=state.contactName;
  state.patientGivenName??=state.contactGivenName;
  if(state.patientName)state.contactName=state.patientName;
 }
 state.pending=!state.recipient?'recipient':!state.patientName?(state.patientGivenName?'patientSurname':'patientName'):!state.contactName?(state.contactGivenName?'contactSurname':'contactName'):state.recipient==='other'&&!state.relationship?'relationship':!state.contactConfirmed?(state.pending==='otherContact'?'otherContact':'contact'):undefined;
 if(!state.pending){state.done=true;}
 await save(db,conversationId,state,canonical?.revision,latest?.id);
 if(state.done){
  const payment=await db.first<{id:string;status:string}>('SELECT id,status FROM commercial_payments WHERE quote_id=? AND conversation_id=?',[q.id,conversationId]);
  const receipt=payment?await db.first('SELECT id FROM payment_receipts WHERE payment_id=? AND conversation_id=? LIMIT 1',[payment.id,conversationId]):null;
  if(payment?.status==='verified')return '¡Gracias! 💙 Tus datos quedaron completos. El equipo coordinará contigo la atención; la cita todavía requiere confirmar el horario.';
  return receipt?'¡Gracias! 💙 Tus datos quedaron completos. El comprobante sigue pendiente de revisión por el equipo.':'¡Gracias! 💙 Tus datos quedaron completos. Cuando realices el adelanto, envía el comprobante por este chat para que el equipo lo revise.';
 }
 const questions:Record<Pending,string>={
  recipient:`${state.contactGivenName||state.contactName?`${state.contactGivenName??state.contactName}, `:''}¿la atención es para ti o para otra persona? 😊`,
  patientName:'¿Cuál es el nombre y apellido de la persona que recibirá la atención? 😊',
  patientSurname:state.recipient==='other'?`¿Me compartes el apellido de ${state.patientGivenName} para completar sus datos? 😊`:`${state.patientGivenName}, ¿me compartes tu apellido para completar tus datos? 😊`,
  contactName:'¿Cuál es tu nombre y apellido como persona de contacto? 😊',
  contactSurname:`${state.contactGivenName}, ¿me compartes tu apellido para completar tus datos de contacto? 😊`,
  relationship:'¿Qué parentesco o relación tienes con el paciente?',
  contact:`¿Podemos contactarte por este mismo WhatsApp${validPhone(metadata.senderPhone)?` (${validPhone(metadata.senderPhone)})`:''} para coordinar la cita? 😊`,
  otherContact:'¿Qué número prefieres que utilicemos? Incluye el código de país, por favor.',
 };
 if(!state.pending)return;
 if(answer?.reminder||answer?.name&&saved?.patientName){
  if(!state.patientName&&state.recipient==='self')return 'Disculpa, no pude identificar tus datos con seguridad. ¿Me confirmas tu nombre y apellido?';
  if(!state.patientName)return 'Disculpa, no pude identificar el dato con seguridad. ¿Me confirmas cuál es el nombre completo de tu hijo o hija?';
  const contactField=state.pending==='contactName'||state.pending==='contactSurname';
  if(state.pending==='contactSurname')return answer.reminder
    ? 'Sí, ya registré el nombre completo del paciente. Me refería a tu apellido como persona de contacto. Podemos dejar ese dato para después.'
    : 'Gracias, el nombre del paciente ya quedó registrado. Solo falta tu apellido como persona de contacto. Puedes compartirlo cuando quieras.';
  if(contactField)return answer.reminder
    ? 'Tienes razón, ya tengo el nombre del paciente. Disculpa la confusión. Para la coordinación falta completar tus datos como persona de contacto.'
    : 'Gracias por confirmarlo. '+questions[state.pending];
  return 'Gracias por aclararlo. Ya tengo el nombre del paciente. '+questions[state.pending];
 }
 if(answer?.name)return (state.recipient==='self'?'Gracias. ':'Gracias, ya tengo el nombre del paciente. ')+questions[state.pending];
 return start&&canonical?.recommendation.visit==='returning'&&!saved?.pending
  ? 'Para completar el registro de la sesión, necesito un dato más. '+questions[state.pending]
  : questions[state.pending];
}
async function save(db:Db,conversationId:string,state:Registration,revision?:number,messageId?:string){
 if(await readConversationState(db,conversationId)){
   const committed=await saveConversationRegistration(db,conversationId,state,revision,messageId);
   if(!committed)throw new Error('Stale registration transition');
   await db.run("UPDATE leads SET name=?,contact=?,metadata=json_patch(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,json(?)),updated_at=? WHERE id=? AND conversation_id=? AND EXISTS(SELECT 1 FROM conversations WHERE id=? AND json_extract(metadata,'$.conversationState.revision')=?)",
    [state.patientName??null,state.contactConfirmed?state.contact??null:null,JSON.stringify({patient_name:state.patientName??null,contact_name:state.contactName??null,relationship:state.recipient==='self'?'Paciente':state.relationship??null,recipient:state.recipient??null,contact_confirmed:state.contactConfirmed?'true':'false'}),Date.now(),`quote:${state.quoteId}`,conversationId,conversationId,committed.revision]);
   return;
 }
 await db.d1.batch([
  db.d1.prepare("UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.commercialRegistration',json(?)) WHERE id=?").bind(JSON.stringify(state),conversationId),
  db.d1.prepare("UPDATE leads SET name=?,contact=?,metadata=json_patch(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,json(?)),updated_at=? WHERE id=? AND conversation_id=?").bind(state.patientName??null,state.contactConfirmed?state.contact??null:null,JSON.stringify({patient_name:state.patientName??null,contact_name:state.contactName??null,relationship:state.recipient==='self'?'Paciente':state.relationship??null,recipient:state.recipient??null,contact_confirmed:state.contactConfirmed?'true':'false'}),Date.now(),`quote:${state.quoteId}`,conversationId),
 ]);
}
