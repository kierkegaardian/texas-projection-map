// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import '../../compare-divider.js';
afterEach(()=>vi.unstubAllGlobals());
function fixture(){
 const map=document.createElement('div'),handle=document.createElement('div');map.append(handle);document.body.replaceChildren(map);
 map.getBoundingClientRect=()=>({left:100,width:1000});handle.setPointerCapture=vi.fn();
 const frames=new Map();let id=0;
 vi.stubGlobal('requestAnimationFrame',fn=>{frames.set(++id,fn);return id;});vi.stubGlobal('cancelAnimationFrame',n=>frames.delete(n));
 let split=.5;const onSplit=vi.fn(value=>{split=value;}),onStart=vi.fn(),onStop=vi.fn(),control=TexasCompareDivider.create({map,handle,getSplit:()=>split,onSplit,onStart,onStop});
 const event=(type,x,pointerId=1,button=0)=>{const e=new Event(type);Object.assign(e,{clientX:x,pointerId,button});handle.dispatchEvent(e);};
 const tick=()=>{const todo=[...frames.values()];frames.clear();todo.forEach(fn=>fn());};
 return{event,tick,frames,onSplit,onStart,onStop,control,handle};
}
describe('compare divider pointer lifecycle',()=>{
 it('coalesces movement without committing, then uses the release coordinate and commits once',()=>{
  const f=fixture();f.event('pointerdown',300);f.event('pointermove',400);f.event('pointermove',500);expect(f.frames.size).toBe(1);f.tick();expect(f.onSplit).toHaveBeenLastCalledWith(.4);expect(f.onStop).not.toHaveBeenCalled();
  f.event('pointermove',600);f.event('pointerup',850);expect(f.onSplit).toHaveBeenLastCalledWith(.75);expect(f.frames.size).toBe(0);expect(f.onStop).toHaveBeenCalledTimes(1);
  f.event('lostpointercapture',0);f.tick();expect(f.onStop).toHaveBeenCalledTimes(1);
 });
 it('ignores secondary pointers and cancels at the last valid position, not cancellation coordinates',()=>{
  const f=fixture();f.event('pointerdown',300);f.event('pointerdown',800,2);f.event('pointermove',950,2);f.event('pointerup',950,2);expect(f.onStart).toHaveBeenCalledTimes(1);expect(f.onStop).not.toHaveBeenCalled();
  f.event('pointermove',700);f.event('pointercancel',0);expect(f.onSplit).toHaveBeenLastCalledWith(.6);expect(f.onStop).toHaveBeenCalledTimes(1);
  f.event('pointerdown',200);f.event('pointermove',5000);f.event('lostpointercapture',0);expect(f.onSplit).toHaveBeenLastCalledWith(.88);expect(f.onStop).toHaveBeenCalledTimes(2);
 });
 it('removes callbacks and pending frames on disposal',()=>{
  const f=fixture();f.event('pointerdown',300);f.control.dispose();f.tick();f.event('pointermove',700);f.event('pointerup',700);expect(f.onSplit).not.toHaveBeenCalled();expect(f.onStop).not.toHaveBeenCalled();expect(f.frames.size).toBe(0);
 });
 it('moves by keyboard steps and commits each completed key press',()=>{
  const f=fixture();
  const right=new KeyboardEvent('keydown',{key:'ArrowRight',cancelable:true});
  expect(f.handle.dispatchEvent(right)).toBe(false);
  expect(f.onSplit).toHaveBeenLastCalledWith(.52);
  f.handle.dispatchEvent(new KeyboardEvent('keydown',{key:'End',cancelable:true}));
  expect(f.onSplit).toHaveBeenLastCalledWith(.88);
  f.handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',cancelable:true}));
  expect(f.onSplit).toHaveBeenLastCalledWith(.88);
  expect(f.onStop).toHaveBeenCalledTimes(3);
  f.control.dispose();
  f.handle.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',cancelable:true}));
  expect(f.onStop).toHaveBeenCalledTimes(3);
 });
});
