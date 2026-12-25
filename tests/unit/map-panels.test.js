import {afterEach,describe,it,expect,vi} from 'vitest';
import '../../map-panels.js';

afterEach(()=>{vi.unstubAllGlobals();document.body.replaceChildren();});
function setup(compact){
 const listeners=new Set();const media={matches:compact,addEventListener:(_,fn)=>listeners.add(fn),removeEventListener:(_,fn)=>listeners.delete(fn)};
 vi.stubGlobal('matchMedia',()=>media);
 const host=document.createElement('div');host.id='information';host.innerHTML='<p>Original information</p>';document.body.append(host);
 const panel=TexasMapPanels.create({host,label:'Map information'});
 return{host,panel,button:host.querySelector('button'),content:host.querySelector('.map-panel-content'),resize:value=>{media.matches=value;listeners.forEach(fn=>fn());},listeners};
}
describe('map information disclosures',()=>{
 it('starts short screens collapsed and retains keyboard focus and expansion across content updates',()=>{
  const f=setup(true);expect(f.button.getAttribute('aria-expanded')).toBe('false');expect(f.content.hidden).toBe(true);
  f.button.focus();f.button.click();f.panel.setContent('<p>Updated inspection</p>');f.panel.setLabel('Lesson · Map setup changed',true);
  expect(f.button.getAttribute('aria-expanded')).toBe('true');expect(f.content.hidden).toBe(false);
  expect(document.activeElement).toBe(f.button);expect(f.button.getAttribute('aria-controls')).toBe(f.content.id);
  expect(f.button.textContent).toContain('Map setup changed');expect(f.button.classList.contains('notice-warning')).toBe(true);
 });
 it('remembers disclosure choices independently across rotation and removes its listeners on disposal',()=>{
  const f=setup(false);expect(f.content.hidden).toBe(false);f.button.click();
  f.resize(true);expect(f.content.hidden).toBe(true);f.button.click();
  f.resize(false);expect(f.content.hidden).toBe(true);f.resize(true);expect(f.content.hidden).toBe(false);
  f.panel.dispose();expect(f.listeners.size).toBe(0);expect(f.host.textContent).toBe('Original information');expect(f.host.querySelector('button')).toBe(null);
 });
});
