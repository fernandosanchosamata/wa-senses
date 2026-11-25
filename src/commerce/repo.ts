import { Db } from '../db/client';
import type { Env } from '../env';
import { SettingsRepo } from '../db/settings';
import { notifyOwner } from '../tools/handoffHuman';

export interface Offer {
  id: string; name: string; category: string; description: string; modality: string;
  sessions: number | null; includes_report: number; price_minor: number | null;
  advance_minor: number | null; terms: string; source: string; active: number;
  conflict: number; valid_until: number | null; updated_at: number;
}
interface Quote { id: string; conversation_id: string; offer_id: string; offer_version: number;
  snapshot: string; status: string; accepted_message_id: string | null; created_at: number; expires_at: number }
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
  if (!offer.terms.trim()) return 'terms_missing';
  return null;
}

export class CommerceRepo {
  readonly db: Db;
  constructor(readonly env: Env) { this.db = new Db(env.DB); }
  list() { return this.db.all<Offer>('SELECT * FROM commercial_offers ORDER BY name,category'); }
  get(id: string) { return this.db.first<Offer>('SELECT * FROM commercial_offers WHERE id=?', [id]); }
  async search(query: string) {
    const normalized = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const tokens = normalized(query).split(/\s+/).filter(t => t.length > 2 && !['cuanto','cuesta','precio','tarifa','para','una','del','las','los','por'].includes(t));
    return (await this.list()).filter(o => o.active && tokens.some(t => normalized(`${o.name} ${o.category} ${o.description}`).includes(t))).slice(0, 12).map(o => ({
      id:o.id,name:o.name,category:o.category,description:o.description,modality:o.modality,
      sessions:o.sessions,includesReport:!!o.includes_report,
      currency:'PEN',priceMinor:o.conflict || o.valid_until !== null && o.valid_until <= Date.now() ? null : o.price_minor,
      price:o.conflict || o.valid_until !== null && o.valid_until <= Date.now() || o.price_minor===null ? null : money(o.price_minor),
      advanceMinor:o.advance_minor,terms:o.terms,block:economicBlock(o),
    }));
  }
  async save(input: Omit<Offer,'updated_at'>) {
    if (input.price_minor !== null && (!Number.isSafeInteger(input.price_minor) || input.price_minor < 0)) throw new Error('Precio no válido');
    if (input.advance_minor !== null && (!Number.isSafeInteger(input.advance_minor) || input.advance_minor <= 0 || input.price_minor === null || input.advance_minor > input.price_minor)) throw new Error('Adelanto no válido');
    const previous = await this.get(input.id);
    const updated = Math.max(Date.now(), (previous?.updated_at ?? 0) + 1);
    await this.db.run(`INSERT INTO commercial_offers(id,name,category,description,modality,sessions,includes_report,price_minor,advance_minor,terms,source,active,conflict,valid_until,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,category=excluded.category,description=excluded.description,modality=excluded.modality,sessions=excluded.sessions,includes_report=excluded.includes_report,price_minor=excluded.price_minor,advance_minor=excluded.advance_minor,terms=excluded.terms,source=excluded.source,active=excluded.active,conflict=excluded.conflict,valid_until=excluded.valid_until,updated_at=excluded.updated_at`,
      [input.id,input.name,input.category,input.description,input.modality,input.sessions,input.includes_report,input.price_minor,input.advance_minor,input.terms,input.source,input.active,input.conflict,input.valid_until,updated]);
  }
  async quote(conversationId: string, offerId: string) {
    if(await this.db.first("SELECT id FROM tickets WHERE conversation_id=? AND category='safety' AND status!='resolved' LIMIT 1",[conversationId]))return {error:'safety_handoff_pending'};
    const offer = await this.get(offerId);
    if (!offer) return {error:'offer_not_found'};
    const blocked = economicBlock(offer);
    if (blocked) return {error:blocked,message:'No se puede cotizar ni solicitar pago. Requiere revisión humana.'};
    const existing = await this.db.first<Quote>("SELECT * FROM commercial_quotes WHERE conversation_id=? AND offer_id=? AND offer_version=? AND status='presented' AND expires_at>? ORDER BY created_at DESC LIMIT 1",[conversationId,offer.id,offer.updated_at,Date.now()]);
    const id = existing?.id ?? crypto.randomUUID();
    const snapshot = {offerId:offer.id,name:offer.name,category:offer.category,currency:'PEN',priceMinor:offer.price_minor!,advanceMinor:offer.advance_minor!,balanceMinor:offer.price_minor!-offer.advance_minor!,terms:offer.terms};
    if (!existing) await this.db.run('INSERT INTO commercial_quotes(id,conversation_id,offer_id,offer_version,snapshot,created_at,expires_at) VALUES(?,?,?,?,?,?,?)', [id,conversationId,offer.id,offer.updated_at,JSON.stringify(snapshot),Date.now(),Date.now()+24*60*60_000]);
    return {quoteId:id,...snapshot,message:'Presenta estas condiciones y espera aceptación expresa. El pago no confirma la cita.'};
  }
  async accept(conversationId: string, quoteId: string) {
    if(await this.db.first("SELECT id FROM tickets WHERE conversation_id=? AND category='safety' AND status!='resolved' LIMIT 1",[conversationId]))return {error:'safety_handoff_pending'};
    const q = await this.db.first<Quote>('SELECT * FROM commercial_quotes WHERE id=? AND conversation_id=?',[quoteId,conversationId]);
    if (!q || q.expires_at <= Date.now()) return {error:'quote_not_available'};
    const offer = await this.get(q.offer_id);
    if (!offer || economicBlock(offer) || offer.updated_at !== q.offer_version) return {error:'quote_changed'};
    const existing = await this.db.first<Payment>('SELECT * FROM commercial_payments WHERE quote_id=?',[q.id]);
    if (existing) return {paymentId:existing.id,status:existing.status,amountMinor:existing.amount_minor};
    const last = await this.db.first<{id:string;content:string;created_at:number}>("SELECT id,content,created_at FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[conversationId]);
    const presented = await this.db.all<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='assistant' AND created_at>=? AND created_at<? ORDER BY created_at DESC LIMIT 10",[conversationId,q.created_at,last?.created_at ?? 0]);
    const presentation = presented.map(m=>m.content).join('\n');
    const snap = JSON.parse(q.snapshot) as {name:string;category:string;priceMinor:number;advanceMinor:number;terms:string};
    const numbers = presentation.match(/\d+(?:[.,]\d{1,2})?/g)?.map(v => Math.round(Number(v.replace(',','.'))*100)) ?? [];
    // Acceptance must follow a real assistant message presenting the economics,
    // not a model-supplied boolean or the same user turn that requested a quote.
    const normalized=(s:string)=>s.replace(/\s+/g,' ').trim().toLowerCase();
    if (!last || last.created_at <= q.created_at || !/^(s[ií]|acepto|de acuerdo|quiero continuar|deseo continuar|confirmo)(?:[.!\s]*)$/i.test(last.content.trim()) || !numbers.includes(snap.priceMinor) || !numbers.includes(snap.advanceMinor) || !numbers.includes(snap.priceMinor-snap.advanceMinor) || !normalized(presentation).includes(normalized(snap.name)) || (snap.category && !normalized(presentation).includes(normalized(snap.category))) || !normalized(presentation).includes(normalized(snap.terms))) return {error:'explicit_acceptance_required',message:'Presenta servicio, categoría, total, adelanto, saldo y el texto de condiciones completo y solicita aceptación expresa en un turno posterior.'};
    const instructions = (await new SettingsRepo(this.db).get('commercial_payment_instructions'))?.trim();
    if (!instructions) return {error:'payment_instructions_missing'};
    const id = crypto.randomUUID(), now = Date.now();
    await this.env.DB.batch([
      this.env.DB.prepare("UPDATE commercial_quotes SET status='accepted',accepted_message_id=? WHERE id=? AND status='presented' AND expires_at>? AND EXISTS (SELECT 1 FROM commercial_offers o WHERE o.id=offer_id AND o.updated_at=offer_version AND o.active=1 AND o.conflict=0 AND (o.valid_until IS NULL OR o.valid_until>?))").bind(last.id,q.id,now,now),
      this.env.DB.prepare("INSERT OR IGNORE INTO commercial_payments(id,quote_id,conversation_id,amount_minor,created_at) SELECT ?,id,conversation_id,?,? FROM commercial_quotes WHERE id=? AND status='accepted'").bind(id,snap.advanceMinor,now,q.id),
      this.env.DB.prepare("INSERT OR IGNORE INTO leads(id,conversation_id,contact,channel_user_id,intent,status,metadata,created_at,updated_at) SELECT 'quote:'||q.id,q.conversation_id,c.channel_user_id,c.channel_user_id,'Primera atención aceptada: adelanto pendiente','new',q.snapshot,?,? FROM commercial_quotes q JOIN conversations c ON c.id=q.conversation_id WHERE q.id=? AND q.status='accepted'").bind(now,now,q.id),
    ]);
    const payment = await this.db.first<Payment>('SELECT * FROM commercial_payments WHERE quote_id=?',[q.id]);
    if(!payment)return {error:'quote_changed'};
    return {paymentId:payment.id,status:payment.status,currency:'PEN',amountMinor:payment.amount_minor,instructions,message:'Pago pendiente. Solo Caja puede verificarlo. No hay cita confirmada.'};
  }
  paymentStatus(conversationId: string, id: string) {
    return this.db.first<{id:string;status:string;amount_minor:number;currency:string}>('SELECT p.id,p.status,p.amount_minor,p.currency,c.status AS coordination_status,c.professional,c.appointment_at,c.appointment_zone FROM commercial_payments p LEFT JOIN commercial_coordination c ON c.payment_id=p.id WHERE p.id=? AND p.conversation_id=?',[id,conversationId]);
  }
  async verify(paymentId: string, reference: string, actor: string) {
    const payment = await this.db.first<Payment>('SELECT * FROM commercial_payments WHERE id=?',[paymentId]);
    if (!payment) throw new Error('Pago no encontrado');
    if (!['pending','verified'].includes(payment.status)) throw new Error('Pago en un estado no verificable');
    if (!reference.trim() || !actor.trim()) throw new Error('Indica referencia financiera y responsable de Caja');
    if (payment.status === 'verified' && (payment.reference !== reference || payment.verified_by !== actor)) throw new Error('El pago ya está verificado con otros datos');
    const now = Date.now();
    // Payment and coordination task become visible atomically. UNIQUE reference
    // prevents the same financial transaction from confirming two payments.
    await this.env.DB.batch([
      this.env.DB.prepare("UPDATE commercial_payments SET status='verified',reference=?,verified_by=?,verified_at=? WHERE id=? AND status='pending'").bind(reference,actor,now,paymentId),
      this.env.DB.prepare('INSERT OR IGNORE INTO commercial_coordination(payment_id,conversation_id,updated_at) VALUES(?,?,?)').bind(paymentId,payment.conversation_id,now),
      this.env.DB.prepare("INSERT OR IGNORE INTO tickets(id,conversation_id,category,summary,transcript,created_at) VALUES(?,?,'commercial','Adelanto verificado: coordinar primera atención','',?)").bind(`paid:${paymentId}`,payment.conversation_id,now),
      this.env.DB.prepare("UPDATE leads SET status='sold',updated_at=? WHERE id=?").bind(now,`quote:${payment.quote_id}`),
    ]);
    const verified=await this.db.first<Payment>('SELECT * FROM commercial_payments WHERE id=?',[paymentId]);
    if(verified?.status!=='verified'||verified.reference!==reference||verified.verified_by!==actor)throw new Error('El pago fue verificado concurrentemente con otros datos');
    try { return await notifyOwner(this.env,{reason:'payment_verified',summary:'Coordinar primera atención',ticketId:`paid:${paymentId}`}); }
    catch { return {accepted:false,message:'Pago verificado y tarea creada en el panel. No se confirmó el aviso externo.'}; }
  }
}
