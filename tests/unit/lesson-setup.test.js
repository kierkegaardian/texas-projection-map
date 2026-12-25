// @vitest-environment node
import {describe,it,expect,afterEach} from 'vitest';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
const root=new URL('../../',import.meta.url);
const html=readFileSync(new URL('index.html',root),'utf8');
const sources=['lesson-setup.js','map-panels.js','view-modes.js'].map(file=>readFileSync(new URL(file,root),'utf8'));
let dom;
afterEach(()=>dom?.window.close());
function setup(){
 dom=new JSDOM(html,{runScripts:'outside-only'});const w=dom.window;sources.forEach(source=>w.eval(source));
 const doc=w.document,notice=doc.querySelector('#view-notice');
 w.TexasViewModes.init({mapContainer:doc.querySelector('#map-container'),noticeEl:notice});
 return{w,doc,notice,V:w.TexasViewModes,S:w.TexasLessonSetup};
}
const flush=w=>new Promise(resolve=>w.queueMicrotask(resolve));
describe('lesson setup drift',()=>{
 it('detects every configured projection, warp, layer and practice setting in the actual UI',()=>{
  const {S,doc}=setup();
  const cases=[
   ['baseProjection','projection-select','mercator','equirectangular','Projection'],
   ['warpStrength','warp-strength',1,.5,'Warp strength'],
   ['radialExponent','radial-exponent',1,2,'Radial exponent'],
   ['warpMode','warp-mode','radial','mesh','Warp mode'],
   ['meshSegments','mesh-segments',96,128,'Mesh detail'],
   ['poleLat','pole-lat',90,45,'Pole latitude'],
   ['poleLon','pole-lon',0,30,'Pole longitude'],
   ['poleSpin','pole-spin',0,45,'Pole spin'],
   ['showGhost','toggle-ghost',false,true,'Ghost outline'],
   ['showGrid','toggle-grid',true,false,'Grid'],
   ['heatmap','toggle-heatmap',false,true,'Distortion heatmap'],
   ['choropleth','choropleth-select','none','population','Statistical coloring'],
   ['quizMode','quiz-mode','off','find-country','Practice mode'],
   ['containerBorder','toggle-container',true,false,'Container border'],
   ['clip','toggle-clip',true,false,'Clipping'],
   ['clickContainer','toggle-click-container',false,true,'Click-to-select container'],
   ['weatherProvider','weather-provider','auto','open-meteo','Weather provider'],
   ...['weather','rivers','lakes','roads','cities','peaks','txCounties'].map((key,i)=>[
    'toggles.'+key,'toggle-'+(key==='txCounties'?'tx-counties':key),false,true,
    ['Weather','Rivers','Lakes','Roads','Cities','Peaks','Texas counties'][i]])
  ];
  for(const [key,id,expected,changed,label] of cases){
   const [group,child]=key.split('.'),preset=child?{[group]:{[child]:expected}}:{[key]:expected};
   const el=doc.getElementById(id);expect(el,id).not.toBeNull();
   const set=value=>{if(typeof value==='boolean')el.checked=value;else el.value=String(value);};
   set(expected);expect(S.differences(preset,doc),id).toEqual([]);
   set(changed);expect(S.differences(preset,doc),id).toEqual([label]);
  }
 });
 it('coalesces relevant events and removes listeners on disposal',async()=>{
  const {w,doc,S}=setup();let calls=0;const dispose=S.watch(doc,()=>calls++);
  const slider=doc.getElementById('warp-strength');
  for(const name of ['input','change'])slider.dispatchEvent(new w.Event(name,{bubbles:true}));
  doc.getElementById('notebook-note-input').dispatchEvent(new w.Event('input',{bubbles:true}));
  await flush(w);expect(calls).toBe(1);
  slider.dispatchEvent(new w.Event('change'));await flush(w);expect(calls).toBe(2);
  slider.dispatchEvent(new w.Event('input',{bubbles:true}));dispose();await flush(w);expect(calls).toBe(2);
 });
 it('retains the warning until all changed settings return and avoids repeating DOM writes',async()=>{
  const {w,doc,notice,V}=setup();
  V.setLessonNotice('<strong>Example lesson</strong>',{containerName:'Texas',viewMode:'warped',warpStrength:1,toggles:{cities:false}});
  const strength=doc.getElementById('warp-strength'),cities=doc.getElementById('toggle-cities');
  strength.value='.5';strength.dispatchEvent(new w.Event('input',{bubbles:true}));await flush(w);
  expect(notice.textContent).toContain('Warp strength');
  const observer=new w.MutationObserver(()=>{});observer.observe(notice,{attributes:true,childList:true,subtree:true});
  strength.value='.6';strength.dispatchEvent(new w.Event('input',{bubbles:true}));await flush(w);
  expect(observer.takeRecords()).toEqual([]);observer.disconnect();
  cities.checked=true;cities.dispatchEvent(new w.Event('change',{bubbles:true}));await flush(w);
  strength.value='1.00';strength.dispatchEvent(new w.Event('change',{bubbles:true}));await flush(w);
  expect(notice.textContent).not.toContain('Warp strength');expect(notice.textContent).toContain('Cities');
  cities.checked=false;cities.dispatchEvent(new w.Event('change',{bubbles:true}));await flush(w);
  expect(notice.querySelector('.notice-warning')).toBeNull();
 });
 it('ignores unspecified settings, reports missing required controls, and clears on leaving a lesson',async()=>{
  const {w,doc,notice,V,S}=setup();
  expect(S.differences({},doc)).toEqual([]);doc.getElementById('mesh-segments').remove();
  expect(S.differences({meshSegments:96},doc)).toEqual(['Mesh detail']);
  V.setLessonNotice('Lesson',{meshSegments:96});expect(notice.textContent).toContain('Mesh detail');
  V.setLessonNotice('',{});await flush(w);expect(notice.querySelector('.notice-warning')).toBeNull();
 });
});
