// @vitest-environment node
import {describe,it,expect,afterEach,vi} from 'vitest';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
const root=new URL('../../',import.meta.url);
const sources=['vendor/d3.v7.min.js','quiz-flags-data.js','quiz-flags.js','quiz-geometry.js','quiz.js'].map(file=>readFileSync(new URL(file,root),'utf8'));
let dom;
afterEach(()=>{dom?.window.close();vi.useRealTimers();});
const polygon=(name,x)=>({type:'Feature',properties:{name},geometry:{type:'Polygon',coordinates:[[[x,0],[x,10],[x+10,10],[x+10,0],[x,0]]]}});
function setup(mode){
 vi.useFakeTimers();
 dom=new JSDOM(`<select id="quiz-mode"><option>${mode}</option></select><button id="quiz-start"></button><button id="quiz-skip"></button><svg><g id="layer"></g></svg>`,{runScripts:'outside-only',url:'http://localhost'});
 const w=dom.window;w.setTimeout=(...args)=>setTimeout(...args);w.clearTimeout=id=>clearTimeout(id);
 sources.forEach(source=>w.eval(source));
 const counties=[polygon('West',0),polygon('East',10)],states=[polygon('Texas',0)];
 const city={type:'Feature',properties:{name:'Example',scalerank:1,pop_max:500000},geometry:{type:'Point',coordinates:[5,5]}};
 const q=w.TexasQuiz,layer=w.document.querySelector('#layer'),container=w.d3.geoIdentity();
 q.init({worldData:{features:[]},citiesData:{features:[city]},usStatesData:{features:states},txCountiesData:{features:counties},quizLayer:w.d3.select(layer),clearOverlays:()=>layer.replaceChildren()});
 const publish=(dx,key,projection=container)=>q.setProjector((lon,lat)=>[lon+dx,lat],{containerProjection:projection,containerName:'Texas',viewMode:'warped',isWarpLike:true},key);
 publish(0,'initial');w.document.querySelector('#quiz-start').click();
 return {w,q,layer,publish,container,counties,states};
}
describe('quiz geographic overlay ownership',()=>{
 it('clips flat orthographic outlines and point feedback to the visible hemisphere',()=>{
  const {w,layer}=setup('flag-us-state');
  const renderer=w.TexasQuizGeometry.create(layer),projection=w.d3.geoOrthographic().scale(100).translate([150,150]);
  renderer.publish((lon,lat)=>projection([lon,lat]),null,'globe',projection);
  renderer.features([polygon('Hidden',170)],'hidden-state');
  renderer.marker([175,5],'guess');renderer.marker([0,5],'target');renderer.line([175,5],[0,5]);
  expect(layer.querySelector('.hidden-state').getAttribute('d')).toBe('');
  expect(layer.querySelector('.guess').style.display).toBe('none');expect(layer.querySelector('line').style.display).toBe('none');
  expect(layer.querySelector('.target').style.display).toBe('');
  projection.rotate([180,0]);renderer.publish((lon,lat)=>projection([lon,lat]),null,'rotated',projection);
  expect(layer.querySelector('.hidden-state').getAttribute('d')).not.toBe('');expect(layer.querySelector('.guess').style.display).toBe('');
  expect(layer.querySelector('.target').style.display).toBe('none');
 });
 it('reprojects state outlines and feedback without replacing nodes or restarting a round',()=>{
  const {q,layer,publish,w,states}=setup('flag-us-state');
  const node=layer.querySelector('path'),before=node.getAttribute('d');
  publish(100,'second');expect(layer.querySelector('path')).toBe(node);expect(node.getAttribute('d')).not.toBe(before);
  const expected=w.d3.geoPath().projection(w.d3.geoTransform({point(lon,lat){this.stream.point(lon+100,lat);}}))(states[0]);
  expect(node.getAttribute('d')).toBe(expected);
  q.handleMapClick({worldLonLat:[5,5]});const score=q.getView().scoreText;
  publish(200,'third');expect(q.getView()).toMatchObject({phase:'feedback',scoreText:score});
  expect(layer.querySelector('.quiz-us-state-target').getAttribute('d')).toContain('200');
  vi.advanceTimersByTime(1000);expect(q.getView().phase).toBe('question');
 });
 it('retains geographic city guess and line endpoints, with zero redraw on unchanged map keys',()=>{
  const {q,layer,publish,w}=setup('find-city');
  q.handleMapClick({worldLonLat:[6,5],screenXY:[999,999],zoomScale:1});
  const target=layer.querySelector('.target'),guess=layer.querySelector('.guess'),line=layer.querySelector('line');
  publish(100,'second');expect(+target.getAttribute('cx')).toBe(105);expect(+guess.getAttribute('cx')).toBe(106);
  expect(+line.getAttribute('x1')).toBe(106);expect(+line.getAttribute('x2')).toBe(105);
  const observer=new w.MutationObserver(()=>{});observer.observe(layer,{subtree:true,attributes:true,childList:true});
  publish(100,'second');expect(observer.takeRecords()).toHaveLength(0);observer.disconnect();
  w.document.querySelector('#quiz-start').click();publish(200,'third');expect(layer.childElementCount).toBe(0);
 });
 it('scores County Swap using the newly published county and preserves the scored landing during feedback',()=>{
  const {q,layer,publish,w}=setup('county-swap');
  publish(10,'east');expect(+layer.querySelector('.target').getAttribute('cx')).toBe(15);
  q.handleMapClick({containerLonLat:[15,5]});expect(q.getView().feedbackHtml).toContain('Correct.</strong> East');
  const score=q.getView().scoreText;
  publish(0,'west',w.d3.geoIdentity().translate([100,200]));
  expect(+layer.querySelector('.target').getAttribute('cx')).toBe(115);
  expect(layer.querySelector('.quiz-county-outline').getAttribute('d')).toContain('110,200');
  expect(q.getView()).toMatchObject({phase:'feedback',scoreText:score});
  vi.advanceTimersByTime(900);expect(q.getView().phase).toBe('question');
 });
 it('does not score an unresolved landing and recovers on the next valid publication',()=>{
  const {q,publish,w}=setup('county-swap');publish(100,'outside');
  q.handleMapClick({containerLonLat:[5,5]});expect(q.getView().scoreText).toContain('0/0');
  expect(q.getView().feedbackHtml).toContain('outside Texas');expect(q.getView().phase).toBe('question');
  publish(10,'inside');q.handleMapClick({containerLonLat:[15,5]});expect(q.getView().scoreText).toContain('1/1');
  q.setContext({viewMode:'flat',isWarpLike:false});expect(q.getView().active).toBe(false);
  expect(w.document.querySelector('#layer').childElementCount).toBe(0);
 });
 it('reprojects retries from city coordinates rather than reusing their old county',()=>{
  const {q,publish,w}=setup('county-swap');
  w.document.querySelector('#quiz-skip').click();vi.advanceTimersByTime(450);publish(10,'east');
  for(let i=0;i<8;i++){
   q.handleMapClick({containerLonLat:[15,5]});expect(q.getView().feedbackHtml).toContain('Correct.</strong> East');
   vi.advanceTimersByTime(900);
  }
  expect(q.getView().scoreText).toContain('8/9');
 });
});
