import { describe, expect, it } from 'vitest';
import { readConversationState } from '../../src/commerce/conversation-state';
import { TicketsRepo } from '../../src/db/tickets';
import { createSensesScenario, runScenarioTurn } from '../helpers/sensesScenario';

const returning='Ya me atendí en SENSES y quiero retomar para mí';

describe('Fase 5.2.C — continuidad y atención humana',()=>{
  it('cotiza el servicio vigente sin historial, aclara sí ambiguo y permite contratar sin llamar',async()=>{
    const sc=await createSensesScenario({channelUserId:'continuation-session'});
    try{
      const initial=await runScenarioTurn(sc,returning);
      expect(initial.reply).toMatch(/volver a SENSES[\s\S]*Sesión regular[\s\S]*S\/ 90\.00[\s\S]*llamada/i);
      expect(initial.reply).not.toMatch(/Senior|¿La atención sería para ti|¿Ya has recibido/);
      expect(initial.payments).toBe(0);
      expect(await new TicketsRepo(sc.db).listOpen()).toHaveLength(0);
      expect((await readConversationState(sc.db,sc.conversationId))?.pending?.kind).toBe('continuity_choice');

      const ambiguous=await runScenarioTurn(sc,'Sí');
      expect(ambiguous.reply).toContain('¿Prefieres');
      expect(ambiguous.payments).toBe(0);
      const selected=await runScenarioTurn(sc,'No quiero una llamada');
      expect(selected.reply).toContain('seguir por aquí');
      expect(selected.payments).toBe(0);
      const accepted=await runScenarioTurn(sc,'Sí estoy de acuerdo');
      expect(accepted.payments).toBe(1);
      expect(accepted.reply).toContain('Yape');
      expect(accepted.reply).toMatch(/necesito un dato más[\s\S]*nombre y apellido/i);
      expect(await new TicketsRepo(sc.db).listOpen()).toHaveLength(0);
    }finally{await sc.dispose();}
  });

  it('pide solo el teléfono faltante y registra una sola llamada sin generar un pago',async()=>{
    const sc=await createSensesScenario({channelUserId:'continuation-call'});
    try{
      await runScenarioTurn(sc,returning);
      const selected=await runScenarioTurn(sc,'La llamada');
      expect(selected.reply).toContain('¿a qué número');
      expect(selected.payments).toBe(0);
      expect(await new TicketsRepo(sc.db).listOpen()).toHaveLength(0);
      const cancelled=await runScenarioTurn(sc,'Cancelar la llamada');
      expect(cancelled.reply).toContain('No solicitaré la llamada');
      expect(await new TicketsRepo(sc.db).listOpen()).toHaveLength(0);
      const requestedAgain=await runScenarioTurn(sc,'Quiero una llamada');
      expect(requestedAgain.reply).toContain('¿a qué número');
      const registered=await runScenarioTurn(sc,'+51987654321');
      expect(registered.reply).toContain('solicitud quedó registrada');
      expect(registered.reply).not.toMatch(/llamada confirmada|ya envié/);
      expect(registered.payments).toBe(0);
      const repeated=await runScenarioTurn(sc,'Quiero una llamada');
      expect(repeated.reply).toContain('ya está registrada');
      const tickets=await new TicketsRepo(sc.db).listOpen();
      expect(tickets).toHaveLength(1);
      expect(tickets[0].summary).toContain('+51987654321');
    }finally{await sc.dispose();}
  });

  it('facilita atención humana sin filtro comercial y deja de responder al tomar el caso',async()=>{
    const sc=await createSensesScenario({channelUserId:'continuation-human'});
    try{
      const result=await runScenarioTurn(sc,'Quiero hablar con una persona');
      expect(result.reply).toContain('psicólogo especializado');
      expect(result.quotes).toBe(0);
      const [ticket]=await new TicketsRepo(sc.db).listOpen();
      expect(ticket).toBeTruthy();
      await sc.db.run("UPDATE tickets SET status='in_progress' WHERE id=?",[ticket.id]);
      const human=await runScenarioTurn(sc,'¿Cuánto cuesta una consulta?');
      expect(human.reply).toBe('');
      expect(human.payments).toBe(0);
    }finally{await sc.dispose();}
  });
});
