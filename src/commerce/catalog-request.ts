/** Explicit service/price requests take the read-only path, not the quote path. */
export function specificCatalogRequest(text:string, externalCare=false):string|undefined {
  const s=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(/\b(?:no quiero|no busco|no conozco|no se que|no tengo claro que)\b/.test(s))return;
  const packages=/\bpaquetes?\b/.test(s);
  const resume=externalCare&&/\b(?:seguir|retomar|continuar)\b/.test(s);
  if(!resume&&!/\b(?:precios?|costos?|tarifas?|cuanto cuesta|informacion|opciones|ofrecen|tienen|quiero conocer|quiero ver|busco|que paquetes)\b/.test(s))return;
  const remote=/\bvirtual(?:es)?\b/.test(s);
  const onsite=/\bpresencial(?:es)?\b/.test(s);
  const modality=remote===onsite?'':remote?' virtual':' presencial';
  const service=s.match(/\b(?:terapia (?:individual|de pareja|familiar|de lenguaje|de aprendizaje)|evaluacion psicologica|psicopedagogica)\b/)?.[0];
  if(service)return (packages||resume?'paquete '+service:service)+modality;
  if(packages&&!resume)return 'paquete'+modality;
}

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
