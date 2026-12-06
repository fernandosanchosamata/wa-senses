import { describe,it,expect } from 'vitest';
import { contextualCatalogRequest } from '../../src/commerce/catalog-context';
const context={query:'evaluacion psicologica infantil',offerIds:['junior','master']};
describe('catalog continuity',()=>{
 it('reuses the topic for the failing WhatsApp message',()=>{
  expect(contextualCatalogRequest('Dame para niños nuevamente',context)).toEqual({query:'evaluacion psicologica ninos'});
 });
 it('replaces audience and stale age, while retaining the service',()=>{
  expect(contextualCatalogRequest('para adultos',{...context,query:'evaluacion psicologica infantil 8 anos'})).toEqual({query:'evaluacion psicologica adultos'});
 });
 it('clarifies missing context and does not intercept acceptance',()=>{
  expect(contextualCatalogRequest('Dame para niños nuevamente',null).clarification).toBeTruthy();
  expect(contextualCatalogRequest('sí',context)).toEqual({});
  expect(contextualCatalogRequest('acepto',context)).toEqual({});
  expect(contextualCatalogRequest('olvídalo',context)).toEqual({});
 });
});
