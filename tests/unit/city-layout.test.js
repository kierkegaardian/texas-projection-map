import {describe,it,expect} from 'vitest';
import '../../city-layout.js';
const view={x:0,y:0,k:1,width:400,height:300};
const city=(name,x,y,rank=1)=>({feature:{properties:{name,scalerank:rank,pop_max:100}},x,y});
const measure=text=>text.length*7;
const layout=(points,v=view)=>TexasCityLayout.layout(points,v,measure);
const overlaps=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
describe('screen-space city layout',()=>{
 it('keeps the highest ranked city in a crowded area regardless of source order',()=>{
  const a=city('Minor',100,100,8),b=city('Capital',104,102,0);
  expect(layout([a,b]).markers).toEqual([b]);expect(layout([b,a]).markers).toEqual([b]);
 });
 it('reveals nearby cities as zoom increases and culls offscreen coordinates',()=>{
  const points=[city('A',100,100),city('B',104,100),city('Outside',1000,1000)];
  expect(layout(points).markers.length).toBe(1);
  expect(layout(points,{...view,k:8,x:-700,y:-700}).markers.length).toBe(2);
  expect(layout(points,{...view,x:-1000,y:-1000}).markers.map(c=>c.feature.properties.name)).toEqual(['Outside']);
 });
 it('places bounded labels inside the viewport without collisions or covering markers',()=>{
  const points=Array.from({length:1000},(_,i)=>city('City '+i,8+(i%40)*10,8+Math.floor(i/40)*10,i%9));
  const result=layout(points);expect(result.labels.length).toBeGreaterThan(0);expect(result.labels.length).toBeLessThanOrEqual(10);
  for(const [i,label] of result.labels.entries()){
   const box=label.box;expect(box.x).toBeGreaterThanOrEqual(4);expect(box.x+box.width).toBeLessThanOrEqual(view.width-4);
   expect(box.y).toBeGreaterThanOrEqual(4);expect(box.y+box.height).toBeLessThanOrEqual(view.height-4);
   expect(result.labels.slice(i+1).some(b=>overlaps(box,b.box))).toBe(false);
   expect(result.markers.some(p=>overlaps(box,{x:p.x-4,y:p.y-4,width:8,height:8}))).toBe(false);
  }
 });
 it('converts label positions back to map coordinates under pan and zoom',()=>{
  const v={...view,k:4,x:-250,y:-260},result=layout([city('Place',100,100)],v);
  const l=result.labels[0];expect(l.labelX*v.k+v.x).toBeCloseTo(l.box.x+2);
  expect(l.labelY*v.k+v.y).toBeCloseTo(l.box.y+12);
 });
 it('omits labels that cannot fit and rejects invalid projected points',()=>{
  const result=layout([city('Long'.repeat(40),50,50),city('Invalid',NaN,10)]);
  expect(result.markers.length).toBe(1);expect(result.labels.length).toBe(0);
 });
 it('keeps text outside reserved map controls and restores it when space opens',()=>{
  const points=[city('Place',100,100)],blocked=[{x:0,y:0,width:400,height:300}];
  expect(TexasCityLayout.layout(points,view,measure,blocked).labels).toHaveLength(0);
  const right=[{x:105,y:70,width:120,height:60}];
  const labels=TexasCityLayout.layout(points,view,measure,right).labels;
  expect(labels).toHaveLength(1);expect(overlaps(labels[0].box,right[0])).toBe(false);
  expect(layout(points).labels[0].box.x).toBeGreaterThan(labels[0].box.x);
 });
});
