import { Db } from '../db/client';
import type { Env } from '../env';
import { SettingsRepo } from '../db/settings';
import { audienceRequest, audienceStatus, type AudienceFields } from './audience';
import { loadCatalogContext } from './catalog-context';
import { fallbackAcceptance, contextualPaymentRequest, contextualAcceptanceAllowed } from './acceptance';
import type { ConversationUnderstanding } from './understanding';
import { advice,adviceAudience,quoteAdvice,regular,normalize } from './advice';
import { publicDescription } from './public-offers';
import { refreshCommercialSummary } from './lead-summary';
import { bindConversationProposal, readConversationState } from './conversation-state';
import { paymentPermission } from './conversation-policy';

export interface Offer extends AudienceFields {
  id: string; name: string; category: string; description: string; modality: string;
  sessions: number | null; includes_report: number; price_minor: number | null;
  advance_minor: number | null; terms: string; source: string; active: number;
  conflict: number; valid_until: number | null; updated_at: number;
}
interface Quote { id: string; conversation_id: string; offer_id: string; offer_version: number;
  snapshot: string; status: string; accepted_message_id: string | null; presented_message_id?: string | null;
  presented_at?: number | null; created_at: number; expires_at: number }
export interface Payment { id: string; quote_id: string; conversation_id: string; amount_minor: number;
  currency: string; status: string; reference: string | null; verified_by: string | null; verified_at: number | null; created_at: number }
export const money = (minor: number) => `S/ ${(minor / 100).toFixed(2)}`;

export function economicBlock(offer: Offer, now = Date.now()): string | null {
  if (!offer.active) return 'inactive';
  if (offer.conflict) return 'conflicting_sources';
  if (offer.valid_until !== null && offer.valid_until <= now) return 'expired';
  if (offer.price_minor === null) return 'price_missing';
  if (offer.advance_minor === null) return 'advance_missing';
  if (offer.advance_minor <= 0 || offer.advance_minor > offer.price_minor) return 'invalid_advance';
  return null;
}

