import d3Source from '../../vendor/d3.v7.min.js?raw';
import baseCities from '../../data/ne_110m_populated_places_simple.json';
import customCities from '../../data/custom_cities.json';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import '../../viewport.js';
import '../../city-layout.js';
import '../../line-detail.js';

const d3={};new Function('exports','module',d3Source)(d3,{exports:d3});
const line={type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[[0,0],[1,1]]}};
const collection={type:'FeatureCollection',features:[line]};
let state,overlays;
const path=value=>Object.assign(()=>value,{centroid:f=>[f.geometry.coordinates[0]+500,f.geometry.coordinates[1]+400]});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const response=data=>({ok:true,json:async()=>structuredClone(data)});

beforeEach(async()=>{
 vi.resetModules();vi.stubGlobal('d3',d3);
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({font:'',measureText:text=>({width:text.length*8})});
 document.body.innerHTML='<svg></svg>';
 state={overlayGroups:{},featureToggles:{rivers:false,lakes:false,roads:false,cities:false,peaks:false},zoomScale:1,viewport:{x:0,y:0,k:1,width:1000,height:800},lastWarpPath:null};
 for(const name of ['rivers','lakes','roads','cities','peaks'])state.overlayGroups[name]=d3.select('svg').append('g');
 vi.stubGlobal('TexasLayersCore',{getState:()=>state,ensureCountryStats:async()=>{},applyCountryFill:()=>{},notifyLegend:()=>{},setZoomScale:scale=>state.zoomScale=scale,setViewport:viewport=>state.viewport=viewport});
 vi.stubGlobal('customCitiesData',structuredClone(customCities));
 await import('../../boundary-hover.js');
 await import('../../layers-overlays.js');overlays=window.TexasLayersOverlays;
 let prepared;overlays.setGeometryProvider({getState:()=>({revision:0}),prepareBounds:async()=>true,prepare:async next=>{prepared=next;return true;},path:feature=>prepared(feature),centroid:feature=>prepared.centroid(feature),bounds:()=>[0,0,1,1]});
});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('layer data and asynchronous publication',()=>{
 it('reconciles deferred obstacles after failed preparation without reprojecting retained points',async()=>{
  let resize;vi.stubGlobal('ResizeObserver',class{constructor(callback){resize=callback;}observe(){}});
  state.mapContainer=document.createElement('div');state.mapContainer.innerHTML='<div id="stats"></div>';
  let boxes=[{x:10,y:20,width:100,height:100}],pending=false;
  vi.spyOn(TexasCityLayout,'obstacles').mockImplementation(()=>boxes.map(box=>({...box})));
  const layout=vi.spyOn(TexasCityLayout,'layout'),wait=deferred(),centroid=vi.fn(()=>[500,400]);
  overlays.setGeometryProvider({getState:()=>({revision:1}),prepare:()=>pending?wait.promise:Promise.resolve(true),centroid});
  state.citiesData=structuredClone(baseCities);state.featureToggles.cities=true;
  await overlays.renderFeatures(path('map'));layout.mockClear();centroid.mockClear();
  pending=true;const refresh=overlays.refreshViewport({...state.viewport,x:50});
  await Promise.resolve();boxes=[{x:30,y:40,width:200,height:200}];resize();
  expect(layout).not.toHaveBeenCalled();wait.resolve(false);await refresh;
  expect(layout).toHaveBeenCalledTimes(1);expect(layout.mock.calls[0][3]).toEqual(boxes);
  expect(centroid).not.toHaveBeenCalled();resize();expect(layout).toHaveBeenCalledTimes(1);
 });
 it('ignores unchanged obstacle notifications and defers gesture relayout to the viewport owner',async()=>{
  let resize;vi.stubGlobal('ResizeObserver',class{constructor(callback){resize=callback;}observe(){}});
  state.mapContainer=document.createElement('div');state.mapContainer.innerHTML='<div id="stats"></div>';
  let boxes=[{x:10,y:20,width:100,height:100}];
  vi.spyOn(TexasCityLayout,'obstacles').mockImplementation(()=>boxes.map(box=>({...box})));
  const layout=vi.spyOn(TexasCityLayout,'layout');
  state.citiesData=structuredClone(baseCities);state.featureToggles.cities=true;
  await overlays.renderFeatures(path('map'));layout.mockClear();
  resize();resize();expect(layout).not.toHaveBeenCalled();
  state.mapContainer.classList.add('is-zooming');
  boxes=[{x:30,y:40,width:110,height:200}];resize();
  boxes=[{x:50,y:60,width:120,height:300}];resize();expect(layout).not.toHaveBeenCalled();
  state.mapContainer.classList.remove('is-zooming');
  await overlays.refreshViewport({...state.viewport,x:50});
  expect(layout).toHaveBeenCalledTimes(1);expect(layout.mock.calls[0][3]).toEqual(boxes);
  layout.mockClear();resize();expect(layout).not.toHaveBeenCalled();
  boxes=[];resize();expect(layout).toHaveBeenCalledTimes(1);expect(layout.mock.calls[0][3]).toEqual([]);
 });
 it('lays out cities once per viewport refresh across detail thresholds and within a bucket',async()=>{
  state.citiesData=structuredClone(baseCities);state.citiesData50m=structuredClone(baseCities);state.citiesData10m=structuredClone(baseCities);
  state.featureToggles.cities=true;await overlays.renderFeatures(path('map'));
  const layout=vi.spyOn(TexasCityLayout,'layout');
  for(const k of [4,8,9,1]){
   layout.mockClear();await overlays.refreshViewport({...state.viewport,x:20,k});
   expect(layout).toHaveBeenCalledTimes(1);
   expect(state.zoomScale).toBe(k);expect(overlays.getRenderState().pending).toBe(false);
  }
 });
 it('publishes only the latest viewport after shared detailed-city loading',async()=>{
  state.citiesData=structuredClone(baseCities);state.featureToggles.cities=true;
  await overlays.renderFeatures(path('map'));
  const wait=deferred(),fetch=vi.fn(()=>wait.promise),layout=vi.spyOn(TexasCityLayout,'layout');vi.stubGlobal('fetch',fetch);
  const first=overlays.refreshViewport({...state.viewport,x:10,k:4});
  await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
  const second=overlays.refreshViewport({...state.viewport,x:50,k:5});
  wait.resolve(response(baseCities));await Promise.all([first,second]);
  expect(fetch).toHaveBeenCalledTimes(1);expect(layout).toHaveBeenCalledTimes(1);
  expect(state.viewport.x).toBe(50);expect(state.zoomScale).toBe(5);
  expect(overlays.getRenderState().pending).toBe(false);
 });
 it('prepares bounded road bounds, draws only visible paths and reuses retained nodes during pans',async()=>{
  const features=Array.from({length:4400},(_,id)=>({...line,properties:{id}}));state.roadsData={type:'FeatureCollection',features};state.featureToggles.roads=true;
  const prepare=vi.fn(async()=>true),prepareBounds=vi.fn(async()=>true);
  overlays.setGeometryProvider({getState:()=>({revision:1}),prepareBounds,prepare,path:f=>'road'+f.properties.id,bounds:f=>[f.properties.id*20,10,f.properties.id*20+10,20]});
  const map=path('map');await overlays.renderFeatures(map);
  expect(prepareBounds.mock.calls.map(args=>args[1].length)).toEqual([2048,2048,304]);
  expect(prepare.mock.calls[0][1].map(f=>f.properties.id).sort((a,b)=>a-b)).toEqual(Array.from({length:51},(_,i)=>i));
  const group=state.overlayGroups.roads.node(),before=new Map([...group.children].map(node=>[node.__data__,node])),records=[];
  const observer=new MutationObserver(batch=>records.push(...batch));observer.observe(group,{subtree:true,attributes:true});
  await overlays.refreshViewport({...state.viewport,x:-50});await Promise.resolve();observer.disconnect();
  expect(prepareBounds).toHaveBeenCalledTimes(3);expect(prepare).toHaveBeenCalledTimes(2);
  expect(prepare.mock.calls[1][1].map(f=>f.properties.id).sort((a,b)=>a-b)).toEqual(Array.from({length:52},(_,i)=>i+2));const retained=[...group.children].filter(node=>before.has(node.__data__));
  expect(retained.length).toBeGreaterThan(0);expect(retained.every(node=>before.get(node.__data__)===node)).toBe(true);
  expect(records.filter(record=>record.attributeName==='d'&&retained.includes(record.target))).toHaveLength(0);
 });
 it('allows line toggles before startup has published a viewport',async()=>{
  state.viewport=null;await overlays.setFeatureToggle('roads',true);await overlays.setFeatureToggle('rivers',true);
  expect(overlays.getRenderState().pending).toBe(false);
  expect(state.overlayGroups.roads.selectAll('path').size()).toBe(0);
 });
 it('loads base cities separately and merges custom towns once',async()=>{
  const fetch=vi.fn(async()=>response(baseCities));vi.stubGlobal('fetch',fetch);
  state.featureToggles.cities=true;await overlays.renderFeatures(path('map'));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith('data/ne_110m_populated_places_simple.json');
  expect(state.citiesData).not.toBe(window.customCitiesData);
  expect(state.citiesData.features.length).toBe(baseCities.features.length+customCities.features.length);
  expect(state.overlayGroups.cities.selectAll('circle').size()).toBeGreaterThan(0);
  const count=state.citiesData.features.length;overlays.invalidateGeometry();await overlays.renderFeatures(path('next'));
  expect(state.citiesData.features.length).toBe(count);expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('does not resurrect a disabled layer after its delayed load',async()=>{
  const wait=deferred(),fetch=vi.fn(()=>wait.promise);vi.stubGlobal('fetch',fetch);
  state.featureToggles.rivers=true;const map=path('old'),first=overlays.renderFeatures(map);
  await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
  await overlays.setFeatureToggle('rivers',false);
  wait.resolve(response(collection));await first;await overlays.renderFeatures(map);
  expect(state.overlayGroups.rivers.selectAll('path').size()).toBe(0);
 });
 it('shares a pending dataset and only publishes the latest projection',async()=>{
  const wait=deferred(),fetch=vi.fn(()=>wait.promise);vi.stubGlobal('fetch',fetch);
  state.featureToggles.rivers=true;const a=path('old'),b=path('new'),first=overlays.renderFeatures(a);
  await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));const second=overlays.renderFeatures(b);
  await Promise.resolve();wait.resolve(response(collection));await Promise.all([first,second]);
  expect(fetch).toHaveBeenCalledTimes(1);expect(state.overlayGroups.rivers.select('path').attr('d')).toBe('new');
  await overlays.renderFeatures(b);expect(state.overlayGroups.rivers.select('path').attr('d')).toBe('new');
 });
 it('does not paint detailed cities after the layer is disabled during its load',async()=>{
  state.citiesData=structuredClone(baseCities);state.featureToggles.cities=true;state.lastWarpPath=path('map');
  const wait=deferred(),fetch=vi.fn(()=>wait.promise);vi.stubGlobal('fetch',fetch);
  const zoom=overlays.setZoomScale(4);await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
  await overlays.setFeatureToggle('cities',false);wait.resolve(response(baseCities));await zoom;
  expect(state.overlayGroups.cities.selectAll('circle').size()).toBe(0);
 });
 it('finishes initial city loading when a viewport refresh supersedes the pending render',async()=>{
  const wait=deferred(),fetch=vi.fn(()=>wait.promise);vi.stubGlobal('fetch',fetch);
  state.featureToggles.cities=true;const map=path('map'),first=overlays.renderFeatures(map);
  await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
  const refresh=overlays.refreshViewport({...state.viewport,x:10});
  wait.resolve(response(baseCities));await Promise.all([first,refresh]);
  expect(state.overlayGroups.cities.selectAll('circle').size()).toBeGreaterThan(0);
  expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('keeps one peak title through repeated geometry refreshes',async()=>{
  state.peaksData={type:'FeatureCollection',features:[{type:'Feature',properties:{name:'Peak'},geometry:{type:'Point',coordinates:[0,0]}}]};
  state.featureToggles.peaks=true;
  for(let i=0;i<6;i++){overlays.invalidateGeometry();await overlays.renderFeatures(path('map'));}
  expect(state.overlayGroups.peaks.selectAll('circle').size()).toBe(1);
  expect(state.overlayGroups.peaks.selectAll('title').size()).toBe(1);
 });
 it('hides stale paths until the new geometry is prepared',async()=>{
  state.riversData=collection;state.featureToggles.rivers=true;
  await overlays.renderFeatures(path('old'));
  const wait=deferred();let revision=1;
  overlays.setGeometryProvider({getState:()=>({revision}),prepareBounds:()=>wait.promise,prepare:()=>wait.promise,path:()=> 'new',bounds:()=>[0,0,1,1]});
  const render=overlays.renderFeatures(path('new'));await Promise.resolve();
  expect(overlays.getRenderState().pending).toBe(true);
  expect(state.overlayGroups.rivers.style('display')).toBe('none');
  wait.resolve(true);await render;
  expect(overlays.getRenderState().pending).toBe(false);
  expect(state.overlayGroups.rivers.select('path').attr('d')).toBe('new');
  expect(state.overlayGroups.rivers.style('display')).not.toBe('none');
 });
 it('restores a valid layer after a rapid off/on toggle',async()=>{
  state.riversData=collection;state.featureToggles.rivers=true;
  await overlays.renderFeatures(path('map'));
  const wait=deferred();TexasLayersCore.ensureCountryStats=()=>wait.promise;
  const off=overlays.setFeatureToggle('rivers',false),on=overlays.setFeatureToggle('rivers',true);
  expect(state.overlayGroups.rivers.style('display')).toBe('none');wait.resolve();
  await Promise.all([off,on]);expect(state.overlayGroups.rivers.style('display')).not.toBe('none');
 });
 it('clears pending state after failed full and city geometry requests',async()=>{
  overlays.setGeometryProvider({getState:()=>({revision:1}),prepareBounds:async()=>false,prepare:async()=>false});
  state.riversData=collection;state.featureToggles.rivers=true;
  await overlays.renderFeatures(path('map'));
  expect(overlays.getRenderState().pending).toBe(false);
  state.citiesData=structuredClone(baseCities);state.featureToggles.cities=true;
  await overlays.setZoomScale(1);
  expect(overlays.getRenderState().pending).toBe(false);
 });
 it('does not let a superseded failure clear a newer render pending state',async()=>{
  const first=deferred(),second=deferred();let calls=0;
  overlays.setGeometryProvider({getState:()=>({revision:1}),prepareBounds:()=>++calls===1?first.promise:second.promise,prepare:()=>++calls===1?first.promise:second.promise});
  state.riversData=collection;state.featureToggles.rivers=true;
  const a=overlays.renderFeatures(path('a'));await vi.waitFor(()=>expect(calls).toBe(1));
  const b=overlays.renderFeatures(path('b'));await vi.waitFor(()=>expect(calls).toBe(2));
  first.resolve(false);await a;expect(overlays.getRenderState().pending).toBe(true);
  second.resolve(false);await b;expect(overlays.getRenderState().pending).toBe(false);
 });
 it('hides labels during quizzes and removes them when cities are disabled',async()=>{
  state.citiesData=structuredClone(baseCities);state.featureToggles.cities=true;
  await overlays.renderFeatures(path('map'));
  const labels=state.overlayGroups.cities.selectAll('text.city-label');expect(labels.size()).toBeGreaterThan(0);
  window.dispatchEvent(new CustomEvent('txproj:quiz-state',{detail:{active:true}}));
  expect(labels.nodes().every(n=>n.style.display==='none')).toBe(true);
  window.dispatchEvent(new CustomEvent('txproj:quiz-state',{detail:{active:false}}));
  expect(labels.nodes().every(n=>n.style.display!=='none')).toBe(true);
  await overlays.setFeatureToggle('cities',false);expect(state.overlayGroups.cities.selectAll('text').size()).toBe(0);
 });
 it('relayouts only published points after a failed detailed-city request',async()=>{
  let resize,fail=false;const prepared=new Set(),centroid=vi.fn(feature=>{
   if(!prepared.has(feature))throw new Error('Unprepared feature');return [50,50];
  });
  vi.stubGlobal('ResizeObserver',class{constructor(callback){resize=callback;}observe(){}});
  state.mapContainer=document.createElement('div');state.mapContainer.innerHTML='<div id="stats"></div>';
  const obstacles=vi.spyOn(TexasCityLayout,'obstacles');
  overlays.setGeometryProvider({getState:()=>({revision:1}),prepare:async(p,features)=>{if(fail)return false;features.forEach(f=>prepared.add(f));return true;},centroid});
  state.citiesData=structuredClone(baseCities);state.featureToggles.cities=true;
  await overlays.renderFeatures(path('map'));
  await overlays.refreshViewport({...state.viewport,x:10});
  expect(obstacles).toHaveBeenCalledTimes(1);const calls=centroid.mock.calls.length;
  state.citiesData50m={type:'FeatureCollection',features:[{type:'Feature',properties:{name:'New city',scalerank:0,min_zoom:0},geometry:{type:'Point',coordinates:[0,0]}}]};
  fail=true;await overlays.setZoomScale(4);expect(overlays.getRenderState().pending).toBe(false);
  expect(()=>resize()).not.toThrow();expect(centroid.mock.calls.length).toBe(calls);expect(obstacles).toHaveBeenCalledTimes(2);
 });
});
