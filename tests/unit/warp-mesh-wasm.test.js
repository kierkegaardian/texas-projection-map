// @vitest-environment node
import {describe,it,expect} from 'vitest';
import '../../warp-mesh.js';
import '../../warp-mesh-bytes.js';
import '../../warp-mesh-wasm.js';

describe('worker WebAssembly mesh arithmetic',()=>{
 it('is bit-exact against JS across all detail sizes, interior, vertices and straight edges',()=>{
  for(const count of [12,24,96,256,512]){
   const radius=1/Math.cos(Math.PI/count);
   const source=Array.from({length:count},(_,i)=>[radius*Math.cos(2*Math.PI*i/count),radius*Math.sin(2*Math.PI*i/count)]);
   const destination=source.map(([x,y],i)=>[300+220*x*(i%3?1:0.5),200+180*y]);
   const reference=TexasWarpMesh.create(source,destination),actual=TexasWarpMeshWasm.create(source,destination);
   const points=[[0,0],...source,...source.map((p,i)=>[(p[0]+source[(i+1)%count][0])/2,(p[1]+source[(i+1)%count][1])/2])];
   for(let i=0;i<2000;i++){const r=Math.sqrt((i+.5)/2000),a=i*2.399963229728653;points.push([r*Math.cos(a),r*Math.sin(a)]);}
   for(const [x,y] of points){
    const expected=reference(x,y),value=actual(x,y);
    expect(Object.is(value[0],expected[0])&&Object.is(value[1],expected[1]),`${count}: ${x},${y}`).toBe(true);
   }
  }
 });
 it('owns independent immutable snapshots and returns independent result pairs',()=>{
  const source=[[1,1],[-1,1],[-1,-1],[1,-1]],destination=source.map(([x,y])=>[x*3,y*5]);
  const first=TexasWarpMeshWasm.create(source,destination),expected=first(.2,.3);
  const second=TexasWarpMeshWasm.create(source,source.map(([x,y])=>[x+10,y+20]));
  source[0][0]=100;destination[0][0]=100;
  second(.7,.2);expect(first(.2,.3)).toEqual(expected);
  const result=first(.2,.3);result[0]=999;expect(first(.2,.3)).toEqual(expected);
 });
 it('bounds native memory and rejects invalid mesh sizes before writing',()=>{
  expect(()=>TexasWarpMeshWasm.create(Array.from({length:513},()=>[0,0]),[])).toThrow('mesh size');
  expect(()=>TexasWarpMeshWasm.create([[0,0]],[])).toThrow('mesh size');
  expect(TexasWarpMeshWasm.create([],[])(0,0)).toEqual([0,0]);
  const module=new WebAssembly.Module(TexasWarpMeshBytes);
  const api=new WebAssembly.Instance(module,{env:{halfAngle:(cross,dot)=>Math.tan(Math.atan2(cross,dot)/2)}}).exports;
  expect(api.memory.buffer.byteLength).toBe(65536);
  expect(()=>api.memory.grow(1)).toThrow();
  expect(()=>api.map(513,0,0)).toThrow(WebAssembly.RuntimeError);
 });
});
