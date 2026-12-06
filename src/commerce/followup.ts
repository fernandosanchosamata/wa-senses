import type { Env } from '../env';
import { Db } from '../db/client';
import { SettingsRepo } from '../db/settings';
import { MessagesRepo } from '../db/messages';
import { CommerceRepo, economicBlock, money } from './repo';
import { advice, adviceAudience, regular, normalize } from './advice';
import { pickAdapter } from '../replies/sender';
import { resolveAgentConfig } from '../settings-loader';

const HOUR=60*60_000;
interface Candidate { id:string;channel_user_id:string;quote_id:string;proposal_at:number;last_user_at:number }

/** One deterministic follow-up. No LLM inference from silence and no automatic retry after uncertain delivery. */
export async function runCommercialFollowups(env:Env,now=Date.now(),limit=6,dailyCap=30) {
  const db=new Db(env.DB);
  if((await resolveAgentConfig(env,[])).botPaused)return {sent:0,skipped:0,errors:0};
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:env.BUSINESS_TIMEZONE||'America/Lima',hour:'2-digit',hourCycle:'h23'}).format(now));
  if(hour<8||hour>=20)return {sent:0,skipped:0,errors:0};
  const today=await db.first<{n:number}>('SELECT COUNT(*) AS n FROM followup_sends WHERE sent_at>?',[now-24*HOUR]);
  const available=Math.min(limit,Math.max(0,dailyCap-(today?.n??0)));
  if(!available)return {sent:0,skipped:0,errors:0};
  const candidates=await db.all<Candidate>(`
    SELECT c.id,c.channel_user_id,q.id AS quote_id,
      (SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id=c.id AND m.role='assistant'
       AND m.created_at>=q.created_at AND instr(m.content,'Precio total:')>0
       AND instr(m.content,json_extract(q.snapshot,'$.name'))>0) AS proposal_at,
      (SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id=c.id AND m.role='user') AS last_user_at
    FROM conversations c JOIN commercial_quotes q ON q.conversation_id=c.id
    JOIN communication_preferences cp ON cp.conversation_id=c.id AND cp.promotional_opt_in=1
    WHERE c.channel='zernio' AND q.status='presented' AND q.expires_at>?
      AND q.id=(SELECT id FROM commercial_quotes WHERE conversation_id=c.id ORDER BY created_at DESC,id DESC LIMIT 1)
      AND NOT EXISTS(SELECT 1 FROM followup_sends f WHERE f.conversation_id=c.id)
      AND NOT EXISTS(SELECT 1 FROM commercial_payments p WHERE p.conversation_id=c.id)
      AND NOT EXISTS(SELECT 1 FROM payment_receipts r WHERE r.conversation_id=c.id)
      AND NOT EXISTS(SELECT 1 FROM tickets t WHERE t.conversation_id=c.id AND t.status!='resolved')
      AND NOT EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND m.role='owner' AND m.created_at>=q.created_at)
      AND (c.paused_until IS NULL OR c.paused_until<?)
      AND (SELECT role FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC,id DESC LIMIT 1)='assistant'
      AND json_type(CASE WHEN json_valid(c.metadata) THEN c.metadata ELSE '{}' END,'$.commercialAdvice')='object'
      AND proposal_at<=? AND last_user_at<=proposal_at AND last_user_at>?
    ORDER BY proposal_at LIMIT ?`,[now,now,now-18*HOUR,now-23*HOUR,available]);
  let sent=0,skipped=0,errors=0;
  const repo=new CommerceRepo(env);
  for(const cand of candidates){
    const state=await advice(db,cand.id);
    if(state.declined||state.visit==='returning'||state.specializationRequested){skipped++;continue;}
    const quote=await db.first<{offer_id:string}>('SELECT offer_id FROM commercial_quotes WHERE id=?',[cand.quote_id]);
    const senior=quote?await repo.get(quote.offer_id):null;
    if(!senior||!regular(senior)||normalize(senior.category)!=='senior'||economicBlock(senior)){skipped++;continue;}
    const junior=(await repo.list()).find(o=>regular(o)&&normalize(o.category)==='junior'&&!economicBlock(o)&&(o.price_minor??Infinity)<(senior.price_minor??0)&&adviceAudience(o,state)==='confirmed'&&state.age!==undefined);
    // Do not send a Junior offer without confirming the same consultation and patient eligibility.

    // Re-read all mutable eligibility immediately before the at-most-once claim.
    const fresh=await db.first<{id:string}>(`SELECT c.id FROM conversations c
      JOIN communication_preferences cp ON cp.conversation_id=c.id AND cp.promotional_opt_in=1
      WHERE c.id=? AND (c.paused_until IS NULL OR c.paused_until<?)
      AND NOT EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND m.created_at>? AND m.role IN ('user','owner'))
      AND NOT EXISTS(SELECT 1 FROM commercial_payments p WHERE p.conversation_id=c.id)
      AND NOT EXISTS(SELECT 1 FROM payment_receipts r WHERE r.conversation_id=c.id)
      AND NOT EXISTS(SELECT 1 FROM tickets t WHERE t.conversation_id=c.id AND t.status!='resolved')`,[cand.id,Date.now(),cand.last_user_at]);
    if(!fresh || Date.now()-cand.last_user_at>=23*HOUR || (await new SettingsRepo(db).get('bot_paused'))==='1'){skipped++;continue;}
    const claim=await db.run('INSERT OR IGNORE INTO followup_sends(conversation_id,reason,sent_at) VALUES(?,?,?)',[cand.id,'proposal_silence_18h',now]);
    if(!claim.meta.changes){skipped++;continue;}
    const text=junior?`Hola 😊 ¿Te quedó alguna duda sobre la consulta? Si prefieres una opción de menor precio, también contamos con una consulta a ${money(junior.price_minor!)}. ¿Te gustaría conocer sus características?`:'Hola 😊 ¿Te quedó alguna duda sobre la consulta que te presentamos? Podemos ayudarte a aclararla cuando lo necesites.';
    try{
      await pickAdapter('zernio').sendReply({channel:'zernio',channelUserId:cand.channel_user_id,chunks:[text],interChunkDelayMs:0},env);
      await new MessagesRepo(db).append(cand.id,'assistant',text,{toolCalls:[{toolName:'commercialFollowup',status:'sent',reason:'proposal_silence_18h',quoteId:cand.quote_id,offerId:junior?.id}]});
      await db.run("UPDATE conversations SET metadata=json_set(metadata,'$.commercialAdvice.followupSentAt',?) WHERE id=? AND json_valid(metadata)",[now,cand.id]);
      await db.run('UPDATE conversations SET last_message_at=? WHERE id=?',[now,cand.id]);
      console.log('[commercialFollowup]',{conversationId:cand.id,quoteId:cand.quote_id,status:'sent'});sent++;
    }catch{
      console.error('[commercialFollowup]',{conversationId:cand.id,quoteId:cand.quote_id,status:'delivery_failed_or_uncertain',retry:false});errors++;
    }
  }
  return {sent,skipped,errors};
}
