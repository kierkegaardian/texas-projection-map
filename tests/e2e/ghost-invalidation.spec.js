// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender}=require('./helpers');
/** @typedef {import('@playwright/test').Page} Page */
/** @param {Page} page */
const ready=page=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false');

for(const width of [412,1280]){
 test(`outline toggles preserve lightweight projection preview at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:915});await blockExternalNetwork(page);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await waitForMapToRender(page);await ready(page);
  await page.evaluate(()=>{const e=/** @type {HTMLInputElement} */(document.getElementById('warp-strength'));e.value='.58';e.dispatchEvent(new Event('input'));});
  await page.waitForFunction(()=>/** @type {{__txProjectionReceipt?:{preview:boolean}}} */(/** @type {unknown} */(window)).__txProjectionReceipt?.preview===true);
  await ready(page);await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
  const before=await page.locator('#land-layer path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')));
  for(const checked of [true,false,true]){
   await page.evaluate(checked=>{const e=/** @type {HTMLInputElement} */(document.getElementById('toggle-ghost'));e.checked=checked;e.dispatchEvent(new Event('change'));},checked);
   await expect(page.locator('#ghost-layer')).toHaveCSS('display','none');await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
   expect(await page.locator('#land-layer path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')))).toEqual(before);
  }
  await page.evaluate(()=>document.getElementById('warp-strength')?.dispatchEvent(new Event('change')));await ready(page);
  await expect(page.locator('#ghost-layer')).toHaveCSS('display','block');
  expect(await page.locator('#ghost-layer path').evaluateAll(nodes=>nodes.every(node=>!!node.getAttribute('d')))).toBe(true);
  expect(errors).toEqual([]);
 });
}

test('outline selection before first geometry waits for publication',async({page})=>{
 await blockExternalNetwork(page);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const NativeWorker=Worker;
  const probe=/** @type {{releaseOutlineResult?:()=>void}} */(/** @type {unknown} */(window));
  window.Worker=class extends NativeWorker{
   /** @param {string|URL} url @param {WorkerOptions} [options] */
   constructor(url,options){super(url,options);if(!String(url).includes('projection-worker'))return;let released=false;
    this.addEventListener('message',event=>{
     if(released||event.data?.type!=='result'||event.data?.result?.kind!=='projection')return;
     event.stopImmediatePropagation();probe.releaseOutlineResult=()=>{released=true;this.dispatchEvent(new MessageEvent('message',{data:event.data}));};
    });
   }
  };
 });
 await page.goto('/');await page.waitForFunction(()=>typeof /** @type {{releaseOutlineResult?:()=>void}} */(/** @type {unknown} */(window)).releaseOutlineResult==='function');
 await page.evaluate(()=>{const e=/** @type {HTMLInputElement} */(document.getElementById('toggle-ghost'));e.checked=true;e.dispatchEvent(new Event('change'));});
 await expect(page.locator('#ghost-layer')).toHaveCSS('display','none');expect(errors).toEqual([]);
 await page.evaluate(()=>/** @type {{releaseOutlineResult:()=>void}} */(/** @type {unknown} */(window)).releaseOutlineResult());await ready(page);
 await expect(page.locator('#ghost-layer')).toHaveCSS('display','block');expect(errors).toEqual([]);
});
