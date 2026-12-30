import type { ConversationUnderstanding } from './understanding';

const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const compact=(s:string)=>normalize(s).replace(/[.!?¿¡,;:]/g,'').replace(/\s+/g,' ').trim();
const collapseRepeats=(s:string)=>s.replace(/(.)\1{1,}/g,'$1');

/** The stored interpretation must belong to this exact customer message and quote. */
export function contextualPaymentRequest(understanding:ConversationUnderstanding|undefined,messageId:string,quoteId?:string):boolean {
  const action=understanding?.action;
  return understanding?.messageId===messageId&&action?.kind==='request_payment'&&action.confidence==='high'&&
    !!action.targetId&&(!quoteId||action.targetId===quoteId);
}

/**
 * Which question did the bot leave pending? A short answer only means what that
 * question asked, so a "sí" to a doubt, a recipient or a phone question can
 * never be read as accepting a proposal.
 */
export type PendingKind='acceptance'|'doubts'|'recipient'|'visit'|'contact'|'choice'|'catalog'|'information'|'none';

function lastQuestion(text:string):string {
  const n=normalize(text);
  const end=n.lastIndexOf('?');
  if(end<0)return '';
  const opening=n.lastIndexOf('¿',end);
  if(opening>n.lastIndexOf('?',end-1))return n.slice(opening+1,end).trim();
  // Only the final question, not every clause since the previous question mark.
  const sentenceEnd=n.slice(0,end).replace(/(?<=\d)\.(?=\d)/g,' ').lastIndexOf('.');
  const start=Math.max(sentenceEnd,n.lastIndexOf('!',end-1),n.lastIndexOf('?',end-1));
  return n.slice(start+1,end).replace(/[¿¡]/g,'').trim();
}

/** Showing prices is not consent to create a payment, even if the question mentions the advance. */
export function quoteDeliveryQuestion(text:string):boolean {
  const q=lastQuestion(text);
  return /\b(?:envi\w*|mand\w*|compart\w*|present\w*|mostr\w*|muestr\w*|ver|recibir) (?:la |una |tu |esta )?(?:cotizacion|propuesta)\b/.test(q);
}

export function pendingQuestionKind(assistantText:string):PendingKind {
  const q=lastQuestion(assistantText);
  if(!q)return 'none';
  if(quoteDeliveryQuestion(assistantText))return 'information';
  if(/\b(?:explique|explico) como continuar\b/.test(q))return 'information';
  if(/\bo\b/.test(q) && /\b(?:continuar|avanz\w*|avancemos|contratar|reserv\w*|agend\w*|pagar|pago|adelanto)\b/.test(q))return 'choice';
  if(/\b(?:dudas?)\b/.test(q))return 'doubts';
  if(/atencion (?:seria para ti|es para ti o para otra persona)/.test(q))return 'recipient';
  if(/\b(?:recibido atencion|primera (?:consulta|atencion|vez)|atendio en senses|atendiste en senses)\b/.test(q))return 'visit';
  if(/\b(?:contactarte|contactarlo|contactarla|mismo whatsapp|numero|telefono)\b/.test(q))return 'contact';
  // "¿Quieres que te presente la propuesta?" asks permission to quote, not consent.
  if(/\b(?:presente|presentar|muestre|muestro|muestras|cotice|cotizar)\b/.test(q))return 'information';
  // "¿La última opción o la anterior?" is a choice between proposals, not acceptance.
  if(/\bo\b/.test(q))return 'choice';
  if(/\b(?:sobre que opcion|que servicio|que servicios)\b/.test(q))return 'catalog';
  if(/\b(?:deseas|quieres)\b/.test(q)&&
    /\b(?:continuar|contratar|contratacion|avanzar|pagar|propuesta|adelanto|condiciones)\b/.test(q))return 'acceptance';
  if(/\b(?:confirmas|aceptas)\b/.test(q)&&/\b(?:servicio|costo|precio|propuesta|adelanto|condiciones)\b/.test(q))return 'acceptance';
  if(/\b(?:estas|estan) de acuerdo\b/.test(q))return 'acceptance';
  return 'information';
}

/**
 * A question that asks the customer to accept the presented proposal. Only this
 * kind of pending converts a bare "sí" into payment consent; a doubt, recipient
 * or phone question never does. It also covers questions the model writes in
 * free text ("¿Aceptas este servicio y costo para enviarte los datos de pago?").
 */
export function paymentAcceptanceQuestion(assistantText:string):boolean {
  if(pendingQuestionKind(assistantText)!=='acceptance')return false;
  const q=lastQuestion(assistantText);
  return /\b(?:servicio|costo|precio|propuesta|adelanto|condiciones|pago|pagar|contratar)\b/.test(q);
}

/**
 * A payment-procedure question, including a channel choice in front of it:
 * "continuar por aquí, ¿cómo se hace el pago?". It reuses the current proposal
 * instead of quoting again.
 */
