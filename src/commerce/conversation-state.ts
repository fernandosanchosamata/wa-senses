import { Db } from '../db/client';
import type { Advice } from './advice';
import type { Registration } from './registration';
import type { ConversationUnderstanding } from './understanding';
import { paymentAcceptanceQuestion, pendingQuestionKind, type PendingKind } from './acceptance';

export interface PendingQuestion {
  kind: PendingKind | 'identity' | 'relationship' | 'service_scope' | 'continuity_choice' | 'callback_phone';
  purpose: 'collect' | 'explain' | 'accept' | 'choose';
  paymentConfirmation?: boolean;
  offeredExplanation?: boolean;
  requestedTime?: boolean;
  messageId: string;
  patientId: string;
  quoteId?: string;
  offerId?: string;
}
/** Financial/appointment status is deliberately NOT copied into this document. */
export interface ConversationState {
  version: 1;
  revision: number;
  episodeId: string;
  patient: { id: string; subject?: string; name?: string; givenName?: string; preferredTime?: { value:string; messageId:string } };
  contact: { name?: string; givenName?: string; phone?: string; confirmed?: boolean };
  recommendation: Advice;
  registration?: Registration;
  interpretation?: ConversationUnderstanding;
  pending?: PendingQuestion;
  proposal?: { id: string; offerId: string; patientId: string };
  blockedQuoteIds: string[];
  owner: { kind: 'bot' | 'team'; ticketId?: string };
  lastUserMessageId?: string;
  lastOutputMessageId?: string;
  patientChangedMessageId?: string;
}
type Metadata = Record<string, unknown>;
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function parse(raw: string | null): Metadata {
  try { const value = JSON.parse(raw ?? '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  catch { return {}; }
}
export function stateFromMetadata(raw: string | null | undefined): ConversationState | undefined {
  const value = parse(raw ?? null).conversationState as ConversationState | undefined;
  if (!value) return;
  if (value.version !== 1 || !Number.isInteger(value.revision) || !value.patient?.id || !value.recommendation || !Array.isArray(value.blockedQuoteIds)) {
    throw new Error('Unsupported conversation state; refusing to overwrite it');
  }
  return value;
}
export async function readConversationState(db: Db, id: string): Promise<ConversationState | undefined> {
  const row = await db.first<{ metadata: string | null }>('SELECT metadata FROM conversations WHERE id=?', [id]);
  return stateFromMetadata(row?.metadata);
}
function refreshSubjects(state: ConversationState) {
  state.patient.subject = state.recommendation.patientSubject;
  const r = state.registration;
  state.patient.name = r?.patientName;
  state.patient.givenName = r?.patientGivenName;
  state.contact = { name: r?.contactName, givenName: r?.contactGivenName, phone: r?.contact, confirmed: r?.contactConfirmed };
}
function projections(metadata: Metadata, state: ConversationState): string {
  refreshSubjects(state);
  return JSON.stringify({ ...metadata, conversationState: state, commercialAdvice: state.recommendation,
    commercialRegistration: state.registration ?? null, conversationUnderstanding: state.interpretation ?? null });
}

/** Compare-and-swap the complete metadata, preserving unrelated keys on retry. */
export async function updateConversationState(
  db: Db, id: string, reduce: (state: ConversationState) => void | false,
  guard: { revision?: number; messageId?: string; outputMessageId?:string } = {},
): Promise<ConversationState | undefined> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await db.first<{ metadata: string | null }>('SELECT metadata FROM conversations WHERE id=?', [id]);
    const state = stateFromMetadata(row?.metadata);
    if (!row || !state) return;
    if (guard.revision !== undefined && guard.revision !== state.revision) return;
    if(guard.messageId){
      const latest=await db.first<{id:string}>("SELECT id FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
      if(latest?.id!==guard.messageId)return;
    }
    if(guard.outputMessageId){
      const latest=await db.first<{id:string}>("SELECT id FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1",[id]);
      if(latest?.id!==guard.outputMessageId)return;
    }
    if(reduce(state)===false)return state;
    state.revision++;
    const result = await db.run(`UPDATE conversations SET metadata=? WHERE id=? AND metadata IS ?
      AND (? IS NULL OR ?=(SELECT id FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1))
      AND (? IS NULL OR ?=(SELECT id FROM messages WHERE conversation_id=? AND role='assistant' ORDER BY created_at DESC,id DESC LIMIT 1))`,
      [projections(parse(row.metadata), state), id, row.metadata, guard.messageId ?? null, guard.messageId ?? null, id,guard.outputMessageId??null,guard.outputMessageId??null,id]);
    if (result.meta.changes) return state;
    if (guard.revision !== undefined) return;
  }
  throw new Error('Conversation state conflict');
}

/** Lazy, non-destructive migration of in-flight conversations. No remote SQL migration. */
export async function ensureConversationState(db: Db, id: string): Promise<ConversationState> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await db.first<{ metadata: string | null; open_ticket_id: string | null }>("SELECT c.metadata,t.id AS open_ticket_id FROM conversations c LEFT JOIN tickets t ON t.id=c.open_ticket_id AND t.status!='resolved' AND (t.category!='continuation' OR t.status='in_progress') WHERE c.id=?", [id]);
    if (!row) throw new Error('Conversation not found');
    const existing = stateFromMetadata(row.metadata);
    if (existing) return existing;
    const metadata = parse(row.metadata);
    metadata.conversationStateMigration ??= {version:1,commercialAdvice:metadata.commercialAdvice??null,
      commercialRegistration:metadata.commercialRegistration??null,conversationUnderstanding:metadata.conversationUnderstanding??null};
    const recommendation = (metadata.commercialAdvice ?? {}) as Advice;
    const quote = await db.first<{ id: string; offer_id: string }>("SELECT id,offer_id FROM commercial_quotes WHERE conversation_id=? AND status IN ('presented','accepted') ORDER BY created_at DESC,id DESC LIMIT 1", [id]);
    const registration = metadata.commercialRegistration as Registration | undefined;
    const state: ConversationState = { version: 1, revision: 0, episodeId: crypto.randomUUID(),
      patient: { id: crypto.randomUUID() }, contact: {}, recommendation,
      registration: registration?.quoteId === quote?.id ? registration : registration?{quoteId:quote?.id??'',
        contactName:registration.contactName,contactGivenName:registration.contactGivenName,contact:registration.contact,contactConfirmed:registration.contactConfirmed}:undefined,
      interpretation: metadata.conversationUnderstanding as ConversationUnderstanding | undefined,
      blockedQuoteIds: [], owner: row.open_ticket_id ? { kind: 'team', ticketId: row.open_ticket_id } : { kind: 'bot' } };
    if (quote) state.proposal = { id: quote.id, offerId: quote.offer_id, patientId: state.patient.id };
    const previous = await db.first<{ id: string; content: string;tool_calls:string|null }>("SELECT id,content,tool_calls FROM messages WHERE conversation_id=? AND role IN ('assistant','owner') ORDER BY created_at DESC,id DESC LIMIT 1", [id]);
    if (previous){
      let calls:unknown[]=[];
      try{const parsed=JSON.parse(previous.tool_calls??'[]');if(Array.isArray(parsed))calls=parsed;}catch{/* Older messages may lack diagnostics. */}
      setPending(state, previous.id, previous.content,calls);
    }
    const result = await db.run('UPDATE conversations SET metadata=? WHERE id=? AND metadata IS ?', [projections(metadata, state), id, row.metadata]);
    if (result.meta.changes) return state;
  }
  throw new Error('Conversation migration conflict');
}

