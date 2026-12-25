import {describe,it,expect} from 'vitest';
import '../../line-detail.js';
const viewport={x:0,y:0,k:1,width:100,height:100};
const a={properties:{expressway:1}},b={properties:{expressway:0}},c={properties:{expressway:1}};
describe('screen-space line candidates',()=>{
 it('spends the cap on viewport candidates and retains stable source identities',()=>{
  const boxes=new Map([[a,[-200,0,-100,10]],[b,[20,20,60,60]],[c,[40,20,80,80]]]);
  const options={type:'roads',viewport,cap:1,bounds:f=>boxes.get(f)};
  expect(TexasLineDetail.select([a,b,c],options)).toEqual([c]);
  expect(TexasLineDetail.select([a,b,c],{...options,viewport:{...viewport,x:150}})).toEqual([a]);
  expect(TexasLineDetail.key(a)).toBe(TexasLineDetail.key(a));expect(TexasLineDetail.key(a)).not.toBe(TexasLineDetail.key(b));
 });
 it('rejects empty/clipped bounds and uses camera scale with an overscan margin',()=>{
  const boxes=new Map([[a,[Infinity,Infinity,-Infinity,-Infinity]],[b,[20,20,10,10]],[c,[55,0,65,5]]]);
  const options={type:'rivers',viewport:{...viewport,k:2},cap:3,bounds:f=>boxes.get(f)};
  expect(TexasLineDetail.select([a,b,c],options)).toEqual([c]);
  expect(TexasLineDetail.select([a,b,c],{...options,viewport:{...viewport,k:3}})).toEqual([]);
 });
 it('uses rank and clipped extent only as deterministic candidate priorities',()=>{
  const first={properties:{scalerank:2}},second={properties:{scalerank:1}},third={properties:{scalerank:1}};
  const boxes=new Map([[first,[0,0,100,100]],[second,[0,0,10,10]],[third,[0,0,90,90]]]);
  expect(TexasLineDetail.select([first,second,third],{type:'rivers',viewport,cap:2,bounds:f=>boxes.get(f)})).toEqual([third,second]);
 });
});
