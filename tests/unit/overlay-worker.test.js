// @vitest-environment node
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {describe,it,expect} from 'vitest';
const root=new URL('../../',import.meta.url);
const features=[
 {type:'Feature',geometry:{type:'LineString',coordinates:[[179,0],[-179,0]]}},
 {type:'Feature',geometry:{type:'LineString',coordinates:[[160,0],[170,10]]}},
 {type:'Feature',geometry:{type:'MultiLineString',coordinates:[[[0,0],[30,20]],[[50,0],[60,-10]]]}},
 {type:'Feature',geometry:{type:'Polygon',coordinates:[[[0,0],[0,30],[30,30],[30,0],[0,0]]]}},
 {type:'Feature',geometry:{type:'Point',coordinates:[-40,20]}}
];
function worker(){
 const timers=[],replies=[],transferred=[];
 const context=createContext({performance,Float64Array,
  MessageChannel:class {constructor(){this.port1={onmessage:null,close(){}};this.port2={postMessage:data=>timers.push(()=>this.port1.onmessage({data})),close(){}};}},
  setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout:()=>{},postMessage:(message,transfer)=>{
  transferred.push(...transfer);replies.push(structuredClone(message,{transfer}));
 }});
 context.self=context;context.importScripts=(...files)=>files.forEach(file=>runInContext(readFileSync(new URL(file,root),'utf8'),context));
 context.importScripts('overlay-worker.js','warp-geometry.js','warp-state.js');
 const send=data=>context.onmessage({data:structuredClone(data)});
 send({type:'register',entries:features.map((feature,id)=>({feature:JSON.stringify(feature),id}))});
 const run=(geometry,boundsOnly=false)=>{send({type:'context',revision:1,context:geometry});send({type:'compute',id:1,payload:{revision:1,ids:features.map((_,id)=>id),boundsOnly}});while(timers.length)timers.shift()();return replies.at(-1);};
 return {context,run,transferred};
}
describe('single-pass overlay bounds',()=>{
 it('preserves native D3 paths and bounds across all flat projections, including clipped and seam paths',()=>{
  const w=worker(),d3=w.context.d3;
  const factories={mercator:d3.geoMercator,equirectangular:d3.geoEquirectangular,'equal-area':d3.geoEqualEarth,azimuthal:d3.geoAzimuthalEqualArea,orthographic:d3.geoOrthographic};
  for(const [baseProjection,factory] of Object.entries(factories)){
   const result=w.run({kind:'flat',baseProjection,scale:100,translate:[450,325]});expect(result.type,result.message).toBe('result');
   const reference=d3.geoPath().projection(factory().scale(100).translate([450,325]));
   features.forEach((feature,i)=>{
    expect(result.result.paths[i]).toBe(feature.geometry.type==='Point'?null:reference(feature));
    expect(Array.from(result.result.bounds.slice(i*4,i*4+4))).toEqual(Array.from(reference.bounds(feature)).flatMap(p=>Array.from(p)));
   });
  }
  expect(w.transferred).toHaveLength(10);expect(w.transferred.every(buffer=>buffer.byteLength===0)).toBe(true);
 });
 it('captures mesh bounds without a second projection pass',()=>{
  const w=worker(),d3=w.context.d3,texas=JSON.parse(readFileSync(new URL('texas.json',root),'utf8')).features[0];
  const options={baseProjection:'mercator',warpStrength:1,radialExponent:1,warpMode:'mesh',meshSegments:24,poleLat:90,poleLon:0,poleSpin:0};
  const fit=d3.geoMercator().fitExtent([[0,0],[900,650]],texas);
  const snapshot=w.context.TexasWarpState.prepareContainer(fit,texas,{x0:0,y0:0,x1:900,y1:650},{options,bounds:null,containerCenter:null,radialLUT:null,rotation:null,meshSourcePolygon:null,meshDestPolygon:null});
  let calls=0;const original=w.context.TexasWarpProjector.createComponents;
  w.context.TexasWarpProjector.createComponents=s=>{const project=original(s);return(...point)=>{++calls;return project(...point);};};
  const reply=w.run({kind:'warp',snapshot});expect(reply.type,reply.message).toBe('result');const workerCalls=calls;
  const project=w.context.TexasWarpProjector.create(snapshot);calls=0;
  const reference=d3.geoPath().projection(d3.geoTransform({point(lon,lat){++calls;const [x,y]=project(lon,lat);this.stream.point(x,y);}}));
  features.forEach((f,i)=>{if(f.geometry.type==='Point')reference.centroid(f);else expect(reply.result.paths[i]).toBe(reference(f));});
  expect(workerCalls).toBe(calls);
  features.forEach((f,i)=>expect(Array.from(reply.result.bounds.slice(i*4,i*4+4))).toEqual(Array.from(reference.bounds(f)).flatMap(p=>Array.from(p))));
  calls=0;const changed={...snapshot,options:{...snapshot.options,warpStrength:0.4}};
  const cached=w.run({kind:'warp',snapshot:changed});expect(cached.type,cached.message).toBe('result');expect(calls).toBe(0);
  const nextProject=w.context.TexasWarpProjector.create(changed),nextPath=d3.geoPath().projection(d3.geoTransform({point(lon,lat){const [x,y]=nextProject(lon,lat);this.stream.point(x,y);}}));
  features.forEach((f,i)=>{expect(cached.result.paths[i]).toBe(f.geometry.type==='Point'?null:nextPath(f));expect(Array.from(cached.result.bounds.slice(i*4,i*4+4))).toEqual(Array.from(nextPath.bounds(f)).flatMap(p=>Array.from(p)));});
 });
});


it('preserves clipped bounds and point locations when drawable paths are deferred',()=>{
 const w=worker();
 for(const baseProjection of ['mercator','equirectangular','equal-area','azimuthal','orthographic']){
  const context={kind:'flat',baseProjection,scale:100,translate:[450,325]};
  const bounds=w.run(context,true),full=w.run(context);
  expect(bounds.type,bounds.message).toBe('result');expect(full.type,full.message).toBe('result');
  expect(bounds.result.paths.every(value=>value===null)).toBe(true);
  expect(bounds.result.bounds).toEqual(full.result.bounds);expect(bounds.result.points).toEqual(full.result.points);
 }
});

it.each(['mercator','equirectangular','equal-area','azimuthal','orthographic'].flatMap(base=>['radial','mesh'].map(mode=>[base,mode])))
('preserves deferred bounds for %s %s', (baseProjection,warpMode)=>{
 const w=worker(),d3=w.context.d3;
 const texas=JSON.parse(readFileSync(new URL('texas.json',root),'utf8')).features[0];
 const fit=d3.geoMercator().fitExtent([[0,0],[900,650]],texas);
   const options={baseProjection,warpStrength:.63,radialExponent:1.3,warpMode,meshSegments:24,poleLat:65,poleLon:30,poleSpin:15};
   const snapshot=w.context.TexasWarpState.prepareContainer(fit,texas,{x0:0,y0:0,x1:900,y1:650},{options,bounds:null,containerCenter:null,radialLUT:null,rotation:null,meshSourcePolygon:null,meshDestPolygon:null});
   const bounds=w.run({kind:'warp',snapshot},true),full=w.run({kind:'warp',snapshot});
   expect(bounds.type,bounds.message).toBe('result');expect(full.type,full.message).toBe('result');
   expect(bounds.result.paths.every(value=>value===null)).toBe(true);
   expect(bounds.result.bounds).toEqual(full.result.bounds);expect(bounds.result.points).toEqual(full.result.points);
});
