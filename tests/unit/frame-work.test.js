import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../frame-work.js';
import '../../warp-utils.js';
import '../../warp-invert.js';

let frames;
beforeEach(() => {
  frames = new Map();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', fn => { frames.set(++id, fn); return id; });
  vi.stubGlobal('cancelAnimationFrame', id => frames.delete(id));
});
afterEach(() => vi.unstubAllGlobals());
const tick = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn()); };

describe('frame work', () => {
  it('yields between batches and publishes only when the lookup is complete', () => {
    const oldGrid = {};
    const state = {inverseGrid: oldGrid};
    const complete = vi.fn();
    const project = (lon, lat) => [lon * 2 + 10, -lat * 3];
    const work = window.TexasWarpInverse.buildGrid(state, project);
    window.TexasFrameWork.schedule(work, complete, 0);
    tick();
    expect(state.inverseGrid).toBe(oldGrid);
    expect(complete).not.toHaveBeenCalled();
    let frameCount = 1;
    while (frames.size && frameCount < 300) { tick(); frameCount++; }
    expect(frameCount).toBeGreaterThan(100);
    expect(complete).toHaveBeenCalledTimes(1);
    const sync = {};
    window.TexasWarpInverse.rebuild(sync, project);
    expect(state.inverseGrid).toEqual(sync.inverseGrid);
  });

  it('cancelled work cannot publish a stale lookup or run its callback', () => {
    const state = {inverseGrid: {old:true}};
    const complete = vi.fn();
    const cancel = window.TexasFrameWork.schedule(window.TexasWarpInverse.buildGrid(state, (x,y) => [x,y]), complete, 0);
    tick();
    cancel();
    tick();
    expect(state.inverseGrid).toEqual({old:true});
    expect(complete).not.toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });
});
