import { describe,it,expect } from 'vitest';
import { commercialToolReply, catalogReply } from '../../src/commerce/replies';
import { missingInformationReply } from '../../src/commerce/conversation-response';
import { pendingQuestionKind } from '../../src/commerce/acceptance';

it('una modalidad vigente solo respalda la modalidad, no el horario ni las preguntas de la sesión',()=>{
  expect(missingInformationReply('¿Es presencial?',true)).toBeUndefined();
  expect(missingInformationReply('¿Es presencial?',false)).toContain('No puedo confirmar la modalidad');
  expect(missingInformationReply('¿Atienden los sábados?',true)).toContain('horario');
  expect(missingInformationReply('¿Qué me preguntarán en la sesión?',true)).toContain('qué te preguntarán');
  expect(missingInformationReply('¿Cuánto cuesta?',false)).toBeUndefined();
});

it('el catálogo de una sola opción pregunta por dudas sin pedir aceptación',()=>{
  const result={status:'found',matches:[{name:'Consulta regular',sessions:1,modality:'Presencial',priceMinor:9000,advanceMinor:5000,block:null}]};
  const reply=catalogReply(result)!;
  expect(pendingQuestionKind(reply)).toBe('doubts');
  expect(reply).not.toContain('contratación');
  expect(catalogReply(result,true)).not.toContain('?');
});
import { administrativeMemoryFact } from '../../src/commerce/privacy';
import { administrativeRequest,safetyRequest } from '../../src/commerce/guard';

describe('Commercial rendering and priority rules',()=>{
  it('renders separate catalog options in customer vocabulary, not internal categories',()=>{
    const reply=catalogReply({status:'found',matches:[{name:'Evaluación psicológica',category:'Junior',sessions:6,modality:'Presencial',priceMinor:45000,advanceMinor:4500,block:null},{name:'Evaluación psicológica',category:'Máster',sessions:6,modality:'Presencial',priceMinor:49990,advanceMinor:4999,block:null}]});
    expect(reply).toContain('1. Evaluación psicológica');
    expect(reply).toContain('2. Evaluación psicológica');
    expect(reply).toContain('Opción de consulta de menor precio.');
    expect(reply).toContain('Atención con un profesional de mayor especialización.');
    expect(reply).not.toMatch(/—\s*(?:Junior|Senior|Máster)\b/);
    expect(reply).toContain('S/ 45.00');
    expect(reply).toContain('S/ 49.99');
    expect(catalogReply({status:'error',matches:[]})).toBeUndefined();
    expect(catalogReply({status:'found',matches:[{name:'Evaluación',priceMinor:45000,advanceMinor:4500,block:'conflicting_sources'}]})).not.toContain('450.00');
  });
  it('acknowledges receipt storage without confirming a payment',()=>{
    const reply=commercialToolReply('submitPaymentReceipt',{receiptId:'r',status:'pending_review',issues:[]});
    expect(reply).toContain('quedó guardado');
    expect(reply).toContain('revise el pago');
    expect((reply??'').toLowerCase()).not.toContain('pago confirmado');
    expect(commercialToolReply('submitPaymentReceipt',{error:'current_image_required'})).not.toContain('quedó guardado');
  });
  it('renders approved amounts without displaying legacy contractual terms and warns that payment does not confirm the appointment',()=>{
    const text=commercialToolReply('quoteService',{name:'Consulta',category:'Junior',priceMinor:9990,advanceMinor:2000,balanceMinor:7990,terms:'Coordinar fecha con el equipo.'});
    expect(text).toContain('S/ 99.90');expect(text).toContain('S/ 79.90');expect(text).not.toContain('Coordinar fecha con el equipo.');
    expect(text).toContain('no confirma la cita');
  });
  it('does not convert a pending payment into a successful payment or appointment',()=>{
    expect(commercialToolReply('acceptQuote',{paymentId:'x',status:'pending',amountMinor:2000,instructions:'Medio autorizado'})).toContain('pendiente de verificación');
    expect(commercialToolReply('getPaymentStatus',{status:'verified',coordination_status:'pending'})).toContain('pendiente de coordinación');
    expect(commercialToolReply('getPaymentStatus',{status:'verified',coordination_status:'appointment_confirmed',professional:'Profesional confirmado',appointment_at:'2026-12-02T10:00',appointment_zone:'America/Lima'})).toContain('registrada como confirmada');
  });
  it('shares configured Yape instructions directly after acceptance and repeats that payment does not confirm the appointment',()=>{
    const instructions='Yape: 900000000. Titular: Destinatario de prueba.';
    const reply=commercialToolReply('acceptQuote',{paymentId:'x',status:'pending',amountMinor:2000,instructions});
    expect(reply).toContain(instructions);
    expect(reply).toContain('S/ 20.00');
    expect(reply).toContain('no confirma la cita');
    expect(commercialToolReply('acceptQuote',{error:'payment_instructions_missing'})).toContain('Todavía no tengo configurados los datos oficiales');
  });
  it('explains the regular consultation before its amounts in the first recommendation',()=>{
    const text=commercialToolReply('quoteService',{
      name:'Consulta o sesión regular',modality:'Presencial',priceMinor:9000,advanceMinor:5000,balanceMinor:4000,
      description:'Consulta o sesión regular con un profesional Senior de especialización intermedia.',
    },{firstAttention:true,visit:'new'})??'';
    const purpose=text.search(/conversar|orientaci[oó]n/i);
    const firstAmount=text.search(/S\s*\/\s*\d/);
    expect(purpose).toBeGreaterThanOrEqual(0);
    expect(purpose).toBeLessThan(firstAmount);
    expect(text).toContain('presencial');
    expect(text).toContain('S/ 90.00');
    expect(text).toContain('S/ 50.00');
    expect(text).toContain('S/ 40.00');
    expect(text).toContain('no confirma la cita');
    expect(text).not.toMatch(/\b(?:junior|senior|m[aá]ster)\b/i);
  });
  it('does not invent price or modality when the catalog cannot quote',()=>{
    const text=commercialToolReply('quoteService',{error:'quote_not_available'})??'';
    expect(text).toContain('propuesta actualizada');
    expect(text).not.toMatch(/S\s*\/\s*\d/);
    expect(text).not.toMatch(/presencial|virtual/i);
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
