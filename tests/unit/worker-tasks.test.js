import {afterEach,describe,expect,it,vi} from 'vitest';
import '../../worker-tasks.js';

function setup(run) {
 const queue=[],closed=[];
 vi.stubGlobal('MessageChannel',class {
  constructor() {
   this.port1={onmessage:null,close:()=>closed.push(1)};
   this.port2={postMessage:data=>queue.push(()=>this.port1.onmessage({data})),close:()=>closed.push(2)};
  }
 });
 return {task:TexasWorkerTasks.create(run),queue,closed};
}
afterEach(()=>vi.unstubAllGlobals());

describe('cooperative worker task scheduling',()=>{
 it('coalesces requests and yields before each rescheduled slice',()=>{
  let calls=0;
  const s=setup(()=>{if(++calls<3)s.task.schedule();});
  s.task.schedule();s.task.schedule();expect(calls).toBe(0);expect(s.queue).toHaveLength(1);
  s.queue.shift()();expect(calls).toBe(1);expect(s.queue).toHaveLength(1);
  s.queue.shift()();expect(calls).toBe(2);
  s.queue.shift()();expect(calls).toBe(3);expect(s.queue).toHaveLength(0);s.task.dispose();
 });
 it('ignores a cancelled queued task without consuming its replacement',()=>{
  const run=vi.fn(),s=setup(run);s.task.schedule();s.task.cancel();s.task.schedule();
  expect(s.queue).toHaveLength(2);s.queue.shift()();expect(run).not.toHaveBeenCalled();
  s.queue.shift()();expect(run).toHaveBeenCalledTimes(1);s.task.dispose();
 });
 it('can cancel the next slice from inside the current callback',()=>{
  const run=vi.fn(()=>{s.task.schedule();s.task.cancel();}),s=setup(run);
  s.task.schedule();s.queue.shift()();s.queue.shift()();expect(run).toHaveBeenCalledTimes(1);
  s.task.schedule();s.queue.shift()();expect(run).toHaveBeenCalledTimes(2);s.task.dispose();
 });
 it('closes both ports and prevents pending or future execution after disposal',()=>{
  const run=vi.fn(),s=setup(run);s.task.schedule();s.task.dispose();s.queue.shift()();
  expect(run).not.toHaveBeenCalled();expect(s.closed).toEqual([1,2]);
  expect(()=>s.task.schedule()).toThrow('closed');
 });
});
