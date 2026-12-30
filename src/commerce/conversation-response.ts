import { Db } from '../db/client';
import { SettingsRepo } from '../db/settings';
import { regular, askDoubtPrompt, doubtsClearedPrompt, visitQuestionFor } from './advice';
import type { ConversationPlan } from './conversation-policy';
import type { ConversationState } from './conversation-state';
import { publicCommercialText } from './public-offers';
import { patientReference } from './replies';

// Only general, single-day questions with one unambiguous source interval.
export function sourcedHoursReply(text:string,documents:ReadonlyArray<{content?:string;text?:string}>):string|undefined {
  const clean=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const day=clean(text).match(/^[¿ ]*(?:atienden|abren|hay atencion) (?:los )?(lunes|martes|miercoles|jueves|viernes|sabados|domingos)[?.! ]*$/)?.[1];
  if(!day)return;
  const days:Record<string,string>={miercoles:'miércoles',sabados:'sábados'};
  const mentions=documents.map(d=>clean(d.content??d.text??'')).filter(s=>s.includes(day.replace(/os$/,'o')));
  if(mentions.length!==1)return;
  const source=mentions[0];
  if(/\b(?:no siempre|ya no|si hay|no atendemos|no abrimos|no es cierto|antes|salvo|excepto|feriado\w*|cerrad\w*|sin atencion|especial\w*|ejemplo|no (?:hay|se|atendemos|abrimos)|solo|hasta el|desde el)\b/.test(source))return;
  const hours=source.match(/\b(?:hay atencion|atendemos|abrimos) (?:los )?([a-z]+) de (\d{1,2})(?::([0-5]\d))? a (\d{1,2})(?::([0-5]\d))?(?:\.(?:\s+[^.\d]*(?:cupos|disponibilidad)[^.\d]*\.?)?|$)$/);
  if(!hours||hours[1]!==day||/\d/.test(source.slice(0,hours.index)))return;
  const [, ,h1,m1='00',h2,m2='00']=hours;
  if(Number(h1)>23 || Number(h2)>23 || Number(h1)*60+Number(m1) >= Number(h2)*60+Number(m2))return;
  return `Sí, los ${days[day]??day} atendemos de ${h1}:${m1} a ${h2}:${m2}. El equipo debe confirmar si hay cupos.`;
}

// Only trim optional closing questions. Never discard the substantive answer.
export function informationalReply(text:string, previous:string[]):string {
  const closing=text.match(/¿[^¿?\n]+\?[\s\p{Extended_Pictographic}\uFE0F]*$/u);
  if(!closing?.index)return text;
  const body=text.slice(0,closing.index).trimEnd();
  if(!body)return text;
  const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
  const question=normalize(closing[0].split('?')[0]);
  const sales=/\b(?:avanzamos|reservamos|agendamos|continuamos con la propuesta)\b/.test(question)
    || /\b(?:quieres|deseas|gustaria|prefieres) (?:que )?(?:reserv\w*|agend\w*|contratar|pagar|avanz\w*|avancemos|continuar con la propuesta|hacer el adelanto)\b/.test(question);
  const generic=/\b(?:algo mas|alguna (?:otra )?duda|otra (?:pregunta|consulta)|saber mas|mas informacion)\b/.test(question);
  const repeated=generic && previous.some(reply=>normalize(reply).includes(question+'?'));
  return sales || repeated ? body : text;
}

