import { normalize } from './advice';

export interface CareContext {
  contact?: string;
  topic?: 'school'|'anger';
}

/** Short-lived wording hints only. Never use profile names or save a clinical inference. */
export function careContext(history:readonly {id:string;role:string;content:string}[], changedAt?:string):CareContext {
  const start=changedAt?history.findIndex(m=>m.id===changedAt):0;
  if(start<0)return {};
  const context:CareContext={};
  for(const row of history.slice(start)){
    if(row.role!=='user')continue;
    const text=row.content.trim();
    const s=normalize(text);
    const declared=text.match(/^(?:me llamo|mi nombre es)\s+([\p{L}'-]{2,30})(?=\s|[,.!]|$)/iu)
      ??text.match(/^([\p{L}'-]{2,30}),\s*(?:consulta por|mi (?:hijo|hija)\b)/iu);
    if(declared&&!/^(hola|buenas|gracias|si|no|quiero|consulta|disculpa|ayuda)$/.test(normalize(declared[1])))
      context.contact=declared[1][0].toUpperCase()+declared[1].slice(1);
    if(/\bmi hij[oa]\b/.test(s)&&/\b(?:colegio|escuela)\b/.test(s)&&/\b(?:problemas|dificultades|ayudar\w*)\b/.test(s))context.topic='school';
    if(/\b(?:consulta (?:por|de|sobre)|ayuda (?:con|para)|busco) (?:el )?(?:control|manejo) de (?:la )?ira\b/.test(s))context.topic='anger';
  }
  return context;
}

export function careQuestion(question:string, reason:string, context:CareContext, subject?:string){
  const address=context.contact?', '+context.contact:'';
  if(reason==='visit_missing'&&context.topic==='school'&&(subject==='hijo'||subject==='hija'))
    return `Entiendo tu preocupación${address} 💙. Podemos orientarte para acompañar a tu ${subject} con lo que está pasando en el colegio. ${question}`;
  if(reason==='recipient_missing'&&context.topic==='anger')
    return `Gracias por escribirnos${address} 💙. Podemos orientarte sobre el manejo de la ira. ${question}`;
  if(reason==='recipient_missing'&&context.contact)return `Gracias por escribirnos${address}. ${question}`;
  return question;
}
