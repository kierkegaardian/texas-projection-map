// @vitest-environment node
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {describe,it,expect} from 'vitest';
const geometry=runInNewContext(readFileSync(new URL('../../stroke-geometry.js',import.meta.url),'utf8')+';TexasStrokeGeometry');
const style={width:2,color:[1,.5,0,.5],scaling:false};
function line(limit=4000000){const builder=geometry.create(limit);builder.begin(style);builder.context.moveTo(0,0);builder.context.lineTo(10,0);return builder;}
describe('packed stroke geometry',()=>{
 it('packs a butt-capped horizontal stroke and its cover in a bounded transferable layout',()=>{
  const b=line(264);b.end();const data=b.finish();
  expect(Array.from(data.vertices,v=>v||0)).toEqual([0,0,0,1,0,0,0,-1,10,0,0,1,10,0,0,1,0,0,0,-1,10,0,0,-1,0,0,-1,-1,10,0,1,-1,10,0,1,1,0,0,-1,-1,10,0,1,1,0,0,-1,1]);
  expect(Array.from(data.ranges)).toEqual([0,6,6]);expect(Array.from(data.bounds)).toEqual([0,0,10,0,1]);
  expect(Array.from(data.styles)).toEqual([1,.5,0,.5,0]);
  expect(Object.values(data).reduce((sum,array)=>sum+array.byteLength,0)).toBe(264);
  expect(()=>b.finish()).toThrow(/finished/);
 });
 it('rejects an over-budget mesh before publication',()=>{const b=line(263);expect(()=>b.end()).toThrow(/budget/);expect(()=>b.finish()).toThrow(/Unfinished/);});
 it('normalizes rounded duplicates and closes square joins without an extra closing edge',()=>{
  const build=duplicate=>{const b=geometry.create();b.begin(style);b.context.moveTo(-.00001,0);b.context.lineTo(10,0);if(duplicate)b.context.lineTo(10.00001,0);b.context.lineTo(10,10);b.context.lineTo(0,10);if(duplicate)b.context.lineTo(0,0);b.context.closePath();b.end();return b.finish();};
  const a=build(false),b=build(true);expect(a).toEqual(b);expect(Array.from(a.ranges)).toEqual([0,48,48]);expect(Array.from(a.bounds)).toEqual([0,0,10,10,1]);
 });
 it('rejects malformed styles, point arcs and unbounded recording',()=>{
  expect(()=>geometry.create(Infinity)).toThrow(/budget/);const b=geometry.create(264);
  expect(()=>b.begin({...style,color:[1,2,0,1]})).toThrow(/style/);b.begin(style);
  expect(()=>b.context.arc()).toThrow(/arcs/);expect(()=>b.context.moveTo(Infinity,0)).toThrow(/coordinate/);
  b.context.moveTo(0,0);for(let i=1;i<16;i++)b.context.lineTo(i,0);expect(()=>b.context.lineTo(17,0)).toThrow(/recording budget/);
 });
});
