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

export function pendingQuestionKind(assistantText:string):PendingKind {
  const q=lastQuestion(assistantText);
  if(!q)return 'none';
  if(/\bo\b/.test(q) && /\b(?:continuar|avanz\w*|avancemos|contratar|reserv\w*|agend\w*|pagar|pago|adelanto)\b/.test(q))return 'choice';
  if(/\b(?:dudas?)\b/.test(q))return 'doubts';
  if(/atencion (?:seria para ti|es para ti o para otra persona)/.test(q))return 'recipient';
  if(/\b(?:recibido atencion|primera (?:consulta|vez)|atendio en senses|atendiste en senses)\b/.test(q))return 'visit';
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
  if(/\b(?:quiero|deseo)\s+(?:continuar|contratar|avanzar|pagar)\b/.test(s))return true;
  // Pointing back at the proposal ("esa está bien", "me quedo con esa").
  // A question such as "¿está bien ese?" asks, it does not accept.
  if(!text.includes('?')&&/^(?:si\s+)?(?:esta bien|esta bueno|me sirve|me quedo con|lo tomo|la tomo)\s+(?:ese|esa|eso|este|esta|el|la)\b/.test(s))return true;
  if(!text.includes('?')&&/^(?:ese|esa|eso|este|esta)\s+(?:esta bien|me sirve|me quedo|es)$/.test(s))return true;
  if(/\b(?:pasame|enviame|comparte|comparteme)\s+(?:los\s+)?datos(?:\s+de\s+pago)?\b/.test(s))return true;
  if(/\b(?:como|donde)\s+(?:pago|realizo el pago|hago el pago)\b/.test(s))return true;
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
