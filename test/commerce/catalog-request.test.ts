import { describe,it,expect } from 'vitest';
import { catalogRequest } from '../../src/commerce/catalog-request';

describe('explicit catalog requests',()=>{
  it('recognizes the failing WhatsApp request without an LLM',()=>{
    expect(catalogRequest('muéstrame opciones de servicios para una evaluación psicológica infantil')).toBe('evaluacion psicologica infantil');
    expect(catalogRequest('¿Qué servicios ofrecen?')).toBe('*');
    expect(catalogRequest('Quiero ver el catálogo')).toBe('*');
  });
  it('does not replace acceptance, context-dependent replies or unrelated turns',()=>{
    for(const text of ['sí','acepto','quiero pagar','¿ahora los tienes?','no me muestres servicios','¿qué opciones hay para hoy?','Tengo una consulta sobre mi pago']) expect(catalogRequest(text)).toBeNull();
  });
});
