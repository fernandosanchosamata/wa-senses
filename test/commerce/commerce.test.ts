import { describe,it,expect,beforeAll,afterAll,beforeEach,vi } from 'vitest';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { CommerceRepo,economicBlock as economicBlockFor,type Offer } from '../../src/commerce/repo';
import { SettingsRepo } from '../../src/db/settings';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import { sensesGuard } from '../../src/commerce/guard';
import { adminApp } from '../../src/admin/routes';
import type { Env } from '../../src/env';
import { resolveAgentConfig } from '../../src/settings-loader';

let mf:Awaited<ReturnType<typeof createTestMiniflare>>,env:Env,repo:CommerceRepo,conv:string;
const offer:Omit<Offer,'updated_at'>={id:'test',name:'Consulta regular',category:'Junior',description:'Consulta individual',modality:'Presencial',sessions:1,includes_report:0,price_minor:8000,advance_minor:2000,terms:'La fecha se confirma por coordinación humana.',source:'Test',active:1,conflict:0,valid_until:null};
const auth={Authorization:'Basic '+Buffer.from('admin:secret123').toString('base64')};
beforeAll(async()=>{mf=await createTestMiniflare();env={DB:await mf.getD1Database('DB'),BOT_NAME:'Asistente',BUSINESS_NAME:'Senses',BOT_TIER:'pro',BOT_LANGUAGE:'es',BUFFER_SECONDS:'8',DASHBOARD_PASSWORD:'secret123',KB:{deleteByIds:vi.fn(),upsert:vi.fn()},AI:{run:vi.fn(async()=>({data:[[0.1]]}))}} as unknown as Env;repo=new CommerceRepo(env);});
afterAll(async()=>{await mf.dispose();});
beforeEach(async()=>{
  for(const table of ['commercial_coordination','commercial_payments','commercial_quotes','commercial_offers','communication_preferences','notification_jobs','notification_events','tickets','leads','messages','settings'])await repo.db.run(`DELETE FROM ${table}`);
  conv=(await new ConversationsRepo(repo.db).getOrCreate('zernio','51900000000','Test')).id;
  await repo.save(offer);
});
async function acceptedRequest(){
  const q=await repo.quote(conv,'test');expect(q).toHaveProperty('quoteId');
  const row=(await repo.db.first<{created_at:number}>('SELECT created_at FROM commercial_quotes WHERE id=?',[(q as any).quoteId]))!;
  const messages=new MessagesRepo(repo.db);
  await messages.append(conv,'assistant',`${offer.name}, ${offer.category}. Total S/80.00, adelanto S/20.00, saldo S/60.00. ${offer.terms}`,{createdAt:row.created_at+100});
  await messages.append(conv,'user','Sí',{createdAt:row.created_at+200});
  await new SettingsRepo(repo.db).set('commercial_payment_instructions','Transferencia a destinatario verificado de prueba');
  return {q,p:await repo.accept(conv,(q as any).quoteId)};
}
describe('Senses commercial lifecycle',()=>{
  it('does not quote missing advances or conflicting/expired tariffs',async()=>{
    await repo.save({...offer,advance_minor:null});expect(await repo.quote(conv,'test')).toMatchObject({error:'advance_missing'});
    await repo.save({...offer,conflict:1});expect(await repo.quote(conv,'test')).toMatchObject({error:'conflicting_sources'});
    expect((await repo.search('consulta'))[0].priceMinor).toBeNull();
    await repo.save({...offer,valid_until:Date.now()-1});expect(await repo.quote(conv,'test')).toMatchObject({error:'expired'});
  });
  it('rejects invalid advances and does not let an ordinary user verify payment',async()=>{
    await expect(repo.save({...offer,advance_minor:9000})).rejects.toThrow();
    const res=await adminApp.request('/commercial/verify',{method:'POST',body:new URLSearchParams({id:'x',checked:'on',actor:'fake',reference:'fake'})},env);
    expect(res.status).toBe(401);
  });
  it('requires presentation and subsequent explicit acceptance, never a model boolean',async()=>{
    const q=await repo.quote(conv,'test');expect(await repo.accept(conv,(q as any).quoteId)).toMatchObject({error:'explicit_acceptance_required'});
    expect(await repo.db.all('SELECT * FROM commercial_payments')).toHaveLength(0);
  });
  it('creates one pending payment, isolates it, and coordinates only after verification',async()=>{
    const {q,p}=await acceptedRequest();expect(p).toMatchObject({status:'pending',amountMinor:2000});
    expect(await repo.db.first('SELECT status FROM leads WHERE id=?',[`quote:${(q as any).quoteId}`])).toMatchObject({status:'new'});
    expect(await repo.paymentStatus('other',(p as any).paymentId)).toBeNull();
    expect(await repo.db.all('SELECT * FROM commercial_coordination')).toHaveLength(0);
    expect(await repo.accept(conv,(q as any).quoteId)).toMatchObject({paymentId:(p as any).paymentId});
    await repo.verify((p as any).paymentId,'REF-1','Caja Test');
    await repo.verify((p as any).paymentId,'REF-1','Caja Test');
    expect(await repo.paymentStatus(conv,(p as any).paymentId)).toMatchObject({status:'verified'});
    expect(await repo.db.all('SELECT * FROM commercial_coordination')).toHaveLength(1);
    expect(await repo.db.all("SELECT * FROM tickets WHERE category='commercial'")).toHaveLength(1);
    expect(await repo.db.first('SELECT status FROM leads WHERE id=?',[`quote:${(q as any).quoteId}`])).toMatchObject({status:'sold'});
  });
  it('rejects a changed offer before acceptance',async()=>{
    const q=await repo.quote(conv,'test');await repo.save({...offer,price_minor:9000});
    expect(await repo.accept(conv,(q as any).quoteId)).toMatchObject({error:'quote_changed'});
  });
  it('does not let one transaction confirm two orders and rolls back task creation',async()=>{
    const {p}=await acceptedRequest();await repo.verify((p as any).paymentId,'UNIQUE-REF','Caja');
    await repo.db.run("INSERT INTO commercial_payments(id,quote_id,conversation_id,amount_minor,created_at) VALUES('p2','q2',?,2000,?)",[conv,Date.now()]);
    await expect(repo.verify('p2','UNIQUE-REF','Caja')).rejects.toThrow();
    expect(await repo.paymentStatus(conv,'p2')).toMatchObject({status:'pending'});
    expect(await repo.db.all('SELECT * FROM commercial_coordination')).toHaveLength(1);
  });
  it('prioritizes safety without depending on retrieval or the model',async()=>{
    await new SettingsRepo(repo.db).set('senses_commercial_enabled','1');
    const reply=await sensesGuard(env,conv,'Estoy pensando en matarme');
    expect(reply).toContain('no sustituye un servicio de emergencias');
    expect(await repo.db.all("SELECT * FROM tickets WHERE category='safety'")).toHaveLength(1);
    expect(await repo.db.all('SELECT * FROM commercial_quotes')).toHaveLength(0);
    expect(await repo.quote(conv,'test')).toMatchObject({error:'safety_handoff_pending'});
    expect(await sensesGuard(env,conv,'No quiero recibir publicidad')).toContain('no sustituye un servicio de emergencias');
    expect(await sensesGuard(env,conv,'Sí autorizo recibir promociones por WhatsApp')).toContain('no sustituye un servicio de emergencias');
    expect(await repo.db.first('SELECT promotional_opt_in FROM communication_preferences WHERE conversation_id=?',[conv])).toMatchObject({promotional_opt_in:0});
  });
  it('records opt-out independently of commercial contact consent',async()=>{
    expect(await sensesGuard(env,conv,'No quiero recibir publicidad')).toContain('no recibir promociones');
    expect(await repo.db.first('SELECT promotional_opt_in FROM communication_preferences WHERE conversation_id=?',[conv])).toMatchObject({promotional_opt_in:0});
  });
  it('supports authenticated editing and rejects cross-origin mutations',async()=>{
    const bad=await adminApp.request('/commercial/save',{method:'POST',headers:{...auth,Origin:'https://evil.test'},body:new URLSearchParams({name:'Cambio'})},env);expect(bad.status).toBe(403);
    const res=await adminApp.request('/commercial',{headers:auth},env);expect(res.status).toBe(200);expect(await res.text()).toContain('Servicios y tarifas');
  });
  it('imports documented offers without overwriting edits and preserves existing context',async()=>{
    const post=(path:string)=>adminApp.request(path,{method:'POST',headers:auth},env);
    expect((await post('/commercial/import-offers')).status).toBe(302);
    expect(await repo.list()).toHaveLength(32);
    const imported=(await repo.get('consulta-junior'))!;
    expect(imported.price_minor).toBe(8000);
    expect(economicBlockFor(imported)).toBe('advance_missing');
    await repo.save({...imported,description:'Texto editado por el negocio'});
    await post('/commercial/import-offers');
    expect((await repo.get('consulta-junior'))?.description).toBe('Texto editado por el negocio');
    expect((await repo.get('convenio-eval-master'))).toMatchObject({active:0,conflict:1,price_minor:null});
    await new SettingsRepo(repo.db).set('business_context','Contexto existente');
    await post('/commercial/import-context');
    await post('/commercial/import-context');
    const settings=await new SettingsRepo(repo.db).all();
    expect(settings.business_context).toBe('Contexto existente');
    expect(settings.custom_instructions.match(/Eres el asistente virtual comercial de SENSES/g)).toHaveLength(1);
    const cfg=await resolveAgentConfig(env,['catalogQuery','scheduleAppointment']);
    expect(cfg.sensesCommercial).toBe(true);
    expect(cfg.enabledToolNames).toEqual(['catalogQuery']);
  });
});
