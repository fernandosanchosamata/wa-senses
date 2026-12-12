import { describe,it,expect,beforeAll,afterAll,beforeEach,vi } from 'vitest';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { continuityTurn } from '../../src/commerce/returning';
import { TicketsRepo } from '../../src/db/tickets';
import { Db } from '../../src/db/client';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import { ensureConversationState,readConversationState,beginConversationTurn,updateConversationState,saveConversationAdvice,bindConversationProposal,recordConversationOutput } from '../../src/commerce/conversation-state';
import { paymentPermission,planConversationTurn,packagePermission } from '../../src/commerce/conversation-policy';
import { conversationPlanReply, informationalReply } from '../../src/commerce/conversation-response';
import { advice,saveAdvice } from '../../src/commerce/advice';
import { CommerceRepo,type Offer } from '../../src/commerce/repo';
import type { Env } from '../../src/env';
import type { ConversationUnderstanding } from '../../src/commerce/understanding';

let mf:Awaited<ReturnType<typeof createTestMiniflare>>,db:Db,id:string,repo:CommerceRepo,clock:number;
const offer:Omit<Offer,'updated_at'>={id:'regular',name:'Consulta o sesión regular',category:'Senior',description:'Orientación',modality:'Presencial',sessions:1,includes_report:0,price_minor:9000,advance_minor:5000,terms:'',source:'test',active:1,conflict:0,valid_until:null,audiences:'adults,children,adolescents'};
beforeAll(async()=>{mf=await createTestMiniflare();db=new Db(await mf.getD1Database('DB'));repo=new CommerceRepo({DB:db.d1} as Env);});
afterAll(async()=>mf.dispose());
beforeEach(async()=>{id=(await new ConversationsRepo(db).getOrCreate('zernio',crypto.randomUUID())).id;clock=Date.now()-1000;await repo.save(offer);});
const message=(text:string,role:'assistant'|'user'='user',calls?:unknown[])=>new MessagesRepo(db).append(id,role,text,{createdAt:++clock,toolCalls:calls});
it('aclara la referencia sin crear consentimiento cuando falta una acción válida',async()=>{
  const state=await knownPatient();
  state.lastUserMessageId='m';
  state.proposal={id:'q',patientId:state.patient.id,offerId:'regular'};
  const u=request('m','q','Está bien ese');
  u.intent='answer';
  u.action!.kind='none';
  expect(planConversationTurn(state,'Está bien ese',u)).toMatchObject({kind:'reply',text:expect.stringContaining('¿Deseas continuar')});
  expect(paymentPermission(state,'Está bien ese',u,'m').allowed).toBe(false);
  state.blockedQuoteIds.push('q');
  expect(planConversationTurn(state,'Está bien ese',u).kind).toBe('continue');
});

it('pide el destinatario tras recibir el nombre y descarta análisis internos',async()=>{
  const state=await ensureConversationState(db,id);
  state.lastUserMessageId='m';
  const u=request('m','q','Ana');
  u.intent='answer';
  u.action!.kind='none';
  u.answeredField='identity';
  u.facts.contactGivenName={field:'contactGivenName',value:'Ana',messageId:'m',evidence:'Ana',confidence:'high'};
  expect(planConversationTurn(state,'Me llamo Ana',u)).toMatchObject({text:expect.stringContaining('para ti')});
  expect(planConversationTurn(state,'Sí',{...u,intent:'ambiguous'})).toMatchObject({text:expect.stringContaining('¿Podrías')});
});

it('solo confirma la solicitud humana si el ticket sigue abierto en la conversación',async()=>{
  const ticketId=await new TicketsRepo(db).create({conversationId:id,category:'other',summary:'atención humana',transcript:''});
  const state=await ensureConversationState(db,id);
  const followup=()=>continuityTurn({DB:db.d1} as Env,id,state,'Es por un problema con un pago',Date.now(),true);
  expect(await followup()).toMatchObject({status:'ticket_open'});
  await db.run("UPDATE tickets SET status='resolved' WHERE id=?",[ticketId]);
  expect((await followup())?.status).not.toBe('ticket_open');
});

