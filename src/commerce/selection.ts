import { CommerceRepo } from './repo';
import { loadCatalogContext } from './catalog-context';
/** Resolve only an explicit choice against the last actual catalog listing. */
export async function selectedOffer(repo:CommerceRepo,conversationId:string,text:string):Promise<string|null>{
 const ids=(await loadCatalogContext(repo,conversationId))?.offerIds;
 if(!ids?.length)return null;
 const ordinals:Record<string,string>={primera:'1',primero:'1',segunda:'2',segundo:'2',tercera:'3',tercero:'3'};
 const normalized=text.trim().toLowerCase().replace(/[.!]$/,'').replace(/\b(primera|primero|segunda|segundo|tercera|tercero)\b/g,word=>ordinals[word]);
 const choice=normalized.match(/^(?:(?:quiero|elijo|prefiero)\s+)?(?:la\s+)?(?:opcion\s+)?(\d{1,2})$/);
 if(choice)return ids[Number(choice[1])-1]??null;
 const category=normalized.replace(/^(quiero|elijo|prefiero)\s+(?:la\s+)?/,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const offers=await Promise.all(ids.map(id=>repo.get(id)));
 const matches=offers.filter(o=>o?.category&&o.category.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()===category);
 return matches.length===1?matches[0]!.id:null;
}
