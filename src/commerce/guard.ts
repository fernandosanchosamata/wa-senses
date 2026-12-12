import { Db } from '../db/client';
import { SettingsRepo } from '../db/settings';
import type { Env } from '../env';
import { handoffHumanTool } from '../tools/handoffHuman';
import { humanHandoffReply } from '../notifications/handoff-reply';
import { declinesCallback } from './returning';
import { readConversationState } from './conversation-state';

export const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function safetyRequest(text:string) {
  return /\b(suicid\w*|matarme|quitarme la vida|hacerme dano|autolesion\w*|mi (hijo|hija) esta en peligro|peligro inmediato)\b/.test(normalize(text));
}
export function administrativeRequest(text:string) {
  const t=normalize(text);
  return /\b(cancelar|cancelacion|devolucion|reembolso|fraccion\w*|cuotas|pagar en partes|prefiero (?:atencion )?presencial)\b/.test(t) || /\b(cambiar|cambio|reprogramar|reserve)\b/.test(t)&&/\b(cita|horario|modalidad|servicio|otro|otra|presencial|virtual)\b/.test(t);
}

/** Deterministic priority before collection or the ordinary sales model. */
export async function sensesGuard(env:Env,conversationId:string,text:string):Promise<string|null> {
  const db=new Db(env.DB),settings=await new SettingsRepo(db).all();
  const t=normalize(text);
  const openSafety=await db.first<{id:string}>("SELECT id FROM tickets WHERE conversation_id=? AND category='safety' AND status!='resolved' LIMIT 1",[conversationId]);
  const safety=safetyRequest(text)||!!openSafety;
  if(/\b(no (?:me )?(?:envien|manden|quiero recibir) (?:mas )?(?:promociones|publicidad)|dejar de recibir (?:promociones|publicidad))\b/.test(t)) {
    await db.run('INSERT INTO communication_preferences(conversation_id,promotional_opt_in,evidence,updated_at) VALUES(?,0,?,?) ON CONFLICT(conversation_id) DO UPDATE SET promotional_opt_in=0,evidence=excluded.evidence,updated_at=excluded.updated_at',[conversationId,'Revocación expresa por WhatsApp',Date.now()]);
    if(!safety)return 'Quedó registrada tu preferencia de no recibir promociones. Esto no impide atender las gestiones que solicites.';
  }
  // Explicit phrase, independent of generic lead/contact consent.
  if(!safety&&/^si autorizo recibir promociones por whatsapp[.!\s]*$/.test(t)) {
    await db.run('INSERT INTO communication_preferences(conversation_id,promotional_opt_in,evidence,updated_at) VALUES(?,1,?,?) ON CONFLICT(conversation_id) DO UPDATE SET promotional_opt_in=1,evidence=excluded.evidence,updated_at=excluded.updated_at',[conversationId,'SÍ AUTORIZO RECIBIR PROMOCIONES POR WHATSAPP · versión 1',Date.now()]);
    return 'Quedó registrada tu autorización para recibir promociones por WhatsApp. Puedes retirarla escribiendo «No quiero recibir publicidad».';
  }
  const administrative=administrativeRequest(text);
  if(!safety&&administrative&&declinesCallback(text)){
    const pending=(await readConversationState(db,conversationId))?.pending?.kind;
    if(pending==='continuity_choice'||pending==='callback_phone')return null;
  }
  if(!safety&&!administrative)return null;
  let handoff:{ticketId?:string;outcomes?:{channel:string;status:string}[]}={};
  try {
    const result=await handoffHumanTool(env,()=>conversationId).execute!({reason:safety?'seguridad':'gestion_administrativa',summary:safety?'Solicitud prioritaria de seguridad. Revisar conversación con acceso restringido.':'Solicitud de gestión humana sobre contratación o modalidad.',category:safety?'safety':'billing'},{} as never);
    if(result&&typeof result==='object'&&'ticketId' in result)handoff=result;
  }catch { /* Never resume the sales model after a safety/administrative trigger. */ }
  const delivery=handoff.ticketId?'Tu solicitud quedó registrada para revisión del equipo.'+ (handoff.outcomes?.some(job=>job.channel==='email'&&job.status==='sent')?' Se envió un aviso por correo al equipo.':''):'';
  if(safety){
    await db.run('INSERT INTO communication_preferences(conversation_id,promotional_opt_in,evidence,updated_at) VALUES(?,0,?,?) ON CONFLICT(conversation_id) DO UPDATE SET promotional_opt_in=0,evidence=excluded.evidence,updated_at=excluded.updated_at',[conversationId,'Suspensión preventiva de comunicaciones promocionales',Date.now()]);
    return `Lamento que estés pasando por esta situación. Si hay peligro inmediato, busca ayuda de emergencia ahora. Este canal comercial no sustituye un servicio de emergencias. ${settings.senses_safety_message?.trim()||''} ${delivery}`.trim();
  }
  return humanHandoffReply(handoff,text);
}
