import {describe,expect,it,vi} from 'vitest';
import '../../path-cache.js';

describe('published country geometry ownership',()=>{
 it('reuses appearance-only updates but follows mutable projection invalidation and worker seeding',()=>{
  const cache=window.TexasPathCache.create(),binding=window.TexasPathCache.createBinding();
  const feature={},features=[feature],node=document.createElementNS('http://www.w3.org/2000/svg','path');
  let value='old';const path=()=>value;
  const publish=vi.fn(outline=>node.setAttribute('d',outline(feature)));
  binding.render(cache.get(path),features,publish);binding.render(cache.get(path),features,publish);
  expect(publish).toHaveBeenCalledTimes(1);expect(node.getAttribute('d')).toBe('old');
  value='new';cache.invalidate(path);binding.render(cache.get(path),features,publish);
  expect(node.getAttribute('d')).toBe('new');
  cache.seed(path,features,['worker']);binding.render(cache.get(path),features,publish);
  expect(node.getAttribute('d')).toBe('worker');expect(publish).toHaveBeenCalledTimes(3);
 });
 it('publishes preview-to-full and flat-to-warp changes, with independent comparison state',()=>{
  const main=window.TexasPathCache.createBinding(),compare=window.TexasPathCache.createBinding();
  const full=[{}],preview=[{}],flat=()=>'',warp=()=>'';
  const mainDraw=vi.fn(),compareDraw=vi.fn();
  main.render(flat,full,mainDraw);compare.render(flat,full,compareDraw);
  main.render(flat,preview,mainDraw);main.render(flat,full,mainDraw);main.render(warp,full,mainDraw);
  compare.render(flat,full,compareDraw);
  expect(mainDraw).toHaveBeenCalledTimes(4);expect(compareDraw).toHaveBeenCalledTimes(1);
 });
 it('repaints after failed partial publication even when returning to the former projection',()=>{
  const binding=window.TexasPathCache.createBinding(),features=[{}],old=()=>'',next=()=>'';
  const draw=vi.fn();binding.render(old,features,draw);
  expect(()=>binding.render(next,features,()=>{throw Error('partial write');})).toThrow('partial write');
  binding.render(old,features,draw);expect(draw).toHaveBeenCalledTimes(2);
  binding.clear();binding.render(old,features,draw);expect(draw).toHaveBeenCalledTimes(3);
 });
});
