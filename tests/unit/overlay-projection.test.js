import {describe,it,expect} from 'vitest';
import '../../projection-jobs.js';
import '../../feature-registry.js';
import '../../overlay-projection.js';

const flat={kind:'flat',baseProjection:'mercator',scale:100,translate:[300,300]};
function setup(featureLimit,wireByteLimit){
 const sent=[],errors=[];
 const worker={postMessage:message=>sent.push(message),terminate:()=>{}};
 const bridge=TexasOverlayProjection.create({worker,featureLimit,wireByteLimit,onError:message=>errors.push(message)});
 const path={};bridge.configure('flat',path,flat);
 const lastJob=()=>sent.filter(m=>m.type==='compute').at(-1);
 const reply=(message)=>worker.onmessage({data:message});
 const finish=()=>{const job=lastJob();reply({type:'result',id:job.id,result:{paths:job.payload.ids.map(id=>job.payload.boundsOnly?null:'path'+id),points:new Float64Array(job.payload.ids.flatMap(id=>[id,id+1])),bounds:new Float64Array(job.payload.ids.flatMap(id=>[id,id+1,id+2,id+3])),computeMs:1}});};
 return{sent,errors,bridge,path,lastJob,reply,finish,worker};
}
const tick=()=>Promise.resolve();

describe('overlay worker bridge',()=>{
 it('batches missing features and shares unchanged in-flight work',async()=>{
  const s=setup(),a={},b={};const one=s.bridge.prepare(s.path,[a]),two=s.bridge.prepare(s.path,[b]);await tick();
  const three=s.bridge.prepare(s.path,[a,b]);await tick();
  expect(s.sent.filter(m=>m.type==='compute')).toHaveLength(1);expect(s.lastJob().payload.ids).toHaveLength(2);
  s.finish();expect(await Promise.all([one,two,three])).toEqual([true,true,true]);
  expect(s.bridge.path(a)).toBe('path1');expect(s.bridge.centroid(b)).toEqual([2,3]);
  expect(s.bridge.bounds(b)).toEqual([2,3,4,5]);
  expect(await s.bridge.prepare(s.path,[a,b])).toBe(true);
  expect(s.sent.filter(m=>m.type==='compute')).toHaveLength(1);
 });
 it('keeps all current callers when new missing features replace a running job',async()=>{
  const s=setup(),a={},b={};const one=s.bridge.prepare(s.path,[a]);await tick();const old=s.lastJob();
  const two=s.bridge.prepare(s.path,[b]);await tick();s.reply({type:'cancelled',id:old.id});
  expect(s.lastJob().payload.ids).toEqual([1,2]);s.finish();expect(await one).toBe(true);expect(await two).toBe(true);
 });
 it('cancels old context callers, rejects stale results and reuses feature registrations',async()=>{
  const s=setup(),a={};const old=s.bridge.prepare(s.path,[a]);await tick();const previous=s.lastJob();
  s.bridge.configure('changed',s.path,{...flat,scale:200});expect(await old).toBe(false);
  const next=s.bridge.prepare(s.path,[a]);await tick();s.reply({type:'result',id:previous.id,result:{paths:['stale'],points:new Float64Array([99,99])}});
  expect(()=>s.bridge.path(a)).toThrow('not prepared');s.finish();expect(await next).toBe(true);
  expect(s.sent.filter(m=>m.type==='register')).toHaveLength(1);expect(s.bridge.path(a)).toBe('path1');
 });
 it('settles errors and retries without keeping unresolved callers',async()=>{
  const s=setup(),a={};const failed=s.bridge.prepare(s.path,[a]);await tick();
  s.reply({type:'error',id:s.lastJob().id,message:'bad geometry'});expect(await failed).toBe(false);expect(s.errors).toEqual(['bad geometry']);
  const retry=s.bridge.prepare(s.path,[a]);await tick();s.finish();expect(await retry).toBe(true);
 });
 it('re-registers evicted features when a new geometry needs them',async()=>{
  const s=setup(2),features=[{},{},{}];
  for(const f of features){const ready=s.bridge.prepare(s.path,[f]);await tick();s.finish();expect(await ready).toBe(true);}
  expect(s.bridge.getState().registered).toBe(2);expect(s.sent.find(m=>m.type==='release').ids).toEqual([1]);
  s.bridge.configure('next',s.path,flat);
  const ready=s.bridge.prepare(s.path,[features[0]]);await tick();
  expect(s.sent.filter(m=>m.type==='register').at(-1).entries[0].id).toBe(1);
  s.finish();expect(await ready).toBe(true);expect(s.bridge.path(features[0])).toBe('path1');
 });
 it('rejects budget overflow without evicting or interrupting an active request',async()=>{
  const s=setup(2),a={},b={},c={};const active=s.bridge.prepare(s.path,[a,b]);await tick();
  expect(await s.bridge.prepare(s.path,[c])).toBe(false);
  expect(s.sent.filter(m=>m.type==='release')).toHaveLength(0);
  s.finish();expect(await active).toBe(true);expect(s.bridge.centroid(b)).toEqual([2,3]);
 });
});