/** Explicit identity switches, including two patients with the same relationship. Renames are corrections. */
export function explicitPatientSwitch(text: string): string | undefined {
  const s = normalize(text);
  if (/\b(?:no (?:es|seria) para mi|(?:ahora|esta vez|en realidad) .{0,25}para otra persona)\b/.test(s)) return 'other';
  const same = s.match(/\b(?:mi otro|mi otra|otro de mis|otra de mis) (hijos?|hijas?|hermanos?|hermanas?)\b/);
  if (same) return same[1].replace(/s$/, '');
  const relative = s.match(/\b(?:para|es para) mi (hijo|hija|pareja|madre|padre|hermano|hermana)\b/);
  if (relative) return relative[1];
  if (/\b(?:ahora|esta vez|en realidad) .{0,20}(?:para mi|para m[ií] mism[oa])\b/.test(s)) return 'self';
}
export async function beginConversationTurn(db: Db, id: string, messageId: string, text: string): Promise<ConversationState | undefined> {
  await ensureConversationState(db, id);
  const current = await readConversationState(db, id);
  if (current?.lastUserMessageId === messageId) return current;
  const nextSubject = explicitPatientSwitch(text);
  const anotherSame = /\b(?:mi otr[oa]|otr[oa] de mis)\b/.test(normalize(text));
  const changed = !!nextSubject && (!!current?.patient.subject && nextSubject !== current.patient.subject || anotherSame);
  const quotes = changed ? await db.all<{ id: string }>('SELECT id FROM commercial_quotes WHERE conversation_id=?', [id]) : [];
  const ticket=await db.first<{id:string}>("SELECT t.id FROM conversations c JOIN tickets t ON t.id=c.open_ticket_id WHERE c.id=? AND t.status!='resolved' AND (t.category!='continuation' OR t.status='in_progress')",[id]);
  return updateConversationState(db, id, state => {
    if (state.lastUserMessageId === messageId) return false;
    state.lastUserMessageId = messageId;
    state.owner=ticket?{kind:'team',ticketId:ticket.id}:{kind:'bot'};
    if (changed) resetPatient(state, nextSubject!, messageId, quotes.map(q => q.id));
    // Keep only a bounded time expression for this patient, never the full message.
    if(state.pending?.requestedTime && state.pending.patientId===state.patient.id){
      const time=normalize(text).trim().match(/^(?:(?:a partir de|desde|despues de|a) (?:las? )?)?((?:[01]?\d|2[0-3])(?::[0-5]\d)?(?:\s*(?:[ap]\.?\s*m\.?|de la (?:manana|tarde|noche)))?)[.! ]*$/);
      if(time&&/[:apm]|^1[3-9]|^2[0-3]/.test(time[1]))state.patient.preferredTime={value:time[1],messageId};
    }
  }, { messageId });
}
function resetPatient(state: ConversationState, subject: string, messageId: string, quotes: string[]) {
  const contact = { ...state.contact };
  state.episodeId = crypto.randomUUID();
  state.patient = { id: crypto.randomUUID(), subject };
  state.patientChangedMessageId = messageId;
  state.blockedQuoteIds = [...new Set([...state.blockedQuoteIds, ...quotes, ...(state.proposal ? [state.proposal.id] : [])])];
  state.recommendation = { patientSubject: subject, evidenceMessageId: messageId };
  state.proposal = undefined;
  state.pending = undefined;
  state.interpretation = undefined;
  // Preserve the contact, never the former patient's name/age/visit/discount permissions.
  state.registration = { quoteId: '', recipient: subject === 'self' ? 'self' : 'other',
    contactName: contact.name, contactGivenName: contact.givenName, contact: contact.phone, contactConfirmed: contact.confirmed };
}

