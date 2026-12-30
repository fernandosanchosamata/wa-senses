import { describe,it,expect,beforeAll,afterAll,beforeEach,vi } from 'vitest';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { CommerceRepo,type Offer } from '../../src/commerce/repo';
import { SettingsRepo } from '../../src/db/settings';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import { saveAdvice } from '../../src/commerce/advice';
import { registrationTurn } from '../../src/commerce/registration';
import { ensureConversationState, updateConversationState } from '../../src/commerce/conversation-state';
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
  conv=(await new ConversationsRepo(repo.db).getOrCreate('zernio','51900000003','Prueba')).id;
  await repo.save(offer);
  await saveAdvice(repo.db,conv,{visit:'new',patientSubject:'self'});
  await new SettingsRepo(repo.db).set('commercial_payment_instructions','Yape: 900 000 000');
});

async function acceptedQuote():Promise<string>{
  const q=await repo.quote(conv,'test') as {quoteId:string};
  const row=(await repo.db.first<{created_at:number}>('SELECT created_at FROM commercial_quotes WHERE id=?',[q.quoteId]))!;
  const presentation='Consulta o sesión regular (presencial) cuesta S/ 80.00. Puedes dar un adelanto de S/ 20.00 y quedaría un saldo de S/ 60.00. ¿Deseas continuar? 😊';
  const messageId=await new MessagesRepo(repo.db).append(conv,'assistant',presentation,{createdAt:row.created_at+100,toolCalls:[{toolName:'quoteService',quoteId:q.quoteId,status:'presented'}]});
  await repo.markPresented(q.quoteId,messageId);
  await new MessagesRepo(repo.db).append(conv,'user','Sí');
  expect(await repo.accept(conv,q.quoteId)).toMatchObject({status:'pending'});
  return q.quoteId;
}

async function seedState(quoteId:string,patch:Record<string,unknown>){
  await repo.db.run("UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.commercialRegistration',json(?)) WHERE id=?",[JSON.stringify({quoteId,...patch}),conv]);
}

async function answerWithUnderstanding(text:string,facts:Record<string,string>={},answeredField='identity'){
  const messageId=await new MessagesRepo(repo.db).append(conv,'user',text,{createdAt:Date.now()+60_000});
  const storedFacts=Object.fromEntries(Object.entries(facts).map(([field,value])=>[field,{value,messageId,evidence:text}]));
  await repo.db.run("UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.conversationUnderstanding',json(?)) WHERE id=?",
    [JSON.stringify({messageId,intent:'answer',answeredField,pendingQuestion:null,clarification:null,facts:storedFacts}),conv]);
  return messageId;
}

const savedState=async()=>{
  const row=await repo.db.first<{value:string|null}>("SELECT json_extract(metadata,'$.commercialRegistration') value FROM conversations WHERE id=?",[conv]);
  return row?.value?JSON.parse(row.value) as Record<string,unknown>:undefined;
};

