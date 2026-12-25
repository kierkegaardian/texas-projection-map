// @vitest-environment node
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {describe,it,expect} from 'vitest';
const root=new URL('../../',import.meta.url),realm=createContext({});
for(const file of ['vendor/d3.v7.min.js','container-path.js'])runInContext(readFileSync(new URL(file,root),'utf8'),realm,{filename:file});
const {d3,TexasContainerPath}=realm;
const features=['texas.json','states.json','world.json'].flatMap(file=>JSON.parse(readFileSync(new URL(file,root),'utf8')).features);
function compare(feature,width,height){
 const projection=d3.geoMercator().fitExtent([[50,50],[width-50,height-50]],feature),path=d3.geoPath().projection(projection);
 const expected=path.bounds(feature),actual=TexasContainerPath.build(projection,feature);
 expect(actual.path,feature.properties?.name).toBe(path(feature));
 expect([actual.bounds.x0,actual.bounds.y0,actual.bounds.x1,actual.bounds.y1]).toEqual([expected[0][0],expected[0][1],expected[1][0],expected[1][1]]);
}
describe('single traversal container presentation',()=>{
 it('matches exact SVG strings and unrounded bounds for every bundled container at three viewport sizes',()=>{
  for(const [w,h]of [[411,831],[831,371],[1200,900]])for(const feature of features)compare(feature,w,h);
 },20000);
 it('retains holes, seam clipping and disjoint components',()=>{
  compare({type:'Feature',geometry:{type:'MultiPolygon',coordinates:[
   [[[160,20],[160,50],[-160,50],[-160,20],[160,20]],[[170,30],[-170,30],[-170,40],[170,40],[170,30]]],
   [[[-30,-10],[-30,10],[-10,10],[-10,-10],[-30,-10]]]
  ]}},831,371);
 });
 it('preserves empty polygon results and rejects non-polygon input explicitly',()=>{
  const projection=d3.geoMercator();const empty={geometry:{type:'Polygon',coordinates:[]},type:'Feature'};
  expect(TexasContainerPath.build(projection,empty).path).toBeNull();
  expect(()=>TexasContainerPath.build(projection,{geometry:{type:'Point',coordinates:[0,0]}})).toThrow('polygon geometry');
 });
});
