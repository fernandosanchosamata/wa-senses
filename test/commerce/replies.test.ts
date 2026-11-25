import { describe,it,expect } from 'vitest';
import { commercialToolReply } from '../../src/commerce/replies';
import { administrativeMemoryFact } from '../../src/commerce/privacy';
import { administrativeRequest,safetyRequest } from '../../src/commerce/guard';

describe('Commercial rendering and priority rules',()=>{
  it('acknowledges receipt storage without confirming a payment',()=>{
    const reply=commercialToolReply('submitPaymentReceipt',{receiptId:'r',status:'pending_review',issues:[]});
    expect(reply).toContain('guardé tu comprobante');
    expect(reply).toContain('pendiente de confirmación');
    expect(commercialToolReply('submitPaymentReceipt',{error:'current_image_required'})).not.toContain('guardé');
  });
  it('renders approved amounts and complete terms without model arithmetic',()=>{
    const text=commercialToolReply('quoteService',{name:'Consulta',category:'Junior',priceMinor:9990,advanceMinor:2000,balanceMinor:7990,terms:'Coordinar fecha con el equipo.'});
    expect(text).toContain('S/ 99.90');expect(text).toContain('S/ 79.90');expect(text).toContain('Coordinar fecha con el equipo.');
    expect(text).toContain('no confirma la cita');
  });
  it('does not convert a pending payment into a successful payment or appointment',()=>{
    expect(commercialToolReply('acceptQuote',{paymentId:'x',status:'pending',amountMinor:2000,instructions:'Medio autorizado'})).toContain('pendiente de verificación');
    expect(commercialToolReply('getPaymentStatus',{status:'verified',coordination_status:'pending'})).toContain('pendiente de coordinación');
    expect(commercialToolReply('getPaymentStatus',{status:'verified',coordination_status:'appointment_confirmed',professional:'Profesional confirmado',appointment_at:'2026-12-02T10:00',appointment_zone:'America/Lima'})).toContain('registrada como confirmada');
  });
  it('does not preserve clinical or financial facts disguised as memory',()=>{
    expect(administrativeMemoryFact('Se llama María')).toBe(true);
    expect(administrativeMemoryFact('Prefiere modalidad virtual')).toBe(true);
    expect(administrativeMemoryFact('Se llama María y tiene depresión')).toBe(false);
    expect(administrativeMemoryFact('Prefiere pagar en USD')).toBe(false);
  });
  it('recognizes the agreed handoff situations without assigning clinical labels',()=>{
    for(const s of ['Prefiero atención presencial','Reservé un servicio, pero necesito otro','Quiero pagar en cuotas','Quiero una devolución'])expect(administrativeRequest(s)).toBe(true);
    expect(administrativeRequest('¿Qué incluye una evaluación?')).toBe(false);
    expect(safetyRequest('Estoy pensando en quitarme la vida')).toBe(true);
  });
});