describe('Registro administrativo — reutilización y correcciones',()=>{
  it('combina el apellido del turno actual con el nombre de contacto si es la paciente',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'self',contactGivenName:'Ana',pending:'patientSurname'});
    await answerWithUnderstanding('Torres',{patientSurname:'Torres'});
    expect(await registrationTurn(repo.db,conv,'Torres')).toContain('WhatsApp');
    expect(await savedState()).toMatchObject({patientName:'Ana Torres',contactName:'Ana Torres',pending:'contact'});
    expect(await repo.db.first('SELECT name FROM leads WHERE id=?',['quote:'+quoteId])).toMatchObject({name:'Ana Torres'});
  });

  it('completa el contacto de un tercero sin modificar el nombre del paciente',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'other',patientName:'Luis Díaz',contactGivenName:'Ana',pending:'contactSurname'});
    await answerWithUnderstanding('Torres',{contactSurname:'Torres'});
    await registrationTurn(repo.db,conv,'Torres');
    expect(await savedState()).toMatchObject({patientName:'Luis Díaz',contactName:'Ana Torres',pending:'relationship'});
  });

  it('no usa el nombre del contacto para completar el apellido de otro paciente',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'other',contactGivenName:'Ana',pending:'patientSurname'});
    await answerWithUnderstanding('Torres',{patientSurname:'Torres'});
    await registrationTurn(repo.db,conv,'Torres');
    expect((await savedState())?.patientName).toBeUndefined();
  });

  it('reutiliza los datos confirmados y no vuelve a pedir el nombre',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'self',patientName:'Ana Torres',patientGivenName:'Ana',contactName:'Ana Torres',contact:'+51900000001',contactConfirmed:true});
    const reply=await registrationTurn(repo.db,conv,'continuar',true);
    expect(reply).toContain('datos quedaron completos');
    expect(reply).not.toContain('nombre y apellido');
    expect(await savedState()).toMatchObject({patientName:'Ana Torres',done:true});
  });

  it('corrige el nombre del paciente después de completar el registro',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'self',patientName:'Ana Torres',contactName:'Ana Torres',contact:'+51900000001',contactConfirmed:true,done:true});
    await answerWithUnderstanding('En realidad el nombre del paciente es Lucía Torres');
    const reply=await registrationTurn(repo.db,conv,'En realidad el nombre del paciente es Lucía Torres');
    expect(reply).toContain('Corregí el nombre del paciente');
    expect(await savedState()).toMatchObject({patientName:'Lucía Torres',contactName:'Lucía Torres',done:true});
  });

  it('corrige un apellido sin perder el nombre de pila',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'self',patientName:'Ana Torres',patientGivenName:'Ana',contactName:'Ana Torres',contact:'+51900000001',contactConfirmed:true,done:true});
    await answerWithUnderstanding('Corrección: mis apellidos son Torres Vargas');
    const reply=await registrationTurn(repo.db,conv,'Corrección: mis apellidos son Torres Vargas');
    expect(reply).toContain('Corregí el apellido del paciente');
    expect(await savedState()).toMatchObject({patientName:'Ana Torres Vargas'});
  });

  it('corrige el teléfono de contacto cuando el cliente rectifica',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'self',patientName:'Ana Torres',contactName:'Ana Torres',contact:'+51900000001',contactConfirmed:true,done:true});
    await answerWithUnderstanding('En realidad mi número es +51 987 654 321');
    const reply=await registrationTurn(repo.db,conv,'En realidad mi número es +51 987 654 321');
    expect(reply).toContain('Corregí el número de contacto');
    expect(await savedState()).toMatchObject({contact:'+51987654321',contactConfirmed:true});
  });

  it('cambia de paciente sin reutilizar el nombre ni el parentesco anterior',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'self',patientName:'Ana Torres',contactName:'Ana Torres',relationship:undefined,contact:'+51900000001',contactConfirmed:true,done:true});
    await answerWithUnderstanding('En realidad la atención es para otra persona',{patientSubject:'other'},'recipient');
    const reply=await registrationTurn(repo.db,conv,'En realidad la atención es para otra persona');
    expect(reply).toContain('nombre y apellido de la persona que recibirá la atención');
    expect(await savedState()).toMatchObject({recipient:'other'});
    const state=await savedState();
    expect(state?.patientName).toBeUndefined();
    // El contacto del cliente se conserva; solo cambia el paciente.
    expect(state?.contactName).toBe('Ana Torres');
  });

  it('respeta la negativa a compartir datos administrativos',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'self',patientName:'Ana Torres',contactName:'Ana Torres',pending:'contact'});
    const reply=await registrationTurn(repo.db,conv,'No quiero dar mis datos');
    expect(reply).toContain('completar los datos de coordinación más adelante');
    expect(await savedState()).toMatchObject({declined:true});
  });

  it('acepta la negativa interpretada sin volver a preguntar',async()=>{
    const quoteId=await acceptedQuote();
    await seedState(quoteId,{recipient:'self',patientName:'Ana Torres',contactName:'Ana Torres',pending:'contact'});
    await answerWithUnderstanding('Mejor después',{registrationDeferred:'true'},'contact');
    const reply=await registrationTurn(repo.db,conv,'Mejor después');
    expect(reply).toContain('completar los datos más adelante');
    expect(await savedState()).toMatchObject({declined:true});
  });

  it('ante un sí de seguimiento reconoce el adelanto pendiente y pide el nombre sin otra confirmación',async()=>{
    const quoteId=await acceptedQuote();
    await ensureConversationState(repo.db,conv);
    await updateConversationState(repo.db,conv,s=>{
      s.recommendation.patientSubject='hijo';
      s.registration={quoteId,recipient:'other',pending:'patientName'};
      s.proposal={id:quoteId,offerId:'test',patientId:s.patient.id};
      s.pending={kind:'identity',purpose:'collect',messageId:'q-identity',patientId:s.patient.id,quoteId};
    });
    await new MessagesRepo(repo.db).append(conv,'user','si');
    const reply=await registrationTurn(repo.db,conv,'si');
    expect(reply).toContain('El adelanto de S/ 20.00 sigue pendiente');
    expect(reply).toContain('nombre y apellido de tu hijo');
    expect(reply).not.toContain('Ya tengo tu confirmación para continuar');
    expect(await savedState()).toMatchObject({pending:'patientName',quoteId});
  });
});