async function knownPatient(subject='self'){
  await saveAdvice(db,id,{patientSubject:subject,visit:'new',age:30});
  return ensureConversationState(db,id);
}
async function quote(){
  const result=await repo.quote(id,'regular');
  if(!('quoteId' in result))throw new Error(JSON.stringify(result));
  return result.quoteId;
}
function request(messageId:string,quoteId:string,evidence:string):ConversationUnderstanding{return {messageId,intent:'payment_request',answeredField:'payment',pendingQuestion:null,clarification:null,facts:{},action:{kind:'request_payment',targetId:quoteId,query:null,evidence,confidence:'high'}};}

describe('Estado conversacional v1 — migración, revisiones y sujetos',()=>{
  it('migra la metadata anterior sin perder datos ni duplicar pagos o propuestas',async()=>{
    await saveAdvice(db,id,{patientSubject:'self',visit:'new'});
    const q=await quote();
    await db.run("UPDATE conversations SET metadata=json_set(metadata,'$.unrelated',42,'$.commercialRegistration',json(?)) WHERE id=?",[JSON.stringify({quoteId:q,recipient:'self',patientName:'Ana Torres',contactName:'Ana Torres',contactConfirmed:true}),id]);
    const first=await ensureConversationState(db,id),second=await ensureConversationState(db,id);
    expect(first).toEqual(second);
    expect(first).toMatchObject({version:1,revision:0,patient:{subject:'self',name:'Ana Torres'},proposal:{id:q},contact:{name:'Ana Torres',confirmed:true}});
    expect(first).not.toHaveProperty('paymentStatus');
    expect(await db.first("SELECT json_extract(metadata,'$.unrelated') value FROM conversations WHERE id=?",[id])).toEqual({value:42});
    expect(await db.first('SELECT COUNT(*) n FROM commercial_quotes WHERE conversation_id=?',[id])).toEqual({n:1});
  });
  it('rechaza un esquema futuro sin sobrescribirlo',async()=>{
    await db.run('UPDATE conversations SET metadata=? WHERE id=?',[JSON.stringify({conversationState:{version:2}}),id]);
    await expect(ensureConversationState(db,id)).rejects.toThrow('Unsupported');
  });
  it('conserva una copia del registro heredado fuera de alcance y reutiliza solo su contacto',async()=>{
    await saveAdvice(db,id,{patientSubject:'hijo',visit:'new'});const q=await quote();
    const legacy={quoteId:'old-patient-quote',patientName:'Luis Torres',contactName:'Ana Torres',contactConfirmed:true};
    await db.run("UPDATE conversations SET metadata=json_set(metadata,'$.commercialRegistration',json(?)) WHERE id=?",[JSON.stringify(legacy),id]);
    const state=await ensureConversationState(db,id);
    expect(state.proposal?.id).toBe(q);expect(state.patient.name).toBeUndefined();expect(state.contact.name).toBe('Ana Torres');
    const row=await db.first<{metadata:string}>('SELECT metadata FROM conversations WHERE id=?',[id]);
    expect(JSON.parse(row!.metadata).conversationStateMigration.commercialRegistration).toEqual(legacy);
  });
  it('aplica un mensaje una sola vez incluso al repetir beginTurn',async()=>{
    await knownPatient();const m=await message('hola');
    const first=await beginConversationTurn(db,id,m,'hola');
    expect(await beginConversationTurn(db,id,m,'hola')).toEqual(first);
  });
  it('rechaza una interpretación atrasada y conserva la revisión más nueva',async()=>{
    await knownPatient();const m=await message('quiero continuar');
    const initial=(await beginConversationTurn(db,id,m,'quiero continuar'))!;
    await updateConversationState(db,id,s=>{s.recommendation.age=31;});
    const result=await saveConversationAdvice(db,id,{patientSubject:'self',age:99},request(m,'unknown','quiero continuar'),initial.revision);
    expect(result).toBeUndefined();expect((await advice(db,id)).age).toBe(31);
  });
  it('rechaza un evento antiguo cuando ya existe un mensaje más reciente',async()=>{
    await knownPatient();const old=await message('hola');
    await message('ahora para mi hija');
    expect(await beginConversationTurn(db,id,old,'hola')).toBeUndefined();
    expect((await readConversationState(db,id))?.patient.subject).toBe('self');
  });
  it('resuelve escrituras concurrentes sin perder claves de metadata ni decisiones independientes',async()=>{
    await knownPatient();
    await Promise.all([updateConversationState(db,id,s=>{s.recommendation.age=35;}),updateConversationState(db,id,s=>{s.recommendation.unsure=true;})]);
    expect(await advice(db,id)).toMatchObject({age:35,unsure:true});
  });
  it('una recomendación leída antes de otra escritura no sobrescribe los datos más recientes',async()=>{
    await knownPatient();const old=await advice(db,id);
    await updateConversationState(db,id,s=>{s.recommendation.age=42;});
    old.unsure=true;
    await expect(saveAdvice(db,id,old)).rejects.toThrow('Stale recommendation');
    expect((await advice(db,id)).age).toBe(42);
  });
  it('un evento saliente atrasado no cambia la última pregunta pendiente',async()=>{
    await knownPatient();const old=await message('¿La atención sería para ti?','assistant');
    const current=await message('¿Qué teléfono prefieres?','assistant');
    const before=(await readConversationState(db,id))!;
    await recordConversationOutput(db,id,old,'¿La atención sería para ti?');
    const after=(await readConversationState(db,id))!;
    expect(after).toEqual(before);expect(after.pending).toMatchObject({messageId:current,kind:'contact'});
  });
  it('ordena mensajes concurrentes aunque el reloj del proceso no avance',async()=>{
    const frozen=vi.spyOn(Date,'now').mockReturnValue(clock);
    try{
      const messages=new MessagesRepo(db);
      const ids=await Promise.all([messages.append(id,'user','uno'),messages.append(id,'user','dos')]);
      const rows=await db.all<{id:string;created_at:number}>('SELECT id,created_at FROM messages WHERE conversation_id=? ORDER BY created_at',[id]);
      expect(rows.map(r=>r.id).sort()).toEqual(ids.sort());
      expect(rows[1].created_at).toBeGreaterThan(rows[0].created_at);
    }finally{frozen.mockRestore();}
  });
  it('otro hijo crea episodio y paciente nuevos, conserva contacto y bloquea la propuesta vieja',async()=>{
    await knownPatient('hijo');const q=await quote();
    await updateConversationState(db,id,s=>{s.registration={quoteId:q,recipient:'other',patientName:'Luis Torres',patientGivenName:'Luis',contactName:'Ana Torres',contact:'+51900000001',contactConfirmed:true,done:true};});
    const before=(await readConversationState(db,id))!;
    const m=await message('Ahora es para mi otro hijo');
    const after=(await beginConversationTurn(db,id,m,'Ahora es para mi otro hijo'))!;
    expect(after.episodeId).not.toBe(before.episodeId);expect(after.patient.id).not.toBe(before.patient.id);
    expect(after.recommendation).toEqual({patientSubject:'hijo',evidenceMessageId:m});
    expect(after.patient.name).toBeUndefined();expect(after.proposal).toBeUndefined();
    expect(after.contact).toMatchObject({name:'Ana Torres',phone:'+51900000001',confirmed:true});
    expect(await repo.accept(id,q)).toMatchObject({error:'quote_changed'});
    expect(await db.first('SELECT status FROM commercial_quotes WHERE id=?',[q])).toEqual({status:'presented'});
    await saveAdvice(db,id,{patientSubject:'hijo',visit:'new'});
    expect(await quote()).not.toBe(q);
  });
  it('corregir un nombre no cambia de paciente ni invalida la propuesta',async()=>{
    const before=await knownPatient();const q=await quote();const m=await message('Corrección: mi nombre es Ana Torres');
    const after=(await beginConversationTurn(db,id,m,'Corrección: mi nombre es Ana Torres'))!;
    expect(after.patient.id).toBe(before.patient.id);expect(after.proposal?.id).toBe(q);
  });
  it('una nueva propuesta limpia la pregunta anterior y conserva datos del mismo paciente',async()=>{
    await knownPatient();const q=await quote();
    await updateConversationState(db,id,s=>{s.registration={quoteId:q,patientName:'Ana Torres',contactName:'Ana Torres',done:true};});
    await message('¿Deseas continuar?', 'assistant');
    await bindConversationProposal(db,id,'new-quote','other-service');
    const state=(await readConversationState(db,id))!;
    expect(state.pending).toBeUndefined();expect(state.registration).toMatchObject({quoteId:'new-quote',patientName:'Ana Torres'});
    expect(paymentPermission(state,'acepto',undefined,'m',q).allowed).toBe(false);
  });
});

