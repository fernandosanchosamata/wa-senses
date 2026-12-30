import { describe,it,expect,beforeAll,afterAll,beforeEach,vi } from 'vitest';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { CommerceRepo,type Offer } from '../../src/commerce/repo';
import { SettingsRepo } from '../../src/db/settings';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import { saveAdvice } from '../../src/commerce/advice';
import {
  acceptanceIntent,
  acceptanceAllowedByPending,
  fallbackAcceptance,
  paymentAcceptanceQuestion,
  paymentProcedureQuestion,
  pendingQuestionKind,
} from '../../src/commerce/acceptance';
import type { Env } from '../../src/env';

let mf:Awaited<ReturnType<typeof createTestMiniflare>>,env:Env,repo:CommerceRepo,conv:string;
const offer:Omit<Offer,'updated_at'>={id:'test',name:'Consulta o sesión regular',category:'Senior',description:'Consulta individual',modality:'Presencial',sessions:1,includes_report:0,price_minor:8000,advance_minor:2000,terms:'La fecha se confirma por coordinación humana.',source:'Test',active:1,conflict:0,valid_until:null,audiences:'children,adolescents,adults'};

beforeAll(async()=>{
  mf=await createTestMiniflare();
  env={DB:await mf.getD1Database('DB'),BOT_NAME:'Asistente',BUSINESS_NAME:'Senses',BOT_TIER:'pro',BOT_LANGUAGE:'es',BUFFER_SECONDS:'8',DASHBOARD_PASSWORD:'secret123',KB:{deleteByIds:vi.fn(),upsert:vi.fn()},AI:{run:vi.fn(async()=>({data:[[0.1]]}))}} as unknown as Env;
  repo=new CommerceRepo(env);
});
afterAll(async()=>{await mf.dispose();});
beforeEach(async()=>{
  for(const table of ['commercial_events','payment_receipt_images','payment_receipts','commercial_coordination','commercial_payments','commercial_quotes','commercial_offers','communication_preferences','notification_jobs','notification_events','tickets','leads','messages','settings'])await repo.db.run(`DELETE FROM ${table}`);
  conv=(await new ConversationsRepo(repo.db).getOrCreate('zernio','51900000002','Prueba')).id;
  await repo.save(offer);
  await saveAdvice(repo.db,conv,{visit:'new',patientSubject:'self'});
  await new SettingsRepo(repo.db).set('commercial_payment_instructions','Yape: 900 000 000\nTitular: Senses Psicólogos');
});

const presentation=(name='Consulta o sesión regular')=>`${name} (presencial) cuesta S/ 80.00. Puedes dar un adelanto de S/ 20.00 y quedaría un saldo de S/ 60.00.`;

async function quoteAndPresent(closing=''):Promise<{quoteId:string;messageId:string}>{
  const q=await repo.quote(conv,'test') as {quoteId:string};
  const row=(await repo.db.first<{created_at:number}>('SELECT created_at FROM commercial_quotes WHERE id=?',[q.quoteId]))!;
  const messageId=await new MessagesRepo(repo.db).append(conv,'assistant',`${presentation()} ${closing}`.trim(),{createdAt:row.created_at+100,toolCalls:[{toolName:'quoteService',quoteId:q.quoteId,status:'presented'}]});
  await repo.markPresented(q.quoteId,messageId);
  return {quoteId:q.quoteId,messageId};
}
async function answer(text:string){
  return new MessagesRepo(repo.db).append(conv,'user',text);
}

