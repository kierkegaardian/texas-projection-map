import {describe,it,expect,vi} from 'vitest';
import '../../warp-coordinate-cache.js';
const components=(x,y)=>[x,y,x+10,y+20,0];
const run=(cache,id,points)=>{cache.begin(id);const result=points.map(p=>cache.point(...p));cache.finish();return result;};
describe('bounded warp endpoint cache',()=>{
 it('does not finish or read a partially built entry after a context replacement',()=>{
  const cache=TexasWarpCoordinateCache.create();cache.configure('a',components,1);cache.begin(1);cache.point(1,2);
  cache.configure('b',components,0.3);expect(()=>cache.finish()).toThrow('context changed');expect(()=>cache.point(3,4)).toThrow('context changed');
  expect(cache.getState().entries).toBe(0);expect(run(cache,1,[[3,4]])).toHaveLength(1);
 });
 it('reuses one family across strengths with exact blend ordering and constant-point semantics',()=>{
  const compute=vi.fn(components),cache=TexasWarpCoordinateCache.create();cache.configure('a',compute,0.2);
  expect(run(cache,1,[[1,2]])).toEqual([[1*0.8+11*0.2,2*0.8+22*0.2]]);
  cache.configure('a',compute,0.7);expect(run(cache,1,[[1,2]])).toEqual([[1*(1-0.7)+11*0.7,2*(1-0.7)+22*0.7]]);expect(compute).toHaveBeenCalledOnce();
  cache.configure('b',()=>[0,0,123.456789,987.654321,1],0.2);expect(run(cache,1,[[1,2]])).toEqual([[123.456789,987.654321]]);
  expect(cache.getState().points).toBe(1);
 });
 it('evicts by endpoint and entry budgets, and drops oversized transient work',()=>{
  const cache=TexasWarpCoordinateCache.create({pointLimit:3,entryLimit:2});cache.configure('a',components,1);
  run(cache,1,[[0,0],[1,1]]);run(cache,2,[[2,2]]);run(cache,2,[[2,2]]);run(cache,3,[[3,3],[4,4]]);
  expect(cache.getState()).toMatchObject({points:3,entries:2,bytes:120});
  run(cache,4,[[0,0],[1,1],[2,2],[3,3]]);expect(cache.getState()).toMatchObject({points:3,entries:2,bytes:120});
  cache.remove(3);expect(cache.getState().points).toBe(1);cache.clear();expect(cache.getState().bytes).toBe(0);
 });
 it('rejects mismatched registered vertex counts instead of publishing stale coordinates',()=>{
  const cache=TexasWarpCoordinateCache.create();cache.configure('a',components,1);run(cache,1,[[0,0]]);
  expect(()=>run(cache,1,[[0,0],[1,1]])).toThrow('stream changed');
  expect(()=>run(cache,1,[])).toThrow('stream changed');
 });
});
