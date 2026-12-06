import { describe,it,expect } from 'vitest';
import { audienceRequest,audienceStatus } from '../../src/commerce/audience';
describe('audience matching',()=>{
 it('recognizes audience and explicit age',()=>expect(audienceRequest('evaluación infantil para 8 años')).toEqual({audience:'children',age:8}));
 it('never treats missing information as suitable for everyone',()=>{
  expect(audienceStatus({}, {audience:'children'})).toBe('pending');
  expect(audienceStatus({audiences:'children'},{age:8})).toBe('pending');
 });
 it('filters incompatible groups and ages, retaining inclusive boundaries',()=>{
  const offer={audiences:'children',age_min:6,age_max:12};
  expect(audienceStatus(offer,{audience:'adults'})).toBe('excluded');
  expect(audienceStatus(offer,{age:13})).toBe('excluded');
  expect(audienceStatus(offer,{age:5})).toBe('excluded');
  expect(audienceStatus(offer,{age:6})).toBe('confirmed');
  expect(audienceStatus(offer,{age:12})).toBe('confirmed');
 });
});