/** Handle missing evidence before generation. A catalog modality only answers a modality question. */
export function missingInformationReply(text:string, hasCatalogModality:boolean):string|undefined {
  const s=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const missing:string[]=[];
  if(/\b(?:horarios?|atienden|atencion|abren|abiertos?|disponibilidad|cupos?)\b/.test(s) &&
    /\b(?:horarios?|lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|fin de semana|hora|hoy|manana|abren|disponibilidad|cupos?)\b/.test(s)){
    missing.push('el horario de atención');
  }
  if(!hasCatalogModality && /\b(?:presencial(?:es)?|virtual(?:es)?|online|en linea|modalidad(?:es)?)\b/.test(s)){
    missing.push('la modalidad de la consulta');
  }
  if(/\b(?:sesion|consulta|cita|terapia)\b/.test(s) &&
    /\b(?:pregunt\w*|que (?:pasa|sucede|se hace|hacen)|como (?:es|sera|funciona)|en que consiste)\b/.test(s)){
    missing.push('qué te preguntarán o cómo será la sesión');
  }
  if(!missing.length)return;
  if(missing.length===1&&missing[0]==='el horario de atención'&&/\b(?:trabajo|trabajar|oficina|jornada)\b/.test(s))
    return 'Entiendo que necesitas una cita después del trabajo. ¿Desde qué hora podrías asistir? El equipo puede revisar las opciones contigo. Por aquí no puedo confirmar el horario disponible.';
  return 'No puedo confirmar '+missing.join(' ni ')+' con la información disponible. Si quieres, puedes pedir hablar con el equipo para aclararlo.';
}

