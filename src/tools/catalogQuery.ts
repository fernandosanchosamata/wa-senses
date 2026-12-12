import { tool } from "ai";
import { z } from "zod";
import type { Env } from "../env";
import { CommerceRepo } from "../commerce/repo";
import { recommend,saveAdvice }  from '../commerce/advice';
import { audienceRequest } from '../commerce/audience';
import { publicDescription } from '../commerce/public-offers';
import { specificCatalogRequest } from '../commerce/catalog-request';

export function catalogQueryTool(env: Env, conversation?:()=>string|null) {
  return tool({
    description:
      "Consulta servicios activos y tarifas en el catálogo estructurado D1. Los precios nunca proceden de RAG. matches contiene solo opciones con público confirmado para la consulta; pendingCount cuenta opciones pendientes que no debes presentar como disponibles. Si needsAge es true, pide la edad para afinar la selección. Usa los IDs devueltos para cotizar. Un campo null o block requiere confirmación, no inventes su valor. Sin coincidencias no afirmes inexistencia: solicita aclaración o revisión humana.",
    inputSchema: z.object({
      query: z.string().min(1),
    }),
    execute: async ({ query }) => {
      try {
        const repo=new CommerceRepo(env),id=conversation?.();
        const policy=id?await recommend(repo,id,query):null;
        if(policy?.message)return {status:'guidance',source:'catalog',matches:[],message:policy.message};
        const effective=policy?[policy.query.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(junior|senior|master)\b/gi,''),({children:'infantil',adolescents:'adolescentes',adults:'adultos'} as Record<string,string>)[policy.state.audience??''],policy.state.age!==undefined?policy.state.age+' anos':undefined].filter(Boolean).join(' '):query;
        const latest=id?await repo.db.first<{content:string}>("SELECT content FROM messages WHERE conversation_id=? AND role='user' ORDER BY created_at DESC,id DESC LIMIT 1",[id]):null;
        const specific=latest&&specificCatalogRequest(latest.content,policy?.state.externalCare)===query?query:undefined;
        const packages=/\bpaquetes?\b/i.test(query);
        const terms=specific?.split(' ').filter(word=>!['paquete','de'].includes(word))??[];
        const regularOnly=policy?.state.visit==='returning'&&query.trim().toLowerCase()==='consulta o sesion regular';
        let candidates=await repo.search(effective,(specific||packages||regularOnly)?{packages,terms,regularOnly}:undefined);
        if(policy){
          const groups=new Map<string,typeof candidates>();
          for(const offer of candidates){const group=groups.get(offer.name)??[];group.push(offer);groups.set(offer.name,group);}
          const categoryFor=(offer:(typeof candidates)[number])=>offer.category.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
          candidates=[...groups.values()].map(group=>
            group.find(o=>categoryFor(o)===policy.category)
            ??(!packages&&!regularOnly&&policy.category==='senior'?group.find(o=>!['junior','senior','master'].includes(categoryFor(o))):undefined)
            ??(!packages&&!regularOnly&&!specific&&policy.category==='senior'?group[0]:undefined)
          ).filter((offer):offer is (typeof candidates)[number]=>!!offer);
        }
        const requested=audienceRequest(effective);
        const pendingCount=candidates.filter(o=>o.audienceStatus==='pending').length;
        const matches=candidates.filter(o=>o.audienceStatus==='confirmed');
        if(policy&&id&&matches.length){policy.state.consultedService=[...new Set(matches.map(o=>o.name+' - '+o.category))].join('; ');await saveAdvice(repo.db,id,policy.state);}
        const needsAge=requested.age===undefined&&matches.some(o=>o.ageMin!==null||o.ageMax!==null);
        const humanPricing=false;
        const visible=matches.map(o=>({...o,description:publicDescription(o.description,o.category),category:'',categoryDescription:''}));
        return {status:candidates.length ? 'found' : 'not_found',source:'catalog',matches:visible,pendingCount,needsAge,requestedAudience:requested.audience};
      } catch {
        return {status:'error',source:'catalog',matches:[],message:'No se pudo consultar el catálogo. No cotices desde documentos o memoria; solicita revisión.'};
      }
    },
  });
}
