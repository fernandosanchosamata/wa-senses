import { Db } from '../db/client';
import { isInformationQuestion } from '../contacts/collection';

type Pending='recipient'|'patientName'|'patientSurname'|'contactName'|'contactSurname'|'relationship'|'contact'|'otherContact';
interface Registration {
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
 const messages=await db.all<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 40",[conversationId]);
 for(const {content} of messages){
  const explicit=content.trim().match(/^(?:me llamo|mi nombre es|mi nombre correcto es)\s+([\p{L}][\p{L} .'-]{1,99})(?:[,.!])?$/iu);
  const paired=content.trim().match(/^([\p{L}][\p{L} .'-]{1,99}),\s*(\+?[\d ()-]+)$/u);
  const value=explicit?.[1]??(paired&&validPhone(paired[2])?paired[1]:undefined);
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

/** Patient identity belongs to the quote, not to the sender's profile name. */
export async function registrationTurn(db:Db,conversationId:string,text:string,start=false):Promise<string|undefined>{
 const q=await db.first<{id:string}>("SELECT id FROM commercial_quotes q WHERE conversation_id=? AND status='accepted' AND NOT EXISTS(SELECT 1 FROM commercial_quotes newer WHERE newer.conversation_id=q.conversation_id AND newer.created_at>q.created_at) ORDER BY created_at DESC,id DESC LIMIT 1",[conversationId]);
 if(!q)return;
 const row=await db.first<{metadata:string|null}>('SELECT metadata FROM conversations WHERE id=?',[conversationId]);
 let metadata:Record<string,unknown>={};try{metadata=JSON.parse(row?.metadata??'{}');}catch{/* Legacy metadata. */}
 const saved=metadata.commercialRegistration as Registration|undefined;
 let state:Registration=saved?.quoteId===q.id?{...saved}:{quoteId:q.id};
 if(state.done||state.declined)return;
 // Restore only the patient/contact of this exact proposal, not another lead.
 const lead=await db.first<{name:string|null;metadata:string|null}>("SELECT name,metadata FROM leads WHERE id=? AND conversation_id=?",[`quote:${q.id}`,conversationId]);
 let leadData:Record<string,unknown>={};try{leadData=JSON.parse(lead?.metadata??'{}');}catch{}
 const patient=typeof leadData.patient_name==='string'?fullName(leadData.patient_name):fullName(lead?.name??'');
 const contact=typeof leadData.contact_name==='string'?fullName(leadData.contact_name):undefined;
 if(!state.patientName&&patient)state.patientName=patient;
 if(!state.contactName&&contact)state.contactName=contact;
 const n=normalize(text.replace(/\[IMAGE_URL:[^\]]*\]/g,''));
 if(!start&&(isInformationQuestion(text)||/\b(muestrame|mostrar|catalogo|opciones|pague|comprobante|cancela|cancelar)\b/.test(n)))return;
 if(!start&&saved?.quoteId===q.id&&state.pending){
  if(/\b(no quiero (?:dar|compartir|registrar)|no guardes|no autorizo|despues|mas tarde|luego)\b/.test(n)){
   state.declined=true;
   await save(db,conversationId,state);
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
 // Reuse only an explicit self/third-party statement, never infer identity from age.
 if(!state.recipient){
  const recent=await db.all<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC LIMIT 30",[conversationId]);
  for(const message of recent){const s=normalize(message.content);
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
 state.pending=!state.recipient?'recipient':!state.patientName?(state.patientGivenName?'patientSurname':'patientName'):!state.contactName?(state.contactGivenName?'contactSurname':'contactName'):state.recipient==='other'&&!state.relationship?'relationship':!state.contactConfirmed?(state.pending==='otherContact'?'otherContact':'contact'):undefined;
 if(!state.pending){state.done=true;}
 await save(db,conversationId,state);
 if(state.done)return '¡Gracias! 💙 Quedaron registrados los datos del paciente y el contacto para coordinar la atención. La revisión del pago y la confirmación de la cita continúan según su estado.';
 const questions:Record<Pending,string>={
  recipient:'Para completar la solicitud, ¿la atención es para ti o para otra persona? 😊',
  patientName:'¿Cuál es el nombre y apellido de la persona que recibirá la atención? 😊',
  patientSurname:`Ya indicaste ${state.patientGivenName}. ¿Cuál es ${state.recipient==='other'?'el apellido del paciente':'tu apellido'} para completar los datos? 😊 Puedes corregir el nombre diciendo «${state.recipient==='other'?'se llama':'me llamo'}…».`,
  contactName:'¿Cuál es tu nombre y apellido como persona de contacto? 😊',
  contactSurname:`Ya indicaste ${state.contactGivenName} como contacto. ¿Cuál es tu apellido? 😊 Puedes corregir el nombre diciendo «me llamo…».`,
  relationship:'¿Qué parentesco o relación tienes con el paciente?',
  contact:`¿Podemos contactarte por este mismo WhatsApp${validPhone(metadata.senderPhone)?` (${validPhone(metadata.senderPhone)})`:''} para coordinar la cita? 😊`,
  otherContact:'¿Qué número prefieres que utilicemos? Incluye el código de país, por favor.',
 };
 return state.pending?questions[state.pending]:undefined;
}
async function save(db:Db,conversationId:string,state:Registration){
 await db.d1.batch([
  db.d1.prepare("UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.commercialRegistration',json(?)) WHERE id=?").bind(JSON.stringify(state),conversationId),
  db.d1.prepare("UPDATE leads SET name=?,contact=?,metadata=json_patch(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,json(?)),updated_at=? WHERE id=? AND conversation_id=?").bind(state.patientName??null,state.contactConfirmed?state.contact??null:null,JSON.stringify({patient_name:state.patientName??null,contact_name:state.contactName??null,relationship:state.recipient==='self'?'Paciente':state.relationship??null,recipient:state.recipient??null,contact_confirmed:state.contactConfirmed?'true':'false'}),Date.now(),`quote:${state.quoteId}`,conversationId),
 ]);
}
