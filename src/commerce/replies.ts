import { money } from './repo';
import { publicDescription, publicCommercialText } from './public-offers';

const normalizedName=(name:string)=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
/**
 * Approved public purpose for the first-attention consultation. The legacy
 * catalog descriptions mention internal staff categories, so they are not used
 * here as customer-facing copy. Prices and modality still come from the catalog.
 */
export interface PatientReference { first:string; concern:string; person:string }
/** Public wording for the person who will receive care. Never assumes the contact is the patient. */
export function patientReference(subject?:string):PatientReference {
  switch(subject){
    case 'hijo':return {first:'la primera atención de tu hijo',concern:'lo que le preocupa a tu hijo',person:'tu hijo'};
    case 'hija':return {first:'la primera atención de tu hija',concern:'lo que le preocupa a tu hija',person:'tu hija'};
    case 'pareja':return {first:'la primera atención de tu pareja',concern:'lo que le preocupa a tu pareja',person:'tu pareja'};
    case 'madre':return {first:'la primera atención de tu madre',concern:'lo que le preocupa a tu madre',person:'tu madre'};
    case 'padre':return {first:'la primera atención de tu padre',concern:'lo que le preocupa a tu padre',person:'tu padre'};
    case 'hermano':return {first:'la primera atención de tu hermano',concern:'lo que le preocupa a tu hermano',person:'tu hermano'};
    case 'hermana':return {first:'la primera atención de tu hermana',concern:'lo que le preocupa a tu hermana',person:'tu hermana'};
    case 'other':return {first:'la primera atención de la persona que recibirá la atención',concern:'lo que le preocupa a la persona que recibirá la atención',person:'la persona que recibirá la atención'};
    default:return {first:'tu primera atención',concern:'lo que te preocupa',person:'ti'};
  }
}
const regularConsultationPurpose=(subject?:string)=>`Es un espacio para conversar con un psicólogo sobre ${patientReference(subject).concern} y recibir orientación sobre los siguientes pasos.`;
const advanceDoesNotConfirm='El adelanto no confirma la cita: el equipo coordina el día y la hora.';

export interface QuoteReplyContext {
  topic?:import('./care-context').CareContext['topic'];
  lowerPriceAlternative?:boolean;
  initialPriceMinor?:number;
  firstAttention?:boolean;
  visit?:'new'|'returning';
  unsure?:boolean;
  patientSubject?:string;
}

/** A successful catalog read remains useful even if the model cannot narrate it. */
export function catalogReply(value:unknown, informationOnly=false):string|undefined {
  if(!value||typeof value!=='object')return;
  const result=value as {status?:string;humanPricing?:boolean;pendingCount?:number;needsAge?:boolean;requestedAudience?:string;matches?:Array<{name:string;category?:string;description?:string;audienceStatus?:string;ageMin?:number|null;ageMax?:number|null;modality?:string;sessions?:number|null;priceMinor?:number|null;advanceMinor?:number|null;block?:string|null}>};
  if(result.status==='guidance')return (value as {message?:string}).message;
  if(result.status!=='found')return;
  if(!result.matches?.length)return result.pendingCount?'Los servicios relacionados todavía tienen pendiente confirmar el público o las edades atendidas. Nuestro equipo puede ayudarte a confirmar cuáles corresponden a tu solicitud.':undefined;
  const rows=result.matches.map((offer,index)=>{
    const blockedPrice=['conflicting_sources','expired','price_missing'].includes(offer.block??'');
    const description=publicDescription(offer.description??'',offer.category??'');
    return `${result.matches!.length>1?`${index+1}. `:''}${offer.name}\n${description?`${description}\n`:''}${offer.sessions?`${offer.sessions} ${offer.sessions===1?'sesión':'sesiones'} · `:''}${offer.modality||'Modalidad pendiente de confirmar'}\n${result.humanPricing?'El call center revisará el precio y las opciones de continuidad para tu caso.':`Precio: ${!blockedPrice&&typeof offer.priceMinor==='number'?money(offer.priceMinor):'pendiente de confirmar'}.${!offer.block&&offer.audienceStatus!=='pending'&&typeof offer.advanceMinor==='number'?` Adelanto: ${money(offer.advanceMinor)}.`:''}`}${offer.audienceStatus==='pending'?' Público o edades aplicables pendientes de confirmar; esta opción aún no puede contratarse para tu solicitud.':''}${offer.ageMin!=null&&offer.ageMax!=null?` Edades: ${offer.ageMin} a ${offer.ageMax} años.`:''}${offer.block?' Faltan datos o validaciones para cotizar esta opción.':''}`;
  });
  const sameService=new Set(result.matches.map(o=>o.name)).size===1;
  const body=rows.join('\n\n');
  if(informationOnly&&!result.needsAge)return publicCommercialText(body);
  const single=result.matches.length===1?result.matches[0]:undefined;
  const closing=single
    ? !single.block&&single.audienceStatus!=='pending'&&typeof single.priceMinor==='number'&&typeof single.advanceMinor==='number'
      ? '¿Tienes alguna duda sobre el servicio? 😊'
      : '¿Qué te gustaría saber sobre este servicio?'
    : '¿Sobre qué opción te gustaría saber más?';
  return publicCommercialText(`${sameService?'Información de '+result.matches[0].name:'Estos son los servicios con público confirmado'}:\n\n${body}${result.pendingCount?'\n\nHay otros servicios pendientes de confirmar; no los incluyo como opciones disponibles.':''}\n\n${result.humanPricing?'Puedes preguntarme más sobre los servicios. Tu contratación será revisada por el call center.':result.needsAge?(result.requestedAudience==='children'?'¿Qué edad tiene el niño o la niña? Así puedo filtrar las opciones por edad.':'¿Qué edad tiene la persona que recibirá la atención?'):closing}`);
}