/** Render a policy decision from authoritative domain rows, without executing commerce. */
export async function conversationPlanReply(db:Db,id:string,state:ConversationState,plan:ConversationPlan,contact?:string):Promise<string|{refreshOfferId:string}|{paymentQuestion:string}|undefined>{
  if(plan.kind==='reply'&&plan.reason!=='doubts_cleared')return plan.reason==='ask_doubt'?askDoubtPrompt:plan.text;
  if(plan.kind==='reply'){
    const proposal=state.proposal;
    const live=proposal&&proposal.patientId===state.patient.id&&!state.blockedQuoteIds.includes(proposal.id)
      ?await db.first<{snapshot:string}>(
        `SELECT q.snapshot FROM commercial_quotes q JOIN commercial_offers o ON q.offer_id=o.id
         WHERE q.id=? AND q.conversation_id=? AND q.status='presented' AND q.expires_at>?
         AND o.updated_at=q.offer_version AND o.active=1 AND o.conflict=0 AND (o.valid_until IS NULL OR o.valid_until>?)`,
        [proposal.id,id,Date.now(),Date.now()])
      :null;
    if(live){
      const snapshot=JSON.parse(live.snapshot) as {name?:string;advanceMinor?:number};
      const {advanceMinor}=snapshot;
      const instructions=(await new SettingsRepo(db).get('commercial_payment_instructions'))?.trim();
      if(Number.isSafeInteger(advanceMinor)&&advanceMinor!>0){
        const amount='S/ '+(advanceMinor!/100).toFixed(2);
        const methods=['Yape','Plin','Transferencia'].filter(method=>!!instructions&&new RegExp('\\b'+method+'\\b','i').test(instructions));
        const via=methods.length?' por '+methods.join(' o '):'';
        return publicCommercialText(`Perfecto${contact?', '+contact:''} 😊. Para continuar con la reserva de ${snapshot.name??'la consulta'}, puedes hacer el adelanto de ${amount}${via}. ¿Confirmas que deseas continuar con la propuesta y recibir los datos para el adelanto de ${amount}?`);
      }
      return `Perfecto${contact?', '+contact:''} 😊. ${doubtsClearedPrompt}`;
    }
    return 'Gracias por aclararlo 😊. ¿En qué más puedo ayudarte?';
  }
  if(plan.kind!=='resume')return;
  if(plan.reason==='resume_pending'){
    if(state.pending?.kind==='visit')return `Continuemos donde quedamos 😊. ${visitQuestionFor(state.recommendation)}`;
    if(state.pending?.kind==='recipient')return 'Continuemos donde quedamos 😊. ¿La atención es para ti o para otra persona?';
    // The existing registration executor knows the exact missing administrative field.
    return;
  }
  const q=await db.first<{id:string;snapshot:string;expires_at:number;status:string;offer_version:number;updated_at:number|null;active:number|null;conflict:number|null;valid_until:number|null}>(
    `SELECT q.id,q.snapshot,q.expires_at,q.status,q.offer_version,o.updated_at,o.active,o.conflict,o.valid_until FROM commercial_quotes q
     LEFT JOIN commercial_offers o ON o.id=q.offer_id WHERE q.id=? AND q.conversation_id=?`,[state.proposal!.id,id]);
  if(!q)return;
  const name=(JSON.parse(q.snapshot) as {name:string}).name;
  const p=await db.first<{id:string;status:string;coordination_status:string|null;appointment_at:string|null}>('SELECT p.id,p.status,c.status AS coordination_status,c.appointment_at FROM commercial_payments p LEFT JOIN commercial_coordination c ON c.payment_id=p.id WHERE p.quote_id=? AND p.conversation_id=?',[q.id,id]);
  const firstAttention=state.recommendation.visit==='new'?` para ${patientReference(state.recommendation.patientSubject).first} en SENSES`:'';
  const introduction=`Claro 😊, retomemos la ${name} que conversamos${firstAttention}.`;
  if(p?.coordination_status==='appointment_confirmed')return publicCommercialText(`${introduction} Tu cita figura confirmada${p.appointment_at?` para ${p.appointment_at}`:''}. Si quieres cambiarla, el equipo puede ayudarte.`);
  if(p?.status==='verified')return publicCommercialText(`${introduction} Tu adelanto figura verificado. El siguiente paso es coordinar el día y la hora con el equipo; la cita todavía no está confirmada.`);
  if(p&&p.status!=='pending')return publicCommercialText(`${introduction} El pago necesita revisión del equipo antes de continuar. No realices otro pago hasta que te indiquen los siguientes pasos.`);
  const receipt=p?await db.first('SELECT id FROM payment_receipts WHERE payment_id=? AND conversation_id=? LIMIT 1',[p.id,id]):null;
  if(receipt)return publicCommercialText(`${introduction} Ya recibimos tu comprobante y está pendiente de revisión. No necesitas volver a pagar. Una vez validado, el equipo coordinará contigo el día y la hora de la cita.`);
  if(p){
    const {advanceMinor}=JSON.parse(q.snapshot);
    const amount=Number.isSafeInteger(advanceMinor)&&advanceMinor>0?' de S/ '+(advanceMinor/100).toFixed(2):'';
    const instructions=(await new SettingsRepo(db).get('commercial_payment_instructions'))?.trim();
    const methods=['Yape','Plin','Transferencia'].filter(method=>!!instructions&&new RegExp('\\b'+method+'\\b','i').test(instructions));
    const via=methods.length?' por '+methods.join(' o '):'';
    if(plan.reminder && plan.recovery && plan.reason==='payment_instructions')
      return publicCommercialText(`Disculpa la confusión. Tu adelanto${amount} está pendiente. Puedes usar los datos que te envié, sin generar otra solicitud.`);
    if(plan.reminder && plan.recovery)
      return publicCommercialText(`Tienes razón, ya recibiste la cotización. No hace falta pedir otra. Cuando hagas el adelanto${amount}, envíame el comprobante por aquí.`);
    if(plan.reminder && instructions && methods.length)
      return publicCommercialText(`Claro 😊. Ya tienes los datos que te envié para el adelanto${amount}${via}. Envíame el comprobante por aquí cuando lo realices.`);
    if(instructions)
      return publicCommercialText(`${plan.recovery?'Disculpa la confusión. Ya recibí tu confirmación para continuar. Aquí tienes la información solicitada.':'Claro 😊.'} Estos son los datos oficiales para el adelanto${amount}${via}:\n${instructions}\n\nEnvía la captura del comprobante por aquí cuando lo realices.`);
    return `Claro 😊. Puedes realizar el adelanto${amount}${via} con los datos que te compartí y enviarme la captura del comprobante por aquí.`;
  }
  if(q.expires_at<=Date.now()||q.offer_version!==q.updated_at||!q.active||q.conflict||q.valid_until!==null&&q.valid_until<=Date.now())return {refreshOfferId:state.proposal!.offerId};
  if(plan.reason==='restart_regular'&&!regular({name}))return 'La propuesta anterior corresponde a otro servicio. ¿Quieres que revisemos la consulta regular?';
  if(plan.reason==='payment_instructions'||plan.reason==='show_quote'||plan.reason==='restart_regular'){
    const instructions=(await new SettingsRepo(db).get('commercial_payment_instructions'))?.trim();
    const {advanceMinor}=JSON.parse(q.snapshot);
    if(q.status!=='presented'||!instructions||!Number.isSafeInteger(advanceMinor)||advanceMinor<=0)
      return 'El equipo debe confirmar los datos de pago antes de que puedas hacer el adelanto.';
    const methods=['Yape','Plin','Transferencia'].filter(method=>new RegExp('\\b'+method+'\\b','i').test(instructions));
    const via=methods.length?' por '+methods.join(' o '):' con los datos oficiales';
    if(plan.reason==='show_quote'||plan.reason==='restart_regular'){
      const {priceMinor,balanceMinor}=JSON.parse(q.snapshot);
      if(!Number.isSafeInteger(priceMinor)||!Number.isSafeInteger(balanceMinor)||advanceMinor+balanceMinor!==priceMinor)
        return 'Nuestro equipo necesita revisar los importes antes de continuar.';
      if(plan.reminder)return {paymentQuestion:publicCommercialText(`Entendido, empezamos desde la primera consulta con la ${name} que ya tienes. El total es S/ ${(priceMinor/100).toFixed(2)}, con un adelanto de S/ ${(advanceMinor/100).toFixed(2)} y un saldo de S/ ${(balanceMinor/100).toFixed(2)}. ¿Quieres que te envíe los datos para el adelanto de S/ ${(advanceMinor/100).toFixed(2)}?`)};
      const intro=plan.reason==='restart_regular'?'Podemos empezar de nuevo con la ':'Esta es la propuesta de ';
      return {paymentQuestion:publicCommercialText(`${intro}${name}. El total es S/ ${(priceMinor/100).toFixed(2)}, con un adelanto de S/ ${(advanceMinor/100).toFixed(2)} y un saldo de S/ ${(balanceMinor/100).toFixed(2)}. El equipo coordina la fecha y la hora. Puedes pagar${via}. ¿Confirmas que deseas continuar y recibir los datos para el adelanto?`)};
    }
    if(plan.ageProvided)return {paymentQuestion:publicCommercialText(`Gracias, la consulta es para ${patientReference(state.recommendation.patientSubject).person} de ${plan.ageProvided} años. El adelanto aún no se ha solicitado. ¿Te envío los datos para el adelanto de S/ ${(advanceMinor/100).toFixed(2)}?`)};
    if(plan.recovery)return {paymentQuestion:publicCommercialText(`Disculpa la confusión. Ya tienes la propuesta de ${name}. Puedes pagar${via}. ¿Confirmas que deseas recibir los datos para el adelanto de S/ ${(advanceMinor/100).toFixed(2)}?`)};
    return {paymentQuestion:publicCommercialText(`Puedes hacer el adelanto${via} y enviar el comprobante por aquí para su revisión. ¿Confirmas que deseas continuar con la propuesta de ${name} y recibir los datos para el adelanto de S/ ${(advanceMinor/100).toFixed(2)}?`)};
  }
  return publicCommercialText(`${introduction} Para avanzar, falta confirmar que deseas continuar con la propuesta presentada. Después podrás realizar el adelanto y enviarnos el comprobante por aquí para que el equipo revise el pago y coordine contigo el día y la hora. ¿Deseas continuar con esta propuesta?`);
}