describe('Pregunta pendiente y aceptación',()=>{
  it('clasifica correctamente la última pregunta del bot',()=>{
    expect(pendingQuestionKind('¿Tienes alguna duda sobre la sesión? 😊')).toBe('doubts');
    expect(pendingQuestionKind('¿La atención sería para ti? 😊')).toBe('recipient');
    expect(pendingQuestionKind('¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊')).toBe('visit');
    expect(pendingQuestionKind('¿Podemos contactarte por este mismo WhatsApp para coordinar la cita? 😊')).toBe('contact');
    expect(pendingQuestionKind('¿Deseas continuar con la contratación? 😊')).toBe('acceptance');
    expect(pendingQuestionKind('¿Deseas continuar con la última opción o prefieres revisar la anterior?')).toBe('choice');
    expect(pendingQuestionKind('¿Deseas saber más sobre el servicio? 😊')).toBe('information');
    expect(pendingQuestionKind('¿Confirmas el servicio y el costo? 😊')).toBe('acceptance');
    expect(pendingQuestionKind('La consulta regular cuesta S/ 90.00.')).toBe('none');
  });

  it('reconoce la pregunta de aceptación de pago redactada por el modelo',()=>{
    const question='Te presento la cotización oficial: Consulta o sesión regular presencial, con un total de S/ 90.00, adelanto de S/ 50.00 y saldo de S/ 40.00. ¿Aceptas este servicio y costo para enviarte los datos oficiales de pago?';
    expect(paymentAcceptanceQuestion(question)).toBe(true);
    expect(paymentAcceptanceQuestion('¿Deseas continuar con la propuesta? 😊')).toBe(true);
    expect(paymentAcceptanceQuestion('¿Estás de acuerdo? 😊')).toBe(false);
    expect(paymentAcceptanceQuestion('¿Tienes alguna duda sobre la sesión? 😊')).toBe(false);
    expect(paymentAcceptanceQuestion('¿La atención sería para ti? 😊')).toBe(false);
    expect(paymentAcceptanceQuestion('¿Quieres que te explique cómo continuar con la reserva y hacer el adelanto?')).toBe(false);
  });

  it('reconoce la elección de canal unida a una pregunta de procedimiento de pago',()=>{
    expect(paymentProcedureQuestion('continuar por aqui como se hace el pago?')).toBe(true);
    expect(paymentProcedureQuestion('Continuar por aquí, ¿cómo se hace el pago?')).toBe(true);
    expect(paymentProcedureQuestion('si, continuar por aqui y como hago el pago')).toBe(true);
    expect(paymentProcedureQuestion('sigamos por aqui, ¿cómo pago?')).toBe(true);
    expect(paymentProcedureQuestion('me dijiste que me enviarias los datos oficiales de pago')).toBe(false);
    expect(paymentProcedureQuestion('continuar por aqui')).toBe(false);
    expect(paymentProcedureQuestion('quiero continuar con la sesión')).toBe(false);
  });

  it('un sí a dudas, destinatario, visita, teléfono o información no acepta',()=>{
    const questions=[
      '¿Tienes alguna duda sobre la sesión? 😊',
      '¿La atención sería para ti? 😊',
      '¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊',
      '¿Podemos contactarte por este mismo WhatsApp para coordinar la cita? 😊',
      '¿Te gustaría saber algo más sobre la modalidad? 😊',
    ];
    for(const question of questions){
      expect(acceptanceIntent('si'),question).toBe('short');
      expect(acceptanceAllowedByPending(question,'si','short'),question).toBe(false);
    }
  });

  it('un sí a una pregunta de continuación sí acepta; una aceptación explícita también',()=>{
    expect(fallbackAcceptance('¿Deseas continuar con la contratación? 😊','Sí')).toBe(true);
    expect(fallbackAcceptance('¿Tienes alguna duda sobre la sesión? 😊','Sí, estoy de acuerdo')).toBe(true);
    expect(fallbackAcceptance('¿La atención sería para ti? 😊','Acepto')).toBe(true);
    expect(fallbackAcceptance('¿Deseas continuar? 😊','No')).toBe(false);
    expect(fallbackAcceptance('¿Deseas continuar? 😊','no quiero continuar')).toBe(false);
  });

  it('una referencia explícita a la propuesta acepta sin depender de la última pregunta',()=>{
    expect(fallbackAcceptance('¿Deseas continuar? 😊','Esta bien ese')).toBe(true);
    expect(fallbackAcceptance('¿Tienes alguna duda sobre la sesión? 😊','Me quedo con esa')).toBe(true);
    expect(fallbackAcceptance('¿Deseas continuar? 😊','Esa está bien')).toBe(true);
    expect(fallbackAcceptance('¿Deseas continuar? 😊','Esta bien, gracias')).toBe(false);
    expect(fallbackAcceptance('¿Deseas continuar? 😊','¿Está bien ese?')).toBe(false);
  });
});

