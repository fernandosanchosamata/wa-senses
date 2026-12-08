import { describe,it,expect,beforeAll,afterAll,beforeEach,vi } from 'vitest';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { CommerceRepo,type Offer } from '../../src/commerce/repo';
import { SettingsRepo } from '../../src/db/settings';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import { sensesGuard } from '../../src/commerce/guard';
import { adminApp } from '../../src/admin/routes';
import type { Env } from '../../src/env';
import { resolveAgentConfig } from '../../src/settings-loader';
import { saveReceipt,type Receipt } from '../../src/commerce/receipts';
import { buildTools } from '../../src/tools';
import { commercialToolReply } from '../../src/commerce/replies';
import { catalogReply } from '../../src/commerce/replies';
import { catalogRequest } from '../../src/commerce/catalog-request';
import { selectedOffer } from '../../src/commerce/selection';
import { saveAdvice } from '../../src/commerce/advice';

let mf:Awaited<ReturnType<typeof createTestMiniflare>>,env:Env,repo:CommerceRepo,conv:string;
// The SENSES primary offer is internal category Senior; customers only see
// "Consulta o sesión regular". The fixture must reflect that, otherwise every
// quote hits the first-consultation policy instead of the behaviour under test.
const offer:Omit<Offer,'updated_at'>={id:'test',name:'Consulta o sesión regular',category:'Senior',description:'Consulta individual',modality:'Presencial',sessions:1,includes_report:0,price_minor:8000,advance_minor:2000,terms:'La fecha se confirma por coordinación humana.',source:'Test',active:1,conflict:0,valid_until:null,audiences:'children,adolescents,adults'};
const auth={Authorization:'Basic '+Buffer.from('admin:secret123').toString('base64')};
beforeAll(async()=>{mf=await createTestMiniflare();env={DB:await mf.getD1Database('DB'),BOT_NAME:'Asistente',BUSINESS_NAME:'Senses',BOT_TIER:'pro',BOT_LANGUAGE:'es',BUFFER_SECONDS:'8',DASHBOARD_PASSWORD:'secret123',KB:{deleteByIds:vi.fn(),upsert:vi.fn()},AI:{run:vi.fn(async()=>({data:[[0.1]]}))}} as unknown as Env;repo=new CommerceRepo(env);});
afterAll(async()=>{await mf.dispose();});
beforeEach(async()=>{
  for(const table of ['payment_receipt_images','payment_receipts','commercial_coordination','commercial_payments','commercial_quotes','commercial_offers','communication_preferences','notification_jobs','notification_events','tickets','leads','messages','settings'])await repo.db.run(`DELETE FROM ${table}`);
  conv=(await new ConversationsRepo(repo.db).getOrCreate('zernio','51900000000','Test')).id;
  await repo.save(offer);
});
// The commercial lifecycle tests start after the deterministic first-attention
// sequence already recorded that this is a new patient. Quoting without that
// state is a policy block (`visit_required`), not the branch these tests check.
async function seedAdvice(state:Record<string,unknown>={}){
  await saveAdvice(repo.db,conv,{visit:'new',patientSubject:'self',...state});
}
// Verification is a human step: Caja must have a captured receipt and have
// started its review in the pipeline before confirming the payment.
async function attachReview(paymentId:string,actor='Caja Test'){
  const receiptId=crypto.randomUUID();
  await repo.db.run(
    "INSERT INTO payment_receipts(id,conversation_id,message_id,image_index,payment_id,media_type,byte_size,issues,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    [receiptId,conv,`receipt-${receiptId}`,0,paymentId,'image/png',8,'[]','pending_review',Date.now()],
  );
  await repo.db.run('INSERT INTO commercial_receipt_reviews(receipt_id,actor,started_at) VALUES(?,?,?)',[receiptId,actor,Date.now()]);
}
async function acceptedRequest(){
  await seedAdvice();
  const q=await repo.quote(conv,'test');expect(q).toHaveProperty('quoteId');
  const row=(await repo.db.first<{created_at:number}>('SELECT created_at FROM commercial_quotes WHERE id=?',[(q as any).quoteId]))!;
  const messages=new MessagesRepo(repo.db);
  // The presentation must carry the structured quoteService evidence and the
  // exact amounts; a free-text offer is not enough to accept.
  await messages.append(conv,'assistant',`${offer.name} (presencial) cuesta S/ 80.00. Puedes dar un adelanto de S/ 20.00 y quedaría un saldo de S/ 60.00.`,{createdAt:row.created_at+100,toolCalls:[{toolName:'quoteService',quoteId:(q as any).quoteId,status:'presented'}]});
  await messages.append(conv,'user','Sí',{createdAt:row.created_at+200});
  await new SettingsRepo(repo.db).set('commercial_payment_instructions','Transferencia a destinatario verificado de prueba');
  return {q,p:await repo.accept(conv,(q as any).quoteId)};
}
describe('Senses commercial lifecycle',()=>{
  it('preserves audience data, rejects invalid ages, and blocks unknown eligibility',async()=>{
    await seedAdvice();
    await repo.save({...offer,audiences:'children',age_min:6,age_max:12,category_description:'Descripción aprobada'});
    expect(await repo.get('test')).toMatchObject({audiences:'children',age_min:6,age_max:12});
    await expect(repo.save({...offer,age_min:10,age_max:5})).rejects.toThrow('Edad');
    expect(await repo.search('consulta adultos')).toEqual([]);
    await new MessagesRepo(repo.db).append(conv,'user','Para un niño de 13 años');
    expect(await repo.quote(conv,'test')).toMatchObject({error:'audience_excluded'});
    await repo.save({...offer,audiences:'',age_min:null,age_max:null});
    expect(await repo.quote(conv,'test')).toMatchObject({error:'audience_pending'});
  });
  it('resolves a category or number against the last actual listing only',async()=>{
    await seedAdvice();
    await new MessagesRepo(repo.db).append(conv,'assistant','1. Consulta regular',{toolCalls:[{toolName:'catalogQuery',input:{query:'consulta'},offerIds:['test']}]});
    expect(await selectedOffer(repo,conv,'1')).toBe('test');
    expect(await selectedOffer(repo,conv,'Senior')).toBe('test');
    expect(await selectedOffer(repo,conv,'Sí')).toBeNull();
    expect(await selectedOffer(repo,conv,'2')).toBeNull();
    const q=await repo.quote(conv,(await selectedOffer(repo,conv,'1'))!);
    expect(q).toHaveProperty('quoteId');
  });
  it('ranks the requested service above unrelated partial matches and retains categories',async()=>{
    await repo.save({...offer,id:'evaluation-junior',name:'Paquete de evaluación psicológica'});
    await repo.save({...offer,id:'evaluation-master',name:'Paquete de evaluación psicológica',category:'Máster'});
    await repo.save({...offer,id:'certificate',name:'Evaluación para certificado'});
    await repo.save({...offer,id:'report',name:'Informe psicológico'});
    const matches=await repo.search('evaluacion psicologica niño');
    expect(matches.map(o=>o.id).sort()).toEqual(['evaluation-junior','evaluation-master']);
    const query=catalogRequest('muéstrame opciones de servicios para una evaluación psicológica infantil');
    const tools=buildTools({env,getConversationId:()=>conv});
    const result=await tools.catalogQuery.execute({query});
    const reply=catalogReply(result);
    // Junior/Senior/Máster are internal categories: the customer-facing reply
    // must use plain vocabulary and never expose the internal tier.
    expect(reply).toContain('Paquete de evaluación psicológica');
    expect(reply).not.toMatch(/\b(?:Junior|Senior|Máster)\b/);
    expect(reply).not.toContain('certificado');
    expect(await repo.db.all('SELECT * FROM commercial_quotes')).toHaveLength(0);
    expect(await repo.search('*')).toHaveLength(5);
    expect(await repo.search('servicioinexistente')).toEqual([]);
  });
  it('delivers payment instructions saved in the admin panel through the registered tool',async()=>{
    const {q}=await acceptedRequest();
    const instructions='Yape: 900000000\nTitular: Destinatario de prueba';
    const response=await adminApp.request('/commercial/settings',{method:'POST',headers:auth,body:new URLSearchParams({commercial_payment_instructions:instructions,senses_commercial_enabled:'on'})},env);
    expect(response.status).toBe(302);
    const tools=buildTools({env,getConversationId:()=>conv});
    const config=await resolveAgentConfig(env,Object.keys(tools));
    expect(config.enabledToolNames).toContain('acceptQuote');
    expect(config.systemPrompt).toContain('SÍ están configuradas');
    expect(config.systemPrompt).not.toContain(instructions);
    const result=await tools.acceptQuote.execute({quoteId:(q as any).quoteId});
    expect(result).toMatchObject({instructions,status:'pending'});
    expect(commercialToolReply('acceptQuote',result)).toContain(instructions);
  });
  it('refreshes payment availability each turn without disclosing details or bypassing acceptance',async()=>{
    const settings=new SettingsRepo(repo.db);
    await settings.set('senses_commercial_enabled','1');
    const tools=Object.keys(buildTools({env,getConversationId:()=>conv}));
    expect((await resolveAgentConfig(env,tools)).systemPrompt).toContain('NO están configuradas');
    await settings.set('commercial_payment_instructions','Yape: 900000000');
    const cfg=await resolveAgentConfig(env,tools);
    expect(cfg.systemPrompt).toContain('SÍ están configuradas');
    expect(cfg.systemPrompt).toContain('Una pregunta sobre disponibilidad de datos no es aceptación');
    expect(cfg.systemPrompt).not.toContain('900000000');
    await settings.set('disabled_tools','acceptQuote');
    expect((await resolveAgentConfig(env,tools)).systemPrompt).not.toContain('<estado_actual_de_pago>');
  });
  it('archives the screenshot atomically, preserves visible fields and never verifies payment',async()=>{
    const {p}=await acceptedRequest();
    await new SettingsRepo(repo.db).set('commercial_payment_recipient','Senses Psicologos');
    const messageId=await new MessagesRepo(repo.db).append(conv,'user','Captura de Yape');
    const bytes=new Uint8Array(270000);bytes.set([137,80,78,71,13,10,26,10]);
    const context={messageId,images:[{image:bytes,mediaType:'image/png'}]};
    const fields={imageIndex:0,amount:20,currency:'PEN' as const,recipient:'Senses',date:'2026-11-25',time:'10:30',operation:'YAPE1234',method:'Yape'};
    const result=await saveReceipt(env,conv,context,fields);
    expect(result).toMatchObject({status:'pending_review',issues:[]});
    const receipt=(await repo.db.first<Receipt>('SELECT * FROM payment_receipts WHERE id=?',[(result as any).receiptId]))!;
    expect(receipt).toMatchObject({amount_minor:2000,recipient:'Senses',operation:'YAPE1234',method:'Yape',payment_id:(p as any).paymentId});
    expect(await repo.paymentStatus(conv,(p as any).paymentId)).toMatchObject({status:'pending'});
    expect(await repo.db.all('SELECT * FROM commercial_coordination')).toHaveLength(0);
    expect(await saveReceipt(env,conv,context,{...fields,amount:999})).toMatchObject({receiptId:receipt.id});
    expect(await repo.db.all('SELECT * FROM payment_receipts')).toHaveLength(1);
    const image=await adminApp.request(`/commercial/receipt/${receipt.id}/image`,{headers:auth},env);
    expect(image.headers.get('cache-control')).toContain('no-store');
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(bytes);
    expect((await adminApp.request(`/commercial/receipt/${receipt.id}/image`,{},env)).status).toBe(401);
    // The review queue moved to the pipeline; it links the archived image and
    // keeps the payment as received-but-unverified.
    const html=await (await adminApp.request('/pipeline',{headers:auth},env)).text();
    expect(html).toContain('Abrir comprobante');
    expect(html).toContain('Comprobante recibido; pago sin verificar');
  });
  it('keeps incomplete screenshots for human review without interpreting them financially',async()=>{
    const messageId=await new MessagesRepo(repo.db).append(conv,'user','Comprobante incompleto');
    const image=new Uint8Array([137,80,78,71,13,10,26,10]);
    const result=await saveReceipt(env,conv,{messageId,images:[{image}]},{imageIndex:0,amount:1,currency:null,recipient:null,date:null,time:null,operation:null,method:null});
    // Financial interpretation belongs to the human team: the bot stores the
    // capture and its visible fields, without deciding whether it is valid.
    expect(result).toMatchObject({status:'pending_review',issues:[]});
    const receipt=await repo.db.first<Receipt>('SELECT * FROM payment_receipts WHERE id=?',[(result as any).receiptId]);
    expect(receipt).toMatchObject({amount_minor:100,paid_date:null,status:'pending_review'});
    expect(await repo.db.all('SELECT * FROM commercial_coordination')).toHaveLength(0);
  });
  it('cannot register a screenshot from text alone or another conversation',async()=>{
    const fields={imageIndex:0,amount:20,currency:'PEN' as const,recipient:null,date:null,time:null,operation:null,method:null};
    expect(await saveReceipt(env,conv,undefined,fields)).toMatchObject({error:'current_image_required'});
    const messageId=await new MessagesRepo(repo.db).append(conv,'user','Comprobante');
    expect(await saveReceipt(env,'another',{messageId,images:[{image:new Uint8Array([137,80,78,71])}]},fields)).toMatchObject({error:'message_not_available'});
    expect(await repo.db.all('SELECT * FROM payment_receipts')).toHaveLength(0);
  });
  it('does not quote missing advances or conflicting/expired tariffs',async()=>{
    await seedAdvice();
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
    await seedAdvice();
    const q=await repo.quote(conv,'test');expect(await repo.accept(conv,(q as any).quoteId)).toMatchObject({error:'explicit_acceptance_required'});
    expect(await repo.db.all('SELECT * FROM commercial_payments')).toHaveLength(0);
  });
  it('creates one pending payment, isolates it, and coordinates only after verification',async()=>{
    const {q,p}=await acceptedRequest();expect(p).toMatchObject({status:'pending',amountMinor:2000});
    expect(await repo.db.first('SELECT status FROM leads WHERE id=?',[`quote:${(q as any).quoteId}`])).toMatchObject({status:'new'});
    expect(await repo.paymentStatus('other',(p as any).paymentId)).toBeNull();
    expect(await repo.db.all('SELECT * FROM commercial_coordination')).toHaveLength(0);
    expect(await repo.accept(conv,(q as any).quoteId)).toMatchObject({paymentId:(p as any).paymentId,instructions:'Transferencia a destinatario verificado de prueba'});
    await attachReview((p as any).paymentId,'Caja Test');
    await repo.verify((p as any).paymentId,'REF-1','Caja Test');
    await repo.verify((p as any).paymentId,'REF-1','Caja Test');
    expect(await repo.paymentStatus(conv,(p as any).paymentId)).toMatchObject({status:'verified'});
    expect(await repo.db.all('SELECT * FROM commercial_coordination')).toHaveLength(1);
    // Verification creates the coordination task; a commercial support ticket
    // is only opened when a human handoff is actually requested.
    expect(await repo.db.all("SELECT * FROM tickets WHERE category='commercial'")).toHaveLength(0);
    expect(await repo.db.first('SELECT status FROM leads WHERE id=?',[`quote:${(q as any).quoteId}`])).toMatchObject({status:'sold'});
  });
  it('rejects a changed offer before acceptance',async()=>{
    await seedAdvice();
    const q=await repo.quote(conv,'test');await repo.save({...offer,price_minor:9000});
    expect(await repo.accept(conv,(q as any).quoteId)).toMatchObject({error:'quote_changed'});
  });
  it('does not let one transaction confirm two orders and rolls back task creation',async()=>{
    const {p}=await acceptedRequest();await attachReview((p as any).paymentId,'Caja');await repo.verify((p as any).paymentId,'UNIQUE-REF','Caja');
    await repo.db.run("INSERT INTO commercial_payments(id,quote_id,conversation_id,amount_minor,created_at) VALUES('p2','q2',?,2000,?)",[conv,Date.now()]);
    await attachReview('p2','Caja');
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
  it('supports manual offer entry and independent flow settings without fixed PDF imports',async()=>{
    const post=(path:string,data:Record<string,string>={})=>adminApp.request(path,{method:'POST',headers:auth,body:new URLSearchParams(data)},env);
    expect((await post('/commercial/save',{id:'manual',name:'Servicio nuevo',category:'Personalizada',sessions:'3',price:'125.90',advance:'25.90',terms:'Condiciones escritas desde el panel',active:'on'})).status).toBe(302);
    expect(await repo.get('manual')).toMatchObject({name:'Servicio nuevo',category:'Personalizada',sessions:3,price_minor:12590,advance_minor:2590});
    await new SettingsRepo(repo.db).setMany({business_context:'Contexto existente',custom_instructions:'Instrucciones existentes'});
    expect((await post('/commercial/settings',{commercial_terms:'Condiciones generales editadas',commercial_payment_instructions:'Medio oficial confirmado',senses_safety_message:'Mensaje revisado',senses_commercial_enabled:'on'})).status).toBe(302);
    const settings=await new SettingsRepo(repo.db).all();
    expect(settings.business_context).toBe('Contexto existente');
    expect(settings.custom_instructions).toBe('Instrucciones existentes');
    expect(settings.commercial_terms).toBeUndefined();
    const cfg=await resolveAgentConfig(env,['catalogQuery','scheduleAppointment']);
    expect(cfg.sensesCommercial).toBe(true);
    expect(cfg.enabledToolNames).toEqual(['catalogQuery']);
    for(const path of ['import-offers','import-context','import-knowledge'])expect((await post('/commercial/'+path)).status).toBe(404);
    const html=await (await adminApp.request('/commercial',{headers:auth},env)).text();
    expect(html).not.toContain('desde los PDF');
    expect(html).toContain('Nuevo servicio / tarifa');
    // SENSES keeps the commercial workflow always on; saving empty settings
    // must not silently disable price/acceptance controls.
    await post('/commercial/settings',{});
    expect((await resolveAgentConfig(env,['scheduleAppointment'])).sensesCommercial).toBe(true);
  });
  it('opens a modal and saves offers and settings as fragments without redirects',async()=>{
    const headers={...auth,'HX-Request':'true'};
    const modal=await (await adminApp.request('/commercial/offer/new',{headers},env)).text();
    expect(modal).toContain('role="dialog"');
    expect(modal).toContain('hx-post="/admin/commercial/save"');
    expect(modal).not.toContain('<!DOCTYPE');
    const save=await adminApp.request('/commercial/save',{method:'POST',headers,body:new URLSearchParams({id:'modal-test',name:'Consulta <especial>',price:'90.50',sessions:'2',active:'on'})},env);
    expect(save.status).toBe(200);
    expect(save.headers.get('Location')).toBeNull();
    const html=await save.text();
    expect(html).toContain('Consulta &lt;especial&gt;');
    expect(html).toContain('id="commercial-catalog"');
    expect(html).toContain('id="modal-root" hx-swap-oob="innerHTML"');
    expect(await repo.get('modal-test')).toMatchObject({price_minor:9050,sessions:2});
    const settings=await adminApp.request('/commercial/settings',{method:'POST',headers,body:new URLSearchParams({commercial_terms:'Condiciones desde modal'})},env);
    expect(settings.status).toBe(200);
    expect(settings.headers.get('Location')).toBeNull();
    expect(await settings.text()).toContain('guardadas');
    const invalid=await adminApp.request('/commercial/save',{method:'POST',headers,body:new URLSearchParams({id:'modal-test',name:'No guardar',price:'incorrecto'})},env);
    expect(invalid.status).toBe(400);
    expect(await repo.get('modal-test')).toMatchObject({name:'Consulta <especial>',price_minor:9050});
  });
  it('limits modality choices and preserves existing custom text until explicitly changed',async()=>{
    const headers={...auth,'HX-Request':'true'};
    const post=(data:Record<string,string>)=>adminApp.request('/commercial/save',{method:'POST',headers,body:new URLSearchParams(data)},env);
    const html=await (await adminApp.request('/commercial/offer/test',{headers},env)).text();
    expect(html).toContain('<select name="modality"');
    expect(html).toContain('value="Presencial" selected');
    expect(html).not.toContain('Modalidad y sede');
    expect((await post({id:'test',name:offer.name,modality:'Ambas'})).status).toBe(200);
    expect(await repo.get('test')).toMatchObject({modality:'Ambas'});
    expect((await post({id:'test',name:offer.name,modality:'Domicilio inventado'})).status).toBe(400);
    await repo.save({...offer,modality:'Pendiente de confirmar'});
    const legacy=await (await adminApp.request('/commercial/offer/test',{headers},env)).text();
    expect(legacy).toContain('Valor anterior: Pendiente de confirmar');
    expect((await post({id:'test',name:offer.name,modality:'Pendiente de confirmar'})).status).toBe(200);
    expect((await post({id:'new-modality',name:'Nuevo',modality:'Pendiente de confirmar'})).status).toBe(400);
  });
});
