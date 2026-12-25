// @vitest-environment node
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {describe,it,expect} from 'vitest';
const root=new URL('../../',import.meta.url);
const features=[{type:'LineString',coordinates:[[179,0],[-179,0]]},{type:'MultiLineString',coordinates:[[[0,0],[30,20]],[[50,0],[60,-10]]]},{type:'Polygon',coordinates:[[[0,0],[0,30],[30,30],[30,0],[0,0]]]}].map(geometry=>({type:'Feature',geometry}));
const styles=features.map((_,i)=>({width:.6+i,color:[.2,.6,1,.5],scaling:i===1}));
function worker(){
 const timers=[],replies=[],transferred=[],imports=[];let time=0;
 const context=createContext({performance:{now:()=>time+=10},Float64Array,Float32Array,Uint32Array,
  MessageChannel:class{constructor(){this.port1={onmessage:null,close(){}};this.port2={postMessage:data=>timers.push(()=>this.port1.onmessage({data})),close(){}};}},
  postMessage:(message,transfer=[])=>{transferred.push(...transfer);replies.push(structuredClone(message,{transfer}));}});
 context.self=context;context.importScripts=(...files)=>files.forEach(file=>{imports.push(file);runInContext(readFileSync(new URL(file,root),'utf8'),context);});
 context.importScripts('overlay-worker.js','warp-geometry.js','warp-state.js');
 const send=data=>context.onmessage({data:structuredClone(data)}),tick=()=>timers.shift()?.(),drain=()=>{while(timers.length)tick();};
 send({type:'register',entries:features.map((feature,id)=>({id,feature:JSON.stringify(feature)}))});
 const configure=(revision=1)=>send({type:'context',revision,context:{kind:'flat',baseProjection:'mercator',scale:100,translate:[450,325]}});
 const compute=(id=1,payload={})=>send({type:'compute',id,payload:{revision:1,ids:[0,1,2],strokes:styles,...payload}});
 return {send,tick,drain,replies,transferred,imports,configure,compute,context};
}
describe('worker packed stroke output',()=>{
 it.each(['mercator','equirectangular','equal-area','azimuthal','orthographic'])('preserves %s bounds and rounded SVG center coordinates, including seams',baseProjection=>{
  const w=worker();w.send({type:'context',revision:1,context:{kind:'flat',baseProjection,scale:100,translate:[450,325]}});
  w.compute(1,{strokes:undefined});w.drain();const svg=w.replies.at(-1).result;expect(w.imports).not.toContain('stroke-geometry.js');
  w.compute(2);w.drain();const reply=w.replies.at(-1);expect(reply.type,reply.message).toBe('result');const result=reply.result;
  expect(result.paths).toEqual([null,null,null]);expect(result.bounds).toEqual(svg.bounds);
  const packed=result.strokes;expect(packed.ranges.length).toBe(9);expect(w.transferred.every(b=>b.byteLength===0)).toBe(true);
  expect(w.transferred).toHaveLength(8);expect(w.imports.filter(x=>x==='stroke-geometry.js')).toHaveLength(1);
  for(let i=0;i<3;i++){
   const coords=new Set((svg.paths[i]?.match(/[ML][-\d.e+,]+/g)||[]).map(s=>s.slice(1).split(',').map(Number).map(Math.fround).join(',')));
   for(let j=packed.ranges[i*3];j<packed.ranges[i*3]+packed.ranges[i*3+1];j++)expect(coords.has([packed.vertices[j*4],packed.vertices[j*4+1]].join(','))).toBe(true);
  }
 });
 it('cancels between features and publishes only the replacement request',()=>{
  const w=worker();w.configure();w.compute();w.tick();expect(w.replies).toHaveLength(0);
  w.send({type:'cancel',id:1});w.compute(2);w.drain();expect(w.replies.map(r=>[r.type,r.id])).toEqual([['cancelled',1],['result',2]]);
 });
 it('rejects a stale context without publishing partial packed geometry',()=>{
  const w=worker();w.configure();w.compute();w.tick();w.configure(2);w.drain();expect(w.replies.at(-1).type).toBe('error');
  w.compute(2,{revision:2});w.drain();expect(w.replies.map(r=>[r.type,r.id])).toEqual([['error',1],['result',2]]);
 });
 it('rejects invalid packed requests and recovers for an ordinary SVG request',()=>{
  const w=worker();w.configure();
  for(const payload of [{boundsOnly:true},{strokes:[]},{ids:Array(2049).fill(0),strokes:Array(2049).fill(styles[0])},{strokes:[{...styles[0],width:-1},...styles.slice(1)]}]){w.compute(1,payload);w.drain();expect(w.replies.at(-1).type).toBe('error');}
  w.compute(2,{strokes:undefined});w.drain();expect(w.replies.at(-1).type).toBe('result');expect(w.replies.at(-1).result.strokes).toBeUndefined();
 });
});

it.each(['mercator','equirectangular','equal-area','azimuthal','orthographic'].flatMap(base=>['radial','mesh'].map(mode=>[base,mode])))
('preserves packed stream bounds for %s %s', (baseProjection,warpMode)=>{
 const w=worker(),d3=w.context.d3,texas=JSON.parse(readFileSync(new URL('texas.json',root),'utf8')).features[0];
 const fit=d3.geoMercator().fitExtent([[0,0],[900,650]],texas);
 const options={baseProjection,warpMode,warpStrength:.63,radialExponent:1.3,meshSegments:24,poleLat:65,poleLon:30,poleSpin:15};
 const snapshot=w.context.TexasWarpState.prepareContainer(fit,texas,{x0:0,y0:0,x1:900,y1:650},{options,bounds:null,containerCenter:null,radialLUT:null,rotation:null,meshSourcePolygon:null,meshDestPolygon:null});
 w.send({type:'context',revision:1,context:{kind:'warp',snapshot}});
 w.compute(1,{strokes:undefined});w.drain();const svg=w.replies.at(-1).result;
 w.compute(2);w.drain();const reply=w.replies.at(-1);expect(reply.type,reply.message).toBe('result');expect(reply.result.bounds).toEqual(svg.bounds);
 const packed=reply.result.strokes;
 for(let i=0;i<3;i++){
  const coords=new Set((svg.paths[i]?.match(/[ML][-\d.e+,]+/g)||[]).map(s=>s.slice(1).split(',').map(Number).map(Math.fround).join(',')));
  for(let j=packed.ranges[i*3];j<packed.ranges[i*3]+packed.ranges[i*3+1];j++)expect(coords.has([packed.vertices[j*4],packed.vertices[j*4+1]].join(','))).toBe(true);
 }
});

it('reports worker mesh-budget failure and can render the same feature as SVG afterward',()=>{
 const w=worker();w.configure();const coordinates=Array.from({length:30000},(_,i)=>[(i%100)*.01,(i%2)*.1]);
 w.send({type:'register',entries:[{id:99,feature:JSON.stringify({type:'Feature',geometry:{type:'LineString',coordinates}})}]});
 w.compute(1,{ids:[99],strokes:[styles[0]]});w.drain();expect(w.replies.at(-1).type).toBe('error');expect(w.replies.at(-1).message).toMatch(/buffer budget/);expect(w.transferred).toHaveLength(0);
 w.compute(2,{ids:[99],strokes:undefined});w.drain();expect(w.replies.at(-1).type).toBe('result');expect(w.replies.at(-1).result.paths[0]).toMatch(/^M/);expect(w.transferred).toHaveLength(2);
});
