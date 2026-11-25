import { z } from 'zod';
import type { Env } from '../env';
import { Db } from '../db/client';
import { SettingsRepo } from '../db/settings';
import { downloadMedia } from '../media/download';
import { unmaskTelegramToken } from '../telegramFiles';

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
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export async function saveReceipt(env:Env,conversationId:string,context:ReceiptContext|undefined,raw:z.infer<typeof receiptFields>){
  const fields=receiptFields.parse(raw),image=context?.images[fields.imageIndex];
  if(!context||!image)return {error:'current_image_required'};
  const db=new Db(env.DB);
  const prior=await db.first<Receipt>('SELECT * FROM payment_receipts WHERE message_id=? AND image_index=? AND conversation_id=?',[context.messageId,fields.imageIndex,conversationId]);
  if(prior)return {receiptId:prior.id,status:prior.status,issues:JSON.parse(prior.issues)};
  const message=await db.first('SELECT id FROM messages WHERE id=? AND conversation_id=? AND role=\'user\'',[context.messageId,conversationId]);
  if(!message)return {error:'message_not_available'};
  const media=image.image instanceof URL?await downloadMedia(unmaskTelegramToken(image.image.href,env.TELEGRAM_BOT_TOKEN),env,5*1024*1024):{bytes:image.image,mediaType:image.mediaType??''};
  if(!media.bytes.byteLength||media.bytes.byteLength>5*1024*1024)return {error:'image_too_large'};
  // Serve only raster images with matching signatures, never user supplied HTML/SVG.
  const b=media.bytes;
  const type=b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71?'image/png':b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'?'image/webp':null;
  if(!type)return {error:'unsupported_receipt_image'};
  const amount=fields.amount===null?null:Math.round(fields.amount*100),issues:string[]=[];
  if(amount===null||amount<=100)issues.push('El monto debe ser mayor a S/ 1.00');
  for(const [key,label] of [['recipient','destinatario'],['date','fecha'],['time','hora'],['operation','número de operación'],['method','medio de pago']] as const)if(!fields[key]?.trim())issues.push(`Falta ${label} legible`);
  if(fields.currency!=='PEN')issues.push('Moneda en soles no confirmada');
  const settings=await new SettingsRepo(db).all(),expected=settings.commercial_payment_recipient?.trim();
  if(!expected)issues.push('Destinatario esperado pendiente de configurar');
  else if(fields.recipient&&!normalize(fields.recipient).split(/[^a-z]+/).some(t=>t.length>=3&&normalize(expected).includes(t)))issues.push('Revisar coincidencia del destinatario');
  const payment=await db.first<{id:string;amount_minor:number}>("SELECT id,amount_minor FROM commercial_payments WHERE conversation_id=? AND status='pending' ORDER BY created_at DESC LIMIT 1",[conversationId]);
  if(!payment)issues.push('Sin solicitud de pago pendiente asociada');
  else if(amount!==payment.amount_minor)issues.push('El monto no coincide con el adelanto solicitado');
  if(fields.operation?.trim()&&await db.first('SELECT id FROM payment_receipts WHERE operation=? AND method=? LIMIT 1',[fields.operation.trim(),fields.method?.trim()??null]))issues.push('Operación repetida: requiere revisión');
  const id=crypto.randomUUID(),now=Date.now();
  const statements=[env.DB.prepare('INSERT INTO payment_receipts(id,conversation_id,message_id,image_index,payment_id,media_type,byte_size,amount_minor,currency,recipient,paid_date,paid_time,operation,method,issues,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,conversationId,context.messageId,fields.imageIndex,payment?.id??null,type,b.byteLength,amount,fields.currency,fields.recipient?.trim()||null,fields.date?.trim()||null,fields.time?.trim()||null,fields.operation?.trim()||null,fields.method?.trim()||null,JSON.stringify(issues),now)];
  // Bounded chunks stay below D1's per-value limit. Metadata and image commit atomically.
  for(let offset=0,part=0;offset<b.byteLength;offset+=256*1024,part++)statements.push(env.DB.prepare('INSERT INTO payment_receipt_images(receipt_id,part,bytes) VALUES(?,?,?)').bind(id,part,b.slice(offset,offset+256*1024).buffer));
  statements.push(env.DB.prepare("INSERT INTO tickets(id,conversation_id,category,summary,transcript,created_at) VALUES(?,?,'billing','Comprobante recibido: revisar imagen y datos extraídos','',?)").bind(`receipt:${id}`,conversationId,now));
  await env.DB.batch(statements);
  return {receiptId:id,status:'pending_review',issues};
}
