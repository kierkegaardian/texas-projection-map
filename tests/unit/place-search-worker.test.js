// @vitest-environment node
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {describe,it,expect} from 'vitest';

const root=new URL('../../',import.meta.url);
function worker({fail=false,hold=false}={}){
 const replies=[],requests=[];let release;
 const gate=hold?new Promise(resolve=>{release=resolve;}):Promise.resolve();
 const context=createContext({fetch:async path=>{
  requests.push(path);await gate;
  if(fail)return {ok:false,status:503};
  return {ok:true,json:async()=>JSON.parse(readFileSync(new URL(path,root),'utf8'))};
 },postMessage:reply=>replies.push(structuredClone(reply))});
 context.self=context;
 context.importScripts=(...files)=>files.forEach(file=>runInContext(readFileSync(new URL(file,root),'utf8'),context,{filename:file}));
 context.importScripts('place-search-worker.js');
 return {requests,replies,send:(id,query)=>context.onmessage({data:{id,query}}),release:()=>release(),recover:()=>{fail=false;}};
}
describe('production city search worker',()=>{
 it('loads lazily, shares the index, and publishes only the latest query with bounded results',async()=>{
  const w=worker({hold:true});expect(w.requests).toHaveLength(0);
  const first=w.send(1,'London'),second=w.send(2,'São Paulo');expect(w.requests).toHaveLength(2);w.release();
  await Promise.all([first,second]);expect(w.replies).toHaveLength(1);
  expect(w.replies[0]).toMatchObject({id:2,type:'results',exact:{name:'São Paulo'}});
  await w.send(3,'London');const london=w.replies.at(-1);expect(london.exact).toBeNull();expect(london.total).toBeGreaterThan(1);
  const choice=london.places.find(p=>p.country==='United Kingdom');expect(choice).toBeTruthy();
  await w.send(4,choice.label);expect(w.replies.at(-1).exact).toEqual(choice);
  await w.send(5,'an');expect(w.replies.at(-1).places).toHaveLength(20);expect(w.replies.at(-1).total).toBeGreaterThan(20);
  expect(w.requests).toHaveLength(2);
 });
 it('reports unavailable bundled data and retries without caching the failure',async()=>{
  const w=worker({fail:true});await w.send(1,'Uvalde');expect(w.replies[0]).toMatchObject({id:1,type:'error'});
  w.recover();await w.send(2,'Uvalde');expect(w.replies[1]).toMatchObject({id:2,type:'results',exact:{name:'Uvalde'}});
  expect(w.requests).toHaveLength(4);
 });
});
