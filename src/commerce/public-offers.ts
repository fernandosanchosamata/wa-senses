/** Customer vocabulary only. Internal offer IDs/categories remain in D1 and diagnostics. */
export function publicCommercialText(text:string):string {
  return text
    .replace(/\b(?:categor[ií]a|nivel)\s+(?:junior|s[eé]nior|m[aá]ster)\b/gi,'')
    .replace(/\bjunior\b/gi,'de menor precio')
    .replace(/\bs[eé]nior\b/gi,'')
    .replace(/\bm[aá]ster\b/gi,'de mayor especialización')
    .replace(/\s*(?:de|con una?)?\s*especializaci[oó]n\s+(?:media|intermedia)\b/gi,'')
    .replace(/\b(?:nivel|grado)\s+(?:medio|intermedio)\b/gi,'')
    .replace(/[ \t]+([.,:;])/g,'$1').replace(/[ \t]{2,}/g,' ').trim();
}

export function publicDescription(description:string,category:string):string {
  const normalized=category.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  // Old descriptions discuss staff ages and internal levels. They are not inclusions.
  const cleaned=description.split(/(?<=[.!?])\s+|\n/).filter(sentence=>
    !/\b(categor[ií]a|profesionales?\s+(?:m[aá]s\s+j[oó]venes|de\s+mayor\s+edad))\b/i.test(sentence)).join(' ').trim();
  const label=normalized==='master'?'Atención con un profesional de mayor especialización.':normalized==='junior'?'Opción de consulta de menor precio.':'';
  return publicCommercialText([cleaned,label].filter(Boolean).join(' '));
}
