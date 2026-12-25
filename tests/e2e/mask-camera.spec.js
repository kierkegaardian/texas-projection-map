// @ts-check
const {test,expect}=require('@playwright/test');
const {attachPageGuards,blockExternalNetwork,waitForMapToRender}=require('./helpers');

test.use({userAgent:'Mozilla/5.0 Android TexasQA'});
test('mobile masks follow the applied camera without measuring it during projection publication',async({page})=>{
 const guards=attachPageGuards(page);
 await blockExternalNetwork(page);await page.setViewportSize({width:412,height:915});
 await page.goto('/');await waitForMapToRender(page);
 const ready=()=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false'&&!document.getElementById('map-container')?.classList.contains('is-zooming'));
 await ready();
 await page.evaluate(()=>{
  const world=/** @type {SVGGraphicsElement} */(document.querySelector('#world-layer'));
  const original=world.getScreenCTM.bind(world);world.dataset.cameraReads='0';
  world.getScreenCTM=()=>{world.dataset.cameraReads=String(Number(world.dataset.cameraReads)+1);return original();};
  const slider=/** @type {HTMLInputElement} */(document.getElementById('warp-strength'));
  slider.value='.63';slider.dispatchEvent(new Event('change'));
 });
 await ready();await expect(page.locator('#world-layer')).toHaveAttribute('data-camera-reads','0');
 const check=async()=>{
  const result=await page.evaluate(()=>{
   const svg=/** @type {SVGSVGElement} */(document.querySelector('#warp-svg'));
   const world=/** @type {SVGGraphicsElement} */(document.querySelector('#world-layer'));
   const m=world.getScreenCTM()?.inverse();if(!m)throw Error('Missing camera');
   const rect=svg.getBoundingClientRect(),mask=svg.querySelector('#container-alpha-mask');
   if(!mask)throw Error('Missing mask');
   const corners=[[rect.left,rect.top],[rect.right,rect.top],[rect.right,rect.bottom],[rect.left,rect.bottom]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(m));
   const inverseScale=Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d)),pad=2*inverseScale;
   const x=Math.min(...corners.map(p=>p.x))-pad,y=Math.min(...corners.map(p=>p.y))-pad;
   const expected={x,y,width:Math.max(...corners.map(p=>p.x))+pad-x,height:Math.max(...corners.map(p=>p.y))+pad-y};
   const error=Math.max(...Object.entries(expected).map(([key,value])=>Math.abs(Number(mask.getAttribute(key))-value)))/inverseScale;
   return {mask:world.getAttribute('mask'),error};
  });
  expect(result.mask).toBe('url(#container-alpha-mask)');
  // DOM camera matrices can round independently of the app's double precision camera.
  expect(result.error).toBeLessThan(.01);
 };
 await check();
 for(const size of [{width:412,height:915},{width:915,height:412}]){
  await page.setViewportSize(size);
  await page.waitForFunction(()=>{const map=document.getElementById('map-container');return map?.style.getPropertyValue('--map-width')===map?.clientWidth+'px'&&map?.style.getPropertyValue('--map-height')===map?.clientHeight+'px';});
  await ready();
  await page.evaluate(()=>{const mode=/** @type {HTMLSelectElement} */(document.getElementById('view-mode'));mode.value='compare';mode.dispatchEvent(new Event('change'));});
  await ready();await check();
  await page.locator('#btn-zoom-in').click();await ready();await check();
  const drag=await page.evaluate(()=>{
   const svg=document.getElementById('warp-svg');if(!svg)throw Error('Map missing');const box=svg.getBoundingClientRect();
   for(let row=4;row<=8;row++)for(let col=7;col<=9;col++){
    const x=box.x+box.width*col/10,y=box.y+box.height*row/10;
    if([[x,y],[x-40,y-30]].every(([px,py])=>document.elementFromPoint(px,py)?.closest('#warp-svg')))return{x,y};
   }throw Error('No unobstructed map drag area');
  });
  const camera=page.locator('#warp-svg > g').first(),before=await camera.getAttribute('transform');
  await page.mouse.move(drag.x,drag.y);await page.mouse.down();
  await page.mouse.move(drag.x-40,drag.y-30,{steps:5});await page.mouse.up();await ready();
  await expect(camera).not.toHaveAttribute('transform',before||'');await check();
 }
 guards.assertNoErrors();
});
