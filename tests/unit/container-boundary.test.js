import {afterEach,describe,it,expect,vi} from 'vitest';
import '../../container-boundary.js';

afterEach(()=>vi.unstubAllGlobals());
function fixture(preferMask=true,getViewport){
 document.body.innerHTML='<svg><defs><clipPath id="container-clip"><path d="M0,0L10,0L10,10Z"/></clipPath></defs><g id="world"/><g id="ghost"/></svg>';
 const svg=document.querySelector('svg'),world=document.getElementById('world'),ghost=document.getElementById('ghost'),clip=document.querySelector('clipPath');
 svg.getBoundingClientRect=()=>({left:0,top:0,right:200,bottom:100,width:200,height:100});
 let scale=2;
 world.getScreenCTM=()=>({a:scale,b:0,c:0,d:scale,inverse:()=>({a:1/scale,b:0,c:0,d:1/scale,e:-20/scale,f:-40/scale})});
 vi.stubGlobal('DOMPoint',class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(m){return new DOMPoint(this.x*m.a+this.y*m.c+m.e,this.x*m.b+this.y*m.d+m.f);}});
 const point=vi.fn(p=>p.x>=0&&p.x<=10&&p.y>=0&&p.y<=10);
 const create=document.createElementNS.bind(document);vi.spyOn(document,'createElementNS').mockImplementation((...args)=>{const node=create(...args);if(args[1]==='path')node.isPointInFill=point;return node;});
 const controller=TexasContainerBoundary.create({svg,world,groups:[world,ghost],clip,preferMask,getViewport});controller.updatePath();controller.apply(true);
 return {svg,world,ghost,clip,controller,point,setScale:value=>{scale=value;}};
}
describe('container boundary presentation',()=>{
 it('retains full geometry and maps pointer coordinates through the current camera',()=>{
  const f=fixture();expect(f.controller.getState().backend).toBe('mask');
  expect(document.querySelector('mask path').getAttribute('d')).toBe(f.clip.firstChild.getAttribute('d'));
  expect(f.controller.containsPointer({clientX:30,clientY:50})).toBe(true);
  expect(f.point.mock.calls.at(-1)[0]).toMatchObject({x:5,y:5});
  expect(f.controller.containsPointer({clientX:45,clientY:50})).toBe(false);
  f.setScale(10);f.controller.syncViewport();
  expect(f.controller.containsPointer({clientX:70,clientY:90})).toBe(true);
  expect(f.point.mock.calls.at(-1)[0]).toMatchObject({x:5,y:5});
  expect(Number(document.querySelector('mask').getAttribute('width'))).toBeCloseTo(20.4);
 });
 it('clears all clipping for flat mode and restores local definitions for later snapshots',()=>{
  const f=fixture();f.controller.apply(false);
  for(const node of [f.world,f.ghost]){expect(node.hasAttribute('mask')).toBe(false);expect(node.hasAttribute('clip-path')).toBe(false);}
  f.clip.firstChild.setAttribute('d','M2,2L8,2L4,9Z');f.controller.updatePath();f.controller.apply(true);
  const clone=f.svg.cloneNode(true);expect(clone.querySelector('mask path').getAttribute('d')).toBe('M2,2L8,2L4,9Z');
  expect(clone.querySelector('#world').getAttribute('mask')).toBe('url(#container-alpha-mask)');
  f.controller.dispose();expect(f.svg.querySelector('mask')).toBe(null);
 });
 it('keeps native clipping for desktop/prototype and for a singular camera',()=>{
  const f=fixture(false);expect(f.world.getAttribute('clip-path')).toBe('url(#container-clip)');expect(f.world.hasAttribute('mask')).toBe(false);
  const g=fixture();g.setScale(0);g.controller.syncViewport();expect(g.controller.getState().backend).toBe('clip');expect(g.world.getAttribute('clip-path')).toBe('url(#container-clip)');
 });
});


it('publishes complete CSS clipping geometry and fill rule for transformed raster canvases',()=>{
 const f=fixture(),d='M0,0L10,0L10,10Z M2,2L3,2L2,3Z M30,30L40,30L40,40Z';
 f.clip.firstChild.setAttribute('d',d);f.clip.firstChild.style.clipRule='evenodd';f.controller.updatePath();
 expect(f.controller.getCssClip()).toBe(`path(evenodd, ${JSON.stringify(d)})`);
 f.setScale(4);f.controller.syncViewport();expect(f.controller.getCssClip()).toBe(`path(evenodd, ${JSON.stringify(d)})`);
});


it('uses the applied camera for masks without forcing SVG layout, and retains pointer hit testing',()=>{
 let view={x:20,y:40,k:2,width:200,height:100};
 const reference=fixture();
 const expected=Object.fromEntries(['x','y','width','height'].map(key=>[key,Number(reference.svg.querySelector('mask').getAttribute(key))]));
 const f=fixture(true,()=>view),mask=f.svg.querySelector('mask');
 for(const key of Object.keys(expected))expect(Number(mask.getAttribute(key))).toBeCloseTo(expected[key],10);
 const readCamera=vi.spyOn(f.world,'getScreenCTM'),readBox=vi.spyOn(f.svg,'getBoundingClientRect');
 view={...view,k:10,width:400,height:300};f.setScale(10);f.controller.syncViewport();f.controller.apply(true);f.controller.updatePath();
 expect(readCamera).not.toHaveBeenCalled();expect(readBox).not.toHaveBeenCalled();
 expect(Number(mask.getAttribute('width'))).toBeCloseTo(40.4,10);
 expect(f.controller.containsPointer({clientX:70,clientY:90})).toBe(true);
 expect(readCamera).toHaveBeenCalledOnce();
 expect(f.point.mock.calls.at(-1)[0]).toMatchObject({x:5,y:5});
});

it('falls back to native clipping for invalid explicit camera dimensions and recovers',()=>{
 let view={x:0,y:0,k:1,width:200,height:100};const f=fixture(true,()=>view);
 for(const patch of [{k:0},{k:-1},{x:NaN},{width:0},{height:Infinity},{k:Number.MIN_VALUE}]){
  const saved=view;view={...view,...patch};f.controller.syncViewport();
  expect(f.controller.getState().backend).toBe('clip');expect(f.world.hasAttribute('mask')).toBe(false);
  view=saved;f.controller.syncViewport();expect(f.controller.getState().backend).toBe('mask');
 }
});