describe('overlay registration payload',()=>{
 it('sends Feature geometry without metadata while retaining original UI identities',async()=>{
  const s=setup(),feature={type:'Feature',id:'city-7',properties:{name:'Austin',population:964177},geometry:{type:'Point',coordinates:[-97.7431,30.2672]}},raw={type:'LineString',coordinates:[[0,0],[1,1]]};
  const before=structuredClone(feature),ready=s.bridge.prepare(s.path,[feature,raw]);await tick();
  const registration=structuredClone(s.sent.find(m=>m.type==='register'));
  expect(JSON.parse(registration.entries[0].feature)).toEqual({type:'Feature',geometry:before.geometry});
  expect(JSON.parse(registration.entries[1].feature)).toEqual(raw);expect(feature).toEqual(before);
  s.finish();expect(await ready).toBe(true);expect(s.bridge.centroid(feature)).toEqual([1,2]);expect(feature.properties.name).toBe('Austin');
  expect(await s.bridge.prepare(s.path,[feature])).toBe(true);expect(s.sent.filter(m=>m.type==='register')).toHaveLength(1);
 });
});


describe('bounded immutable geometry encoding',()=>{
 it('reuses encoded geometry after worker eviction and releases it on dispose',async()=>{
  const s=setup(1),a={type:'Point',coordinates:[1,2]},b={type:'Point',coordinates:[3,4]};
  for(const f of [a,b]){const ready=s.bridge.prepare(s.path,[f]);await tick();s.finish();expect(await ready).toBe(true);}
  const initial=s.sent.find(m=>m.type==='register').entries[0].feature;
  expect(s.bridge.getState().encodedEntries).toBe(2);
  s.bridge.configure('again',s.path,flat);const ready=s.bridge.prepare(s.path,[a]);await tick();
  expect(s.sent.filter(m=>m.type==='register').at(-1).entries[0].feature).toBe(initial);s.finish();expect(await ready).toBe(true);
  s.bridge.dispose();expect(s.bridge.getState().encodedBytes).toBe(0);expect(s.bridge.getState().encodedEntries).toBe(0);
 });
 it('caps cached text without truncating oversized or evicted geometry',async()=>{
  const s=setup(1,90),features=[{type:'Point',coordinates:[1,2]},{type:'Point',coordinates:[3,4]},{type:'LineString',coordinates:Array.from({length:20},(_,i)=>[i,i])}];
  for(const feature of features){const ready=s.bridge.prepare(s.path,[feature]);await tick();
   expect(JSON.parse(s.sent.filter(m=>m.type==='register').at(-1).entries[0].feature)).toEqual(feature);
   expect(s.bridge.getState().encodedBytes).toBeLessThanOrEqual(90);s.finish();expect(await ready).toBe(true);
  }
  s.bridge.configure('new',s.path,flat);const ready=s.bridge.prepare(s.path,[features[0]]);await tick();
  expect(JSON.parse(s.sent.filter(m=>m.type==='register').at(-1).entries[0].feature)).toEqual(features[0]);s.finish();expect(await ready).toBe(true);
  expect(()=>setup(1,-1)).toThrow('budget');expect(()=>setup(1,Infinity)).toThrow('budget');
 });
});


describe('deferred drawable paths',()=>{
 it('upgrades a bounds-only request without exposing incomplete or cancelled geometry',async()=>{
  const s=setup(),feature={};const bounds=s.bridge.prepareBounds(s.path,[feature]);await tick();const old=s.lastJob();
  expect(old.payload.boundsOnly).toBe(true);const full=s.bridge.prepare(s.path,[feature]);await tick();
  expect(s.sent.some(m=>m.type==='cancel'&&m.id===old.id)).toBe(true);
  s.reply({type:'result',id:old.id,result:{paths:[null],points:new Float64Array([0,0]),bounds:new Float64Array([0,0,1,1])}});
  expect(()=>s.bridge.path(feature)).toThrow('not prepared');expect(s.lastJob().payload.boundsOnly).toBe(false);
  s.finish();expect(await Promise.all([bounds,full])).toEqual([true,true]);expect(s.bridge.path(feature)).toBe('path1');
 });
 it('retains bounds but requests paths for newly visible lines and invalidates both on replacement',async()=>{
  const s=setup(),feature={};const bounds=s.bridge.prepareBounds(s.path,[feature]);await tick();s.finish();expect(await bounds).toBe(true);
  expect(s.bridge.bounds(feature)).toEqual([1,2,3,4]);expect(()=>s.bridge.path(feature)).toThrow('path is not prepared');
  const count=s.sent.length;expect(await s.bridge.prepareBounds(s.path,[feature])).toBe(true);expect(s.sent).toHaveLength(count);
  const full=s.bridge.prepare(s.path,[feature]);await tick();const obsolete=s.lastJob();
  s.bridge.configure('new',s.path,{...flat,scale:200});expect(await full).toBe(false);
  const fresh=s.bridge.prepareBounds(s.path,[feature]);await tick();s.reply({type:'cancelled',id:obsolete.id});s.finish();expect(await fresh).toBe(true);
  expect(()=>s.bridge.path(feature)).toThrow('path is not prepared');
  const complete=s.bridge.prepare(s.path,[feature]);await tick();s.finish();expect(await complete).toBe(true);expect(s.bridge.path(feature)).toBe('path1');
  expect(s.bridge.getState().pending).toBe(0);
 });
});