export function paymentProcedureQuestion(text:string):boolean {
  const s=compact(text)
    .replace(/^(?:si )?(?:dale )?(?:quiero |deseo |prefiero )?(?:continuar|continuemos|seguir|sigamos|seguimos|sigo|avanzar|avancemos|me quedo)(?: por (?:aqui|este chat|este medio|este canal|el chat|whatsapp))?/,'')
    .replace(/^\s*por (?:aqui|este chat|este medio|este canal|el chat|whatsapp)/,'')
    .replace(/^\s*(?:y|pero)\s+/,'')
    .replace(/^\s*(?:pero )?(?:eso )?ya me (?:lo )?dijiste\s+/,'')
    .replace(/^[¿ ]+/,'')
    .trim();
  return /^(?:como (?:se hace|hago|realizo|se realiza|se paga|pago|abono)(?: (?:el |mi )?pago| para pagar| (?:el |la )?adelanto)?|donde (?:pago|hago el pago|realizo el pago)|cuales son (?:los )?datos(?: de pago)?|me (?:pasas|envias|compartes) (?:los )?datos(?: de pago)?)$/.test(s);
}

const AFFIRMATIVE=/^(?:si|sip|sipi|sep|simon|sisas|claro|claro que si|por supuesto|ok|okay|oki|okis|dale|de una|correcto|exacto|asi es|eso es|listo|perfecto|va|yes|yeah|yep|obvio|seguro|adelante)$/;
const NEGATIVE=/^(?:no|nop|nope|nel|para nada|no gracias|no por favor|todavia no|aun no)$/;

export function isAffirmativeShort(text:string):boolean{return AFFIRMATIVE.test(collapseRepeats(compact(text)));}
export function isChoiceAffirmation(text:string):boolean {
  return isAffirmativeShort(text) || compact(text)==='si por favor';
}
export function isNegativeShort(text:string):boolean{return NEGATIVE.test(collapseRepeats(compact(text)));}

/**
 * Full acceptance or payment wording. It does not include a bare "sí": that
 * only counts when the pending question itself asked whether to continue.
 */
export function isExplicitAcceptance(text:string):boolean {
  const s=compact(text).replace(/\s*\b(?:gracias|por favor)\b\s*$/,'').trim();
  if(!s)return false;
  if(/^(?:no\b|nunca\b)|(?:^|\s)no\s+(?:estoy|quiero|deseo|acepto|confirmo)/.test(s))return false;
  if(/^(?:si\s+)?(?:estoy|estamos) de acuerdo(?:\s+.*)?$/.test(s))return true;
  if(/^(?:si\s+)?(?:de acuerdo|acepto|confirmo)(?:\s+(?:con|el|la|las|los|servicio|servicio y|condiciones|costo|precio|adelanto|propuesta).*)?$/.test(s))return true;
  if(/\b(?:despues|luego|manana|mas tarde|otro dia)\b/.test(s) && /\bpagar\b/.test(s))return false;
  if(/\b(?:quiero|deseo)\s+(?:continuar|contratar|avanzar|pagar)\b/.test(s))return true;
  // Pointing back at the proposal ("esa está bien", "me quedo con esa").
  // A question such as "¿está bien ese?" asks, it does not accept.
  if(!text.includes('?')&&/^(?:si\s+)?(?:esta bien|esta bueno|me sirve|me quedo con|lo tomo|la tomo)\s+(?:ese|esa|eso|este|esta|el|la)\b/.test(s))return true;
  if(!text.includes('?')&&/^(?:ese|esa|eso|este|esta)\s+(?:esta bien|me sirve|me quedo|es)$/.test(s))return true;
  if(/\b(?:pasame|enviame|comparte|comparteme)\s+(?:los\s+)?datos(?:\s+de\s+pago)?\b/.test(s))return true;
  // A question about the process is not permission to create a payment.
  if(/\bdonde\s+(?:pago|realizo el pago|hago el pago)\b/.test(s))return true;
  return false;
}

export type AcceptanceIntent='explicit'|'short'|'none';
export function acceptanceIntent(text:string):AcceptanceIntent {
  if(isExplicitAcceptance(text))return 'explicit';
  if(isAffirmativeShort(text))return 'short';
  return 'none';
}

/**
 * A short affirmative only accepts when the pending question was about
 * continuing/contracting, or when the last message was a statement with no
 * question at all (the proposal itself).
 */
export function acceptanceAllowedByPending(assistantText:string,text:string,intent:AcceptanceIntent):boolean {
  if(intent==='explicit')return true;
  if(intent!=='short')return false;
  const kind=pendingQuestionKind(assistantText);
  return kind==='acceptance'||kind==='none';
}

export function fallbackAcceptance(assistantText:string,text:string):boolean {
  return acceptanceAllowedByPending(assistantText,text,acceptanceIntent(text));
}

/** Interpreted consent is still rejected when its evidence answers another question. */
export function contextualAcceptanceAllowed(assistantText:string,evidence:string):boolean {
  return acceptanceAllowedByPending(assistantText,evidence,acceptanceIntent(evidence));
}
