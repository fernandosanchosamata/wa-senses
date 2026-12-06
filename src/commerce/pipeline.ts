import { Db } from '../db/client';

export const pipelineStages = [
  {id:'interested',label:'Interesado',description:'Expresó una necesidad de atención.'},
  {id:'proposed',label:'Propuesta presentada',description:'Recibió servicio y costo.'},
  {id:'paid',label:'Pagado',description:'Comprobante recibido; abono aún no verificado.'},
  {id:'verification',label:'Verificación pago',description:'Revisión humana del abono y coordinación.'},
  {id:'confirmed',label:'Cita confirmada',description:'Pago validado y cita confirmada por el equipo.'},
] as const;
export type PipelineStage=typeof pipelineStages[number]['id'];
export interface PipelineCard {
 id:string;conversation_id:string;display_name:string;channel_user_id:string;stage:PipelineStage;
 service:string;category:string;quote_status:string|null;expires_at:number|null;
 payment_id:string|null;payment_status:string|null;receipt_id:string|null;issues:string|null;
 reviewer:string|null;verified_by:string|null;professional:string|null;appointment_at:string|null;
 appointment_zone:string|null;created_at:number;evidence:string;accepted:boolean;
}

/** Persist evidence of interest, not an inferred payment/appointment from free text. */
export async function recordPipelineInterest(db:Db,conversationId:string,messageId:string,text:string,at:number){
 const s=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/\bno\s+(?:necesito|quiero|busco)\b/.test(s))return;
 if(!/\b(?:necesito|necesitamos)\b|\bpara\s+(?:mi|mis|mi\s+(?:hijo|hija|pareja|madre|padre))\b|\b(?:busco|quiero)\b.*\b(?:terapia|psicologo|psicologa|consulta|evaluacion|atencion)\b/.test(s))return;
 await db.run('INSERT OR IGNORE INTO commercial_pipeline_interests(conversation_id,message_id,evidence,created_at) VALUES(?,?,?,?)',[conversationId,messageId,text.slice(0,1000),at]);
}

/** Projection of actual business records: a screenshot never proves a payment. */
export async function loadPipeline(db:Db,search:string,page:number):Promise<{cards:PipelineCard[];hasMore:boolean}> {
 const searchParam=`%${search}%`,pageSize=100;
 const conversations=await db.all<{id:string;display_name:string;channel_user_id:string}>(`
  SELECT c.id,c.display_name,c.channel_user_id FROM conversations c
  WHERE (c.display_name LIKE ? OR c.channel_user_id LIKE ?)
   AND (EXISTS(SELECT 1 FROM commercial_pipeline_interests i WHERE i.conversation_id=c.id)
    OR EXISTS(SELECT 1 FROM commercial_quotes q WHERE q.conversation_id=c.id)
    OR EXISTS(SELECT 1 FROM payment_receipts r WHERE r.conversation_id=c.id))
  ORDER BY c.last_message_at DESC,c.id LIMIT ? OFFSET ?`,[searchParam,searchParam,pageSize+1,page*pageSize]);
 const hasMore=conversations.length>pageSize,ids=conversations.slice(0,pageSize).map(c=>c.id);
 if(!ids.length)return {cards:[],hasMore};
 const placeholders=ids.map(()=>'?').join(',');
 const [quotes,interests,receipts]=await Promise.all([
  db.all<any>(`SELECT q.*,l.name AS patient_name,p.id AS payment_id,p.status AS payment_status,p.verified_by,
   co.status AS coordination_status,co.professional,co.appointment_at,co.appointment_zone,
   r.id AS receipt_id,r.issues,rv.actor AS reviewer,
   EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=q.conversation_id AND m.role='assistant'
    AND m.created_at>=q.created_at AND instr(m.content,json_extract(q.snapshot,'$.name'))>0
    AND instr(m.content,'Precio total:')>0) AS presented
   FROM commercial_quotes q LEFT JOIN leads l ON l.id='quote:'||q.id
   LEFT JOIN commercial_payments p ON p.quote_id=q.id
   LEFT JOIN commercial_coordination co ON co.payment_id=p.id
   LEFT JOIN payment_receipts r ON r.id=(SELECT rr.id FROM payment_receipts rr WHERE rr.payment_id=p.id ORDER BY rr.created_at DESC,rr.id DESC LIMIT 1)
   LEFT JOIN commercial_receipt_reviews rv ON rv.receipt_id=r.id
   WHERE q.conversation_id IN (${placeholders}) ORDER BY q.created_at DESC`,ids),
  db.all<{conversation_id:string;evidence:string;created_at:number}>(`SELECT * FROM commercial_pipeline_interests WHERE conversation_id IN (${placeholders})`,ids),
  db.all<any>(`SELECT r.*,rv.actor AS reviewer FROM payment_receipts r LEFT JOIN commercial_receipt_reviews rv ON rv.receipt_id=r.id WHERE r.payment_id IS NULL AND r.conversation_id IN (${placeholders}) ORDER BY r.created_at DESC`,ids),
 ]);
 const cards:PipelineCard[]=[];
 for(const c of conversations.slice(0,pageSize)){
  const cq=quotes.filter(q=>q.conversation_id===c.id&&(q.presented||q.payment_id));
  const orphan=receipts.filter(r=>r.conversation_id===c.id);
  for(const q of cq){
   const snapshot=JSON.parse(q.snapshot) as {name:string;category:string};
   const stage:PipelineStage=q.payment_status==='verified'&&q.coordination_status==='appointment_confirmed'?'confirmed':q.reviewer||q.verified_by?'verification':q.receipt_id?'paid':'proposed';
   cards.push({id:q.id,conversation_id:c.id,display_name:q.patient_name||c.display_name,channel_user_id:c.channel_user_id,stage,service:snapshot.name,category:snapshot.category,quote_status:q.status,expires_at:q.expires_at,payment_id:q.payment_id,payment_status:q.payment_status,receipt_id:q.receipt_id,issues:q.issues,reviewer:q.reviewer,verified_by:q.verified_by,professional:q.professional,appointment_at:q.appointment_at,appointment_zone:q.appointment_zone,created_at:q.created_at,evidence:'Propuesta registrada y presentada en la conversación.',accepted:q.status==='accepted'});
  }
  for(const r of orphan)cards.push({id:r.id,conversation_id:c.id,display_name:c.display_name,channel_user_id:c.channel_user_id,stage:r.reviewer?'verification':'paid',service:'Comprobante sin solicitud de pago asociada',category:'',quote_status:null,expires_at:null,payment_id:null,payment_status:null,receipt_id:r.id,issues:r.issues,reviewer:r.reviewer,verified_by:null,professional:null,appointment_at:null,appointment_zone:null,created_at:r.created_at,evidence:'Requiere asociar el comprobante a un servicio desde el pipeline.',accepted:false});
  if(!cq.length&&!orphan.length){
   const interest=interests.find(i=>i.conversation_id===c.id);
   if(interest)cards.push({id:c.id,conversation_id:c.id,display_name:c.display_name,channel_user_id:c.channel_user_id,stage:'interested',service:'Servicio por definir',category:'',quote_status:null,expires_at:null,payment_id:null,payment_status:null,receipt_id:null,issues:null,reviewer:null,verified_by:null,professional:null,appointment_at:null,appointment_zone:null,created_at:interest.created_at,evidence:interest.evidence,accepted:false});
  }
 }
 return {cards,hasMore};
}