export class CommerceRepo {
  readonly db: Db;
  constructor(readonly env: Env) { this.db = new Db(env.DB); }
  list() { return this.db.all<Offer>('SELECT * FROM commercial_offers ORDER BY name,category'); }
  get(id: string) { return this.db.first<Offer>('SELECT * FROM commercial_offers WHERE id=?', [id]); }
  async eligibility(conversationId:string,offer:Offer) {
    const policy=await advice(this.db,conversationId);
    if(policy.audience||policy.age!==undefined)return adviceAudience(offer,policy);
    const context=await loadCatalogContext(this,conversationId);
    if(context)return audienceStatus(offer,audienceRequest(context.query));
    const messages=await this.db.all<{role:string;content:string;tool_calls:string|null}>('SELECT role,content,tool_calls FROM messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT 30',[conversationId]);
    let request:ReturnType<typeof audienceRequest>={};
    for(const message of messages){
      if(message.role!=='user')continue;
      const found=audienceRequest(message.content);
      request={audience:request.audience??found.audience,age:request.age??found.age};
      if(request.audience&&request.age!==undefined)break;
    }
    return audienceStatus(offer,request);
  }
  async search(query: string, scope?: {packages:boolean; terms:string[]; regularOnly?:boolean}) {
    const requested=audienceRequest(query);
    const normalized = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const tokens = normalized(query).split(/\s+/).filter(t => t.length > 2 && !/^\d+$/.test(t) && !['cuanto','cuesta','precio','tarifa','para','una','del','las','los','por','nino','ninos','nina','ninas','infantil','adolescente','adolescentes','adulto','adultos','anos'].includes(t));
    const allServices=query.trim()==='*'||(!tokens.length&&(requested.audience!==undefined||requested.age!==undefined));
    const ranked = (await this.list()).filter(o => {
      if (!o.active || !scope) return !!o.active;
      if(scope.regularOnly&&!regular(o))return false;
      const name=normalized(o.name);
      if(scope.packages&&!/\bpaquetes?\b/.test(name))return false;
      const words=normalized(o.name+' '+o.description).split(/[^a-z]+/);
      return scope.terms.every(term=>['virtual','presencial'].includes(term)
        ?normalized(o.modality||'').split(/[^a-z]+/).includes(term)
        :words.includes(term)||
        (term==='terapia'&&/\batencion familiar y de pareja\b|\blenguaje y comunicacion\b/.test(name)));
    }).map(o => ({o,
      score: tokens.reduce((score,t) => score + (normalized(`${o.name} ${o.category}`).includes(t) ? 2 : normalized(o.description).includes(t) ? 1 : 0),0),
    })).filter(entry => allServices||entry.score > 0).sort((a,b)=>b.score-a.score);
    // Keep equally relevant categories together; do not mix weaker keyword hits
    // into a specific request (e.g. psychological evaluation versus certificates).
    const best = ranked[0]?.score;
    return ranked.filter(entry=>entry.score===best&&(regular(entry.o)&&entry.o.age_min==null&&entry.o.age_max==null?audienceStatus(entry.o,{audience:requested.audience}):audienceStatus(entry.o,requested))!=='excluded').map(({o}) => ({
      id:o.id,name:o.name,category:o.category,description:o.description,modality:o.modality,
      sessions:o.sessions,includesReport:!!o.includes_report,
      audiences:o.audiences??'',ageMin:o.age_min??null,ageMax:o.age_max??null,categoryDescription:o.category_description??'',audienceStatus:regular(o)&&o.age_min==null&&o.age_max==null?audienceStatus(o,{audience:requested.audience}):audienceStatus(o,requested),
      currency:'PEN',priceMinor:o.conflict || o.valid_until !== null && o.valid_until <= Date.now() ? null : o.price_minor,
      price:o.conflict || o.valid_until !== null && o.valid_until <= Date.now() || o.price_minor===null ? null : money(o.price_minor),
      advanceMinor:o.advance_minor,block:economicBlock(o),
    }));
  }
  async save(input: Omit<Offer,'updated_at'>) {
    if((input.audiences??'').split(',').filter(Boolean).some(v=>!['children','adolescents','adults'].includes(v)))throw new Error('Público no válido');
    for(const age of [input.age_min,input.age_max])if(age!=null&&(!Number.isInteger(age)||age<0||age>120))throw new Error('Edad no válida');
    if(input.age_min!=null&&input.age_max!=null&&input.age_min>input.age_max)throw new Error('Edad mínima mayor que máxima');
    if (input.price_minor !== null && (!Number.isSafeInteger(input.price_minor) || input.price_minor < 0)) throw new Error('Precio no válido');
    if (input.advance_minor !== null && (!Number.isSafeInteger(input.advance_minor) || input.advance_minor <= 0 || input.price_minor === null || input.advance_minor > input.price_minor)) throw new Error('Adelanto no válido');
    const previous = await this.get(input.id);
    const updated = Math.max(Date.now(), (previous?.updated_at ?? 0) + 1);
    await this.db.run(`INSERT INTO commercial_offers(id,name,category,description,modality,sessions,includes_report,price_minor,advance_minor,terms,source,active,conflict,valid_until,updated_at,audiences,age_min,age_max,category_description)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,category=excluded.category,description=excluded.description,modality=excluded.modality,sessions=excluded.sessions,includes_report=excluded.includes_report,price_minor=excluded.price_minor,advance_minor=excluded.advance_minor,terms=excluded.terms,source=excluded.source,active=excluded.active,conflict=excluded.conflict,valid_until=excluded.valid_until,updated_at=excluded.updated_at,audiences=excluded.audiences,age_min=excluded.age_min,age_max=excluded.age_max,category_description=excluded.category_description`,
      [input.id,input.name,input.category,input.description,input.modality,input.sessions,input.includes_report,input.price_minor,input.advance_minor,input.terms,input.source,input.active,input.conflict,input.valid_until,updated,input.audiences??previous?.audiences??'',input.age_min===undefined?previous?.age_min??null:input.age_min,input.age_max===undefined?previous?.age_max??null:input.age_max,input.category_description??previous?.category_description??'']);
  }
  async quote(conversationId: string, offerId: string) {
    if(await this.db.first("SELECT id FROM tickets WHERE conversation_id=? AND category='safety' AND status!='resolved' LIMIT 1",[conversationId]))return {error:'safety_handoff_pending'};
    if(await this.db.first("SELECT id FROM tickets WHERE conversation_id=? AND status='in_progress' LIMIT 1",[conversationId]))return {error:'human_responsibility'};
    const offer = await this.get(offerId);
    if (!offer) return {error:'offer_not_found'};
    const policyBlock=await quoteAdvice(this,conversationId,offer);if(policyBlock)return policyBlock;
    const eligibility=await this.eligibility(conversationId,offer);
    if(eligibility!=='confirmed')return {error:eligibility==='excluded'?'audience_excluded':'audience_pending'};
    const blocked = economicBlock(offer);
    if (blocked) return {error:blocked,message:'No se puede cotizar ni solicitar pago. Requiere revisión humana.'};
    const conversationState=await readConversationState(this.db,conversationId);
    const candidates = await this.db.all<Quote>("SELECT * FROM commercial_quotes WHERE conversation_id=? AND offer_id=? AND offer_version=? AND status='presented' AND expires_at>? ORDER BY created_at DESC,id DESC",[conversationId,offer.id,offer.updated_at,Date.now()]);
    const latest=await this.db.first<{id:string}>('SELECT id FROM commercial_quotes WHERE conversation_id=? ORDER BY created_at DESC,id DESC LIMIT 1',[conversationId]);
    const existing=candidates.find(q=>q.id===latest?.id&&!conversationState?.blockedQuoteIds.includes(q.id));
    const id = existing?.id ?? crypto.randomUUID();
    const snapshot = {offerId:offer.id,name:offer.name,category:offer.category,currency:'PEN',priceMinor:offer.price_minor!,advanceMinor:offer.advance_minor!,balanceMinor:offer.price_minor!-offer.advance_minor!};
    if (!existing) await this.db.run('INSERT INTO commercial_quotes(id,conversation_id,offer_id,offer_version,snapshot,created_at,expires_at) VALUES(?,?,?,?,?,MAX(?,COALESCE((SELECT MAX(created_at)+1 FROM commercial_quotes WHERE conversation_id=?),0)),?)', [id,conversationId,offer.id,offer.updated_at,JSON.stringify(snapshot),Date.now(),conversationId,Date.now()+24*60*60_000]);
    if(conversationState)await bindConversationProposal(this.db,conversationId,id,offer.id);
    return {quoteId:id,...snapshot,category:'',modality:offer.modality,description:publicDescription(offer.description,offer.category),message:'Presenta brevemente el servicio, modalidad, total, adelanto y saldo y espera confirmación expresa del costo. El pago no confirma la cita.'};
  }
  async accept(conversationId: string, quoteId: string) {
    const current = await this.db.first<Quote>('SELECT * FROM commercial_quotes WHERE id=? AND conversation_id=?',[quoteId,conversationId]);
    const previousStatus = current?.status ?? null;
    const block = async (reason: string, message?: string) => {
      await this.recordEvent({conversationId,quoteId,type:'acceptance_blocked',reason,previousStatus});
      return message?{error:reason,message}:{error:reason};
    };
    if(await this.db.first("SELECT id FROM tickets WHERE conversation_id=? AND category='safety' AND status!='resolved' LIMIT 1",[conversationId]))return block('safety_handoff_pending');
    if(await this.db.first("SELECT id FROM tickets WHERE conversation_id=? AND status='in_progress' LIMIT 1",[conversationId]))return block('human_responsibility');
    const q = current;
    const conversationState=await readConversationState(this.db,conversationId);
    if(conversationState&&(conversationState.blockedQuoteIds.includes(quoteId)||conversationState.proposal?.id!==quoteId))return block('quote_changed');
    if(conversationState?.owner.kind==='team')return block('human_responsibility');
    if (!q || q.expires_at <= Date.now()) return block('quote_not_available');
    const offer = await this.get(q.offer_id);
    if(offer){const policyBlock=await quoteAdvice(this,conversationId,offer);if(policyBlock)return block(policyBlock.error,policyBlock.message);}
    if(offer&&await this.eligibility(conversationId,offer)!=='confirmed')return block('audience_pending');
    if (!offer || economicBlock(offer) || offer.updated_at !== q.offer_version) return block('quote_changed');
    const existing = await this.db.first<Payment>('SELECT * FROM commercial_payments WHERE quote_id=?',[q.id]);
    if (existing) {
      const instructions = (await new SettingsRepo(this.db).get('commercial_payment_instructions'))?.trim();
      if (existing.status !== 'verified' && !instructions) return block('payment_instructions_missing');
      return {paymentId:existing.id,status:existing.status,amountMinor:existing.amount_minor,instructions};
    }
    const last = await this.db.first<{id:string;content:string;created_at:number}>("SELECT id,content,created_at FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[conversationId]);
    if(!last)return block('explicit_acceptance_required');
    if(conversationState?.pending){
      const question=await this.db.first<{created_at:number}>('SELECT created_at FROM messages WHERE id=? AND conversation_id=?',[conversationState.pending.messageId,conversationId]);
      if(question&&question.created_at>=last.created_at)return block('explicit_acceptance_required');
    }
    // The quote must still be the latest proposal. A replaced or newer proposal
    // cannot be accepted by answering an older presentation.
    const latestQuote=await this.db.first<{id:string}>('SELECT id FROM commercial_quotes WHERE conversation_id=? ORDER BY created_at DESC,id DESC LIMIT 1',[conversationId]);
    if(latestQuote?.id!==q.id)return block('quote_changed');
    const context=await this.db.first<{value:string|null}>("SELECT json_extract(metadata,'$.conversationUnderstanding') value FROM conversations WHERE id=?",[conversationId]);
    let understanding:ConversationUnderstanding|undefined;
    try{understanding=JSON.parse(context?.value??'null')??undefined;}catch{}
    const currentUnderstanding=understanding?.messageId===last.id?understanding:undefined;
    const contextualRequest=contextualPaymentRequest(currentUnderstanding,last.id,q.id);
    // A short answer belongs to the question the bot just asked. Without this
    // gate, "sí" answering "¿Tienes alguna duda?" would release payment data.
    const previousAssistant=await this.db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role IN ('assistant','owner') AND created_at<? ORDER BY created_at DESC,id DESC LIMIT 1",[conversationId,last.created_at]);
    const previousAssistantText=previousAssistant?.content??'';
    const evidence=currentUnderstanding?.action?.evidence??last.content;
    const accepts=conversationState?paymentPermission(conversationState,last.content,currentUnderstanding,last.id,q.id).allowed:contextualRequest
      ? contextualAcceptanceAllowed(previousAssistantText,evidence)
      : fallbackAcceptance(previousAssistantText,last.content);
    if(!accepts)return block('explicit_acceptance_required','Presenta el servicio, total, adelanto y saldo y solicita aceptación expresa en un turno posterior.');
    const snap = JSON.parse(q.snapshot) as {name:string;category:string;priceMinor:number;advanceMinor:number;balanceMinor:number};
    let presentationOk=false;
    if(q.presented_message_id){
      // Structured record: the quote knows which assistant message presented it.
      const presentedMessage=await this.db.first<{id:string;role:string;created_at:number}>('SELECT id,role,created_at FROM messages WHERE id=? AND conversation_id=?',[q.presented_message_id,conversationId]);
      presentationOk=!!presentedMessage&&presentedMessage.role!=='user'&&last.created_at>presentedMessage.created_at;
    }else{
      // Legacy quotes created before structured presentation tracking: keep the
      // original evidence checks so in-flight conversations stay safe.
      const presented = await this.db.all<{content:string;tool_calls:string|null}>("SELECT content,tool_calls FROM messages WHERE conversation_id=? AND role='assistant' AND created_at>=? AND created_at<? ORDER BY created_at DESC,id DESC",[conversationId,q.created_at,last.created_at]);
      const eligiblePresentations=contextualRequest?presented:presented.slice(0,1);
      const presentedQuote=eligiblePresentations.find(message=>{
        try{return JSON.parse(message.tool_calls??'[]').some((call:{toolName:string;quoteId?:string;input?:{offerId?:string}})=>call.toolName==='quoteService'&&(call.quoteId===q.id||(!call.quoteId&&call.input?.offerId===q.offer_id)));}catch{return false;}
      });
      const presentation = presentedQuote?.content ?? '';
      const numbers = presentation.match(/\d+(?:[.,]\d{1,2})?/g)?.map(v => Math.round(Number(v.replace(',','.'))*100)) ?? [];
      const normalized=(s:string)=>s.replace(/\s+/g,' ').trim().toLowerCase();
      presentationOk=!!presentedQuote&&last.created_at>q.created_at&&numbers.includes(snap.priceMinor)&&numbers.includes(snap.advanceMinor)&&numbers.includes(snap.priceMinor-snap.advanceMinor)&&normalized(presentation).includes(normalized(snap.name));
    }
    if(!presentationOk)return block('explicit_acceptance_required','Presenta el servicio, total, adelanto y saldo y solicita aceptación expresa en un turno posterior.');
    const instructions = (await new SettingsRepo(this.db).get('commercial_payment_instructions'))?.trim();
    if (!instructions) return block('payment_instructions_missing');
    const id = crypto.randomUUID(), now = Date.now();
    await this.env.DB.batch([
      this.env.DB.prepare("UPDATE commercial_quotes SET status='accepted',accepted_message_id=? WHERE id=? AND status='presented' AND expires_at>? AND EXISTS (SELECT 1 FROM commercial_offers o WHERE o.id=offer_id AND o.updated_at=offer_version AND o.active=1 AND o.conflict=0 AND (o.valid_until IS NULL OR o.valid_until>?))").bind(last.id,q.id,now,now),
      this.env.DB.prepare("INSERT OR IGNORE INTO commercial_payments(id,quote_id,conversation_id,amount_minor,created_at) SELECT ?,id,conversation_id,?,? FROM commercial_quotes WHERE id=? AND status='accepted'").bind(id,snap.advanceMinor,now,q.id),
      this.env.DB.prepare("INSERT OR IGNORE INTO leads(id,conversation_id,contact,channel_user_id,intent,status,metadata,created_at,updated_at) SELECT 'quote:'||q.id,q.conversation_id,NULL,c.channel_user_id,'Propuesta aceptada','new',q.snapshot,?,? FROM commercial_quotes q JOIN conversations c ON c.id=q.conversation_id WHERE q.id=? AND q.status='accepted'").bind(now,now,q.id),
    ]);
    const payment = await this.db.first<Payment>('SELECT * FROM commercial_payments WHERE quote_id=?',[q.id]);
    if(!payment)return block('quote_changed');
    await this.recordEvent({conversationId,quoteId,type:'quote_accepted',previousStatus:q.status,nextStatus:'accepted'});
    await refreshCommercialSummary(this.db,conversationId);
    return {paymentId:payment.id,status:payment.status,currency:'PEN',amountMinor:payment.amount_minor,instructions,message:'Pago pendiente. Solo Caja puede verificarlo. No hay cita confirmada.'};
  }
  /** Record that an assistant message actually presented this quote's amounts. */
  async markPresented(quoteId: string, messageId: string): Promise<boolean> {
    try{
      const quote=await this.db.first<Quote>('SELECT * FROM commercial_quotes WHERE id=?',[quoteId]);
      if(!quote||quote.status!=='presented')return false;
      const message=await this.db.first<{content:string;created_at:number;role:string}>('SELECT content,created_at,role FROM messages WHERE id=? AND conversation_id=?',[messageId,quote.conversation_id]);
      if(!message||message.role==='user')return false;
      const snap=JSON.parse(quote.snapshot) as {name:string;priceMinor:number;advanceMinor:number;balanceMinor:number};
      const numbers=message.content.match(/\d+(?:[.,]\d{1,2})?/g)?.map(v=>Math.round(Number(v.replace(',','.'))*100))??[];
      const complete=numbers.includes(snap.priceMinor)&&numbers.includes(snap.advanceMinor)&&numbers.includes(snap.balanceMinor)&&normalize(message.content).includes(normalize(snap.name));
      if(!complete)return false;
      await this.db.run("UPDATE commercial_quotes SET presented_message_id=?,presented_at=? WHERE id=? AND status='presented'",[messageId,message.created_at,quoteId]);
      return true;
    }catch(error){
      console.warn('[markPresented]',quoteId,error instanceof Error?error.message:String(error));
      return false;
    }
  }
  /** Structured trace of commercial decisions; never stores payment data. */
  private async recordEvent(event:{conversationId:string;quoteId?:string|null;type:string;reason?:string|null;previousStatus?:string|null;nextStatus?:string|null;actor?:string|null}) {
    try{
      await this.db.run('INSERT INTO commercial_events(id,conversation_id,quote_id,type,reason,previous_status,next_status,actor,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        [crypto.randomUUID(),event.conversationId,event.quoteId??null,event.type,event.reason??null,event.previousStatus??null,event.nextStatus??null,event.actor??null,Date.now()]);
    }catch(error){
      console.warn('[commercialEvent]',event.type,event.reason,error instanceof Error?error.message:String(error));
    }
  }
  paymentStatus(conversationId: string, id: string) {
    return this.db.first<{id:string;status:string;amount_minor:number;currency:string}>('SELECT p.id,p.status,p.amount_minor,p.currency,c.status AS coordination_status,c.professional,c.appointment_at,c.appointment_zone FROM commercial_payments p LEFT JOIN commercial_coordination c ON c.payment_id=p.id WHERE p.id=? AND p.conversation_id=?',[id,conversationId]);
  }
  async verify(paymentId: string, reference: string|null, actor: string) {
    reference=reference?.trim()||null;
    actor=actor.trim();
    const payment = await this.db.first<Payment>('SELECT * FROM commercial_payments WHERE id=?',[paymentId]);
    if (!payment) throw new Error('Pago no encontrado');
    if (!['pending','verified'].includes(payment.status)) throw new Error('Pago en un estado no verificable');
    if(payment.status==='pending'&&!await this.db.first('SELECT id FROM payment_receipts WHERE payment_id=? LIMIT 1',[paymentId]))throw new Error('Pago sin comprobante asociado: revisa y asocia la captura antes de verificar');
    if (!actor) throw new Error('Indica el responsable de la verificación');
    if(payment.status==='pending'&&!await this.db.first('SELECT r.id FROM payment_receipts r JOIN commercial_receipt_reviews rv ON rv.receipt_id=r.id WHERE r.payment_id=? AND rv.actor=? LIMIT 1',[paymentId,actor.trim()]))throw new Error('El responsable debe iniciar la verificación desde el pipeline antes de confirmar el pago');
    if (payment.status === 'verified' && (payment.reference !== reference || payment.verified_by !== actor)) throw new Error('El pago ya está verificado con otros datos');
    const now = Date.now();
    // Payment and coordination task become visible atomically. UNIQUE reference
    // prevents the same financial transaction from confirming two payments.
    await this.env.DB.batch([
      this.env.DB.prepare("UPDATE commercial_payments SET status='verified',reference=?,verified_by=?,verified_at=? WHERE id=? AND status='pending'").bind(reference,actor,now,paymentId),
      this.env.DB.prepare('INSERT OR IGNORE INTO commercial_coordination(payment_id,conversation_id,updated_at) VALUES(?,?,?)').bind(paymentId,payment.conversation_id,now),
      this.env.DB.prepare("UPDATE leads SET status='sold',updated_at=? WHERE id=?").bind(now,`quote:${payment.quote_id}`),
      this.env.DB.prepare('INSERT OR IGNORE INTO commercial_receipt_reviews(receipt_id,actor,started_at) SELECT id,?,? FROM payment_receipts WHERE payment_id=?').bind(actor,now,paymentId),
    ]);
    const verified=await this.db.first<Payment>('SELECT * FROM commercial_payments WHERE id=?',[paymentId]);
    if(verified?.status!=='verified'||verified.reference!==reference||verified.verified_by!==actor)throw new Error('El pago fue verificado concurrentemente con otros datos');
    await refreshCommercialSummary(this.db,payment.conversation_id);
    return {accepted:false,message:'Pago verificado. La coordinación de la cita continúa en el pipeline.'};
  }
}