describe('Aceptación contextual con propuesta presentada',()=>{
  it('un «sí» tras la pregunta de dudas no libera el pago ni crea la deuda',async()=>{
    const {quoteId}=await quoteAndPresent('¿Tienes alguna duda sobre la sesión? 😊');
    await answer('Sí');
    expect(await repo.accept(conv,quoteId)).toMatchObject({error:'explicit_acceptance_required'});
    expect(await repo.db.all('SELECT * FROM commercial_payments')).toHaveLength(0);
    const event=await repo.db.first<{type:string;reason:string;previous_status:string}>('SELECT * FROM commercial_events ORDER BY created_at DESC LIMIT 1');
    expect(event).toMatchObject({type:'acceptance_blocked',reason:'explicit_acceptance_required',previous_status:'presented'});
  });

  it('un «sí» a la pregunta de continuación acepta y entrega solo las instrucciones oficiales',async()=>{
    const {quoteId}=await quoteAndPresent('¿Deseas continuar con la contratación? 😊');
    await answer('Sí');
    const result=await repo.accept(conv,quoteId);
    expect(result).toMatchObject({amountMinor:2000,status:'pending',instructions:'Yape: 900 000 000\nTitular: Senses Psicólogos'});
    expect(await repo.db.all('SELECT * FROM commercial_payments')).toHaveLength(1);
    expect(await repo.db.all('SELECT * FROM commercial_coordination')).toHaveLength(0);
  });

  it('acepta una confirmación explícita aunque el bot haya resuelto dudas después de cotizar',async()=>{
    const {quoteId}=await quoteAndPresent('¿Tienes alguna duda sobre la sesión? 😊');
    await new MessagesRepo(repo.db).append(conv,'user','¿Es presencial?');
    await new MessagesRepo(repo.db).append(conv,'assistant','Sí, la modalidad registrada es presencial.');
    await answer('Sí, estoy de acuerdo con el servicio y el costo');
    expect(await repo.accept(conv,quoteId)).toMatchObject({status:'pending',amountMinor:2000});
  });

  it('mantiene la propuesta vigente y no la reemplaza por una respuesta informativa',async()=>{
    const {quoteId}=await quoteAndPresent('¿Deseas continuar? 😊');
    await answer('Sí');
    expect(await repo.accept(conv,quoteId)).toMatchObject({status:'pending'});
    expect((await repo.db.first<{id:string}>('SELECT id FROM commercial_quotes WHERE status=?',['accepted']))?.id).toBe(quoteId);
  });
});

describe('Vigencia y registro estructurado',()=>{
  it('no acepta una propuesta vencida',async()=>{
    const {quoteId}=await quoteAndPresent('¿Deseas continuar? 😊');
    await repo.db.run('UPDATE commercial_quotes SET expires_at=? WHERE id=?',[Date.now()-1,quoteId]);
    await answer('Sí');
    expect(await repo.accept(conv,quoteId)).toMatchObject({error:'quote_not_available'});
  });

  it('no acepta una propuesta reemplazada por una más reciente',async()=>{
    const first=await quoteAndPresent('¿Deseas continuar? 😊');
    await repo.save({...offer,id:'test2',price_minor:9000,advance_minor:3000});
    const second=await repo.quote(conv,'test2') as {quoteId:string};
    expect(second.quoteId).not.toBe(first.quoteId);
    await answer('Sí');
    expect(await repo.accept(conv,first.quoteId)).toMatchObject({error:'quote_changed'});
  });

  it('no acepta si la tarifa cambió después de presentarla',async()=>{
    const {quoteId}=await quoteAndPresent('¿Deseas continuar? 😊');
    await repo.save({...offer,price_minor:9500,advance_minor:2500});
    await answer('Sí');
    expect(await repo.accept(conv,quoteId)).toMatchObject({error:'quote_changed'});
  });

  it('registra de forma estructurada la presentación y exige importes completos',async()=>{
    const q=await repo.quote(conv,'test') as {quoteId:string};
    const row=(await repo.db.first<{created_at:number}>('SELECT created_at FROM commercial_quotes WHERE id=?',[q.quoteId]))!;
    const messages=new MessagesRepo(repo.db);
    const incomplete=await messages.append(conv,'assistant','La consulta regular cuesta S/ 80.00.',{createdAt:row.created_at+100});
    expect(await repo.markPresented(q.quoteId,incomplete)).toBe(false);
    const complete=await messages.append(conv,'assistant',presentation(),{createdAt:row.created_at+200});
    expect(await repo.markPresented(q.quoteId,complete)).toBe(true);
    expect(await repo.db.first('SELECT presented_message_id FROM commercial_quotes WHERE id=?',[q.quoteId])).toMatchObject({presented_message_id:complete});
  });

  it('una cotización sin presentación registrada sigue bloqueada',async()=>{
    const q=await repo.quote(conv,'test') as {quoteId:string};
    await answer('Sí, estoy de acuerdo');
    expect(await repo.accept(conv,q.quoteId)).toMatchObject({error:'explicit_acceptance_required'});
  });
});
