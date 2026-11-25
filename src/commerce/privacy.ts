/** Only nonclinical administrative preferences belong in persistent memory. */
export function administrativeMemoryFact(fact:string):boolean {
  if(/diagn[oó]st|ansiedad|depresi[oó]n|suicid|autolesi[oó]n|violencia|abuso|trastorno|tratamiento|terapia|contrase[nñ]a|tarjeta/i.test(fact))return false;
  return /^Se llama [\p{L} .'-]{2,80}[.]?$/u.test(fact) || /^Prefiere (?:modalidad (?:presencial|virtual|online)|horario (?:de )?(?:mañana|tarde|noche)|contacto por (?:WhatsApp|correo|teléfono))[.]?$/iu.test(fact);
}
