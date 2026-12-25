// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,attachPageGuards}=require('./helpers');
test.use({video:'off',viewport:{width:412,height:915},userAgent:'Mozilla/5.0 Android TexasQA',
 launchOptions:{args:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']}});
const select=async(page,id,value)=>page.evaluate(({id,value})=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change'));},{id,value});
const ready=async page=>{
 await page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false'&&!TexasLayers.getRenderState().pending&&!window.__txOverlayProjection.getState().pending);
};
async function setup(page,extra=''){
 page.setDefaultTimeout(15000);
 await blockExternalNetwork(page);
 await page.addInitScript(()=>{
  window.__lineJobs=[];
  const post=Worker.prototype.postMessage;
  Worker.prototype.postMessage=function(message,...rest){
   if(message.type==='compute'&&message.payload?.ids)window.__lineJobs.push({packed:!!message.payload.strokes,bounds:!!message.payload.boundsOnly,count:message.payload.ids.length});
   return Reflect.apply(post,this,[message,...rest]);
  };
 });
 await page.goto('/?lineRenderer=gpu'+extra);await ready(page);
 await page.evaluate(()=>{for(const id of ['toggle-roads','toggle-rivers']){const e=document.getElementById(id);e.checked=true;e.dispatchEvent(new Event('change'));}});
 await ready(page);await expect(page.locator('foreignObject.gpu-line-layer')).toHaveCount(2);
 expect(await page.evaluate(()=>{
  const world=document.getElementById('world-layer'),overlay=document.getElementById('overlay-layer');
  return{siblings:world.parentElement===overlay.parentElement,next:world.nextElementSibling===overlay,mask:overlay.getAttribute('mask'),worldMask:world.getAttribute('mask'),clip:overlay.getAttribute('clip-path'),worldClip:world.getAttribute('clip-path')};
 })).toMatchObject({siblings:true,next:true,mask:'url(#container-alpha-mask)',worldMask:'url(#container-alpha-mask)',clip:null,worldClip:null});
}
test('packed lines publish without SVG paths and survive camera and projection changes',async({page})=>{
 test.setTimeout(90000);const guards=attachPageGuards(page);await setup(page);
 expect(await page.evaluate(()=>window.__txGpuLines.getState().disabled)).toBe(false);
 await expect(page.locator('#roads-layer path,#rivers-layer path')).toHaveCount(0);
 const initial=await page.evaluate(()=>({state:window.__txGpuLines.getState(),jobs:window.__lineJobs,rect:document.querySelector('foreignObject.gpu-line-layer').getBoundingClientRect().toJSON()}));
 expect(initial.jobs.filter(j=>!j.bounds&&!j.packed)).toHaveLength(0);
 expect(initial.state.layers.every(l=>l.uploads===1&&l.bytes>0)).toBe(true);
 // Actual map drag: canvas stays fixed in viewport coordinates while its geometry uses the camera.
 const drag=await page.evaluate(()=>{
  const svg=document.getElementById('warp-svg'),box=svg.getBoundingClientRect();
  for(let row=4;row<=8;row++)for(let col=4;col<=8;col++){
   const x=box.x+box.width*col/10,y=box.y+box.height*row/10;
   if([[x,y],[x+25,y+20]].every(([a,b])=>document.elementFromPoint(a,b)?.closest('#warp-svg')))return{x,y};
  }throw Error('No map drag target');
 });
 const camera=page.locator('#warp-svg > g').first(),before=await camera.getAttribute('transform');
 await page.mouse.move(drag.x,drag.y);await page.mouse.down();await page.mouse.move(drag.x+25,drag.y+20,{steps:8});
 await expect(camera).not.toHaveAttribute('transform',before||'');
 const after=await page.evaluate(()=>({state:window.__txGpuLines.getState(),rect:document.querySelector('foreignObject.gpu-line-layer').getBoundingClientRect().toJSON()}));
 expect(after.rect.x).toBeCloseTo(initial.rect.x,3);expect(after.rect.y).toBeCloseTo(initial.rect.y,3);
 expect(after.state.layers.every(l=>l.uploads===1)).toBe(true);
 await page.mouse.up();await page.waitForFunction(()=>!document.getElementById('map-container').classList.contains('is-zooming'));await ready(page);
 for(const mode of ['flat','compare','warped']){
  await select(page,'view-mode',mode);await ready(page);
  expect(await page.evaluate(()=>['mask','clip-path'].every(key=>document.getElementById('overlay-layer').getAttribute(key)===document.getElementById('world-layer').getAttribute(key)))).toBe(true);
  expect(await page.evaluate(()=>document.getElementById('overlay-layer').getAttribute('mask'))).toBe(mode==='flat'?null:'url(#container-alpha-mask)');
  expect(await page.evaluate(()=>window.__txGpuLines.getState().disabled)).toBe(false);
  await expect(page.locator('#roads-layer path,#rivers-layer path')).toHaveCount(0);
 }
 await select(page,'warp-mode','mesh');await ready(page);
 await page.evaluate(()=>{const e=document.getElementById('country-search');e.value='Uvalde';e.dispatchEvent(new Event('input'));});
 await page.waitForFunction(()=>document.getElementById('search-status').textContent.includes('Centered on Uvalde'));
 for(let i=0;i<4;i++)await page.locator('#btn-zoom-in').click();await ready(page);
 expect(await page.evaluate(()=>window.__txGpuLines.getState().disabled)).toBe(false);
 await page.screenshot({path:test.info().outputPath('gpu-lines-dense.png')});
 for(const viewport of [{width:915,height:412},{width:412,height:915}]){
  await page.setViewportSize(viewport);
  await page.waitForFunction(()=>{const map=document.getElementById('map-container');return map.style.getPropertyValue('--map-width')===map.clientWidth+'px';});await ready(page);
  expect(await page.evaluate(()=>window.__txGpuLines.getState().disabled)).toBe(false);
  expect(await page.evaluate(()=>{
   const overlay=document.getElementById('overlay-layer'),world=document.getElementById('world-layer');
   return overlay.getAttribute('mask')===world.getAttribute('mask')&&overlay.getScreenCTM().toString()===world.getScreenCTM().toString();
  })).toBe(true);
 }
 guards.assertNoErrors();
});
test('context loss restores SVG and keeps subsequent projection changes usable',async({page})=>{
 test.setTimeout(60000);const guards=attachPageGuards(page);await setup(page);
 await page.evaluate(()=>document.querySelector('.gpu-line-layer canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext());
 await page.waitForFunction(()=>window.__txGpuLines.getState().disabled);await ready(page);
 await expect(page.locator('foreignObject.gpu-line-layer')).toHaveCount(0);
 expect(await page.locator('#roads-layer path').count()).toBeGreaterThan(0);
 expect(await page.locator('#rivers-layer path').count()).toBeGreaterThan(0);
 await select(page,'warp-mode','mesh');await ready(page);
 expect(await page.locator('#roads-layer path[d]').count()).toBeGreaterThan(0);
 expect(await page.evaluate(()=>window.__lineJobs.some(j=>!j.bounds&&!j.packed))).toBe(true);
 guards.assertNoErrors();
});
test('GPU layers preserve actual map picking and pin alignment through projection changes',async({page})=>{
 test.setTimeout(60000);const guards=attachPageGuards(page);await setup(page);
 // Pin alignment is independent of optional address information; return a deterministic empty lookup.
 await page.route('https://nominatim.openstreetmap.org/**',route=>route.fulfill({contentType:'application/json',body:'{}'}));
 await select(page,'view-mode','flat');await select(page,'projection-select','equirectangular');await ready(page);
 const target=await page.evaluate(()=>{
  const point=TexasLayersCore.getState().lastWarpPath.projection()([20,20]);
  const matrix=document.querySelector('#pin-layer').getScreenCTM();
  const screen=new DOMPoint(...point).matrixTransform(matrix);
  if(!document.elementFromPoint(screen.x,screen.y)?.closest('#warp-svg'))throw Error('Pin target obstructed');
  return{x:screen.x,y:screen.y};
 });
 await page.mouse.click(target.x,target.y);await expect(page.locator('#pin-layer circle.pin')).toHaveCount(1);
 const coordinates=await page.evaluate(()=>{
  const pin=document.querySelector('#pin-layer circle.pin');
  return TexasLayersCore.getState().lastWarpPath.projection().invert([Number(pin.getAttribute('cx')),Number(pin.getAttribute('cy'))]);
 });
 expect(Math.abs(coordinates[0]-20)).toBeLessThan(1);expect(Math.abs(coordinates[1]-20)).toBeLessThan(1);
 for(const mode of ['flat','warped','compare']){
  await select(page,'view-mode',mode);await ready(page);
  const error=await page.evaluate(coords=>{
   const projection=TexasLayersCore.getState().lastWarpPath.projection();
   const expected=typeof projection==='function'?projection(coords):TexasWarp.warpPoint(...coords),pin=document.querySelector('#pin-layer circle.pin');
   return Math.hypot(Number(pin.getAttribute('cx'))-expected[0],Number(pin.getAttribute('cy'))-expected[1]);
  },coordinates);
  expect(error).toBeLessThan(1e-8);expect(await page.evaluate(()=>window.__txGpuLines.getState().disabled)).toBe(false);
 }
 guards.assertNoErrors();
});

test('separate line masks coexist with the GPU country preview and line fallback',async({page})=>{
 test.setTimeout(60000);const guards=attachPageGuards(page);await setup(page,'&gpuvector=1');
 await page.waitForFunction(()=>{const state=window.__txGpuCountries.getStatus();return state.visible&&!state.lost&&!state.failure&&state.draws>0;});
 for(const mode of ['flat','warped']){
  await select(page,'view-mode',mode);await ready(page);
  expect(await page.evaluate(()=>window.__txGpuLines.getState().disabled)).toBe(false);
  expect(await page.evaluate(()=>window.__txGpuCountries.getStatus().visible)).toBe(mode==='warped');
 }
 await page.evaluate(()=>document.querySelector('.gpu-line-layer canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext());
 await page.waitForFunction(()=>window.__txGpuLines.getState().disabled);await ready(page);
 expect(await page.locator('#roads-layer path').count()).toBeGreaterThan(0);
 const countries=await page.evaluate(()=>window.__txGpuCountries.getStatus());
 expect(countries.visible).toBe(true);expect(countries.lost).toBe(false);expect(countries.failure).toBe('');
 guards.assertNoErrors();
});

test('unrelated overlays reuse packed lines while geometry and stroke changes recompute',async({page})=>{
 test.setTimeout(60000);const guards=attachPageGuards(page);await setup(page);
 const packedJobs=()=>page.evaluate(()=>window.__lineJobs.filter(job=>job.packed).length);
 const initial=await packedJobs();
 for(const value of [true,false,true]){
  const before=await page.evaluate(()=>window.__txGpuLines.getState().publications);
  await page.evaluate(value=>{const e=document.getElementById('toggle-peaks');e.checked=value;e.dispatchEvent(new Event('change'));},value);
  await page.waitForFunction(before=>window.__txGpuLines.getState().publications>=before+2,before);await ready(page);
  expect(await packedJobs()).toBe(initial);
 }
 expect(await page.evaluate(()=>window.__txGpuLines.getState().reuses)).toBeGreaterThanOrEqual(6);
 expect(await page.evaluate(()=>window.__txGpuLines.getState().layers.every(layer=>layer.uploads===1))).toBe(true);
 await select(page,'warp-strength','0.6');await ready(page);
 expect(await packedJobs()).toBe(initial+2);
 // A style change invalidates only the affected line layer on the next publication.
 await page.addStyleTag({content:'.road { stroke: rgb(250, 1, 2) !important; }'});
 const before=await page.evaluate(()=>window.__txGpuLines.getState().publications);
 await page.evaluate(()=>{const e=document.getElementById('toggle-peaks');e.checked=false;e.dispatchEvent(new Event('change'));});
 await page.waitForFunction(before=>window.__txGpuLines.getState().publications>=before+2,before);await ready(page);
 expect(await packedJobs()).toBe(initial+3);
 expect(await page.evaluate(()=>window.__txGpuLines.getState().disabled)).toBe(false);
 guards.assertNoErrors();
});
