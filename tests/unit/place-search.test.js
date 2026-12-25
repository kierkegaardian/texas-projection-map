import {beforeEach,describe,it,expect,vi} from 'vitest';
import '../../place-search.js';
let input,list,status,retry,workers,selected,search,intent,ready;
const paris={kind:'city',name:'Paris',country:'France',label:'Paris — France',lon:2.35,lat:48.86};
const type=value=>{input.value=value;input.dispatchEvent(new Event('input'));};
beforeEach(()=>{
 document.body.innerHTML='<input id="q"><datalist id="l"></datalist><div id="s"></div><button id="r" hidden></button>';
 input=document.getElementById('q');list=document.getElementById('l');status=document.getElementById('s');retry=document.getElementById('r');workers=[];selected=[];
 intent=0;ready=true;
 search=TexasPlaceSearch.create({input,list,status,retry,countries:['France','Brazil'],getIntent:()=>intent,isReady:()=>ready,onSelect:place=>{selected.push(place);return true;},workerFactory:()=>{
  const w={messages:[],postMessage(m){this.messages.push(m);},terminate:vi.fn()};workers.push(w);return w;
 }});
});
describe('latest offline place search',()=>{
 it('does not auto-center a late city reply after the requested projection failed',()=>{
  ready=false;type('Paris');const w=workers[0],id=w.messages[0].id;ready=true;search.mapReady(true);
  w.onmessage({data:{type:'results',id,places:[paris],exact:paris,total:1}});
  expect(selected).toHaveLength(0);expect(status.textContent).toContain('Choose');type(paris.label);expect(selected).toEqual([paris]);search.dispose();
 });
 it('centers the latest selection only after the requested map is ready',()=>{
  ready=false;type('France');expect(selected).toHaveLength(0);expect(status.textContent).toContain('Waiting');
  type('Brazil');ready=true;search.mapReady();expect(selected.map(p=>p.name)).toEqual(['Brazil']);search.dispose();
 });
 it('drops a waiting selection after newer map intent or a failed projection',()=>{
  ready=false;type('France');++intent;ready=true;search.mapReady();expect(selected).toHaveLength(0);expect(status.textContent).toContain('Choose');
  ready=false;type('Brazil');ready=true;search.mapReady(true);expect(selected).toHaveLength(0);expect(status.textContent).toContain('failed');search.dispose();
 });
 it('keeps suggestions without moving a newer map view, then honors an explicit selection',()=>{
  type('Paris');const w=workers[0],id=w.messages[0].id;++intent;
  w.onmessage({data:{type:'results',id,places:[paris],exact:paris,total:1}});
  expect(selected).toHaveLength(0);expect(list.firstChild.value).toBe(paris.label);expect(status.textContent).toContain('Choose');
  type(paris.label);expect(selected).toEqual([paris]);search.dispose();
 });
 it('matches countries without starting a worker and ignores a late city reply',()=>{
  type('France');expect(workers.length).toBe(0);expect(selected[0].name).toBe('France');
  type('Paris');const w=workers[0],id=w.messages[0].id;type('Brazil');
  w.onmessage({data:{type:'results',id,places:[paris],exact:paris,total:1}});
  expect(selected.map(p=>p.name)).toEqual(['France','Brazil']);expect(status.textContent).toContain('Brazil');search.dispose();
 });
 it('selects a unique city after load and a qualified ambiguous result from the datalist',()=>{
  type('Paris');const w=workers[0],id=w.messages[0].id;
  w.onmessage({data:{type:'results',id,places:[paris],exact:null,total:2}});expect(selected).toHaveLength(0);
  expect(list.firstChild.value).toBe(paris.label);type(paris.label);expect(selected).toEqual([paris]);search.dispose();
 });
 it('offers explicit retry after a data error and drops superseded errors',()=>{
  type('Paris');const w=workers[0],id=w.messages[0].id;w.onmessage({data:{type:'error',id}});
  expect(retry.hidden).toBe(false);retry.click();expect(w.messages.length).toBe(2);
  w.onmessage({data:{type:'results',id:w.messages[1].id,places:[paris],exact:paris,total:1}});
  expect(retry.hidden).toBe(true);expect(selected).toEqual([paris]);
  w.onmessage({data:{type:'error',id}});expect(retry.hidden).toBe(true);search.dispose();
 });
 it('does not overwrite an immediate country result when the background worker crashes',()=>{
  type('Paris');const w=workers[0];type('France');w.onerror({preventDefault:()=>{}});
  expect(status.textContent).toContain('France');expect(retry.hidden).toBe(true);expect(w.terminate).toHaveBeenCalled();search.dispose();
 });
});
