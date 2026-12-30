import { acceptanceIntent, isAffirmativeShort, isChoiceAffirmation, paymentProcedureQuestion, quoteDeliveryQuestion } from './acceptance';
import type { ConversationState } from './conversation-state';
import type { ConversationUnderstanding } from './understanding';
import { isConcreteQuestion, recipientQuestion } from './advice';

const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function repeatedConcern(text:string,earlier:string):boolean {
  const current=normalize(text).replace(/[.! ]+$/,'');
  const prior=normalize(earlier).replace(/[.! ]+$/,'');
  return current.split(/\s+/).length>=4 && (' '+prior).endsWith(' '+current);
}
export function restartRegular(text:string):boolean {
  const s=normalize(text);
  const lastLine=s.split(/\n+/).at(-1)!.trim().replace(/^queiro\b/,'quiero').replace(/\bempexar\b/,'empezar');
  return !/\b(?:no|otro paciente|otra persona)\b/.test(s) &&
      /^(?:(?:quiero|quisiera|prefiero|deseo) )?(?:empezar|iniciar|comenzar)(?: de (?:nuevo|cero))? con (?:la |una )?(?:primera consulta|consulta (?:regular|inicial))[.! ]*$/.test(lastLine);
}
export function packagePermission(state:ConversationState,text:string,targetId:string):boolean {
  if(state.owner.kind==='team'||targetId!==state.recommendation.understandingOfferId)return false;
  const s=normalize(text);
  if(/\bno\b/.test(s))return false;
  if(state.pending?.kind!=='service_scope'||state.pending.offerId!==targetId||state.pending.patientId!==state.patient.id)return false;
  return isAffirmativeShort(text)||(
    /\b(?:conozco|conocemos|entiendo|entendemos)\b/.test(s)&&
    /\b(?:quiero|deseo)\b.{0,40}\b(?:la propuesta|continuar|contratar)\b/.test(s)
  );
}
const explicitPayment=/^(?:(?:pense que me (?:darias|enviarias) la cotizacion|ya me enviaste la cotizacion)[,.!\s]+(?:bueno )?)?(?:quiero|deseo) pagar(?: por favor)?[.! ]*$/;
/** Interpretation proposes; this policy never treats a model action as consent. */
export function paymentPermission(state:ConversationState,text:string,understanding:ConversationUnderstanding|undefined,messageId:string,quoteId?:string):{allowed:boolean;reason:string} {
  if(!state.proposal||state.proposal.patientId!==state.patient.id||state.blockedQuoteIds.includes(state.proposal.id)||quoteId&&quoteId!==state.proposal.id)return {allowed:false,reason:'proposal_scope_mismatch'};
  if(state.owner.kind==='team')return {allowed:false,reason:'human_responsibility'};
  if(state.lastUserMessageId && state.lastUserMessageId!==messageId)return {allowed:false,reason:'stale_turn'};
  if(state.pending?.kind==='continuity_choice'||state.pending?.kind==='callback_phone')return {allowed:false,reason:'answer_to_other_question'};
  const intent=acceptanceIntent(text);
  const pendingAcceptance=state.pending?.kind==='acceptance'&&state.pending.patientId===state.patient.id&&state.pending.quoteId===state.proposal.id;
  if(pendingAcceptance && state.pending?.paymentConfirmation && (/^(?:si|si por favor)[.! ]*$/.test(normalize(text)) || explicitPayment.test(normalize(text))) &&
    (!understanding || understanding.messageId===messageId && (!understanding.action?.targetId || understanding.action.targetId===state.proposal.id)))
    return {allowed:true,reason:'answer_to_acceptance'};
  // A schedule question can interrupt a presented quote. A bare yes still answers only that question.
  if(state.pending?.kind==='information' && state.pending.requestedTime && !state.registration &&
    state.pending.patientId===state.patient.id && state.pending.quoteId===state.proposal.id &&
    understanding?.messageId===messageId && understanding.intent==='payment_request' &&
    (!understanding.action || understanding.action.kind==='none' && !understanding.action.targetId) &&
    /^(?:quiero|deseo) pagar(?: por favor)?[.! ]*$/.test(normalize(text)))
    return {allowed:true,reason:'explicit_acceptance'};
  const directConfirmation=/^(?:si[, ]+)?(?:estoy de acuerdo|acepto)(?: con (?:la propuesta|el servicio y el costo))?[.!\s]*$/.test(normalize(text));
  if(intent==='explicit'&&pendingAcceptance&&directConfirmation&&(!understanding||(
    understanding.messageId===messageId&&understanding.intent!=='ambiguous'&&
    (!understanding.action||understanding.action.kind==='none'))))return {allowed:true,reason:'explicit_acceptance'};
  if(understanding){
    const action=understanding.action;
    if(understanding.messageId!==messageId||understanding.intent==='ambiguous'||action?.kind!=='request_payment'||action.confidence!=='high'||action.targetId!==state.proposal.id||!action.evidence||!text.includes(action.evidence))return {allowed:false,reason:'unconfirmed_payment_intent'};
  }
  if(intent==='explicit')return {allowed:true,reason:'explicit_acceptance'};
  if(intent==='short'&&(!state.pending||state.pending.kind==='acceptance')&&(!state.pending||state.pending.patientId===state.patient.id&&state.pending.quoteId===state.proposal.id))return {allowed:true,reason:'answer_to_acceptance'};
  return {allowed:false,reason:'answer_to_other_question'};
}

