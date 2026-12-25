import {describe,it,expect} from 'vitest';
import '../../feature-registry.js';
describe('bounded worker feature registration',()=>{
 it('evicts least recently used inactive IDs and registers evicted IDs again',()=>{
  const r=TexasFeatureRegistry.create(3);
  expect(r.retain([1,2,3],new Set()).added).toEqual([1,2,3]);
  r.retain([1],new Set());expect(r.retain([4],new Set()).removed).toEqual([2]);
  expect(r.retain([2],new Set()).added).toEqual([2]);expect(r.size).toBe(3);
 });
 it('protects active jobs and rejects an oversized working set atomically',()=>{
  const r=TexasFeatureRegistry.create(3);r.retain([1,2,3],new Set());
  expect(r.retain([4],new Set([1,2])).removed).toEqual([3]);
  expect(()=>r.retain([5,6],new Set([1,2]))).toThrow('budget');expect(r.size).toBe(3);
  expect(r.retain([4],new Set()).added).toEqual([]);
 });
});
