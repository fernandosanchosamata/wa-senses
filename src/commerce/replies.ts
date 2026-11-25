import { money } from './repo';

/** Render contractual amounts from tool data instead of free LLM arithmetic. */
export function commercialToolReply(name:string,value:unknown):string|undefined {
  if(!value||typeof value!=='object')return;
  const r=value as Record<string,unknown>;
  if(name==='submitPaymentReceipt'&&r.receiptId){
    const issues=Array.isArray(r.issues)?r.issues as string[]:[];
    return `Recibí y guardé tu comprobante para revisión humana.${issues.length?' Hay datos o coincidencias pendientes de revisar.':''} El pago sigue pendiente de confirmación por el equipo; todavía no hay una cita confirmada.`;
  }
  if(r.error)return 'Necesito que el equipo confirme los datos de esta gestión antes de continuar. No he confirmado un pago ni una cita.';
  if(name==='quoteService'&&typeof r.priceMinor==='number'&&typeof r.advanceMinor==='number'&&typeof r.balanceMinor==='number') {
    return `${r.name}${r.category?` · ${r.category}`:''}\nPrecio total: ${money(r.priceMinor)}.\nAdelanto: ${money(r.advanceMinor)}.\nSaldo: ${money(r.balanceMinor)}.\nCondiciones: ${r.terms}\nEl adelanto no confirma la cita; el equipo coordina profesional y horario. ¿Aceptas estas condiciones para continuar?`;
  }
  if(name==='acceptQuote'&&r.paymentId){
    if(r.status==='verified')return 'El adelanto figura verificado. El equipo humano coordina la atención; el pago por sí solo no confirma una cita.';
    return `Tu solicitud de pago quedó registrada y está pendiente de verificación.${typeof r.amountMinor==='number'?` Adelanto: ${money(r.amountMinor)}.`:''}${r.instructions?`\n${r.instructions}`:''}\nCaja comprobará la operación. Después se coordinará tu atención; todavía no hay una cita confirmada.`;
  }
  if(name==='getPaymentStatus'&&r.status){
    if(r.coordination_status==='appointment_confirmed')return `La cita está registrada como confirmada con ${r.professional}, el ${r.appointment_at} (${r.appointment_zone}).`;
    return r.status==='verified'?'El adelanto figura verificado. La cita sigue pendiente de coordinación humana.':'El pago sigue pendiente de verificación por Caja. No puedo confirmar el adelanto ni la cita todavía.';
  }
}
