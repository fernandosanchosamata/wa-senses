/** Only explicit requests to list services; ordinary chat still goes to the model. */
export function catalogRequest(text:string):string|null {
  const normalized=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (/\b(no|nunca)\s+(?:me\s+)?(?:muestres|quiero|necesito|consultes)\b/.test(normalized)) return null;
  const request=/\b(muestrame|muestra|mostrar|ver|lista|listar|dime|ofrecen|ofrece|tienen|hay|opciones)\b/.test(normalized);
  const service=/\b(servicios?|catalogo|evaluacion|terapia|consulta|orientacion|lenguaje|psicopedagogica)\b/.test(normalized);
  if(!request||!service)return null;
  const query=normalized.replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(word=>word&&!new Set(['muestrame','muestra','mostrar','ver','lista','listar','dime','ofrecen','ofrece','tienen','hay','opciones','servicio','servicios','catalogo','quiero','quisiera','puedes','por','favor','para','una','un','de','del','la','las','los','el','que','cuales','me','sus','tus']).has(word)).join(' ');
  return query || '*';
}
