import {describe,it,expect} from 'vitest';
import '../../map-request.js';

describe('requested versus published map',()=>{
 it('settles replaced callers without allowing an older container to publish',async()=>{
  const requests=TexasMapRequest.create();
  const a=requests.replace({name:'Texas'}),b=requests.replace({name:'France'});
  expect(await a.completion).toBe(false);expect(requests.published()).toBe(0);
  expect(requests.publish(a.revision)).toBe(false);
  expect(requests.current()).toBe(b);expect(requests.publish(b.revision)).toBe(true);
  expect(await b.completion).toBe(true);expect(requests.published()).toBe(b.revision);
 });
 it('leaves publication unchanged on failure and permits a later request',async()=>{
  const requests=TexasMapRequest.create(),a=requests.replace({name:'Texas'});
  requests.publish(a.revision);const b=requests.replace({name:'France'});requests.fail();
  expect(await b.completion).toBe(false);expect(requests.published()).toBe(a.revision);
  const c=requests.replace({name:'Canada'});requests.publish(c.revision);
  expect(await c.completion).toBe(true);
 });
});

it('refreshes pending dimensions without settling the original caller or publishing an old size',async()=>{
 const requests=TexasMapRequest.create(),original=requests.replace({name:'Texas'});let completed=false;original.completion.then(()=>{completed=true;});
 const resized=requests.refresh();await Promise.resolve();expect(completed).toBe(false);expect(resized.completion).toBe(original.completion);
 expect(requests.publish(original.revision)).toBe(false);expect(requests.publish(resized.revision)).toBe(true);expect(await original.completion).toBe(true);
});
it('creates a new completion when refreshing an already published or failed request',async()=>{
 const requests=TexasMapRequest.create(),original=requests.replace({name:'Texas'});requests.publish(original.revision);
 const resized=requests.refresh();expect(resized.completion).not.toBe(original.completion);expect(resized.pending()).toBe(true);requests.fail();expect(await resized.completion).toBe(false);
 const retry=requests.refresh();expect(retry.completion).not.toBe(resized.completion);expect(retry.pending()).toBe(true);requests.publish(retry.revision);expect(await retry.completion).toBe(true);
});
it('explicit container replacement still cancels callers across pending resize revisions',async()=>{
 const requests=TexasMapRequest.create(),original=requests.replace({name:'Texas'}),resized=requests.refresh(),latest=requests.replace({name:'France'});
 expect(await original.completion).toBe(false);expect(await resized.completion).toBe(false);expect(requests.publish(resized.revision)).toBe(false);requests.publish(latest.revision);expect(await latest.completion).toBe(true);
});
