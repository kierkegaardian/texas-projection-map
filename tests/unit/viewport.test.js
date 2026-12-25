import { describe, expect, it } from 'vitest';
import '../../viewport.js';
const contains = window.TexasViewport.contains;

describe('viewport culling', () => {
  const view = {x:-100,y:-50,k:2,width:400,height:300};
  it('applies pan and zoom before checking visibility', () => {
    expect(contains({x:60,y:30},view)).toBe(true);
    expect(contains({x:400,y:200},view)).toBe(false);
    expect(contains({x:0,y:0},view)).toBe(false);
  });
  it('retains partial markers at every edge', () => {
    for (const [x,y] of [[46,25],[254,25],[50,21],[50,179]]) expect(contains({x,y},view)).toBe(true);
    for (const [x,y] of [[45,25],[255,25],[50,20],[50,180]]) expect(contains({x,y},view)).toBe(false);
  });
  it('restores cities after panning them into view', () => {
    const city = {x:500,y:50};
    expect(contains(city,view)).toBe(false);
    expect(contains(city,{...view,x:-700})).toBe(true);
  });
  it('leaves standalone layers without a viewport uncropped', () => {
    expect(contains({x:10000,y:10000},null)).toBe(true);
  });
  it('supports zoomed marker radii larger than the default edge margin', () => {
    const zoomed = {x:0,y:0,k:40,width:400,height:300};
    expect(contains({x:10.3,y:2},zoomed,44)).toBe(true);
    expect(contains({x:11.2,y:2},zoomed,44)).toBe(false);
  });
});
