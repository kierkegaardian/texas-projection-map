import d3Source from '../../vendor/d3.v7.min.js?raw';
import texasData from '../../texas.json';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../warp-utils.js';
import '../../warp-mesh.js';
import '../../warp-projector.js';
import '../../warp-state.js';
import '../../warp-geometry.js';
import '../../warp-invert.js';
import '../../frame-work.js';
const d3 = {};
new Function('exports', 'module', d3Source)(d3, {exports:d3});
const texas = texasData.features[0];
let frames, warp;
beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('d3',d3);
  frames = new Map();
  let id=0;
  vi.stubGlobal('requestAnimationFrame', fn => { frames.set(++id,fn); return id; });
  vi.stubGlobal('cancelAnimationFrame', id => frames.delete(id));
  await import('../../warp.js');
  warp = window.TexasWarp;
  const projection = d3.geoMercator().fitExtent([[0,0],[400,400]],texas);
  warp.build(projection,texas,texas,{x0:0,y0:0,x1:400,y1:400});
});
afterEach(() => vi.unstubAllGlobals());
const tick = () => { const pending=[...frames.values()]; frames.clear(); pending.forEach(fn=>fn()); };
const finish = () => { let ticks=0; while(frames.size && ++ticks<300) tick(); expect(frames.size).toBe(0); };

describe('deferred inverse integration', () => {
  it('retains the original-map projection when a cloned worker snapshot has unchanged bounds',()=>{
    const fit=vi.spyOn(d3,'geoEquirectangular');
    const snapshot=structuredClone(warp.prepareOptions({warpStrength:0.4}));
    warp.publishPrepared(snapshot,null,texas);
    expect(fit).not.toHaveBeenCalled();
    const next=structuredClone(snapshot);next.bounds.x1+=10;
    warp.publishPrepared(next,null,texas);
    expect(fit).toHaveBeenCalledTimes(1);fit.mockRestore();
  });
  it('prepares another container and intervening options without changing the published map', () => {
    const before=warp.warpPoint(-40,30),version=warp.getGeometryVersion();
    const original=warp.prepareOptions({});
    const projection=d3.geoMercator().fitExtent([[0,0],[700,250]],texas);
    const container=TexasWarpState.prepareContainer(projection,texas,{x0:0,y0:0,x1:700,y1:250},original);
    const final=warp.prepareOptions({warpStrength:0.3,warpMode:'mesh'},container);
    expect(warp.warpPoint(-40,30)).toEqual(before);expect(warp.getGeometryVersion()).toBe(version);
    expect(final.bounds.width).toBe(700);expect(original.bounds.width).toBe(400);
    expect(final.options.warpStrength).toBe(0.3);expect(container.options.warpStrength).toBe(1);
    const clone=structuredClone(final);
    expect(JSON.stringify(clone)).toBe(JSON.stringify(final));
    expect(clone.containerEdges).not.toBe(final.containerEdges);
    expect(Array.from(clone.containerEdges)).toEqual(Array.from(final.containerEdges));
    const inverse={bounds:final.bounds,inverseGrid:null};
    const project=TexasWarpProjector.create(final);TexasWarpInverse.rebuild(inverse,project);
    warp.publishPrepared(final,inverse.inverseGrid,texas);
    expect(warp.getContainerPolygon()).toEqual(container.containerPolygon);
    expect(warp.warpPoint(-40,30)).toEqual(project(-40,30));
    expect(warp.warpInvertApprox(...project(-40,30))).toEqual(TexasWarpInverse.invert(inverse,project,...project(-40,30)));
  });

  it('prepares worker state without mutating the displayed projection or its inverse', () => {
    const previous = warp.warpPoint(-40, 30);
    const inverse = warp.warpInvertApprox(...previous);
    const snapshot = warp.prepareOptions({warpStrength:0.4,warpMode:'mesh',poleLat:45});
    const project = window.TexasWarpProjector.create(snapshot);
    expect(project(-40,30)).not.toEqual(previous);
    expect(warp.warpPoint(-40,30)).toEqual(previous);
    expect(warp.warpInvertApprox(...previous)).toEqual(inverse);
    const prepared = {bounds:snapshot.bounds,inverseGrid:null};
    window.TexasWarpInverse.rebuild(prepared, project);
    warp.publishPrepared(snapshot,prepared.inverseGrid);
    expect(warp.warpPoint(-40,30)).toEqual(project(-40,30));
    expect(warp.warpInvertApprox(...project(-40,30))).toEqual(window.TexasWarpInverse.invert(prepared,project,...project(-40,30)));
    expect(warp.getPerformanceInfo().inverseDirty).toBe(false);
  });
  it('cancels old work when a newer slider value arrives', () => {
    warp.setOptions({warpStrength:0.6},{deferInverse:true});
    expect(warp.getPerformanceInfo().inversePending).toBe(true);
    tick();
    warp.setOptions({warpStrength:0.8},{deferInverse:true});
    finish();
    expect(warp.getPerformanceInfo().inverseDirty).toBe(false);
    const point=warp.warpPoint(20,30);
    const actual=warp.warpInvertApprox(...point);
    warp.setOptions({warpStrength:0.7});
    warp.setOptions({warpStrength:0.8});
    expect(actual).toEqual(warp.warpInvertApprox(...point));
  });
  it('serves a tap using current geometry and cancels the queued rebuild', () => {
    warp.setOptions({warpStrength:0.4},{deferInverse:true});
    const point=warp.warpPoint(-90,25);
    const actual=warp.warpInvertApprox(...point);
    expect(warp.getPerformanceInfo().inverseDirty).toBe(false);
    expect(frames.size).toBe(0);
    warp.setOptions({warpStrength:0.3});
    warp.setOptions({warpStrength:0.4});
    expect(actual).toEqual(warp.warpInvertApprox(...point));
  });
  it('a preview cancels pending publication until the final commit', () => {
    warp.setOptions({warpStrength:0.4},{deferInverse:true});
    warp.setOptions({warpStrength:0.5},{rebuildInverse:false});
    expect(frames.size).toBe(0);
    expect(warp.getPerformanceInfo().inverseDirty).toBe(true);
    warp.setOptions({warpStrength:0.5},{deferInverse:true});
    finish();
    expect(warp.getPerformanceInfo().inverseDirty).toBe(false);
  });
});