describe('Política central — pregunta tipada y continuidad',()=>{
  it('listar servicios sigue siendo una consulta de catálogo aunque el intérprete la marque information',async()=>{
    const state=await knownPatient();const u=request('m','q','muéstrame los servicios');
    u.intent='information';u.action!.kind='show_catalog';u.action!.query='*';
    expect(planConversationTurn(state,'muéstrame los servicios',u).kind).toBe('continue');
  });
  it('confirmar el alcance de un paquete no equivale a aceptar el pago de otra propuesta',async()=>{
    await knownPatient();const q=await quote();
    await updateConversationState(db,id,s=>{s.recommendation.understandingOfferId='package';});
    await message('¿Conoces este servicio y deseas contratarlo directamente?','assistant',[{toolName:'quoteService',status:'package_understanding_required'}]);
    const m=await message('sí');const state=(await readConversationState(db,id))!;
    expect(state.pending?.kind).toBe('service_scope');expect(packagePermission(state,'sí','package')).toBe(true);
    expect(packagePermission(state,'sí','another-package')).toBe(false);
    expect(paymentPermission(state,'sí',request(m,q,'sí'),m,q).allowed).toBe(false);
  });
  it('una solicitud explícita de datos de pago no se pierde cuando falta el intérprete',async()=>{
    await knownPatient();const q=await quote();const m=await message('¿cómo pago?');const state=(await readConversationState(db,id))!;
    expect(planConversationTurn(state,'¿cómo pago?').kind).toBe('continue');
    expect(paymentPermission(state,'¿cómo pago?',undefined,m,q).allowed).toBe(true);
  });
  it('un diagnóstico tipado de registro evita aceptar un sí aunque cambie la redacción',async()=>{
    await knownPatient();const q=await quote();
    await updateConversationState(db,id,s=>{s.registration={quoteId:q,pending:'patientSurname'};});
    await message('¿Nos ayudas completando el dato que falta?', 'assistant',[{toolName:'commercialRegistration'}]);
    const m=await message('sí');const state=(await readConversationState(db,id))!;
    expect(state.pending?.kind).toBe('identity');
    expect(paymentPermission(state,'sí',request(m,q,'sí'),m,q)).toEqual({allowed:false,reason:'answer_to_other_question'});
  });
  it('un sí solo acepta una pregunta de contratación vinculada a la propuesta actual',async()=>{
    await knownPatient();const q=await quote();await message('¿Deseas continuar con esta propuesta?', 'assistant');
    const m=await message('sí');const state=(await readConversationState(db,id))!;
    expect(paymentPermission(state,'sí',request(m,q,'sí'),m,q).allowed).toBe(true);
    expect(paymentPermission(state,'sí',request(m,'old','sí'),m,q).allowed).toBe(false);
  });
  it('un fragmento afirmativo dentro de una negativa no concede permiso',async()=>{
    await knownPatient();const q=await quote();const m=await message('no quiero pagar');
    expect(paymentPermission((await readConversationState(db,id))!,'no quiero pagar',request(m,q,'quiero pagar'),m,q).allowed).toBe(false);
  });
  it('retoma una cita sin volver a preguntar servicio, destinatario o primera atención',async()=>{
    await knownPatient();await quote();
    const state=(await readConversationState(db,id))!,plan=planConversationTurn(state,'quiero sacar una cita');
    expect(plan.kind).toBe('resume');
    const reply=await conversationPlanReply(db,id,state,plan);
    expect(reply).toMatch(/retomemos.*Consulta o sesión regular/);expect(reply).toContain('primera atención');
    expect(reply).not.toMatch(/para ti|primera consulta\?|S\//);
    expect(await db.first('SELECT COUNT(*) n FROM commercial_payments WHERE conversation_id=?',[id])).toEqual({n:0});
  });
  it('pedir una cita para otro servicio no retoma ni impone la consulta regular anterior',async()=>{
    await knownPatient();await quote();
    const state=(await readConversationState(db,id))!;
    expect(planConversationTurn(state,'quiero sacar una cita de terapia de pareja').kind).toBe('continue');
    expect(planConversationTurn(state,'quiero sacar una cita para evaluación psicológica').kind).toBe('continue');
  });
  it.each([
    ['¿Te gustaría saber algo más o prefieres que avancemos con la reserva del espacio?', 'choice'],
    ['En la sesión podrás hablar de tus necesidades.', 'information'],
  ])('un sí tras %s pide aclaración y no aprueba la propuesta anterior',async (prior,kind)=>{
    await knownPatient();
    const q=await quote();
    await message(prior,'assistant',[{toolName:'conversationPolicy',status:'information_first'}]);
    const state=(await readConversationState(db,id))!;
    expect(state.pending?.kind).toBe(kind);
    const u=request('m',q,'Sí');
    expect(paymentPermission(state,'Sí',u,'m').allowed).toBe(false);
    expect(planConversationTurn(state,'Sí',u)).toMatchObject({kind:'reply',reason:'clarification'});
    expect(paymentPermission(state,'Quiero pagar',request('m',q,'Quiero pagar'),'m').allowed).toBe(true);
  });
  it('evita cierres de venta y preguntas de cortesía repetidas sin eliminar aclaraciones necesarias',()=>{
    const body='La consulta es presencial.';
    const generic='¿Te queda alguna duda?';
    const clarify='¿Para qué sede necesitas el horario?';
    expect(informationalReply(body+' ¿Te gustaría saber algo más o prefieres que avancemos con la reserva del espacio? 😊',[])).toBe(body);
    expect(informationalReply(body+' '+generic,['Otra respuesta. '+generic])).toBe(body);
    expect(informationalReply(body+' '+generic,[])).toContain(generic);
    expect(informationalReply(body+' '+clarify,[clarify])).toContain(clarify);
    expect(informationalReply(generic,[generic])).toBe(generic);
    const factual='¿Quieres saber cómo se verifica el pago?';
    expect(informationalReply(body+' '+factual,[])).toContain(factual);
  });
  it('reconstruye estado desde D1 tras reiniciar sin perder la pregunta pendiente ni la propuesta',async()=>{
    await knownPatient();const q=await quote();await message('¿Tienes alguna duda sobre la sesión?', 'assistant');
    const original=(await readConversationState(db,id))!;
    const restarted=await ensureConversationState(new Db(await mf.getD1Database('DB')),id);
    expect(restarted).toEqual(original);expect(restarted.proposal?.id).toBe(q);expect(restarted.pending?.kind).toBe('doubts');
    expect(planConversationTurn(restarted,'hola')).toEqual({kind:'resume',reason:'resume_proposal'});
  });
  it('desvía una pregunta concreta al resolver informativo aunque el intérprete proponga ask_doubt',async()=>{
    const state=await knownPatient();
    const u=request('m','q','¿por qué esa sesión?');u.action!.kind='ask_doubt';
    expect(planConversationTurn(state,'¿por qué esa sesión?',u)).toEqual({kind:'inform',reason:'concrete_question'});
  });
  it('un pago verificado conserva la continuidad aunque la cotización original haya vencido',async()=>{
    await knownPatient();const q=await quote();
    await db.run('UPDATE commercial_quotes SET expires_at=? WHERE id=?',[Date.now()-1,q]);
    await db.run("INSERT INTO commercial_payments(id,quote_id,conversation_id,amount_minor,status,created_at) VALUES(?,?,?,?,?,?)",[crypto.randomUUID(),q,id,5000,'verified',Date.now()]);
    const state=(await readConversationState(db,id))!;
    const result=await conversationPlanReply(db,id,state,planConversationTurn(state,'quiero sacar una cita'));
    expect(result).toContain('adelanto figura verificado');expect(result).not.toContain('realizar el adelanto');
  });
});
