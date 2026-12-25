// @vitest-environment node
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {describe,it,expect,vi} from 'vitest';
const source=readFileSync(new URL('../../startup.js',import.meta.url),'utf8');
function start(fetch){
 const workers=[];
 class Worker extends EventTarget {
  constructor(path){super();this.path=path;this.onerror=null;workers.push(this);}
  dispatchEvent(event){this.onerror?.(event);return super.dispatchEvent(event);}
 }
 class ErrorEvent extends Event{constructor(type,options){super(type,options);this.message=options.message;}}
 const realm=createContext({fetch,Worker,ErrorEvent});runInContext(source,realm);
 return {startup:realm.TexasStartup,workers,ErrorEvent};
}
describe('early required startup work',()=>{
 it('starts all core requests and one projection worker before consumers arrive',async()=>{
  const fetch=vi.fn(async path=>({ok:true,json:async()=>({path})}));const {startup,workers}=start(fetch);
  expect(fetch.mock.calls.map(([path])=>path)).toEqual(['texas.json','world.json','states.json']);
  expect(workers.map(w=>w.path)).toEqual(['projection-worker.js']);
  const first=startup.loadData('world.json');expect(startup.loadData('world.json')).toBe(first);
  expect(await first).toEqual({path:'world.json'});expect(fetch).toHaveBeenCalledTimes(3);
 });
 it('retains a failed prefetch for bootstrap fallback instead of hiding it as successful data',async()=>{
  const {startup}=start(async path=>({ok:path!=='world.json',status:503,json:async()=>({path})}));
  await expect(startup.loadData('world.json')).rejects.toThrow('world.json HTTP 503');
  expect(startup.dataErrors.get('world.json').message).toBe('world.json HTTP 503');
 });
 it('replays an early worker error to the permanent handler and keeps later errors direct',()=>{
  const {startup,ErrorEvent}=start(async()=>({ok:true,json:async()=>({})}));
  const early=new ErrorEvent('error',{message:'worker load failed',cancelable:true});startup.worker.dispatchEvent(early);expect(early.defaultPrevented).toBe(true);
  const permanent=vi.fn(event=>event.preventDefault());startup.worker.onerror=permanent;
  startup.connectWorker();expect(permanent).toHaveBeenCalledTimes(1);expect(permanent.mock.calls[0][0].message).toBe('worker load failed');
  startup.worker.dispatchEvent(new ErrorEvent('error',{message:'later failure',cancelable:true}));expect(permanent).toHaveBeenCalledTimes(2);
  expect(()=>startup.connectWorker()).toThrow('already connected');
 });
 it('allows a recovered optional dataset to be fetched after an initial failure',async()=>{
  let attempts=0;
  const {startup}=start(async path=>({ok:path!=='tx_counties.json'||++attempts>1,status:503,json:async()=>({path})}));
  await expect(startup.loadData('tx_counties.json')).rejects.toThrow('HTTP 503');
  await expect(startup.loadData('tx_counties.json')).resolves.toEqual({path:'tx_counties.json'});
  expect(attempts).toBe(2);
 });
});