export type ConversationPlan =
  | {kind:'inform';reason:string}
  | {kind:'reply';reason:'ask_doubt'|'doubts_cleared'|'clarification'|'acknowledgement'|'repair_doubts'|'explain_steps';text?:string}
  | {kind:'resume';reason:'resume_proposal'|'resume_pending'|'payment_instructions'|'show_quote'|'restart_regular'; recovery?:boolean; reminder?:boolean; ageProvided?:number}
  | {kind:'continue';reason:'normal_flow'};

export const choiceClarification='¿Qué opción prefieres?';

/** Central early-turn policy, independent of channel, DB and response wording. */
export function planConversationTurn(state:ConversationState,text:string,u?:ConversationUnderstanding,previous?:{id:string;content:string;role:string},priorUser?:{content:string;role:string}):ConversationPlan {
  const s=normalize(text);
  if(state.owner.kind==='bot' && state.pending?.kind==='visit' && state.pending.patientId===state.patient.id &&
    previous?.role==='assistant' && previous.id===state.pending.messageId && priorUser?.role==='user' &&
    repeatedConcern(text,priorUser.content))
    return {kind:'reply',reason:'clarification',text:'Para orientarte mejor, ¿ya ha recibido atención en SENSES o sería su primera consulta?'};
  // A self-introduction alone does not identify who needs care.
  if(state.owner.kind==='bot'&&!state.proposal&&!state.registration&&(!state.pending||state.pending.kind==='identity')&&
    /^(?:me llamo|mi nombre es) [\p{L}'-]+(?: [\p{L}'-]+){0,2}[.! ]*$/u.test(s)&&
    !/\b(?:y|quiero|necesito|consulta|para|tengo)\b/.test(s)&&(!state.patient.subject||u?.facts.patientSubject?.messageId===state.lastUserMessageId))
    return {kind:'reply',reason:'clarification',text:recipientQuestion};
  if(state.pending?.requestedTime&&state.patient.preferredTime?.messageId&&state.patient.preferredTime.messageId===state.lastUserMessageId)
    return {kind:'reply',reason:'explain_steps',text:'Gracias, tendré en cuenta esa preferencia. El equipo debe confirmar la disponibilidad. Si quieres que la revisen contigo, dime «quiero hablar con el equipo».'};
  if(state.owner.kind==='bot' && state.proposal && state.proposal.patientId===state.patient.id && !state.blockedQuoteIds.includes(state.proposal.id)){
    const currentQuestion=previous?.role==='assistant' && state.pending?.messageId===previous.id &&
      state.pending.patientId===state.patient.id && state.pending.quoteId===state.proposal.id;
    // A parent can provide the child's age between the proposal and consent.
    // Keep the same quote, and never interpret the age itself as permission.
    if(currentQuestion && !state.registration && ['hijo','hija'].includes(state.recommendation.patientSubject??'') &&
      (state.pending?.paymentConfirmation || state.pending?.kind==='doubts' || /(?:nombre.*edad|edad.*nombre)/.test(normalize(previous.content))) &&
      /^(?:[\p{L}'-]+ ){0,3}tiene (?:[1-9]|1[0-7]) anos[.! ]*$/u.test(s) &&
      !/\b(?:no|otra|otro|hermano|hermana)\b/.test(s))
      return {kind:'resume',reason:'payment_instructions',ageProvided:Number(s.match(/tiene (\d+) anos/)![1])};
    const wantsQuote=currentQuestion && quoteDeliveryQuestion(previous.content);
    // Older turns can be labelled acceptance even though they only offered a quote.
    if(wantsQuote && /^(?:quiero|deseo) pagar[.! ]*$/.test(s))return {kind:'resume',reason:'payment_instructions'};
    if(wantsQuote && isChoiceAffirmation(text))return {kind:'resume',reason:'show_quote'};
    const alreadyQuoted=/^(?:la )?(?:cotizacion|propuesta) ya me la (?:enviaste|diste|mandaste)(?:[,.!\s]+si)?[.! ]*$/.test(s);
    const permission=paymentPermission(state,text,u,state.lastUserMessageId??'');
    if(state.registration?.quoteId===state.proposal.id && (alreadyQuoted || explicitPayment.test(s)))
      return {kind:'resume',reason:alreadyQuoted?'resume_proposal':'payment_instructions',reminder:true,recovery:alreadyQuoted || s.includes('cotizacion')};
    if(alreadyQuoted)return {kind:'resume',reason:'payment_instructions',recovery:true};
    if(!state.registration && restartRegular(text))
      return {kind:'resume',reason:'restart_regular',reminder:!!state.pending?.paymentConfirmation};
    if(state.pending?.paymentConfirmation && permission.allowed)
      return {kind:'continue',reason:'normal_flow'};
    // Choosing the chat and asking for the procedure is one step: reuse the
    // presented proposal and answer with the configured means and amount.
    if(paymentProcedureQuestion(text))return {kind:'resume',reason:'payment_instructions'};
    if(/^[¿ ]*(?:y )?como (?:hago (?:el |mi )?pago|(?:puedo )?pagar|pago)[?.! ]*$/.test(s))
      return {kind:'resume',reason:'payment_instructions'};
    if(state.registration?.quoteId===state.proposal.id && /^(?:si[, ]+)?(?:quiero|deseo) pagar[.! ]*$/.test(s))
      return {kind:'resume',reason:'resume_proposal',reminder:true};
    if(!permission.allowed && explicitPayment.test(s))
      return {kind:'resume',reason:'payment_instructions'};
    const explanation = /^(?:si[, ]+)?(?:explicame|explica|cuentame|dime como)(?: por favor)?[.! ]*$/.test(s);
    const paymentQuestion = /^(?:(?:pero )?(?:eso )?ya me (?:lo )?dijiste[, .]*)?[¿ ]*como (?:se hace|hago|realizo) (?:el |mi )?pago[?.! ]*$/.test(s);
    const recover = /^(?:no me ibas a compartir (?:los )?datos(?: de pago)?|me dijiste que me (?:ibas a )?(?:enviarias|enviaras|compartirias|compartieras|mandarias|mandaras)(?: (?:los )?datos)?(?: oficiales)?(?: de pago)?|pagar[, ]+(?:cuales son )?(?:los )?datos(?: de pago)?)[?.! ]*$/.test(s);
    const linked=state.pending?.quoteId===state.proposal.id && state.pending.patientId===state.patient.id;
    const previousOffer=linked && previous?.role==='assistant' && previous.id===state.pending?.messageId &&
      state.pending.kind==='information' && /(?:pago|adelanto)[\s\S]+¿[^?]*(?:compart|envi)[^?]*datos[^?]*\?/i.test(previous.content);
    if(previousOffer && isChoiceAffirmation(text))return {kind:'resume',reason:'payment_instructions'};
    if(/^(?:pero )?ya me (?:lo )?dijiste(?: eso)?[.! ]*$/.test(s)){
      if(linked && state.pending?.paymentConfirmation)
        return {kind:'reply',reason:'clarification',text:'Disculpa la repetición. Si necesitas ayuda con el adelanto, puedes pedirme hablar con el equipo.'};
      if(linked && previous?.id===state.pending?.messageId && previous?.role==='assistant' &&
        priorUser?.role==='user' && !/\b(?:no|despues|luego|nunca)\b/.test(normalize(priorUser.content)) &&
        /\b(?:pagar|como (?:se hace|hago) el pago|datos de pago)\b/.test(normalize(priorUser.content)))
        return {kind:'resume',reason:'payment_instructions'};
      return {kind:'reply',reason:'repair_doubts',text:'Disculpa por repetir la propuesta. ¿Te explico cómo hacer el adelanto?'};
    }
    if(recover)return {kind:'resume',reason:'payment_instructions',recovery:true};
    if(paymentQuestion)return {kind:'resume',reason:'payment_instructions'};
    if(state.pending?.offeredExplanation && (isChoiceAffirmation(text)||explanation))
      return {kind:'resume',reason:'payment_instructions'};
    if(state.pending?.offeredExplanation && /^(?:no|no gracias|ahora no|despues|lo pensare)(?:,? gracias)?[.! ]*$/.test(s))
      return {kind:'reply',reason:'explain_steps',text:'De acuerdo 😊. Puedes retomar la conversación cuando quieras.'};
    if(state.pending?.offeredExplanation && /^(?:solo )?(?:respondi|conteste) a tu (?:ultima )?pregunta[.! ]*$/.test(s))
      return {kind:'reply',reason:'repair_doubts',text:'Gracias por aclararlo. Entiendo que no tienes dudas. ¿Te gustaría saber cómo hacer la reserva?'};
  }
  if (/^(?:entiendo|entendido|gracias|muchas gracias)[.!\s]*$/.test(s)) {
    return {kind:'reply',reason:'acknowledgement',text:'Con gusto 😊. Si tienes otra duda, aquí estoy.'};
  }
  if(state.owner.kind==='bot' && isChoiceAffirmation(text)){
    if(state.pending?.kind==='choice')return {kind:'reply',reason:'clarification',text:choiceClarification};
    if(!state.proposal && !state.registration && !state.pending && previous?.role==='assistant' &&
      !previous.content.includes('?') && priorUser?.role==='user' && isConcreteQuestion(priorUser.content))
      return {kind:'reply',reason:'clarification',text:'¿Qué más te gustaría saber sobre la consulta?'};
    if(state.pending?.kind==='information' && u?.action?.kind==='request_payment'){
      return {kind:'reply',reason:'clarification',text:'¿Qué te gustaría hacer ahora?'};
    }
  }
  // Real questions take precedence over an incorrectly proposed ask_doubt or registration.
  if(isConcreteQuestion(text)&&u?.action?.kind==='ask_doubt')return {kind:'inform',reason:'concrete_question'};
  if(u?.action?.kind==='ask_doubt'){
    if(state.pending?.kind==='doubts'&&state.pending.purpose==='collect')return {kind:'inform',reason:'doubt_already_requested'};
    return {kind:'reply',reason:'ask_doubt'};
  }
  if(u?.action?.kind==='doubts_cleared'||state.pending?.kind==='doubts'&&/^(?:no|ninguna|no tengo dudas)[.! ]*$/.test(s)){
    if(state.pending?.kind==='information'&&isChoiceAffirmation(text))
      return {kind:'reply',reason:'explain_steps',text:'Entiendo 😊. Si quieres continuar con la sesión, puedes pedirme los datos del adelanto.'};
    if(state.pending?.kind!=='doubts'||/^(?:no gracias|no quiero continuar|lo pensare)/.test(s))
      return {kind:'reply',reason:'acknowledgement',text:'Entendido 😊. Podemos dejarlo aquí por ahora.'};
    return {kind:'reply',reason:'doubts_cleared'};
  }
  if(u?.intent==='ambiguous'&&!isConcreteQuestion(text)){
    return {kind:'reply',reason:'clarification',text:u.clarification || '¿Podrías contarme un poco más sobre lo que necesitas?'};
  }
  if(u?.intent==='information'&&!['show_catalog','request_payment'].includes(u.action?.kind??'none')||isConcreteQuestion(text)&&acceptanceIntent(text)==='none'&&!u?.action?.kind?.match(/select_offer|show_catalog|confirm_package/))return {kind:'inform',reason:'information_first'};
  if(state.owner.kind==='bot' && u && u.messageId===state.lastUserMessageId && u.action?.kind==='none'){
    if(u.intent==='answer' && u.answeredField==='identity' && u.facts.contactGivenName?.messageId===u.messageId &&
      !state.patient.subject && !state.proposal && !state.registration && (!state.pending || state.pending.kind==='identity')){
      return {kind:'reply', reason:'clarification', text:recipientQuestion};
    }
    // If the interpreter missed a reference, ask for consent without authorizing a write.
    const quote=state.proposal;
    if(quote && quote.patientId===state.patient.id && !state.blockedQuoteIds.includes(quote.id) &&
      (!state.pending || (state.pending.kind==='acceptance' && state.pending.quoteId===quote.id && state.pending.patientId===state.patient.id)) &&
      /^(?:esta bien|me quedo con) (?:ese|esa)[.! ]*$/.test(s)){
      return {kind:'reply',reason:'clarification',text:'¿Deseas continuar con el pago de la última propuesta que te presenté?'};
    }
  }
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
