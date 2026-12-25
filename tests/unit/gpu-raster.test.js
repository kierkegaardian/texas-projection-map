import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../raster-mesh.js';
let gl, images, raster, options;
beforeEach(async () => {
  vi.resetModules();
  images = [];
  gl = new Proxy({}, {get(target, key) {
    if (!(key in target)) target[key] = /^[A-Z_]+$/.test(key) ? 1 : vi.fn(() => true);
    return target[key];
  }});
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(gl);
  vi.stubGlobal('Image', class { constructor() { images.push(this); } });
  await import('../../gpu-raster.js');
  raster = window.TexasGpuRaster;
  document.body.innerHTML = '<div id="host"></div>';
  raster.init({host:document.getElementById('host'),enabled:true,satelliteSrc:'sat.jpg',topoSrc:'topo.jpg',onImageReady:() => raster.update(options)});
  options = {mode:'satellite',project:(lon,lat) => [lon+180,90-lat],width:360,height:180,gridStep:20,cacheKey:'geometry1'};
});
afterEach(() => { raster.dispose(); vi.unstubAllGlobals(); });

describe('GPU raster reuse', () => {
  it('renders after image load and reuses the uploaded buffer for unchanged geometry', () => {
    raster.update(options);
    expect(gl.bufferData).not.toHaveBeenCalled();
    images[0].onload();
    expect(gl.bufferData).toHaveBeenCalledTimes(1);
    raster.update(options);
    raster.setTransform({x:-20,y:30,k:2});
    raster.update(options);
    expect(gl.bufferData).toHaveBeenCalledTimes(1);
    expect(gl.drawArrays).toHaveBeenCalledTimes(3);
    expect(document.querySelector('canvas').style.transform).toBe('translate(-20px, 30px) scale(2)');
    raster.update({...options,cacheKey:'geometry2'});
    expect(gl.bufferData).toHaveBeenCalledTimes(2);
    raster.update({...options,width:500});
    expect(gl.bufferData).toHaveBeenCalledTimes(3);
  });
  it('does not resurrect a raster when a delayed image finishes in vector mode', () => {
    raster.update(options);
    raster.update({mode:'warped'});
    images[0].onload();
    expect(gl.drawArrays).not.toHaveBeenCalled();
    expect(document.querySelector('canvas').style.display).toBe('none');
  });
  it('uploads again after disposal creates a new GPU buffer', () => {
    raster.update(options); images[0].onload();
    raster.dispose();
    raster.update(options);
    expect(gl.bufferData).toHaveBeenCalledTimes(2);
    expect(document.querySelector('canvas').width).toBe(360 * Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
    expect(document.querySelector('canvas').height).toBe(180 * Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
  });
  it('reports context loss and recreates a correctly sized renderer after restoration', () => {
    raster.update(options); images[0].onload();
    const canvas = document.querySelector('canvas');
    const lost = new Event('webglcontextlost', {cancelable:true});
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(raster.update(options)).toBe(false);
    expect(raster.getStatus().failureReason).toBe('webgl-context-lost');
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(document.querySelector('canvas')).not.toBe(canvas);
    expect(document.querySelector('canvas').style.width).toBe('360px');
    expect(document.querySelector('canvas').style.display).toBe('block');
    expect(raster.getStatus().failureReason).toBe('');
    expect(gl.bufferData).toHaveBeenCalledTimes(2);
  });
  it('ignores late context events from a disposed canvas', () => {
    raster.update(options); images[0].onload();
    const oldCanvas = document.querySelector('canvas');
    raster.dispose(); raster.update(options);
    const current = document.querySelector('canvas');
    oldCanvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
    oldCanvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(document.querySelector('canvas')).toBe(current);
    expect(current.style.display).toBe('block');
    expect(raster.getStatus().failureReason).toBe('');
    expect(raster.update(options)).toBe(true);
  });
  it('returns async texture failure to the render owner for CPU fallback', () => {
    const ready = vi.fn(() => raster.update(options));
    raster.init({host:document.getElementById('host'),enabled:true,onImageReady:ready});
    gl.texImage2D.mockImplementation(() => { throw new Error('GPU allocation failed'); });
    raster.update(options);
    images[0].onload();
    expect(ready).toHaveReturnedWith(false);
    expect(raster.getStatus().failureReason).toBe('texture-upload-failed');
  });
  it('does not repaint old geography after a new projection has no visible mesh', () => {
    const frames = new Map(); let next = 0;
    vi.stubGlobal('requestAnimationFrame', fn => {frames.set(++next,fn); return next;});
    vi.stubGlobal('cancelAnimationFrame', id => frames.delete(id));
    const flush = () => {const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn=>fn());};
    raster.update(options); images[0].onload(); flush();
    const draws = gl.drawArrays.mock.calls.length;
    raster.update({...options,cacheKey:'empty',project:()=>null}); flush();
    expect(gl.drawArrays).toHaveBeenCalledTimes(draws);
    raster.update(options); flush();
    expect(gl.drawArrays.mock.calls.length).toBeGreaterThan(draws);
  });
});


it('keeps all clipping subpaths through pan, restoration and clip toggles',()=>{
 const clipPath='path(evenodd, "M0,0L20,0L20,20Z M5,5L10,5L10,10Z M30,30L40,30L40,40Z")';
 options={...options,clipEnabled:true,clipPath};raster.update(options);images[0].onload();
 let canvas=document.querySelector('canvas');expect(canvas.style.clipPath).toBe(clipPath);
 raster.setTransform({x:20,y:-10,k:2});expect(canvas.style.clipPath).toBe(clipPath);
 canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));canvas.dispatchEvent(new Event('webglcontextrestored'));
 canvas=document.querySelector('canvas');expect(canvas.style.clipPath).toBe(clipPath);
 raster.update({...options,clipEnabled:false});expect(canvas.style.clipPath).toBe('none');
 raster.update({...options,clipPath:undefined});expect(raster.getStatus().failureReason).toBe('clip-path-missing');expect(canvas.style.display).toBe('none');
 raster.update(options);expect(canvas.style.clipPath).toBe(clipPath);expect(canvas.style.display).toBe('block');
});

