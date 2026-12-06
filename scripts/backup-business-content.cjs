// Read-only production export. Never exports credentials or writes to D1/Vectorize.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const destination = path.join(root, 'docs/conocimiento-senses/textos-para-panel');
const mapping = {
 '18045154-ffd9-4db2-9844-5db9646114e7':'evaluacion',
 'a5d5ff65-b992-491c-9f8f-954bc1f05186':'informes-certificados',
 'b6c5a650-865e-418c-a697-d18ef8cdd3a4':'intervencion',
 '246ca730-3103-4c32-b2a7-2ee7a9792fd6':'lenguaje',
 'c7706112-0875-487e-9229-28630f2ba87b':'menores',
 'c393eabb-8672-48d1-a6d6-180a005fc7c0':'modalidades',
 'dd4ffaa3-4a84-41b9-9cf1-9e0d575a77e1':'pareja-familia',
 '1f823d2d-c7b7-40b5-9c3b-7421a45b97bf':'primera-consulta',
 '05847879-d75d-463a-b823-e6320dc58fdc':'psicopedagogia',
 'c84c4f57-58a2-4750-8d57-39bea9bff275':'reservas',
 'cfd02638-fede-48f1-a14b-55c274484ad3':'vocacional',
 'b2cbe690-d196-478b-9605-7fae5c5d6f25':'atencion-humana',
 'ca12a8db-ce14-4313-a835-c551248e86ed':'profesionales',
};
// Exact allowlist: never select all settings, since legacy credentials may exist.
const keys=['business_context','custom_instructions','system_prompt_override',
 'commercial_payment_instructions','commercial_payment_recipient','senses_safety_message',
 'bot_name','business_name','business_timezone','tone','escalation_keywords',
 'disabled_tools','learned_lessons','buffer_seconds','max_chunks','inter_chunk_delay_ms',
 'temperature','bot_paused','autonomy_level'];
function query(sql){
 const output=execFileSync(process.execPath,[path.join(root,'node_modules/wrangler/bin/wrangler.js'),
  'd1','execute','senses_bot_db','--remote','--json','--command',sql],{cwd:root,encoding:'utf8',maxBuffer:8000000});
 const result=JSON.parse(output);
 if(result.some(item=>item.success!==true))throw new Error('No se pudo leer la fuente de respaldo.');
 return result[0].results;
}
const documents=query('SELECT id,title,content,updated_at FROM kb_docs ORDER BY title');
const settingsRows=query(`SELECT key,value,updated_at FROM settings WHERE key IN (${keys.map(key=>`'${key}'`).join(',')}) ORDER BY key`);
const settings=Object.fromEntries(settingsRows.map(row=>[row.key,row.value]));
fs.mkdirSync(path.join(destination,'conocimiento'),{recursive:true});
const manifest={exportedAt:new Date().toISOString(),source:'senses_bot_db (produccion)',documents:[],settings:settingsRows.map(({key,updated_at,value})=>({key,updated_at,sha256:crypto.createHash('sha256').update(value).digest('hex')})),manualPromptConfigured:!!settings.system_prompt_override?.trim()};
for(const doc of documents){
 const slug=mapping[doc.id]??`documento-${doc.id.replace(/[^a-zA-Z0-9-]/g,'')}`;
 const file=`conocimiento/${slug}.txt`;
 fs.writeFileSync(path.join(destination,file),doc.content,'utf8');
 // Keep the existing source copies coherent; no additional source claims added.
 const rag=path.join(root,'docs/conocimiento-senses/rag',slug+'.md');
 if(fs.existsSync(rag))fs.writeFileSync(rag,doc.content,'utf8');
 manifest.documents.push({id:doc.id,title:doc.title,file,updated_at:doc.updated_at,sha256:crypto.createHash('sha256').update(doc.content).digest('hex')});
}
const textFiles={
 'business_context':'contexto-esencial.txt',
 'custom_instructions':'instrucciones-del-agente.txt',
 'commercial_payment_instructions':'instrucciones-oficiales-pago.txt',
 'commercial_payment_recipient':'destinatario-esperado.txt',
 'senses_safety_message':'mensaje-seguridad.txt',
};
for(const [key,file] of Object.entries(textFiles))fs.writeFileSync(path.join(destination,file),settings[key]??'','utf8');
fs.writeFileSync(path.join(destination,'configuracion-asistente.txt'),JSON.stringify(settings,null,2)+'\n','utf8');
fs.writeFileSync(path.join(destination,'estado-prompt.txt'),settings.system_prompt_override?.trim()
 ?'Existe un prompt manual. Su contenido se conserva en configuracion-asistente.txt, clave system_prompt_override.\n'
 :'No hay prompt manual activo. El prompt se construye con el codigo, la configuracion y los datos vigentes. Conservar este respaldo junto con la version correspondiente del proyecto.\n','utf8');
fs.writeFileSync(path.join(destination,'respaldo-manifiesto.json'),JSON.stringify(manifest,null,2)+'\n','utf8');
// Verify every exported byte against the production content read above.
for(const item of manifest.documents){
 const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(destination,item.file))).digest('hex');
 if(hash!==item.sha256)throw new Error('Respaldo no coincide: '+item.file);
}
for(const [key,file] of Object.entries(textFiles))if(fs.readFileSync(path.join(destination,file),'utf8')!==(settings[key]??''))throw new Error('Respaldo no coincide: '+file);
console.log(JSON.stringify({documentsBackedUp:documents.length,settingsBackedUp:settingsRows.length,manualPromptConfigured:manifest.manualPromptConfigured,verified:true}));
