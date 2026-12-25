import {beforeEach,describe,it,expect,vi} from 'vitest';

beforeEach(async()=>{
 vi.resetModules();
 document.body.innerHTML='<select id="quiz-mode"><option value="off">Off</option><option value="find-country">Country</option><option value="find-city">City</option><option value="mixed">Mixed</option><option value="county-swap">County</option></select><button id="quiz-start"></button><button id="quiz-city-retry" hidden></button><button id="quiz-county-retry" hidden></button><div id="quiz-prompt"></div>';
 globalThis.d3={geoArea:()=>1};
 await import('../../quiz-flags-data.js');
 await import('../../quiz-flags.js');
 await import('../../quiz-geometry.js');
 await import('../../place-labels.js');
 await import('../../quiz.js');
 window.TexasQuiz.init({worldData:{type:'FeatureCollection',features:[]},citiesData:null});
});
const setMode=mode=>{const el=document.getElementById('quiz-mode');el.value=mode;el.dispatchEvent(new Event('change'));};
const city={type:'FeatureCollection',features:[{type:'Feature',properties:{name:'Test City',pop_max:1000000,scalerank:1},geometry:{type:'Point',coordinates:[0,0]}}]};
describe('city practice data readiness',()=>{
 it('renders a synchronous data retry notification after the old mode view',()=>{
  setMode('find-city');window.TexasQuiz.setCitiesData(null,'HTTP 503');setMode('find-country');
  const listener=event=>{if(event.detail.mode==='find-city'){window.removeEventListener('txproj:quiz-state',listener);window.TexasQuiz.setCitiesData(null);}};
  window.addEventListener('txproj:quiz-state',listener);setMode('find-city');
  expect(document.getElementById('quiz-city-retry').hidden).toBe(true);expect(document.getElementById('quiz-prompt').textContent).toContain('Loading');
 });
 it('keeps country practice available while disabling city starts until ready',()=>{
  setMode('find-city');expect(window.TexasQuiz.getView()).toMatchObject({needsCityData:true,canStart:false});
  document.getElementById('quiz-start').click();expect(window.TexasQuiz.isActive()).toBe(false);
  expect(document.getElementById('quiz-prompt').textContent).toContain('Loading');
  setMode('find-country');expect(window.TexasQuiz.getView().canStart).toBe(true);
  window.TexasQuiz.setCitiesData(city);setMode('mixed');expect(window.TexasQuiz.getView()).toMatchObject({needsCityData:false,canStart:true});
  expect(window.TexasQuiz.isActive()).toBe(false);
 });
 it('exposes an explicit retry without blocking a different practice mode',()=>{
  setMode('find-city');window.TexasQuiz.setCitiesData(null,'HTTP 503');
  const retry=document.getElementById('quiz-city-retry'),listener=vi.fn();
  window.addEventListener('txproj:city-data-retry',listener,{once:true});expect(retry.hidden).toBe(false);retry.click();expect(listener).toHaveBeenCalledOnce();
  setMode('find-country');expect(retry.hidden).toBe(true);expect(window.TexasQuiz.getView().canStart).toBe(true);
  setMode('mixed');expect(window.TexasQuiz.getView().canStart).toBe(false);expect(retry.hidden).toBe(false);
  window.TexasQuiz.setCitiesData(city);expect(retry.hidden).toBe(true);expect(window.TexasQuiz.getView().canStart).toBe(true);
 });
});

describe('county practice data readiness',()=>{
 it('requires both datasets and does not start when a late result arrives in another mode',()=>{
  setMode('county-swap');
  expect(window.TexasQuiz.getView()).toMatchObject({needsCityData:true,needsCountyData:true,canStart:false});
  window.TexasQuiz.setCitiesData(city);
  expect(document.getElementById('quiz-prompt').textContent).toContain('Loading Texas counties');
  document.getElementById('quiz-start').click();expect(window.TexasQuiz.isActive()).toBe(false);
  setMode('find-country');expect(window.TexasQuiz.getView().canStart).toBe(true);
  window.TexasQuiz.setTxCountiesData({features:[]});
  expect(window.TexasQuiz.getView()).toMatchObject({mode:'find-country',active:false});
  setMode('county-swap');expect(window.TexasQuiz.getView()).toMatchObject({needsCountyData:false,canStart:true,active:false});
 });
 it('reports failure, routes explicit retry, and waits for the replacement data',()=>{
  window.TexasQuiz.setCitiesData(city);setMode('county-swap');
  window.TexasQuiz.setTxCountiesData(null,'HTTP 503');
  const retry=document.getElementById('quiz-county-retry');
  expect(retry.hidden).toBe(false);expect(window.TexasQuiz.getView().canStart).toBe(false);
  expect(document.getElementById('quiz-prompt').textContent).toContain('County data unavailable');
  const listener=vi.fn(()=>window.TexasQuiz.setTxCountiesData(null));
  window.addEventListener('txproj:county-data-retry',listener,{once:true});retry.click();
  expect(listener).toHaveBeenCalledOnce();expect(retry.hidden).toBe(true);
  expect(document.getElementById('quiz-prompt').textContent).toContain('Loading Texas counties');
  expect(window.TexasQuiz.getView().canStart).toBe(false);
  window.TexasQuiz.setTxCountiesData({features:[]});expect(window.TexasQuiz.getView().canStart).toBe(true);
 });
});