it('retains mixed bounds and full callers when a city upgrades a pending line batch',async()=>{
 const s=setup(),road={},city={};
 const bounds=s.bridge.prepareBounds(s.path,[road]);await tick();const old=s.lastJob();
 const full=s.bridge.prepare(s.path,[city]);await tick();
 s.reply({type:'cancelled',id:old.id});
 expect(s.lastJob().payload.boundsOnly).toBe(false);
 expect(s.lastJob().payload.ids).toEqual([1,2]);
 s.finish();expect(await Promise.all([bounds,full])).toEqual([true,true]);
 expect(s.bridge.path(road)).toBe('path1');expect(s.bridge.centroid(city)).toEqual([2,3]);
 expect(s.bridge.getState().pending).toBe(0);
});

const strokeStyle={width:1,color:[1,1,1,1],scaling:false};
const packedFixture=()=>({vertices:new Float32Array(0),ranges:new Uint32Array(0),bounds:new Float64Array(0),styles:new Float32Array(0)});
function finishPacked(s){const data=packedFixture();s.reply({type:'result',id:s.lastJob().id,result:{strokes:data}});return data;}

describe('packed geometry shares the overlay worker',()=>{
 it('queues behind bounds and leaves paths unprepared',async()=>{
  const s=setup(),road={};const bounds=s.bridge.prepareBounds(s.path,[road]);await tick();
  const packed=s.bridge.prepareStrokes(s.path,[road],[strokeStyle]);await tick();
  expect(s.lastJob().payload.boundsOnly).toBe(true);s.finish();expect(await bounds).toBe(true);await tick();
  expect(s.lastJob().payload.strokes).toEqual([strokeStyle]);const data=finishPacked(s);expect(await packed).toBe(data);
  expect(()=>s.bridge.path(road)).toThrow('path is not prepared');expect(s.sent.filter(m=>m.type==='register')).toHaveLength(1);
 });
 it('finishes packed work before pending city work without losing either caller',async()=>{
  const s=setup(),road={},city={};const packed=s.bridge.prepareStrokes(s.path,[road],[strokeStyle]);await tick();const job=s.lastJob();
  const full=s.bridge.prepare(s.path,[city]);await tick();expect(s.lastJob()).toBe(job);
  expect(await Promise.race([packed,Promise.resolve('pending')])).toBe('pending');
  const data=finishPacked(s);expect(await packed).toBe(data);await tick();expect(s.lastJob().payload.ids).toEqual([2]);
  s.finish();expect(await full).toBe(true);expect(s.bridge.path(city)).toBe('path2');
 });
 it('supersedes packed requests and context changes without publishing old buffers',async()=>{
  const s=setup(),road={};const first=s.bridge.prepareStrokes(s.path,[road],[strokeStyle]);await tick();const old=s.lastJob();
  const second=s.bridge.prepareStrokes(s.path,[road],[{...strokeStyle,width:2}]);expect(await first).toBe(null);await tick();
  s.reply({type:'result',id:old.id,result:{strokes:packedFixture()}});await tick();expect(s.lastJob().payload.strokes[0].width).toBe(2);
  s.bridge.configure('new',s.path,flat);expect(await second).toBe(null);
  const third=s.bridge.prepareStrokes(s.path,[road],[strokeStyle]);await tick();s.reply({type:'cancelled',id:s.lastJob().id});await tick();
  const data=finishPacked(s);expect(await third).toBe(data);
 });
 it('recovers SVG after packed errors and protects active registered features',async()=>{
  const s=setup(1),road={};const packed=s.bridge.prepareStrokes(s.path,[road],[strokeStyle]);await tick();
  expect(await s.bridge.prepare(s.path,[{}])).toBe(false);expect(s.sent.filter(m=>m.type==='release')).toHaveLength(0);
  s.reply({type:'error',id:s.lastJob().id,message:'packed budget'});expect(await packed).toBe(null);
  const full=s.bridge.prepare(s.path,[road]);await tick();s.finish();expect(await full).toBe(true);expect(s.bridge.path(road)).toBe('path1');
 });
 it('settles packed and SVG callers on fatal worker errors and disposal',async()=>{
  for(const action of ['dispose','fatal']){
   const s=setup(),packed=s.bridge.prepareStrokes(s.path,[{}],[strokeStyle]);await tick();const full=s.bridge.prepare(s.path,[{}]);await tick();
   if(action==='dispose')s.bridge.dispose();else s.worker.onerror({preventDefault(){},message:'fatal'});
   expect(await packed).toBe(null);expect(await full).toBe(false);expect(s.bridge.getState().pending).toBe(0);
  }
 });
});
