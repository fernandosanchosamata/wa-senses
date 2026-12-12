import type { CommerceRepo } from './repo';
import { catalogRequest } from './catalog-request';
import { readConversationState } from './conversation-state';
import { publicDescription } from './public-offers';

export interface CatalogContext { query:string; offerIds:string[]; awaitingAge?:boolean }

/** Refresh known service facts for explanatory turns, including after catalog context expires.
 * Names must match stored tool-derived advice exactly; never resolve IDs from model prose.
 * Prices and payment instructions still require the commercial tools.
 */
export async function currentCatalogFacts(repo:CommerceRepo,context:CatalogContext|null,consultedService?:string){
 const known=(consultedService??'').split('; ').map(value=>{
  const split=value.lastIndexOf(' - ');
  return split<0?{name:value,category:''}:{name:value.slice(0,split),category:value.slice(split+3)};
 }).filter(value=>value.name);
 if(!context?.offerIds.length&&!known.length)return [];
 const now=Date.now();
 return (await repo.list()).filter(offer=>
  context?.offerIds.length?context.offerIds.includes(offer.id):known.some(item=>item.name===offer.name&&item.category===offer.category)
 ).map(offer=>({id:offer.id,name:offer.name,
  description:publicDescription(offer.description,offer.category),modality:offer.modality||null,
  sessions:offer.sessions,includesReport:!!offer.includes_report,
  active:!!offer.active,conflict:!!offer.conflict,expired:offer.valid_until!==null&&offer.valid_until<=now,
 }));
}
const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const cancelsCatalog=(text:string)=>/\b(olvida(?:lo)?|cambiemos de tema|ya no quiero|cancelar|cancela)\b/.test(normalize(text));

/** Reuse persisted catalog results, never infer IDs from model prose. */
export async function loadCatalogContext(repo:CommerceRepo,conversationId:string):Promise<CatalogContext|null>{
 const boundary=(await readConversationState(repo.db,conversationId))?.patientChangedMessageId;
 const switched=boundary?await repo.db.first<{created_at:number}>('SELECT created_at FROM messages WHERE conversation_id=? AND id=?',[conversationId,boundary]):null;
 if(boundary&&!switched)return null;
 const since=Math.max(Date.now()-24*60*60_000,switched?.created_at??0);
 const rows=await repo.db.all<{role:string;content:string;tool_calls:string|null}>(
  'SELECT role,content,tool_calls FROM messages WHERE conversation_id=? AND created_at>? ORDER BY created_at DESC,id DESC LIMIT 30',[conversationId,since]);
 for(const row of rows){
  if(row.role==='user'&&cancelsCatalog(row.content))return null;
  if(row.role!=='assistant'||!row.tool_calls)continue;
  try{
   const calls=JSON.parse(row.tool_calls) as Array<{toolName:string;input?:{query?:string};offerIds?:string[];status?:string;needsAge?:boolean}>;
   // A new search replaces earlier options, including a failed/empty search.
   const call=[...calls].reverse().find(c=>c.toolName==='catalogQuery');
   if(call){
    if(typeof call.input?.query!=='string')return null;
    return {query:call.input.query,offerIds:Array.isArray(call.offerIds)?call.offerIds.filter(id=>typeof id==='string'):[],awaitingAge:call.needsAge===true};
   }
   if(calls.some(c=>c.toolName==='acceptQuote'))return null;
  }catch{/* Ignore legacy malformed metadata. */}
 }
 return null;
}

export function contextualCatalogRequest(text:string,context:CatalogContext|null):{query?:string;clarification?:string}{
 const s=normalize(text).replace(/^[??]+/,'');
 if(cancelsCatalog(text)||/\bno\s+(?:me\s+)?(?:muestres|des|quiero)\b/.test(s))return {};
 if(context?.awaitingAge&&/^\d{1,3}[.!]?$/.test(s)){
  const age=parseInt(s,10);
  if(age>120)return {clarification:'Indícame la edad en años, por favor.'};
  return {query:`${context.query.replace(/\b\d{1,3}\s+anos\b/g,'').trim()} ${age} anos`};
 }
 const direct=catalogRequest(text);
 if(direct!==null)return {query:direct};
 // Only short continuations reuse the topic; unrelated questions stay with the model.
 const audienceQuestion=/^(?:cuales?\s+(?:son|sirven)|que\s+opciones\s+(?:son|hay))\s+para\s+(?:(?:un|una)\s+)?(?:ninos?|ninas?|adolescentes?|adultos?)[.!?]*$/.test(s);
 const continuation=audienceQuestion||/^(?:(?:dame|muestrame|quiero ver|ver|repite|repitelo|otra vez|nuevamente|de nuevo)\s*)?(?:(?:las?\s+)?(?:opciones|servicios)\s*)?(?:(?:para\s+)?(?:ninos?|ninas?|adolescentes?|adultos?|infantil|(?:tiene\s+)?\d{1,3}\s+anos)\s*)?(?:(?:otra vez|nuevamente|de nuevo|por favor)\s*)?[.!?]*$/.test(s);
 if(!continuation||!s||/^[.!?]+$/.test(s))return {};
 if(!context)return {clarification:'¿Qué servicio quieres consultar para mostrarte las opciones correspondientes?'};
 const audience=s.match(/\b(ninos?|ninas?|adolescentes?|adultos?|infantil)\b/)?.[0];
 const age=s.match(/\b(\d{1,3})\s+anos\b/)?.[0];
 let query=context.query;
 if(audience)query=query.replace(/\b(ninos?|ninas?|adolescentes?|adultos?|infantil)\b/g,'');
 if(age||audience)query=query.replace(/\b\d{1,3}\s+anos\b/g,'');
 query=[query,audience,age].filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
 return {query};
}
