import {afterEach,describe,it,expect,vi} from 'vitest';
import '../../viewport-resize.js';
afterEach(()=>vi.useRealTimers());
function setup(){
 vi.useFakeTimers();let measured={width:400,height:800},current={...measured},camera=1;const pending=[];
 const restore=vi.fn(),onError=vi.fn();
 const resize=vi.fn(size=>{current={...size};return new Promise((resolve,reject)=>pending.push({resolve,reject}));});
 const controller=TexasViewportResize.create({measure:()=>measured,current:()=>current,capture:()=>camera,owns:anchor=>anchor===camera,resize,restore,onError});
 return {controller,resize,restore,onError,pending,setSize:size=>{measured=size;controller.notify();},move:()=>++camera};
}
describe('viewport resize ownership',()=>{
 it('skips unchanged and zero sizes and coalesces changing sizes',async()=>{
  const f=setup();f.controller.notify();f.setSize({width:0,height:0});await vi.advanceTimersByTimeAsync(100);expect(f.resize).not.toHaveBeenCalled();
  f.setSize({width:500,height:800});await vi.advanceTimersByTimeAsync(40);f.setSize({width:600,height:800});await vi.advanceTimersByTimeAsync(79);expect(f.resize).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);expect(f.resize).toHaveBeenCalledExactlyOnceWith({width:600,height:800});f.pending[0].resolve(true);await Promise.resolve();expect(f.restore).toHaveBeenCalledExactlyOnceWith(1,{width:600,height:800});
 });
 it('retains the original anchor across in-flight sizes and ignores stale completion',async()=>{
  const f=setup();f.setSize({width:500,height:800});await vi.advanceTimersByTimeAsync(80);f.setSize({width:600,height:800});await vi.advanceTimersByTimeAsync(80);
  f.pending[0].resolve(true);await Promise.resolve();expect(f.restore).not.toHaveBeenCalled();f.pending[1].resolve(true);await Promise.resolve();expect(f.restore).toHaveBeenCalledExactlyOnceWith(1,{width:600,height:800});
 });
 it('never overwrites a camera changed while the new geometry is pending',async()=>{
  const f=setup();f.setSize({width:500,height:800});await vi.advanceTimersByTimeAsync(80);f.move();f.pending[0].resolve(true);await Promise.resolve();expect(f.restore).not.toHaveBeenCalled();
 });
 it('captures the latest camera when it changes before the coalesced resize starts',async()=>{
  const f=setup();f.setSize({width:500,height:800});f.move();await vi.advanceTimersByTimeAsync(80);f.pending[0].resolve(true);await Promise.resolve();expect(f.restore).toHaveBeenCalledExactlyOnceWith(2,{width:500,height:800});
 });
 it('retries a failed resize at the same dimensions and cancels work when hidden',async()=>{
  const f=setup();f.setSize({width:500,height:800});await vi.advanceTimersByTimeAsync(80);f.pending[0].resolve(false);await Promise.resolve();
  f.controller.notify();await vi.advanceTimersByTimeAsync(80);expect(f.resize).toHaveBeenCalledTimes(2);f.pending[1].resolve(true);await Promise.resolve();
  f.setSize({width:600,height:800});f.setSize({width:0,height:0});await vi.advanceTimersByTimeAsync(100);expect(f.resize).toHaveBeenCalledTimes(2);
 });
 it('cancels queued work and restoration on disposal and reports current failures',async()=>{
  const f=setup();f.setSize({width:500,height:800});await vi.advanceTimersByTimeAsync(80);f.pending[0].reject(new Error('render failed'));await Promise.resolve();expect(f.onError).toHaveBeenCalledOnce();
  f.setSize({width:600,height:800});await vi.advanceTimersByTimeAsync(80);f.controller.dispose();f.pending[1].resolve(true);await Promise.resolve();expect(f.restore).not.toHaveBeenCalled();f.setSize({width:700,height:800});await vi.advanceTimersByTimeAsync(100);expect(f.resize).toHaveBeenCalledTimes(2);
 });
});
