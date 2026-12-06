import { describe,it,expect } from 'vitest';
import { commercialToolReply, catalogReply } from '../../src/commerce/replies';
import { administrativeMemoryFact } from '../../src/commerce/privacy';
import { administrativeRequest,safetyRequest } from '../../src/commerce/guard';

describe('Commercial rendering and priority rules',()=>{
  it('renders separate catalog options when the model cannot answer',()=>{
    const reply=catalogReply({status:'found',matches:[{name:'Evaluación psicológica',category:'Junior',sessions:6,modality:'Presencial',priceMinor:45000,advanceMinor:4500,block:null},{name:'Evaluación psicológica',category:'Máster',sessions:6,modality:'Presencial',priceMinor:49990,advanceMinor:4999,block:null}]});
    expect(reply).toContain('1. Evaluación psicológica — Junior');
    expect(reply).toContain('2. Evaluación psicológica — Máster');
    expect(reply).toContain('S/ 45.00');
    expect(reply).toContain('S/ 49.99');
    expect(catalogReply({status:'error',matches:[]})).toBeUndefined();
    expect(catalogReply({status:'found',matches:[{name:'Evaluación',priceMinor:45000,advanceMinor:4500,block:'conflicting_sources'}]})).not.toContain('450.00');
  });
  it('acknowledges receipt storage without confirming a payment',()=>{
    const reply=commercialToolReply('submitPaymentReceipt',{receiptId:'r',status:'pending_review',issues:[]});
    expect(reply).toContain('guardé tu comprobante');
    expect(reply).toContain('pendiente de confirmación');
    expect(commercialToolReply('submitPaymentReceipt',{error:'current_image_required'})).not.toContain('guardé');
  });
  it('renders approved amounts without displaying legacy contractual terms',()=>{
    const text=commercialToolReply('quoteService',{name:'Consulta',category:'Junior',priceMinor:9990,advanceMinor:2000,balanceMinor:7990,terms:'Coordinar fecha con el equipo.'});
    expect(text).toContain('S/ 99.90');expect(text).toContain('S/ 79.90');expect(text).not.toContain('Coordinar fecha con el equipo.');
    expect(text).toContain('no confirma la cita');
  });
  it('does not convert a pending payment into a successful payment or appointment',()=>{
    expect(commercialToolReply('acceptQuote',{paymentId:'x',status:'pending',amountMinor:2000,instructions:'Medio autorizado'})).toContain('pendiente de verificación');
    expect(commercialToolReply('getPaymentStatus',{status:'verified',coordination_status:'pending'})).toContain('pendiente de coordinación');
    expect(commercialToolReply('getPaymentStatus',{status:'verified',coordination_status:'appointment_confirmed',professional:'Profesional confirmado',appointment_at:'2026-12-02T10:00',appointment_zone:'America/Lima'})).toContain('registrada como confirmada');
  });
  it('shares configured Yape instructions directly after acceptance',()=>{
    const instructions='Yape: 900000000. Titular: Destinatario de prueba.';
    const reply=commercialToolReply('acceptQuote',{paymentId:'x',status:'pending',amountMinor:2000,instructions});
    expect(reply).toContain(instructions);
    expect(reply).toContain('S/ 20.00');
    expect(reply).toContain('no confirma la cita');
    expect(commercialToolReply('acceptQuote',{error:'payment_instructions_missing'})).toContain('Todavía no tengo configurados los datos oficiales');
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
