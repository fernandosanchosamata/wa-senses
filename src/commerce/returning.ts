import { Db } from '../db/client';
import { TicketsRepo } from '../db/tickets';
import type { Env } from '../env';
import { normalize, shortAnswerKind } from './advice';
import { updateConversationState, type ConversationState } from './conversation-state';
import { validPhone } from './registration';
import { notifyOwner } from '../tools/handoffHuman';

export const continuityChoice='Si prefieres, también puedo solicitar una llamada con un psicólogo especializado del Call Center. ¿Prefieres continuar por aquí con la sesión o pedir la llamada?';
export const declinesCallback=(text:string) =>
  /^(?:no (?:quiero|deseo) (?:una |la )?llamada|no me llamen|(?:cancelar|cancela) (?:la |una )?llamada)[.! ]*$/.test(normalize(text));

export function humanRequest(text:string):'call'|'team'|undefined {
  const clauses=normalize(text).split(/[,;.!]|\bpero\b/g);
  for(const clause of clauses){
    if(/\b(?:no|nunca)\b/.test(clause))continue;
    if(/^\s*[¿¡]?(?:y )?si /.test(clause)&&/\b(?:como|cuando|que pasaria)\b/.test(normalize(text)))continue;
    if(/\b(?:llamame|llamenme|que me llamen|me (?:pueden|podrian) llamar|(?:quiero|quisiera|solicito|prefiero) (?:una |la )?llamada)\b/.test(clause))return 'call';
    if(/\b(?:quiero|quisiera|deseo|necesito|prefiero|puedo|podria)\b.{0,30}\b(?:hablar|comunicarme)\b.{0,25}\b(?:persona|alguien|humano|asesor|psicologo|call center)\b/.test(clause))return 'team';
  }
}

export async function continuityTurn(env:Env,id:string,state:ConversationState,text:string,receivedAt:number,canHandoff:boolean) {
  const db=new Db(env.DB), s=normalize(text);
  if(state.owner.kind==='team' && state.owner.ticketId &&
    /^(?:es por |tengo )?(?:un )?problema con (?:un|el|mi) pago[.! ]*$/.test(s) &&
    await db.first("SELECT id FROM tickets WHERE id=? AND conversation_id=? AND status!='resolved'",[state.owner.ticketId,id])){
    return {status:'ticket_open',reply:'Gracias por aclararlo. Entiendo que necesitas ayuda con un pago. ¿Qué ocurrió?'};
  }
  const pending=state.pending?.patientId===state.patient.id?state.pending:undefined;
  const previous=pending?await db.first<{created_at:number}>('SELECT created_at FROM messages WHERE id=? AND conversation_id=?',[pending.messageId,id]):null;
  const kind=previous&&previous.created_at<receivedAt?pending?.kind:undefined;
  let request=canHandoff?humanRequest(text):undefined;
  const short=shortAnswerKind(text);
  const phone=kind==='callback_phone'?validPhone(text.trim()):undefined;
  if(canHandoff&&(phone||kind==='continuity_choice'&&/^(?:la |una )?llamada[.! ]*$/.test(s)))request='call';
  if(!request&&kind==='continuity_choice'){
    if(short==='yes')return {status:'continuity_choice',reply:'¿Prefieres tomar la sesión regular por aquí o solicitar una llamada personalizada? 😊'};
    if(/^(?:si[, ]+)?(?:continuo|continuamos|sigamos|sigo|prefiero|quiero seguir|quiero continuar|seguir|continuar)?\s*por (?:aqui|chat|este medio|whatsapp)[.! ]*$/.test(s)
       && state.owner.kind==='bot' && state.proposal && pending?.quoteId===state.proposal.id){
      return {status:'chat_explanation',reply:'Seguimos por aquí 😊. El equipo coordina contigo la fecha y la hora para retomar la atención. ¿Te explico cómo hacer el adelanto?'};
    }
    const choosesSession=s.split(/[,;]|\bpero\b/g).some(part=>
      /^(?:(?:prefiero |quiero |elijo )?(?:(?:contratar|tomar) )?(?:la |una )?(?:sesion|consulta)(?: regular)?|por aqui|quiero pagar)[.! ]*$/.test(part.trim()));
    if(short==='no'||declinesCallback(text)||choosesSession){
      return {status:'acceptance',reply:'Podemos seguir por aquí, sin llamada 😊. ¿Deseas continuar con la propuesta de la sesión regular que te presenté?'};
    }
  }
  if(!request&&kind==='callback_phone'&&(short==='no'||declinesCallback(text)))return {status:'callback_declined',reply:'Entendido. No solicitaré la llamada. Podemos seguir conversando por aquí 😊.'};
  if(!request)return;

  if(request==='call'&&state.recommendation.callbackTicketId&&await db.first(
    "SELECT id FROM tickets WHERE id=? AND conversation_id=? AND status!='resolved'",[state.recommendation.callbackTicketId,id])){
    return {status:'handoff_registered',reply:'La solicitud de llamada ya está registrada para el Call Center 😊.'};
  }

  let callbackNumber=phone;
  if(request==='call'&&!callbackNumber){
    const row=await db.first<{phone:string|null}>("SELECT json_extract(metadata,'$.senderPhone') phone FROM conversations WHERE id=?",[id]);
    callbackNumber=validPhone(state.contact.confirmed?state.contact.phone:undefined)??validPhone(row?.phone);
    if(!callbackNumber)return {status:'callback_phone',reply:'Para que el Call Center pueda llamarte, ¿a qué número prefieres que te contacten? Incluye el código de país, por favor.'};
  }
  const summary=request==='call'? 'Llamada personalizada solicitada. Teléfono de contacto: '+callbackNumber : 'Solicitud explícita de hablar con un psicólogo del Call Center.';
  try {
    const ticketId=await new TicketsRepo(db).create({conversationId:id,category:state.recommendation.visit==='returning'?'continuation':'other',summary,transcript:''});
    if(request==='call'){
      try {
        await updateConversationState(db,id,current=>{
          if(current.patient.id!==state.patient.id)return false;
          current.recommendation.callbackTicketId=ticketId;
        },{messageId:state.lastUserMessageId});
      } catch { /* Ticket remains available despite a metadata write failure. */ }
    }
    // The notification pipeline deduplicates by ticket ID. Registration remains
    // valid when an external notification cannot be confirmed.
    try {await notifyOwner(env,{reason:'atencion_humana_solicitada',summary,ticketId});} catch { /* Ticket remains in the panel. */ }
    return {status:'handoff_registered',reply:'Con gusto 😊. Tu solicitud quedó registrada para que un psicólogo especializado de nuestro Call Center pueda orientarte de manera personalizada.'};
  } catch {
    return {status:'handoff_failed',reply:'No pude confirmar el registro de tu solicitud en este momento. Puedes pedirme que vuelva a intentarlo.'};
  }
}
