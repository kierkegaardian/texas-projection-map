// @vitest-environment node
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {describe,it,expect} from 'vitest';

const root=new URL('../../',import.meta.url);
const texas=JSON.parse(readFileSync(new URL('texas.json',root),'utf8')).features[0];
const options={baseProjection:'mercator',warpStrength:1,radialExponent:1,warpMode:'mesh',meshSegments:24,poleLat:90,poleLon:0,poleSpin:0};

// Execute the production worker in a realm without Window. Messages are cloned,
// and returned transferables really detach, just as they do in a browser worker.
function worker() {
 const timers=new Map(),replies=[];let id=0;
 const context=createContext({performance,Float32Array,Float64Array,Uint32Array,
  MessageChannel:class {constructor(){this.port1={onmessage:null,close(){}};this.port2={postMessage:data=>timers.set(++id,()=>this.port1.onmessage({data})),close(){}};}},
  setTimeout:fn=>{timers.set(++id,fn);return id;},clearTimeout:key=>timers.delete(key),
  postMessage:(reply,transfers=[])=>replies.push(structuredClone(reply,{transfer:transfers}))});
 context.self=context;
 context.importScripts=(...files)=>files.forEach(file=>runInContext(readFileSync(new URL(file,root),'utf8'),context,{filename:file}));
 context.importScripts('projection-worker.js');
 const send=data=>context.onmessage({data:structuredClone(data)});
 const tick=()=>{const batch=[...timers.values()];timers.clear();batch.forEach(fn=>fn());};
 const drain=()=>{let count=0;while(timers.size&&++count<500)tick();expect(timers.size).toBe(0);};
 send({type:'init',datasets:{full:[texas],preview:[texas]}});
 return{context,replies,send,tick,drain};
}
const register=(w,revision,width=900,height=650)=>w.send({type:'container',revision,feature:texas,width,height});
const compute=(w,id,revision,updates={},extra={})=>w.send({type:'compute',id,payload:{options:{...options,...updates},containerRevision:revision,preview:false,gridStep:0,...extra}});

