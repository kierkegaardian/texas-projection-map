// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import '../../quiz-flags-data.js';
import '../../quiz-flags.js';
const root=new URL('../../',import.meta.url);
describe('offline quiz flag clues',()=>{
 it('resolves every bundled country and state to its recorded local asset',()=>{
  const manifest=JSON.parse(readFileSync(new URL('data/flags/manifest.json',root),'utf8'));
  for(const [file,key,resolve] of [['world.json','countries',TexasQuizFlags.country],['states.json','states',TexasQuizFlags.state]]){
   const features=JSON.parse(readFileSync(new URL(file,root),'utf8')).features;
   for(const feature of features){
    const asset=resolve(feature),expected=manifest[key].find(entry=>entry.name===feature.properties.name);
    expect(asset).toBe(expected.file);expect(asset).toMatch(/^data\/flags\//);
    if(key==='states')expect(TexasQuizFlags.stateCode(feature)).toBe(expected.code);
   }
  }
  for(const [name,code] of [['Germany','de'],['Vanuatu','vu'],['Yemen','ye'],['Zimbabwe','zw']])expect(TexasQuizFlags.country({properties:{name}})).toBe(`data/flags/${code}.png`);
  expect(TexasQuizFlags.country({id:'-99',properties:{name:'Northern Cyprus'}})).toBe('data/flags/region-northern-cyprus.svg');
  expect(TexasQuizFlags.country({id:'-99',properties:{name:'Somaliland'}})).toBe('data/flags/region-somaliland.svg');
  expect(TexasQuizFlags.country({properties:{name:'constructor'}})).toBeNull();
 });
 it('does not let an old image failure erase the next question clue',()=>{
  const dom=new JSDOM();globalThis.document=dom.window.document;
  const Event=dom.window.Event;
  try{
  const panel=document.createElement('div');
  TexasQuizFlags.render(panel,'data/flags/fr.png','France','flag');const old=panel.querySelector('img');
  TexasQuizFlags.render(panel,'data/flags/us.png','USA','flag');const current=panel.querySelector('img');
  old.dispatchEvent(new Event('error'));expect(panel.querySelector('img')).toBe(current);
  TexasQuizFlags.render(panel,'data/flags/us.png','USA','flag');expect(panel.querySelector('img')).toBe(current);
  current.dispatchEvent(new Event('error'));expect(panel.textContent).toContain('Skip this question');expect(panel.querySelector('img')).toBeNull();
  TexasQuizFlags.render(panel,'','','');expect(panel.textContent).toBe('');expect(panel.classList.contains('visible')).toBe(false);
  }finally{delete globalThis.document;dom.window.close();}
 });
});