it('repaints retained imagery on clip changes without projecting or uploading again',()=>{
 const frames=new Map();let next=0;
 vi.stubGlobal('requestAnimationFrame',fn=>{frames.set(++next,fn);return next;});
 vi.stubGlobal('cancelAnimationFrame',id=>frames.delete(id));
 const flush=()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(fn=>fn());};
 options={...options,project:vi.fn(options.project)};
 raster.update(options);images[0].onload();flush();
 const calls=options.project.mock.calls.length,draws=gl.drawArrays.mock.calls.length;
 const clip='path(evenodd, "M0,0L20,0L20,20Z")';
 expect(raster.updateClip(clip,true)).toBe(true);
 expect(raster.updateClip(clip,true)).toBe(true);flush();
 expect(document.querySelector('canvas').style.clipPath).toBe(clip);
 expect(options.project).toHaveBeenCalledTimes(calls);
 expect(gl.bufferData).toHaveBeenCalledTimes(1);expect(gl.texImage2D).toHaveBeenCalledTimes(1);
 expect(gl.drawArrays).toHaveBeenCalledTimes(draws+1);
 expect(raster.updateClip(clip,false)).toBe(true);flush();
 expect(document.querySelector('canvas').style.clipPath).toBe('none');
});

it('leaves missing-clip recovery to the owner instead of silently reviving the GPU',()=>{
 raster.update(options);images[0].onload();
 expect(raster.updateClip(undefined,true)).toBe(false);
 const canvas=document.querySelector('canvas');expect(canvas.style.display).toBe('none');
 expect(raster.getStatus().failureReason).toBe('clip-path-missing');
 const clipPath='path(evenodd, "M0,0L20,0L20,20Z")';
 expect(raster.updateClip(clipPath,true)).toBe(false);expect(canvas.style.display).toBe('none');
 expect(raster.update({...options,clipEnabled:true,clipPath})).toBe(true);
 expect(canvas.style.display).toBe('block');expect(raster.getStatus().failureReason).toBe('');
});

it('uses current owner clipping after delayed images and context restoration without reviving vector mode',()=>{
 const clipPath='path(evenodd, "M0,0L20,0L20,20Z")';
 raster.update(options);options={...options,clipEnabled:true,clipPath};
 expect(raster.updateClip(clipPath,true)).toBe(true);images[0].onload();
 let canvas=document.querySelector('canvas');expect(canvas.style.clipPath).toBe(clipPath);
 canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));
 options={...options,clipEnabled:false};expect(raster.updateClip(clipPath,false)).toBe(false);
 canvas.dispatchEvent(new Event('webglcontextrestored'));
 canvas=document.querySelector('canvas');expect(canvas.style.clipPath).toBe('none');
 options={mode:'warped'};raster.update(options);
 expect(raster.updateClip(undefined,true)).toBe(true);
 expect(canvas.style.display).toBe('none');
});
