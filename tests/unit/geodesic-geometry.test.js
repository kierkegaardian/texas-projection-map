// @vitest-environment node
import {afterEach,describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const root=new URL('../../',import.meta.url);
const sources=['vendor/d3.v7.min.js','geodesic-geometry.js','geodesic-tools.js'].map(file=>readFileSync(new URL(file,root),'utf8'));
let dom;
afterEach(()=>dom?.window.close());
function setup(){
 dom=new JSDOM('<svg><g id="layer"></g></svg><div id="readout"></div>',{runScripts:'outside-only'});
 const w=dom.window;sources.forEach(source=>w.eval(source));
 const geo=w.TexasGeodesic,layer=w.document.querySelector('#layer'),readout=w.document.querySelector('#readout');
 geo.init({layer:w.d3.select(layer),readoutEl:readout});geo.setEnabled(true);
 const publish=projection=>geo.setProjector((lon,lat)=>projection([lon,lat]),projection);
 const choose=(a,b)=>{geo.clear();geo.handleMapClick({worldLonLat:a});geo.handleMapClick({worldLonLat:b});};
 return{w,geo,layer,readout,publish,choose};
}
describe('distance overlay projection clipping',()=>{
 it('splits short date-line routes at both map edges instead of drawing across the map',()=>{
  const {w,layer,publish,choose,readout}=setup();
  publish(w.d3.geoEquirectangular().scale(100).translate([350,200]));choose([160,10],[-160,10]);
  expect(layer.querySelectorAll('circle')).toHaveLength(2);
  const paths=[...layer.querySelectorAll('path')];expect(paths).toHaveLength(2);
  for(const path of paths){
   const parts=path.getAttribute('d').split('M').filter(Boolean);expect(parts).toHaveLength(2);
   for(const part of parts){
    const x=[...part.matchAll(/(?:^|L)([-\d.]+),[-\d.]+/g)].map(m=>Number(m[1]));
    expect(Math.max(...x)-Math.min(...x)).toBeLessThan(40);
   }
  }
  expect(readout.textContent).toContain('Great-circle: 4377.4 km');
  expect(readout.textContent).toContain('Rhumb: 4380.2 km');
 });
 it('hides back-hemisphere endpoints and routes, then restores them without changing the measurement',()=>{
  const {w,geo,layer,readout,publish,choose}=setup();
  const globe=w.d3.geoOrthographic().scale(100).translate([150,150]);
  publish(globe);choose([160,10],[-160,10]);const text=readout.textContent;
  expect(layer.childElementCount).toBe(0);
  globe.rotate([180,0]);publish(globe);
  expect(layer.querySelectorAll('circle')).toHaveLength(2);expect(layer.querySelectorAll('path')).toHaveLength(2);
  expect(readout.textContent).toBe(text);
  geo.setProjector((lon,lat)=>[lon+200,100-lat]);
  expect(layer.querySelectorAll('circle')).toHaveLength(2);expect(layer.querySelectorAll('path')).toHaveLength(2);
  expect(readout.textContent).toBe(text);
  geo.clear();expect(layer.childElementCount).toBe(0);expect(readout.textContent).toContain('Click two points');
 });
 it('clips a crossing route at the horizon and follows rotated map seams',()=>{
  const {w,layer,publish,choose}=setup();
  publish(w.d3.geoOrthographic().scale(100).translate([150,150]));choose([0,0],[120,0]);
  expect(layer.querySelectorAll('circle')).toHaveLength(1);
  for(const path of layer.querySelectorAll('path')){
   const numbers=path.getAttribute('d').match(/[-\d.]+/g).map(Number);
   expect(numbers.at(-2)).toBeCloseTo(250,2);expect(numbers.at(-1)).toBeCloseTo(150,2);
  }
  publish(w.d3.geoEquirectangular().rotate([90,0]).scale(100).translate([350,200]));choose([80,10],[100,10]);
  for(const path of layer.querySelectorAll('path'))expect(path.getAttribute('d').match(/M/g)).toHaveLength(2);
 });
});
