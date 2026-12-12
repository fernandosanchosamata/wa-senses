import { Db } from '../db/client';
import { askDoubtPrompt, doubtsClearedPrompt, visitQuestionFor } from './advice';
import type { ConversationPlan } from './conversation-policy';
import type { ConversationState } from './conversation-state';
import { publicCommercialText } from './public-offers';
import { patientReference } from './replies';

// Only trim optional closing questions. Never discard the substantive answer.
export function informationalReply(text:string, previous:string[]):string {
  const closing=text.match(/¿[^¿?\n]+\?[\s\p{Extended_Pictographic}\uFE0F]*$/u);
  if(!closing?.index)return text;
  const body=text.slice(0,closing.index).trimEnd();
  if(!body)return text;
  const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
  const question=normalize(closing[0].split('?')[0]);
  const sales=/\b(?:avanzamos|reservamos|agendamos|continuamos con la propuesta)\b/.test(question)
    || /\b(?:quieres|deseas|gustaria|prefieres) (?:que )?(?:reserv\w*|agend\w*|contratar|pagar|avanz\w*|avancemos|continuar con la propuesta|hacer el adelanto)\b/.test(question);
  const generic=/\b(?:algo mas|alguna (?:otra )?duda|otra (?:pregunta|consulta)|saber mas|mas informacion)\b/.test(question);
  const repeated=generic && previous.some(reply=>normalize(reply).includes(question+'?'));
  return sales || repeated ? body : text;
}

/** Handle missing evidence before generation. A catalog modality only answers a modality question. */
export function missingInformationReply(text:string, hasCatalogModality:boolean):string|undefined {
  const s=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const missing:string[]=[];
  if(/\b(?:horarios?|atienden|atencion|abren|abiertos?|disponibilidad|cupos?)\b/.test(s) &&
    /\b(?:horarios?|lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|fin de semana|hora|hoy|manana|abren|disponibilidad|cupos?)\b/.test(s)){
    missing.push('el horario de atención');
  }
  if(!hasCatalogModality && /\b(?:presencial(?:es)?|virtual(?:es)?|online|en linea|modalidad(?:es)?)\b/.test(s)){
    missing.push('la modalidad de la consulta');
  }
  if(/\b(?:sesion|consulta|cita|terapia)\b/.test(s) &&
    /\b(?:pregunt\w*|que (?:pasa|sucede|se hace|hacen)|como (?:es|sera|funciona)|en que consiste)\b/.test(s)){
    missing.push('los detalles de la sesión');
  }
  if(!missing.length)return;
  return 'No puedo confirmar '+missing.join(' ni ')+' con la información disponible. Si quieres, puedes pedir hablar con el equipo para aclararlo.';
}

/** Render a policy decision from authoritative domain rows, without executing commerce. */
export async function conversationPlanReply(db:Db,id:string,state:ConversationState,plan:ConversationPlan):Promise<string|{refreshOfferId:string}|undefined>{
  if(plan.kind==='reply')return plan.reason==='ask_doubt'?askDoubtPrompt:plan.reason==='doubts_cleared'?doubtsClearedPrompt:plan.text;
  if(plan.kind!=='resume')return;
  if(plan.reason==='resume_pending'){
    if(state.pending?.kind==='visit')return `Continuemos donde quedamos 😊. ${visitQuestionFor(state.recommendation)}`;
    if(state.pending?.kind==='recipient')return 'Continuemos donde quedamos 😊. ¿La atención es para ti o para otra persona?';
    // The existing registration executor knows the exact missing administrative field.
    return;
  }
  const q=await db.first<{id:string;snapshot:string;expires_at:number;status:string;offer_version:number;updated_at:number|null;active:number|null;conflict:number|null;valid_until:number|null}>(
    `SELECT q.id,q.snapshot,q.expires_at,q.status,q.offer_version,o.updated_at,o.active,o.conflict,o.valid_until FROM commercial_quotes q
     LEFT JOIN commercial_offers o ON o.id=q.offer_id WHERE q.id=? AND q.conversation_id=?`,[state.proposal!.id,id]);
  if(!q)return;
  const name=(JSON.parse(q.snapshot) as {name:string}).name;
  const p=await db.first<{id:string;status:string;coordination_status:string|null;appointment_at:string|null}>('SELECT p.id,p.status,c.status AS coordination_status,c.appointment_at FROM commercial_payments p LEFT JOIN commercial_coordination c ON c.payment_id=p.id WHERE p.quote_id=? AND p.conversation_id=?',[q.id,id]);
  const firstAttention=state.recommendation.visit==='new'?` para ${patientReference(state.recommendation.patientSubject).first} en SENSES`:'';
  const introduction=`Claro 😊, retomemos la ${name} que conversamos${firstAttention}.`;
  if(p?.coordination_status==='appointment_confirmed')return publicCommercialText(`${introduction} Tu cita figura confirmada${p.appointment_at?` para ${p.appointment_at}`:''}. Si quieres cambiarla, el equipo puede ayudarte.`);
  if(p?.status==='verified')return publicCommercialText(`${introduction} Tu adelanto figura verificado. El siguiente paso es coordinar el día y la hora con el equipo; la cita todavía no está confirmada.`);
  if(p&&p.status!=='pending')return publicCommercialText(`${introduction} El pago necesita revisión del equipo antes de continuar. No realices otro pago hasta que te indiquen los siguientes pasos.`);
  const receipt=p?await db.first('SELECT id FROM payment_receipts WHERE payment_id=? AND conversation_id=? LIMIT 1',[p.id,id]):null;
  if(receipt)return publicCommercialText(`${introduction} Ya recibimos tu comprobante y está pendiente de revisión. No necesitas volver a pagar. Una vez validado, el equipo coordinará contigo el día y la hora de la cita.`);
  if(p)return publicCommercialText(`${introduction} El siguiente paso es realizar el adelanto con los datos oficiales que te compartimos y enviarnos el comprobante por aquí para su revisión. Después, el equipo coordinará contigo el día y la hora; el pago por sí solo no confirma la cita.`);
  if(q.expires_at<=Date.now()||q.offer_version!==q.updated_at||!q.active||q.conflict||q.valid_until!==null&&q.valid_until<=Date.now())return {refreshOfferId:state.proposal!.offerId};
  return publicCommercialText(`${introduction} Para avanzar, falta confirmar que deseas continuar con la propuesta presentada. Después podrás realizar el adelanto y enviarnos el comprobante por aquí para que el equipo revise el pago y coordine contigo el día y la hora. ¿Deseas continuar con esta propuesta?`);
}