/** Render contractual amounts from tool data instead of free LLM arithmetic. */
export function commercialToolReply(name:string,value:unknown,context?:QuoteReplyContext):string|undefined {
  if(!value||typeof value!=='object')return;
  const r=value as Record<string,unknown>;
  if(r.error==='participants_clarification_required')return typeof r.message==='string'&&r.message.trim()
    ? publicCommercialText(r.message)
    : 'Claro 💙. Antes de preparar la propuesta, ¿la sesión sería para ti o desean asistir los dos?';
  if(['first_consultation_required','package_understanding_required','visit_required','patient_age_required','continuation_regular_only'].includes(String(r.error)))return publicCommercialText(String(r.message));
  if(r.error==='audience_pending')return 'Antes de cotizar, nuestro equipo debe confirmar el público y las edades atendidas por este servicio. No voy a solicitarte un pago mientras falte esa información.';
  if(r.error==='audience_excluded')return 'Esta opción no corresponde al público o la edad indicados. Podemos revisar otra opción del catálogo.';
  if(name==='submitPaymentReceipt'&&r.receiptId){
    if(Array.isArray(r.issues)&&r.issues.includes('recipient_mismatch'))return 'Gracias por enviar la captura 💙. El nombre del destinatario que se alcanza a leer no coincide con el titular configurado para el pago. Revisa que sea el comprobante correcto. Nuestro equipo deberá revisar esta diferencia; el pago y la cita aún no están confirmados. No realices otro pago para corregirlo sin consultar antes al equipo.';
    return '¡Gracias por enviarnos tu comprobante! 💙 Lo recibimos y quedó guardado para que nuestro equipo revise el pago.\n\nDespués de la revisión, el siguiente paso es coordinar el día y la hora con el equipo según disponibilidad. Tu cita aún no está confirmada.';
  }
  if(name==='getPaymentStatus'&&r.error==='payment_not_found')return 'No encuentro ese pago en esta conversación. Si ya pagaste, no vuelvas a hacerlo. Puedes pedir que nuestro equipo lo revise.';
  if(r.error==='payment_instructions_missing')return 'Todavía no tengo configurados los datos oficiales para el pago. Nuestro equipo debe confirmarlos antes de que puedas hacer el adelanto. No hay una cita confirmada.';
  if(r.error==='explicit_acceptance_required')return 'No pude registrar la aceptación de la propuesta. No se generó una solicitud de pago.';
  if(r.error==='quote_not_available'||r.error==='quote_changed')return 'Necesito presentarte una propuesta actualizada antes de solicitar el adelanto. La anterior venció o sus datos cambiaron. ¿Qué servicio quieres revisar?';
  if(r.error)return 'Gracias por tu paciencia 💙. Necesitamos que nuestro equipo revise los datos para poder continuar. Por ahora, esta gestión sigue pendiente de confirmación. Si enviaste un comprobante, puedes consultarnos por aquí para confirmar que quedó recibido. 😊';
  if(name==='quoteService'&&typeof r.priceMinor==='number'&&typeof r.advanceMinor==='number'&&typeof r.balanceMinor==='number') {
    const modality=typeof r.modality==='string'&&r.modality.trim()?r.modality.trim().toLowerCase():'';
    if(context?.lowerPriceAlternative){
      const audience=context.patientSubject&&context.patientSubject!=='self'?` para ${patientReference(context.patientSubject).person}`:'';
      const format=modality?` (${modality})`:'';
      const isRegular=normalizedName(String(r.name))==='consulta o sesion regular';
      const comparison=isRegular
        ? context.initialPriceMinor&&context.initialPriceMinor>r.priceMinor
          ? ` Dentro de la ${r.name}${format}, esta es la opción de menor precio: cuesta ${money(r.priceMinor)} en lugar de ${money(context.initialPriceMinor)} de la primera opción que te presenté.`
          : ` Dentro de la ${r.name}${format}, esta es la opción de menor precio.`
        : ' Es una alternativa de menor precio.';
      return publicCommercialText(`Entiendo, buscas una opción más económica 💙.${comparison} También puede servir como primera atención${audience}. Puedes dar un adelanto de ${money(r.advanceMinor)} y el saldo sería ${money(r.balanceMinor)}. ${advanceDoesNotConfirm}`);
    }
    if(context?.firstAttention&&normalizedName(String(r.name))==='consulta o sesion regular'){
      const purpose=context.topic==='anger'&&context.patientSubject==='self'
        ? 'Puedes contarle al psicólogo lo que te preocupa sobre el enojo y recibir orientación sobre los siguientes pasos.'
        : regularConsultationPurpose(context.patientSubject);
      if(context.visit==='returning'){
        const sentence=purpose.charAt(0).toLowerCase()+purpose.slice(1);
        return publicCommercialText(`${r.name}${modality?` (${modality})`:''} ${sentence}\n\nTiene un valor de ${money(r.priceMinor)}. El adelanto es de ${money(r.advanceMinor)} y el saldo de ${money(r.balanceMinor)}. ${advanceDoesNotConfirm} ¿Tienes alguna duda sobre la sesión? 😊`);
      }
      const connection=context.visit==='new'?`Perfecto. Como sería ${patientReference(context.patientSubject).first}, `:context.unsure?'Perfecto. Para orientarte, ':'Perfecto. ';
      return publicCommercialText(`${connection}una opción para comenzar es la ${r.name}${modality?`, ${modality}`:''}.\n\n${purpose}\n\nTiene un valor de ${money(r.priceMinor)}. El adelanto es de ${money(r.advanceMinor)} y el saldo de ${money(r.balanceMinor)}. ${advanceDoesNotConfirm} ¿Tienes alguna duda sobre la sesión? 😊`);
    }
    return publicCommercialText(`${r.name}${modality?` (${modality})`:''} cuesta ${money(r.priceMinor)} 💙. Puedes dar un adelanto de ${money(r.advanceMinor)} y quedaría un saldo de ${money(r.balanceMinor)}. ${advanceDoesNotConfirm} ¿Tienes alguna duda? 😊`);
  }
  if(name==='acceptQuote'&&r.paymentId){
    if(r.status==='verified')return 'El adelanto figura verificado. El equipo de psicólogos coordina la atención; el pago por sí solo no confirma una cita.';
    return `Te comparto las instrucciones oficiales para hacer el adelanto.${typeof r.amountMinor==='number'?` Adelanto: ${money(r.amountMinor)}.`:''}${r.instructions?`\n${r.instructions}`:''}\n\nEl pago queda pendiente de verificación y no confirma la cita por sí solo.`;
  }
  if(name==='getPaymentStatus'&&r.status){
    if(r.coordination_status==='appointment_confirmed')return `La cita está registrada como confirmada${r.professional?` con ${r.professional}`:''}, el ${r.appointment_at} (${r.appointment_zone}).`;
    return r.status==='verified'?'El adelanto figura verificado. La cita sigue pendiente de coordinación con el equipo de psicólogos.':'El pago sigue pendiente de verificación por el equipo. No puedo confirmar el adelanto ni la cita todavía.';
  }
}