describe('worker container ownership and publication',()=>{
 it('fits and prepares in the worker, then reuses intact cached geometry after buffer transfer',()=>{
  const w=worker();let builds=0;
  const prepare=w.context.TexasWarpState.prepareContainer;
  w.context.TexasWarpState.prepareContainer=(...args)=>{builds++;return prepare(...args);};
  register(w,1);compute(w,1,1,{}, {heatmap:true,vector:true,raster:{width:900,height:650,step:12}});w.drain();
  const first=w.replies[0];expect(first.type,first.message).toBe('result');expect(builds).toBe(1);
  expect(first.result.vector.vertices.length).toBeGreaterThan(0);
  expect(first.result.raster.length).toBeGreaterThan(0);
  const d3=w.context.d3,fit=d3.geoMercator().fitExtent([[50,50],[850,600]],texas),path=d3.geoPath().projection(fit);
  expect(first.result.container.path).toBe(path(texas));
  expect(first.result.container.scale).toBe(fit.scale());
  expect(Array.from(first.result.container.translate)).toEqual(Array.from(fit.translate()));
  compute(w,2,1,{warpStrength:0.4});w.drain();
  const second=w.replies[1];expect(second.type).toBe('result');expect(builds).toBe(1);
  expect(second.result.snapshot.options.warpStrength).toBe(0.4);
  expect(second.result.snapshot.containerEdges).toEqual(first.result.snapshot.containerEdges);
  expect(first.result.snapshot.options.warpStrength).toBe(1);
  expect(second.result.paths).not.toEqual(first.result.paths);
  const project=w.context.TexasWarpProjector.create(second.result.snapshot);
  const point=second.result.inverseGrid.points[100];
  expect(Array.from(project(point.lon,point.lat))).toEqual([point.x,point.y]);
  // Enabling analysis on an unchanged map must not rebuild its geography/inverse.
  w.context.TexasWarpInverse.buildGrid=()=>{throw new Error('Analysis rebuilt inverse');};
  w.context.d3.geoPath=()=>{throw new Error('Analysis rebuilt paths');};
  w.send({type:'compute',id:3,payload:{analysisOnly:true,snapshot:first.result.snapshot,geometryVersion:1}});w.drain();
  const analysis=w.replies[2];expect(analysis.type,analysis.message).toBe('result');
  expect(analysis.result.kind).toBe('analysis');expect(builds).toBe(1);
  expect(analysis.result.heatmap).toEqual(first.result.heatmap);
  expect(analysis.result.heatmap.values.length).toBe(420*3);
  expect(analysis.result.paths).toBeUndefined();
 // Three complete VM computations verify correctness; native timing is measured separately.
 },15000);
 it('rejects a replaced registration before computation and accepts the current one',()=>{
  const w=worker();register(w,1);compute(w,1,1);register(w,2,1200,900);w.drain();
  expect(w.replies[0]).toMatchObject({type:'error',id:1});
  compute(w,2,2);w.drain();expect(w.replies[1]).toMatchObject({type:'result',id:2});
  expect(w.replies[1].result.snapshot.bounds.height).toBeCloseTo(800);
 });
 it('cancels active work before publishing a newer container and option combination',()=>{
  const w=worker();register(w,1);compute(w,1,1);
  // One work slice runs preparation; an expensive mesh ensures further slices.
  w.tick();register(w,2,1100,850);w.send({type:'cancel',id:1});
  compute(w,2,2,{warpStrength:0.6,poleLat:45});w.drain();
  const latest=w.replies.find(r=>r.id===2);
  expect(latest.type).toBe('result');expect(latest.result.snapshot.options).toMatchObject({warpStrength:0.6,poleLat:45});
  expect(latest.result.snapshot.bounds.height).toBeCloseTo(750);
  expect(w.replies.some(r=>r.type==='cancelled'&&r.id===1)).toBe(true);
 });
});

describe('independent distortion grid analysis',()=>{
 it('matches the published grid without rebuilding countries, inverse lookup, or heatmap',()=>{
  const w=worker();register(w,1);compute(w,1,1,{}, {gridStep:36});w.drain();
  const first=w.replies[0];expect(first.type,first.message).toBe('result');expect(first.result.gridPaths).toHaveLength(50);
  w.context.TexasWarpInverse.buildGrid=()=>{throw new Error('Grid rebuilt inverse');};
  w.context.TexasWarpAnalysis.heatmap=()=>{throw new Error('Grid rebuilt heatmap');};
  w.context.TexasWarpState.prepareContainer=()=>{throw new Error('Grid prepared container');};
  const pathFactory=w.context.d3.geoPath;
  w.context.d3.geoPath=()=>{
   const path=pathFactory();const checked=feature=>{if(feature.type==='Feature')throw new Error('Grid rebuilt country');return path(feature);};
   checked.projection=projection=>{path.projection(projection);return checked;};return checked;
  };
  w.send({type:'compute',id:2,payload:{analysisOnly:true,snapshot:first.result.snapshot,geometryVersion:1,gridStep:36,heatmap:false}});w.drain();
  const result=w.replies[1];expect(result.type,result.message).toBe('result');
  expect(result.result).toMatchObject({kind:'analysis',gridStep:36,gridPaths:first.result.gridPaths,heatmap:null});
  expect(result.result.paths).toBeUndefined();expect(result.result.inverseGrid).toBeUndefined();
  for(const [index,gridStep] of [-1,NaN,Infinity].entries()){
   w.send({type:'compute',id:3+index,payload:{analysisOnly:true,snapshot:first.result.snapshot,geometryVersion:1,gridStep,heatmap:false}});w.drain();
   expect(w.replies[2+index]).toMatchObject({type:'error',id:3+index,message:'Invalid distortion grid step.'});
  }
 },15000);
});