export async function saveConversationAdvice(db: Db, id: string, advice: Advice, interpretation?: ConversationUnderstanding,
  revision?: number): Promise<ConversationState | undefined> {
  const before = await readConversationState(db, id);
  if (!before) return;
  const messageId = interpretation?.messageId;
  const changed = !!advice.patientSubject && !!before.patient.subject && advice.patientSubject !== before.patient.subject;
  const quotes = changed ? await db.all<{ id: string }>('SELECT id FROM commercial_quotes WHERE conversation_id=?', [id]) : [];
  return updateConversationState(db, id, state => {
    if (changed) {
      resetPatient(state, advice.patientSubject!, messageId ?? advice.evidenceMessageId ?? state.lastUserMessageId ?? '', quotes.map(q => q.id));
      const currentFacts = Object.fromEntries(Object.entries(interpretation?.facts ?? {}).filter(([, f]) => f?.messageId === messageId));
      if (interpretation) interpretation = { ...interpretation, facts: currentFacts };
      // Only facts about the NEW patient from this exact turn can survive.
      const fresh: Advice = { patientSubject: advice.patientSubject, evidenceMessageId: messageId };
      if (currentFacts.visit) fresh.visit = advice.visit;
      if (currentFacts.age) fresh.age = advice.age;
      if (currentFacts.audience) fresh.audience = advice.audience;
      state.recommendation = fresh;
    } else state.recommendation = { ...advice };
    if (interpretation) state.interpretation = interpretation;
  }, { revision, messageId });
}
export async function saveConversationRegistration(db: Db, id: string, registration: Registration, revision?:number, messageId?:string): Promise<ConversationState | undefined> {
  return updateConversationState(db, id, state => {
    if(state.blockedQuoteIds.includes(registration.quoteId)||state.proposal?.id!==registration.quoteId)return false;
    state.registration = { ...registration };
  },{revision,messageId});
}
export async function bindConversationProposal(db: Db, id: string, quoteId: string, offerId: string): Promise<void> {
  await updateConversationState(db, id, state => {
    if (state.blockedQuoteIds.includes(quoteId)) return;
    const replaced = state.proposal?.id !== quoteId;
    if (replaced) {
      state.pending = undefined;
      if(state.recommendation.understandingOfferId!==offerId)delete state.recommendation.understandingOfferId;
      if(state.recommendation.understoodOfferId!==offerId)delete state.recommendation.understoodOfferId;
      if (state.registration) state.registration = { ...state.registration, quoteId };
    }
    state.proposal = { id: quoteId, offerId, patientId: state.patient.id };
  });
}
function setPending(state: ConversationState, messageId: string, text: string, calls: unknown[] = []) {
  const diagnostics = calls as Array<{ toolName?: string; status?: string }>;
  const previousPending = state.pending;
  let kind: PendingQuestion['kind'] = pendingQuestionKind(text);
  // A short reply to a factual answer without a closing question is not consent to an older quote.
  if(kind==='none' && state.proposal && diagnostics.some(c=>c.toolName==='conversationPolicy' && c.status==='information_first'))kind='information';
  const registration = state.registration?.pending;
  const keptField=diagnostics.some(c=>c.toolName==='commercialRegistration'&&c.status==='preserve_pending');
  if (registration && (keptField || text.includes('?') && diagnostics.some(c => c.toolName === 'commercialRegistration'||c.toolName==='acceptQuote'||c.toolName==='submitPaymentReceipt'))) {
    kind = registration==='patientName'||registration==='patientSurname'||registration==='contactName'||registration==='contactSurname' ? 'identity' : registration === 'otherContact' ? 'contact' : registration;
  }
  const sequence = diagnostics.find(c => c.toolName === 'commercialSequence');
  if(kind!=='choice'&&diagnostics.some(c=>c.toolName==='quoteService'&&c.status==='presented')&&text.includes('?'))kind='doubts';
  if (sequence?.status === 'recipient_missing' || sequence?.status === 'recipient_clarification') kind = 'recipient';
  if (sequence?.status === 'visit_missing') kind = 'visit';
  const askingDoubt=diagnostics.some(c=>(c.toolName==='conversationPolicy'||c.toolName==='conversationUnderstanding')&&c.status==='ask_doubt');
  const askingScope=diagnostics.some(c=>c.status==='package_understanding_required');
  if(askingDoubt)kind='doubts';
  if(askingScope)kind='service_scope';
  const continuity=diagnostics.find(c=>c.toolName==='continuityContact')?.status;
  if(continuity==='continuity_choice'||continuity==='callback_phone'||continuity==='acceptance')kind=continuity;
  const paymentConfirmation=diagnostics.some(c=>c.toolName==='conversationPolicy'&&c.status==='confirm_advance');
  if(continuity==='chat_explanation')kind='information';
  if(paymentConfirmation)kind='acceptance';
  if(diagnostics.some(c=>c.toolName==='conversationPolicy'&&['doubts_cleared','repair_doubts','explain_steps'].includes(c.status??'')))kind='information';
  // The doubts-cleared offer can be the explicit payment confirmation itself;
  // then a "sí" answers that question and must not become a second confirmation.
  if(kind==='information'&&state.proposal&&diagnostics.some(c=>c.toolName==='conversationPolicy'&&c.status==='doubts_cleared')&&paymentAcceptanceQuestion(text))kind='acceptance';
  // A fallback or internal lead notice leaves no question, but it must not erase
  // the payment acceptance that is still tied to the live proposal. It stays
  // pending until the customer accepts, rejects or the proposal changes.
  const leadNotice = diagnostics.some(c => c.toolName === 'captureLead');
  const internalFallback = /no pude confirmar el envio|aun no he registrado|no pude registrar la aceptacion|necesito consultar o confirmar la tarifa/.test(normalize(text));
  // A failed model attempt did not resolve the customer's service choice.
  if(kind==='none' && previousPending?.kind==='continuity_choice' && previousPending.patientId===state.patient.id &&
    previousPending.quoteId && state.proposal?.id===previousPending.quoteId &&
    diagnostics.some(c=>c.toolName==='llmDiagnostic'&&'stage' in c&&c.stage==='attempt_failed'))return;
  const preserveAcceptance = kind === 'none' && previousPending?.kind === 'acceptance' &&
    previousPending.paymentConfirmation === true && !!state.proposal &&
    state.proposal.id === previousPending.quoteId && state.proposal.patientId === state.patient.id &&
    (leadNotice || internalFallback);
  state.pending = preserveAcceptance ? { ...previousPending } : kind === 'none' ? undefined : { kind, purpose: kind === 'acceptance' ? 'accept' : kind === 'doubts' || kind === 'information' ? 'explain' : kind === 'choice' || kind === 'catalog' ? 'choose' : 'collect',
    messageId, patientId: state.patient.id, quoteId: state.proposal?.id };
  if(askingDoubt&&state.pending)state.pending.purpose='collect';
  if(paymentConfirmation&&state.pending)state.pending.paymentConfirmation=true;
  if(state.pending&&kind==='acceptance'&&paymentAcceptanceQuestion(text))state.pending.paymentConfirmation=true;
  if(state.pending&&diagnostics.some(c=>c.toolName==='conversationPolicy'&&c.status==='request_time'))state.pending.requestedTime=true;
  if(state.pending&&(continuity==='chat_explanation'||diagnostics.some(c=>c.toolName==='conversationPolicy'&&(c.status==='doubts_cleared'||c.status==='repair_doubts'))))
    state.pending.offeredExplanation=true;
  if(askingScope&&state.pending){state.pending.purpose='choose';state.pending.offerId=state.recommendation.understandingOfferId;}
}
/** Records prepared output, not delivery. Delivery/outbox remains phase 7. */
export async function recordConversationOutput(db: Db, id: string, messageId: string, text: string, calls: unknown[] = []): Promise<void> {
  if (!await readConversationState(db, id)) return;
  await updateConversationState(db, id, state => {
    if(state.lastOutputMessageId===messageId)return false;
    state.lastOutputMessageId=messageId;
    setPending(state, messageId, text, calls);
  },{outputMessageId:messageId});
}
