// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender}=require('./helpers');
test.use({launchOptions:{args:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']}});
/** @typedef {import('@playwright/test').Page} Page */
/** @param {Page} page */
const ready=page=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false');
/** @param {Page} page @param {string} id @param {boolean} value */
const toggle=(page,id,value)=>page.evaluate(({id,value})=>{
 const input=/** @type {HTMLInputElement} */(document.getElementById(id));input.checked=value;input.dispatchEvent(new Event('change'));
},{id,value});
/** @param {Page} page */
async function preview(page){
 await page.evaluate(()=>{const input=/** @type {HTMLInputElement} */(document.getElementById('warp-strength'));input.value='.58';input.dispatchEvent(new Event('input'));});
 await page.waitForFunction(()=>/** @type {{__txProjectionReceipt?:{preview:boolean}}} */(/** @type {unknown} */(window)).__txProjectionReceipt?.preview===true);
 await ready(page);await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
}

test('clip toggles preserve lightweight preview geometry',async({page})=>{
 await blockExternalNetwork(page);await page.goto('/');await waitForMapToRender(page);await ready(page);await preview(page);
 const paths=await page.locator('#land-layer path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')));
 for(const value of [false,true,false]){
  await toggle(page,'toggle-clip',value);await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
  expect(await page.locator('#land-layer path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')))).toEqual(paths);
 }
});

test.describe('GPU clip ownership',()=>{
 test('mobile forced clipping preserves local GPU background mask',async({browser})=>{
  const context=await browser.newContext({viewport:{width:412,height:915},userAgent:'Mozilla/5.0 Android TexasQA'});
  try{
   const page=await context.newPage();await blockExternalNetwork(page);await page.goto('/?gpuvector=1');await waitForMapToRender(page);await ready(page);
   await toggle(page,'toggle-ghost',true);
   await expect(page.locator('.gpu-vector-background')).toHaveCSS('display','block');
   for(const value of [false,true,false]){
    await toggle(page,'toggle-clip',value);
    expect(await page.locator('#ghost-layer').getAttribute('mask')).toBe(null);
    expect(await page.locator('#ghost-layer').getAttribute('clip-path')).toBe(null);
    await expect(page.locator('.gpu-vector-background > g')).toHaveAttribute('mask','url(#gpu-background-container-mask)');
   }
  }finally{await context.close();}
 });
 test('clip failure and recovery reconcile fallback without expanding preview',async({page})=>{
  await blockExternalNetwork(page);await page.goto('/?gpu2d=1');await waitForMapToRender(page);await ready(page);
  await page.locator('#view-mode').selectOption('satellite');await ready(page);await expect(page.locator('.gpu-raster-canvas')).toHaveCSS('display','block');
  await preview(page);
  await page.evaluate(()=>{
   const probe=/** @type {{TexasGpuRaster:{update:Function,updateClip:Function},clipFault?:boolean}} */(/** @type {unknown} */(window));
   const raster=probe.TexasGpuRaster,update=raster.update,clip=raster.updateClip;probe.clipFault=true;
   raster.update=(/** @type {object} */ options)=>update(probe.clipFault?{...options,clipEnabled:true,clipPath:undefined}:options);
   raster.updateClip=(/** @type {string} */ path,/** @type {boolean} */ enabled)=>clip(probe.clipFault?undefined:path,probe.clipFault?true:enabled);
  });
  await toggle(page,'toggle-clip',false);
  await expect(page.locator('#view-notice')).toContainText('clip-path-missing');
  await expect(page.locator('.gpu-raster-canvas')).toHaveCSS('display','none');
  await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
  await page.evaluate(()=>{/** @type {{clipFault:boolean}} */(/** @type {unknown} */(window)).clipFault=false;});
  await toggle(page,'toggle-clip',true);
  await expect(page.locator('#view-notice')).not.toContainText('Canvas fallback');
  await expect(page.locator('.gpu-raster-canvas')).toHaveCSS('display','block');
  await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
  const paths=await page.locator('#land-layer path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')));
  await page.evaluate(()=>{
   const canvas=/** @type {HTMLCanvasElement} */(document.querySelector('.gpu-raster-canvas'));
   const extension=canvas.getContext('webgl')?.getExtension('WEBGL_lose_context');
   if(!extension)throw new Error('Real context-loss extension required');
   extension.loseContext();setTimeout(()=>extension.restoreContext(),200);
  });
  await expect(page.locator('#view-notice')).toContainText('webgl-context-lost');
  await expect(page.locator('.gpu-raster-canvas')).toHaveCSS('display','block');
  await expect(page.locator('#view-notice')).not.toContainText('Canvas fallback');
  await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
  expect(await page.locator('#land-layer path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')))).toEqual(paths);
 });
});
