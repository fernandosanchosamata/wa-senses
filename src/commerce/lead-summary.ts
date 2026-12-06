import { Db } from '../db/client';

/** Keep persisted lead text consistent for notifications and other readers too. */
export async function refreshCommercialSummary(db:Db,conversationId:string){
 await db.run(`UPDATE leads SET intent=CASE
  WHEN EXISTS(SELECT 1 FROM commercial_payments p JOIN commercial_coordination c ON c.payment_id=p.id WHERE 'quote:'||p.quote_id=leads.id AND p.status='verified' AND c.status='appointment_confirmed') THEN 'Cita confirmada · adelanto verificado'
  WHEN EXISTS(SELECT 1 FROM commercial_payments p WHERE 'quote:'||p.quote_id=leads.id AND p.status='verified') THEN 'Adelanto verificado · pendiente de confirmar cita'
  WHEN EXISTS(SELECT 1 FROM commercial_payments p JOIN payment_receipts r ON r.payment_id=p.id WHERE 'quote:'||p.quote_id=leads.id) THEN 'Comprobante recibido · pago pendiente de verificación'
  ELSE 'Propuesta aceptada · pendiente de recibir comprobante' END,updated_at=?
  WHERE conversation_id=? AND id LIKE 'quote:%'`,[Date.now(),conversationId]);
}
