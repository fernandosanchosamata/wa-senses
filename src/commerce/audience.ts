export interface AudienceFields { audiences?:string; age_min?:number|null; age_max?:number|null; category_description?:string }
export interface AudienceRequest { audience?:string; age?:number }
export function audienceRequest(text:string):AudienceRequest {
 const s=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const match=s.match(/\b(\d{1,3})\s*anos\b/);
 return {audience:/\binfantil|\bninos?\b|\bninas?\b/.test(s)?'children':/\badolescent/.test(s)?'adolescents':/\badult/.test(s)?'adults':undefined,age:match?Number(match[1]):undefined};
}
export function audienceStatus(offer:AudienceFields,request:AudienceRequest):'confirmed'|'pending'|'excluded' {
 const groups=(offer.audiences??'').split(',').filter(Boolean);
 if(request.audience&&groups.length&&!groups.includes(request.audience))return 'excluded';
 if(request.age!==undefined&&((offer.age_min!=null&&request.age<offer.age_min)||(offer.age_max!=null&&request.age>offer.age_max)))return 'excluded';
 if(!groups.length||(request.age!==undefined&&(offer.age_min==null||offer.age_max==null)))return 'pending';
 return 'confirmed';
}
