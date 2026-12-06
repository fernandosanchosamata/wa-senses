import { Db } from '../db/client';
import type { Env } from '../env';
import { advice, saveAdvice } from './advice';
import { notifyOwner } from '../tools/handoffHuman';
import { TicketsRepo } from '../db/tickets';

export const returningMessage='Gracias por volver a SENSES 😊. Tu atención como paciente continuador la revisará nuestro call center. El equipo podrá orientarte sobre continuidad, precios y promociones. Puedes seguir consultándome información general sobre los servicios mientras revisan tu caso.';

/** A stable ticket claims the handoff once, even on a retried turn/tool call. */
export async function handoffReturning(env:Env,id:string):Promise<string|undefined> {
  const db=new Db(env.DB),state=await advice(db,id);
  if(state.visit!=='returning')return;
  if(state.returningTicketId)return;
  const ticketId=await new TicketsRepo(db).create({conversationId:id,category:'continuation',summary:'Paciente continuador: atención por call center. Precios, descuentos y promociones a decisión humana.',transcript:''});
  state.returningTicketId=ticketId;await saveAdvice(db,id,state);
  await db.run('UPDATE conversations SET open_ticket_id=? WHERE id=?',[ticketId,id]);
  let accepted=false;
  try {accepted=!!(await notifyOwner(env,{reason:'paciente_continuador',summary:'Continuidad de atención: revisar conversación en el panel.',ticketId})).accepted;}catch{/* The ticket remains visible without claiming delivery. */}
  console.log('[returningHandoff]',{conversationId:id,ticketId,noticeAccepted:accepted});
  return returningMessage+(accepted?' Ya envié el aviso por correo al equipo para que revisen tu solicitud tan pronto como sea posible.':' Ya dejé registrada tu solicitud para que el equipo la revise y pueda contactarte.');
}
