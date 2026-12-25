import {describe,it,expect,vi} from 'vitest';
import '../../city-data.js';
const city=(name='Town',lon=10)=>({type:'Feature',properties:{name},geometry:{type:'Point',coordinates:[lon,20]}});
const collection=(features)=>({type:'FeatureCollection',features});
describe('lazy city data',()=>{
 it('does no initial work, shares one load, merges custom places once and retains the ready result',async()=>{
  const base=vi.fn(async()=>collection([city()])),custom=vi.fn(()=>collection([city(),city('Other')]));
  const loader=TexasCityData.create(base,custom);expect(base).not.toHaveBeenCalled();
  const [a,b]=await Promise.all([loader.load(),loader.load()]);expect(a).toBe(b);expect(a.features.length).toBe(2);
  expect(await loader.load()).toBe(a);expect(base).toHaveBeenCalledTimes(1);expect(custom).toHaveBeenCalledTimes(1);
 });
 it('retries a failed load without caching an empty success',async()=>{
  const base=vi.fn().mockRejectedValueOnce(new Error('offline file unavailable')).mockResolvedValue(collection([city()]));
  const loader=TexasCityData.create(base,()=>collection([]));await expect(loader.load()).rejects.toThrow('unavailable');
  expect((await loader.load()).features.length).toBe(1);expect(base).toHaveBeenCalledTimes(2);
 });
 it('rejects malformed feature coordinates',()=>{
  expect(()=>TexasCityData.merge(collection([city('Invalid',200)]),collection([]))).toThrow('Invalid city feature');
 });
});
