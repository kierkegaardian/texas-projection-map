import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import '../../cursor-readout.js';
let now,frames,next;
beforeEach(()=>{
 now=0;frames=new Map();next=0;
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});vi.spyOn(performance,'now').mockImplementation(()=>now);
 vi.stubGlobal('requestAnimationFrame',fn=>{frames.set(++next,fn);return next;});vi.stubGlobal('cancelAnimationFrame',id=>frames.delete(id));
});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
const flush=()=>{const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(now));};
const advance=ms=>{now+=ms;vi.advanceTimersByTime(ms);};
const setup=()=>{const read=vi.fn(value=>[value,value+1]),write=vi.fn();return {read,write,cursor:TexasCursorReadout.create({intervalMs:48,read,write})};};
describe('current map cursor readout',()=>{
 it('coalesces inputs and eventually publishes the final throttled input without another move',()=>{
  const s=setup();s.cursor.set(1);s.cursor.set(2);flush();expect(s.read.mock.calls).toEqual([[2]]);
  advance(20);s.cursor.set(3);s.cursor.set(4);expect(frames.size).toBe(0);advance(28);flush();expect(s.read.mock.calls).toEqual([[2],[4]]);expect(s.write).toHaveBeenLastCalledWith([4,5]);
 });
 it('cannot repopulate after leave even if an already queued frame is delivered',()=>{
  const s=setup();s.cursor.set(1);const abandoned=[...frames.values()][0];s.cursor.clear();abandoned();advance(100);flush();expect(s.read).not.toHaveBeenCalled();expect(s.write.mock.calls).toEqual([[null]]);
 });
 it('cancels a trailing timer and forgets a cleared pin across later refreshes',()=>{
  const s=setup();s.cursor.set(1);flush();advance(10);s.cursor.set(9);s.cursor.clear();s.cursor.refresh();advance(100);flush();expect(s.read.mock.calls).toEqual([[1]]);expect(s.write).toHaveBeenLastCalledWith(null);
 });
 it('holds the latest input while geometry is busy and resolves only the published state',()=>{
  let factor=1;const read=vi.fn(value=>[value*factor,0]),write=vi.fn(),cursor=TexasCursorReadout.create({intervalMs:48,read,write});
  cursor.set(2);const old=[...frames.values()][0];cursor.setBusy(true);cursor.set(3);cursor.refresh();old();flush();expect(read).not.toHaveBeenCalled();expect(write).toHaveBeenLastCalledWith(null);
  factor=4;cursor.setBusy(false);flush();expect(write).toHaveBeenLastCalledWith([12,0]);
 });
 it('resolves retained input against the latest camera on refresh without input events',()=>{
  let offset=0;const write=vi.fn(),cursor=TexasCursorReadout.create({intervalMs:48,read:value=>[value+offset,0],write});
  cursor.set(2);flush();offset=10;cursor.refresh();expect(write).toHaveBeenLastCalledWith(null);advance(48);flush();expect(write).toHaveBeenLastCalledWith([12,0]);
 });
 it('does no inverse work when there is no retained input and rejects invalid intervals',()=>{
  const s=setup();s.cursor.refresh();s.cursor.setBusy(true);s.cursor.setBusy(false);advance(100);flush();expect(s.read).not.toHaveBeenCalled();expect(frames.size).toBe(0);
  for(const intervalMs of [-1,NaN,Infinity])expect(()=>TexasCursorReadout.create({intervalMs,read:s.read,write:s.write})).toThrow('interval');
 });
});
