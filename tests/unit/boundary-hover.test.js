import {describe,it,expect,vi} from 'vitest';
import '../../boundary-hover.js';

describe('masked feature hover',()=>{
 it('exits and re-enters the same element across the boundary without repeating entry work',()=>{
  const enter=vi.fn(),move=vi.fn(),leave=vi.fn(),node=document.createElement('div'),feature={id:1};
  const hover=TexasBoundaryHover.create({contains:e=>e.clientX>=10,enter,move,leave});
  const event=x=>new MouseEvent('mousemove',{clientX:x});
  hover.move(event(12),feature,node);hover.move(event(13),feature,node);
  expect(enter).toHaveBeenCalledTimes(1);expect(move).toHaveBeenCalledTimes(2);
  hover.move(event(9),feature,node);hover.move(event(8),feature,node);
  expect(leave).toHaveBeenCalledTimes(1);expect(move).toHaveBeenCalledTimes(2);
  hover.move(event(11),feature,node);expect(enter).toHaveBeenCalledTimes(2);
  hover.clear();hover.clear();expect(leave).toHaveBeenCalledTimes(2);
 });
 it('invalidates the prior feature before a new feature begins and ignores unrelated exits',()=>{
  const calls=[],one=document.createElement('div'),two=document.createElement('div');
  const hover=TexasBoundaryHover.create({contains:()=>true,enter:(_,v)=>calls.push('enter '+v),move:()=>{},leave:v=>calls.push('leave '+v)});
  hover.move(new MouseEvent('mouseover'),1,one);hover.move(new MouseEvent('mouseover'),2,two);
  hover.leave(one);expect(calls).toEqual(['enter 1','leave 1','enter 2']);
  hover.leave(two);expect(calls.at(-1)).toBe('leave 2');
 });
});
