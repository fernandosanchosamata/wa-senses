import { Db } from '../db/client';
import type { Env } from '../env';

export const WHATSAPP_WINDOW_CLOSED='La ventana de WhatsApp terminó. El envío está deshabilitado hasta que el cliente vuelva a escribir.';
export const isWhatsAppChannel=(channel:string)=>['zernio','whatsapp','twilio'].includes(channel);
/** Final boundary for free-form sends, including automated and multipart replies. */
export async function requireOpenWhatsAppWindow(env:Env,channel:string,channelUserId:string){
  const db=new Db(env.DB);
  const conversation=await db.first<{id:string}>('SELECT id FROM conversations WHERE channel=? AND channel_user_id=?',[channel,channelUserId]);
  if(!conversation||!(await conversationWindow(db,conversation.id)).open){
    console.warn('[whatsappWindowBlocked]',{channel,conversationId:conversation?.id??null});
    throw new Error(WHATSAPP_WINDOW_CLOSED);
  }
}

export const WHATSAPP_WINDOW_MS=24*60*60_000;
export function windowStatus(lastUserAt:number|null,now=Date.now()) {
  const expiresAt=lastUserAt===null?null:lastUserAt+WHATSAPP_WINDOW_MS;
  const remainingMs=expiresAt===null?0:Math.max(0,expiresAt-now);
  return {lastUserAt,expiresAt,remainingMs,open:remainingMs>0};
}
export async function conversationWindow(db:Db,id:string,now=Date.now()) {
  const row=await db.first<{last_user_at:number|null}>("SELECT MAX(created_at) AS last_user_at FROM messages WHERE conversation_id=? AND role='user'",[id]);
  return windowStatus(row?.last_user_at??null,now);
}
export function windowLabel(status:ReturnType<typeof windowStatus>) {
  if(!status.open)return WHATSAPP_WINDOW_CLOSED;
  const minutes=Math.ceil(status.remainingMs/60_000);
  return `Ventana de WhatsApp: ${Math.floor(minutes/60)} h ${minutes%60} min disponibles. Solo dentro de esta ventana se pueden enviar mensajes libres al cliente desde el CRM.`;
}
export interface AppointmentDraft {paymentId:string;text:string;createdAt:number;sentAt?:number}
export function appointmentDraft(metadata:string|null|undefined):AppointmentDraft|null {
  try{const d=JSON.parse(metadata??'{}').appointmentConfirmationDraft;return d&&typeof d.text==='string'&&typeof d.paymentId==='string'?d:null;}catch{return null;}
}
