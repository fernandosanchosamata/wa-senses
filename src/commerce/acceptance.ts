/** Explicit consent only. Interest, conditional consent and objections do not qualify. */
export function isExplicitAcceptance(text:string):boolean {
  const s=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ').trim();
  return /^(?:(?:si\s+)?(?:estoy\s+de\s+acuerdo|de\s+acuerdo|acepto)(?:\s+(?:con\s+)?(?:(?:las\s+)?condiciones(?:\s+y\s+(?:el\s+)?costo(?:\s+(?:confirmado|indicado))?)?|(?:el\s+)?costo(?:\s+(?:confirmado|indicado))?(?:\s+y\s+(?:las\s+)?condiciones)?))?|confirmo|quiero\s+continuar|deseo\s+continuar|si)(?:\s+(?:como\s+pago(?:\s+el\s+adelanto)?|enviame\s+(?:los\s+)?datos\s+de\s+pago))?$/.test(s);
}
