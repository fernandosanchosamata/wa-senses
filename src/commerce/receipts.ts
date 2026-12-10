import { z } from 'zod';
import type { Env } from '../env';
import { Db } from '../db/client';
import { downloadMedia } from '../media/download';
import { unmaskTelegramToken } from '../telegramFiles';
import { refreshCommercialSummary } from './lead-summary';
import { SettingsRepo } from '../db/settings';
import { readConversationState } from './conversation-state';

export const receiptFields=z.object({
  imageIndex:z.number().int().min(0).max(3).default(0),
  amount:z.number().finite().min(0).max(9999999).nullable(),
  currency:z.enum(['PEN','other']).nullable(),
  recipient:z.string().max(200).nullable(),
  date:z.string().max(40).nullable().describe('Fecha visible, sin inferirla de la fecha actual'),
  time:z.string().max(40).nullable(),
  operation:z.string().max(100).nullable(),
  method:z.string().max(100).nullable().describe('Yape, Plin o banco visible. No adivinar.'),
});
export interface Receipt {id:string;conversation_id:string;message_id:string;image_index:number;payment_id:string|null;media_type:string;byte_size:number;amount_minor:number|null;currency:string|null;recipient:string|null;paid_date:string|null;paid_time:string|null;operation:string|null;method:string|null;issues:string;status:string;created_at:number}
export interface ReceiptImage {image:URL|Uint8Array;mediaType?:string}
export interface ReceiptContext {messageId:string;images:ReceiptImage[]}
export async function saveReceipt(env:Env,conversationId:string,context:ReceiptContext|undefined,raw:z.infer<typeof receiptFields>){
  const fields=receiptFields.parse(raw),image=context?.images[fields.imageIndex];
  if(!context||!image)return {error:'current_image_required'};
  const db=new Db(env.DB);
  const prior=await db.first<Receipt>('SELECT * FROM payment_receipts WHERE message_id=? AND image_index=? AND conversation_id=?',[context.messageId,fields.imageIndex,conversationId]);
  // A deterministic receipt capture may precede model extraction. Allow later
  // enrichment of that same image without creating a second receipt or ticket.
  if(prior&&(prior.amount_minor!==null||fields.amount===null&&fields.recipient===null&&fields.operation===null))return {receiptId:prior.id,status:prior.status,issues:JSON.parse(prior.issues||'[]')};
  const message=await db.first('SELECT id FROM messages WHERE id=? AND conversation_id=? AND role=\'user\'',[context.messageId,conversationId]);
  if(!message)return {error:'message_not_available'};
  const media=image.image instanceof URL?await downloadMedia(unmaskTelegramToken(image.image.href,env.TELEGRAM_BOT_TOKEN),env,5*1024*1024):{bytes:image.image,mediaType:image.mediaType??''};
  if(!media.bytes.byteLength||media.bytes.byteLength>5*1024*1024)return {error:'image_too_large'};
  // Serve only raster images with matching signatures, never user supplied HTML/SVG.
  const b=media.bytes;
  const type=b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71?'image/png':b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'?'image/webp':null;
  if(!type)return {error:'unsupported_receipt_image'};
  const amount=fields.amount===null?null:Math.round(fields.amount*100),issues:string[]=[];
  const expected=(await new SettingsRepo(db).get('commercial_payment_recipient'))?.trim();
  const tokens=(value:string):string[]=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z]{4,}/g)??[];
  if(expected&&fields.recipient&&tokens(fields.recipient).length){
    const visible=tokens(fields.recipient);
    if(!tokens(expected).some(name=>visible.includes(name)))issues.push('recipient_mismatch');
  }
  // Financial interpretation and validation belong exclusively to the human team.
  const state=await readConversationState(db,conversationId);
  const payment=await db.first<{id:string;amount_minor:number}>("SELECT id,amount_minor FROM commercial_payments WHERE conversation_id=? AND status='pending' AND (?=0 OR quote_id=?) ORDER BY created_at DESC LIMIT 1",[conversationId,state?1:0,state?.proposal?.id??'']);
  if(prior){
    await db.run('UPDATE payment_receipts SET amount_minor=?,currency=?,recipient=?,paid_date=?,paid_time=?,operation=?,method=?,issues=? WHERE id=? AND amount_minor IS NULL',[amount,fields.currency,fields.recipient?.trim()||null,fields.date?.trim()||null,fields.time?.trim()||null,fields.operation?.trim()||null,fields.method?.trim()||null,JSON.stringify(issues),prior.id]);
    return {receiptId:prior.id,status:prior.status,issues};
  }
  const id=crypto.randomUUID(),now=Date.now();
  const statements=[env.DB.prepare('INSERT INTO payment_receipts(id,conversation_id,message_id,image_index,payment_id,media_type,byte_size,amount_minor,currency,recipient,paid_date,paid_time,operation,method,issues,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,conversationId,context.messageId,fields.imageIndex,payment?.id??null,type,b.byteLength,amount,fields.currency,fields.recipient?.trim()||null,fields.date?.trim()||null,fields.time?.trim()||null,fields.operation?.trim()||null,fields.method?.trim()||null,JSON.stringify(issues),now)];
  // Bounded chunks stay below D1's per-value limit. Metadata and image commit atomically.
  for(let offset=0,part=0;offset<b.byteLength;offset+=256*1024,part++)statements.push(env.DB.prepare('INSERT INTO payment_receipt_images(receipt_id,part,bytes) VALUES(?,?,?)').bind(id,part,b.slice(offset,offset+256*1024).buffer));
  await env.DB.batch(statements);
  await refreshCommercialSummary(db,conversationId);
  return {receiptId:id,status:'pending_review',issues};
}
