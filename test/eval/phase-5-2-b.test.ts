import { describe, expect, it } from 'vitest';
import { readConversationState } from '../../src/commerce/conversation-state';
import { loadCatalogContext } from '../../src/commerce/catalog-context';
import { CommerceRepo } from '../../src/commerce/repo';
import { createSensesScenario, runScenarioTurn, SENSES_OFFERS } from '../helpers/sensesScenario';

const senior = {
  ...SENSES_OFFERS[0], id:'package-senior', name:'Paquete de terapia individual',
  description:'Terapia individual presencial', sessions:6, price_minor:45000, advance_minor:5000,
};

describe('Fase 5.2.B',()=>{
  it('distingue antecedentes externos y ofrece un paquete sin cotizar antes de confirmar su alcance',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase52b-external'});
    try {
      const repo=new CommerceRepo(sc.env);
      await repo.save(senior);
      await repo.save({...senior,id:'package-junior',category:'Junior',price_minor:30000});
      const list=await runScenarioTurn(sc,'Me atendí en otro centro y quiero retomar terapia individual para mí');
      expect(list.reply).toContain('S/ 450.00');
      expect(list.reply).not.toMatch(/Junior|Senior|S\/ 300|contratación/);
      expect(list.quotes).toBe(0);
      const state=await readConversationState(sc.db,sc.conversationId);
      expect(state?.recommendation.externalCare).toBe(true);
      expect(state?.recommendation.visit).not.toBe('returning');
      expect(await sc.db.all('SELECT id FROM tickets')).toHaveLength(0);

      const selection=await runScenarioTurn(sc,'La primera');
      expect(selection.reply).toContain('prepare la propuesta');
      expect(selection.quotes).toBe(0);
      const confirmation=await runScenarioTurn(sc,'Sí');
      expect(confirmation.quotes).toBe(1);
      expect(confirmation.payments).toBe(0);
      expect(confirmation.reply).toContain('S/ 450.00');
      await runScenarioTurn(sc,'Ahora es para mi hijo que necesita orientación',{understanding:{intent:'care_request',facts:{patientSubject:'hijo'}}});
      expect((await readConversationState(sc.db,sc.conversationId))?.recommendation.externalCare).toBeUndefined();
      expect(await loadCatalogContext(repo,sc.conversationId)).toBeNull();
    } finally { await sc.dispose(); }
  });

  it('no sustituye por otro servicio ni comunica tarifas vencidas o de otra categoría',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase52b-unavailable'});
    try {
      const repo=new CommerceRepo(sc.env);
      await repo.save({...senior,id:'package-junior',category:'Junior',price_minor:30000});
      const missing=await runScenarioTurn(sc,'¿Qué precio tienen los paquetes de terapia individual?');
      expect(missing.reply).not.toMatch(/S\/|Consulta o sesión regular/);
      await repo.save({...senior,valid_until:Date.now()-1000});
      const expired=await runScenarioTurn(sc,'¿Qué precio tienen los paquetes de terapia individual?');
      expect(expired.reply).toContain('pendiente de confirmar');
      expect(expired.reply).not.toMatch(/S\/ 450|S\/ 300/);
      expect(expired.quotes).toBe(0);
      const virtual=await runScenarioTurn(sc,'¿Qué precio tienen los paquetes virtuales de terapia individual?');
      expect(virtual.reply).not.toMatch(/S\/|Presencial/);
      expect(virtual.quotes).toBe(0);
    } finally { await sc.dispose(); }
  });

  it('reconoce cuando necesita orientación sin iniciar una compra',async()=>{
    const sc=await createSensesScenario({channelUserId:'phase52b-guidance'});
    try {
      const result=await runScenarioTurn(sc,'No sé qué terapia necesita mi hijo',{understanding:{intent:'information'}});
      expect(result.reply).toContain('Consulta o sesión regular');
      expect(result.quotes).toBe(0);
      expect(result.payments).toBe(0);
    } finally { await sc.dispose(); }
  });
});
