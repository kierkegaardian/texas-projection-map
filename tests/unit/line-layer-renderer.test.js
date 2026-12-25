import {it,expect,vi,afterEach} from 'vitest';
import '../../line-layer-renderer.js';

afterEach(()=>{vi.unstubAllGlobals();document.body.innerHTML='';});
function setup(){
 const painters=[];
 vi.stubGlobal('TexasGpuLines',{create:()=>{const p={draw:vi.fn(()=>true),dispose:vi.fn(),getState:()=>({})};painters.push(p);return p;}});
 vi.stubGlobal('getComputedStyle',()=>({stroke:'rgb(255, 128, 0)',strokeWidth:'1',strokeLinecap:'butt',strokeLinejoin:'miter',strokeDasharray:'none',opacity:'0.5',strokeOpacity:'1',vectorEffect:'non-scaling-stroke'}));
 const group=document.createElementNS('http://www.w3.org/2000/svg','g');document.body.appendChild(group);
 const onFailure=vi.fn(),renderer=TexasLineLayerRenderer.create({onFailure});renderer.setView({x:0,y:0,k:1,width:400,height:600});
 const packed={vertices:new Float32Array(),ranges:new Uint32Array(),bounds:new Float64Array(),styles:new Float32Array()};
 const state={revision:1,queue:{closed:false}},path={},features=[{}];
 const provider={prepareStrokes:vi.fn(async()=>packed),getState:()=>state};
 const paint=(owns=()=>true)=>renderer.paint(group,features,()=> 'road',provider,path,owns);
 return {group,onFailure,renderer,packed,provider,painters,paint,state,path,features};
}
it('publishes after drawing and reuses buffers for camera updates',async()=>{
 const s=setup(),old=document.createElementNS('http://www.w3.org/2000/svg','path');old.setAttribute('d','M0,0L1,1');s.group.appendChild(old);
 expect(await s.paint()).toBe(true);expect(s.group.querySelector('path')).toBe(null);
 s.renderer.setView({x:30,y:40,k:2,width:400,height:600});
 expect(s.painters[0].draw.mock.calls.map(c=>c[0])).toEqual([s.packed,s.packed]);
 expect(s.group.querySelector('foreignObject').getAttribute('transform')).toBe('translate(-15,-20) scale(0.5)');
 s.renderer.setView({x:30,y:40,k:2,width:400,height:600});expect(s.painters[0].draw).toHaveBeenCalledTimes(2);
 s.group.style.display='none';s.renderer.setView({x:50,y:60,k:2,width:400,height:600});expect(s.painters[0].draw).toHaveBeenCalledTimes(2);
 await s.paint();expect(s.painters[0].draw.mock.calls.at(-1)[1]).toMatchObject({x:50,y:60});
 expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(1);expect(s.renderer.getState().reuses).toBe(1);
});
it('ignores late loss from cleared canvases and disables on current context loss',async()=>{
 const s=setup();await s.paint();const old=s.group.querySelector('canvas');s.renderer.clear(s.group);await s.paint();
 old.dispatchEvent(new Event('webglcontextlost'));expect(s.renderer.getState().disabled).toBe(false);expect(s.onFailure).not.toHaveBeenCalled();
 s.group.querySelector('canvas').dispatchEvent(new Event('webglcontextlost'));
 expect(s.renderer.getState().disabled).toBe(true);expect(s.onFailure).toHaveBeenCalledTimes(1);expect(s.group.querySelector('canvas')).toBe(null);
});
it('rejects stale buffers without removing SVG or allocating a renderer',async()=>{
 const s=setup(),old=document.createElementNS('http://www.w3.org/2000/svg','path');s.group.appendChild(old);
 let resolve;s.provider.prepareStrokes.mockImplementation(()=>new Promise(r=>resolve=r));let owner=true;const pending=s.paint(()=>owner);
 owner=false;resolve(s.packed);expect(await pending).toBe(false);expect(old.isConnected).toBe(true);expect(s.painters).toHaveLength(0);
});
it('retains SVG on draw failure and reports one fallback request',async()=>{
 const s=setup();await s.paint();s.painters[0].draw.mockImplementation(()=>{throw Error('draw failed');});
 expect(await s.paint()).toBe(false);expect(s.onFailure).toHaveBeenCalledTimes(1);expect(s.group.querySelector('canvas')).toBe(null);
 expect(await s.paint()).toBe(false);expect(s.onFailure).toHaveBeenCalledTimes(1);s.renderer.dispose();s.renderer.dispose();
});

it('reuses only the same ordered features, projection owner and computed styles',async()=>{
 const s=setup(),a={},b={};s.features.splice(0,1,a,b);await s.paint();
 await s.paint();expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(1);
 s.features.reverse();await s.paint();expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(2);
 s.features[0]={};await s.paint();expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(3);
 s.features.pop();await s.paint();expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(4);
 s.state.revision++;await s.paint();expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(5);
 await s.renderer.paint(s.group,s.features,()=> 'road',s.provider,{},()=>true);expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(6);
 await s.paint();expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(7);
 const css=getComputedStyle();
 for(const change of [{strokeWidth:'2'},{stroke:'rgb(1, 2, 3)'},{strokeOpacity:'0.4'},{opacity:'0.7'},{vectorEffect:'none'}]){
  Object.assign(css,change);vi.stubGlobal('getComputedStyle',()=>({...css}));await s.paint();
 }
 expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(12);
 const other={...s.provider,prepareStrokes:vi.fn(async()=>s.packed)};
 await s.renderer.paint(s.group,s.features,()=> 'road',other,s.path,()=>true);expect(other.prepareStrokes).toHaveBeenCalledTimes(1);
});

it('does not reuse cleared, disposed, closed or superseded geometry',async()=>{
 const s=setup();await s.paint();expect(await s.paint(()=>false)).toBe(false);
 s.state.queue.closed=true;expect(await s.paint()).toBe(false);s.state.queue.closed=false;
 s.renderer.clear(s.group);await s.paint();expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(2);
 s.state.revision++;let resolve;s.provider.prepareStrokes.mockImplementation(()=>new Promise(r=>resolve=r));
 const pending=s.paint();s.state.revision++;resolve(s.packed);expect(await pending).toBe(false);
 s.provider.prepareStrokes.mockResolvedValue(s.packed);await s.paint();expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(4);
 s.renderer.dispose();expect(await s.paint()).toBe(false);expect(s.provider.prepareStrokes).toHaveBeenCalledTimes(4);
});
