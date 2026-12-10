import { acceptanceIntent, isAffirmativeShort } from './acceptance';
import type { ConversationState } from './conversation-state';
import type { ConversationUnderstanding } from './understanding';
import { isConcreteQuestion } from './advice';

const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function packagePermission(state:ConversationState,text:string,targetId:string):boolean {
  if(state.owner.kind==='team'||targetId!==state.recommendation.understandingOfferId)return false;
  const s=normalize(text);
  if(/\bno\b/.test(s))return false;
  if(/\b(?:conozco|conocemos|entiendo|entendemos)\b/.test(s)&&/\b(?:quiero|deseo|continuar|contratar)\b/.test(s))return true;
  return isAffirmativeShort(text)&&state.pending?.kind==='service_scope'&&state.pending.offerId===targetId&&state.pending.patientId===state.patient.id;
}
/** Interpretation proposes; this policy never treats a model action as consent. */
export function paymentPermission(state:ConversationState,text:string,understanding:ConversationUnderstanding|undefined,messageId:string,quoteId?:string):{allowed:boolean;reason:string} {
  if(!state.proposal||state.proposal.patientId!==state.patient.id||state.blockedQuoteIds.includes(state.proposal.id)||quoteId&&quoteId!==state.proposal.id)return {allowed:false,reason:'proposal_scope_mismatch'};
  if(state.owner.kind==='team')return {allowed:false,reason:'human_responsibility'};
  if(understanding){
    const action=understanding.action;
    if(understanding.messageId!==messageId||understanding.intent==='ambiguous'||action?.kind!=='request_payment'||action.confidence!=='high'||action.targetId!==state.proposal.id||!action.evidence||!text.includes(action.evidence))return {allowed:false,reason:'unconfirmed_payment_intent'};
  }
  const intent=acceptanceIntent(text);
  if(intent==='explicit')return {allowed:true,reason:'explicit_acceptance'};
  if(intent==='short'&&(!state.pending||state.pending.kind==='acceptance')&&(!state.pending||state.pending.patientId===state.patient.id&&state.pending.quoteId===state.proposal.id))return {allowed:true,reason:'answer_to_acceptance'};
  return {allowed:false,reason:'answer_to_other_question'};
}

export type ConversationPlan =
  | {kind:'inform';reason:string}
  | {kind:'reply';reason:'ask_doubt'|'doubts_cleared'|'clarification';text?:string}
  | {kind:'resume';reason:'resume_proposal'|'resume_pending'}
  | {kind:'continue';reason:'normal_flow'};

/** Central early-turn policy, independent of channel, DB and response wording. */
export function planConversationTurn(state:ConversationState,text:string,u?:ConversationUnderstanding):ConversationPlan {
  const s=normalize(text);
  // Real questions take precedence over an incorrectly proposed ask_doubt or registration.
  if(isConcreteQuestion(text)&&u?.action?.kind==='ask_doubt')return {kind:'inform',reason:'concrete_question'};
  if(u?.action?.kind==='ask_doubt'){
    if(state.pending?.kind==='doubts'&&state.pending.purpose==='collect')return {kind:'inform',reason:'doubt_already_requested'};
    return {kind:'reply',reason:'ask_doubt'};
  }
  if(u?.action?.kind==='doubts_cleared')return {kind:'reply',reason:'doubts_cleared'};
  if(u?.intent==='ambiguous'&&u.clarification)return {kind:'reply',reason:'clarification',text:u.clarification};
  if(u?.intent==='information'&&!['show_catalog','request_payment'].includes(u.action?.kind??'none')||isConcreteQuestion(text)&&acceptanceIntent(text)==='none'&&!u?.action?.kind?.match(/request_payment|select_offer|show_catalog|confirm_package/))return {kind:'inform',reason:'information_first'};
  const greeting=/^(?:hola|buenas|buenos dias|buenas tardes|buenas noches)[!.\s]*$/.test(s);
  const appointment=/\b(?:quiero|quisiera|deseo|necesito|podemos)\s+(?:(?:sacar|agendar|reservar|programar|coordinar|pedir)\s+)?(?:una |mi |la )?cita\b/.test(s);
  // A new, explicitly named service must go through service selection, not be
  // silently replaced by the previous regular consultation.
  const specificService=/\b(?:pareja|familiar|evaluacion|paquete|lenguaje|psicopedagog\w*|certificado|informe)\b/.test(s);
  if(appointment&&specificService)return {kind:'continue',reason:'normal_flow'};
  if(state.owner.kind==='bot'&&!state.recommendation.declined&&(greeting||appointment)&&(!u?.action||u.action.kind==='none')){
    if(state.proposal)return {kind:'resume',reason:'resume_proposal'};
    if(greeting&&state.pending&&['recipient','visit','identity','contact','relationship'].includes(state.pending.kind))return {kind:'resume',reason:'resume_pending'};
  }
  return {kind:'continue',reason:'normal_flow'};
}
