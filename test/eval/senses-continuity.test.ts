import {describe,it,expect} from 'vitest';
import {createSensesScenario,runScenarioTurn,seedPresentedSeniorQuote} from '../helpers/sensesScenario';
import {SupportAgent} from '../../src/agent';
import {saveAdvice} from '../../src/commerce/advice';
import {readConversationState,updateConversationState} from '../../src/commerce/conversation-state';
import {CommerceRepo} from '../../src/commerce/repo';
import {MessagesRepo} from '../../src/db/messages';

describe('Fase 5 — orquestación real, reinicio y cambio de paciente',()=>{
  it('reconoce un saludo agrupado, al hijo y su respuesta contextual de retorno',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase52a-returning'});
    try {
      const welcome=await runScenarioTurn(sc,'hola\nbuenos tardes');
      expect(welcome.reply).toContain('👋✨');
      const request=await runScenarioTurn(sc,'Mi hijo se porta mal y no sé qué hacer');
      expect(request.reply).toContain('Tu hijo');
      expect(request.reply).not.toContain('La atención sería para ti');
      const answer=await runScenarioTurn(sc,'Ya recibió una hace un mes, pero queremos retomar.',{
        understanding:{intent:'care_request'},
      });
      expect(answer.reply).not.toContain('sería su primera consulta');
      const state=await readConversationState(sc.db,sc.conversationId);
      expect(state?.recommendation.visit).toBe('returning');
      expect(answer.payments).toBe(0);
    } finally {await sc.dispose();}
  });
  it('no convierte «Entiendo» en un cierre y avanza tras una confirmación explícita vinculada',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase52a-acceptance'});
    try {
      await saveAdvice(sc.db,sc.conversationId,{patientSubject:'hijo',visit:'new'});
      const quote=await seedPresentedSeniorQuote(sc);
      const presentation=await sc.db.first<{id:string}>("SELECT id FROM messages WHERE conversation_id=? AND role='assistant'",[sc.conversationId]);
      expect(await new CommerceRepo(sc.env).markPresented(quote,presentation!.id)).toBe(true);
      const ack=await runScenarioTurn(sc,'Entiendo');
      expect(ack.reply).not.toMatch(/pago|contratación|confirma/i);
      expect(ack.payments).toBe(0);
      await new MessagesRepo(sc.db).append(sc.conversationId,'assistant','¿Confirmas que deseas seguir con la contratación de la consulta para tu hijo por S/ 90.00?');
      const result=await runScenarioTurn(sc,'Sí estoy de acuerdo',{understanding:{intent:'answer'}});
      expect(result.payments).toBe(1);
      expect(result.reply).toContain('Yape');
      expect(result.reply).not.toContain('Puedes responder');
    } finally {await sc.dispose();}
  });
  it('actualiza una propuesta vencida sin reiniciar los datos ni quedar en un bucle de avisos',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase5-expired'});
    try{
      await saveAdvice(sc.db,sc.conversationId,{patientSubject:'self',visit:'new'});
      const q=await seedPresentedSeniorQuote(sc);
      await sc.db.run('UPDATE commercial_quotes SET expires_at=? WHERE id=?',[Date.now()-1,q]);
      const result=await runScenarioTurn(sc,'quiero sacar una cita',{understanding:{intent:'care_request'}});
      expect(result.quotes).toBe(2);expect(result.payments).toBe(0);expect(result.reply).toContain('S/ 90.00');
      expect(result.reply).not.toContain('atención sería para ti');
      const updated=(await readConversationState(sc.db,sc.conversationId))!;
      expect(updated.proposal?.id).not.toBe(q);
      const again=await runScenarioTurn(sc,'quiero sacar una cita',{understanding:{intent:'care_request'}});
      expect(again.reply).toContain('retomemos');expect(again.quotes).toBe(2);expect(again.payments).toBe(0);
    }finally{await sc.dispose();}
  });
  it('«quiero sacar una cita» conserva el servicio y primera atención después de reiniciar el agente',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase5-restart'});
    try{
      await saveAdvice(sc.db,sc.conversationId,{patientSubject:'self',visit:'new'});
      const q=await seedPresentedSeniorQuote(sc);
      const first=await runScenarioTurn(sc,'quiero sacar una cita',{understanding:{intent:'care_request'}});
      expect(first.reply).toContain('retomemos la Consulta o sesión regular');
      expect(first.reply).toContain('primera atención');expect(first.quotes).toBe(1);expect(first.payments).toBe(0);
      const before=(await readConversationState(sc.db,sc.conversationId))!;
      const restarted=new (SupportAgent as any)({},sc.env);
      restarted.setState({...restarted.initialState,conversationId:sc.conversationId,channel:'zernio',channelUserId:sc.channelUserId});
      sc.agent=restarted;
      const again=await runScenarioTurn(sc,'hola',{understanding:{intent:'other'}});
      expect(again.reply).toContain('retomemos la Consulta o sesión regular');
      expect(again.reply).not.toMatch(/Bienvenido|atención sería para ti|primera consulta\?/);
      const after=(await readConversationState(sc.db,sc.conversationId))!;
      expect(after.episodeId).toBe(before.episodeId);expect(after.patient.id).toBe(before.patient.id);expect(after.proposal?.id).toBe(q);
      expect(again.quotes).toBe(1);expect(again.payments).toBe(0);expect(again.llmCalled).toBe(false);
    }finally{await sc.dispose();}
  });
  it('otro hijo no hereda la primera atención ni la propuesta del hermano',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase5-siblings'});
    try{
      await saveAdvice(sc.db,sc.conversationId,{patientSubject:'hijo',visit:'new'});
      const q=await seedPresentedSeniorQuote(sc);
      await runScenarioTurn(sc,'hola',{understanding:{intent:'other'}});
      const before=(await readConversationState(sc.db,sc.conversationId))!;
      const result=await runScenarioTurn(sc,'Ahora es para mi otro hijo',{understanding:{intent:'care_request',facts:{patientSubject:'hijo'}}});
      expect(result.reply).toContain('primera consulta');expect(result.reply).not.toContain('retomemos');
      const after=(await readConversationState(sc.db,sc.conversationId))!;
      expect(after.patient.id).not.toBe(before.patient.id);expect(after.recommendation.visit).toBeUndefined();
      expect(after.blockedQuoteIds).toContain(q);expect(after.proposal).toBeUndefined();expect(result.payments).toBe(0);
    }finally{await sc.dispose();}
  });
  it('resuelve una duda intermedia sin repetir el apellido y después continúa el registro',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase5-interruption'});
    try{
      await saveAdvice(sc.db,sc.conversationId,{patientSubject:'self',visit:'new'});
      const q=await seedPresentedSeniorQuote(sc);
      await runScenarioTurn(sc,'quiero sacar una cita',{understanding:{intent:'care_request'}});
      const accepted=await runScenarioTurn(sc,'quiero pagar',{understanding:{intent:'payment_request',action:{kind:'request_payment',targetId:q}}});
      expect(accepted.payments).toBe(1);
      await updateConversationState(sc.db,sc.conversationId,s=>{s.registration={quoteId:q,recipient:'self',patientGivenName:'Ana',contactGivenName:'Ana',pending:'patientSurname'};});
      const answer=await runScenarioTurn(sc,'¿Qué me van a preguntar?',{
        understanding:{intent:'information'},llmReply:'Podrás conversar con el psicólogo sobre lo que te preocupa.',
      });
      expect(answer.reply).toContain('conversar');expect(answer.reply).not.toContain('apellido');
      const continued=await runScenarioTurn(sc,'Torres',{understanding:{intent:'answer',answeredField:'identity',facts:{patientGivenName:'Ana',patientSurname:'Torres'}}});
      expect(continued.reply).toContain('mismo WhatsApp');expect(continued.reply).not.toContain('apellido');
      expect(continued.payments).toBe(1);expect(continued.quotes).toBe(1);
    }finally{await sc.dispose();}
  });
  it('no pide pagar de nuevo cuando ya existe un comprobante pendiente de revisión',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase5-receipt'});
    try{
      await saveAdvice(sc.db,sc.conversationId,{patientSubject:'self',visit:'new'});
      const q=await seedPresentedSeniorQuote(sc);
      await runScenarioTurn(sc,'quiero sacar una cita',{understanding:{intent:'care_request'}});
      await runScenarioTurn(sc,'quiero pagar',{understanding:{intent:'payment_request',action:{kind:'request_payment',targetId:q}}});
      const payment=await sc.db.first<{id:string}>('SELECT id FROM commercial_payments WHERE quote_id=?',[q]);
      await sc.db.run("INSERT INTO payment_receipts(id,conversation_id,message_id,image_index,payment_id,media_type,byte_size,issues,created_at) VALUES(?,?,?,?,?,'image/png',8,'[]',?)",[crypto.randomUUID(),sc.conversationId,'test-receipt-message',0,payment!.id,Date.now()]);
      const result=await runScenarioTurn(sc,'quiero sacar una cita',{understanding:{intent:'care_request'}});
      expect(result.reply).toContain('Ya recibimos tu comprobante');expect(result.reply).toContain('No necesitas volver a pagar');
      expect(result.reply).not.toMatch(/cita (?:está |esta )?confirmada|pago verificado/);
      expect(result.payments).toBe(1);expect(result.quotes).toBe(1);
      expect((await new CommerceRepo(sc.env).paymentStatus(sc.conversationId,payment!.id))?.status).toBe('pending');
    }finally{await sc.dispose();}
  });
});
