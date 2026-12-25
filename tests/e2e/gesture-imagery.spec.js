// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender,attachPageGuards}=require('./helpers');
/** @typedef {import('@playwright/test').Page} Page */
/** @param {Page} page */
const idle=page=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false');
/** @param {Page} page */
const step=page=>page.evaluate(()=>/** @type {{__txPerfDebugState:{sections:{app:{preferredGridStep:number}}}}} */(/** @type {unknown} */(window)).__txPerfDebugState.sections.app.preferredGridStep);
test.use({viewport:{width:412,height:915},userAgent:'Mozilla/5.0 Android TexasQA',launchOptions:{args:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']}});
for(const mode of ['satellite','topo2d'])test(`delayed ${mode} imagery returns to normal quality after pan`,async({page})=>{
 const guards=attachPageGuards(page);await blockExternalNetwork(page);
 /** @type {()=>void} */ let release=()=>{};
 const held=new Promise(resolve=>{release=()=>resolve(undefined);});
 await page.route(/\/(blue_marble_2048\.png|topography_2048x1024\.jpg)$/,async route=>{await held;await route.continue();});
 try{
  await page.goto('/');await waitForMapToRender(page);await idle(page);
  await page.evaluate(mode=>{
   /** @type {{TexasPerfDebug:{setEnabled:(value:boolean)=>void}}} */(/** @type {unknown} */(window)).TexasPerfDebug.setEnabled(true);
   if(!document.getElementById('sidebar')?.classList.contains('hidden'))document.getElementById('toggle-sidebar-btn')?.click();
   const e=/** @type {HTMLSelectElement} */(document.getElementById('view-mode'));e.value=mode;e.dispatchEvent(new Event('change'));
  },mode);await idle(page);
  await page.mouse.move(210,350);await page.mouse.down();await page.mouse.move(265,390,{steps:4});
  if(mode==='satellite'){
   await page.evaluate(()=>{const e=/** @type {HTMLInputElement} */(document.getElementById('warp-strength'));e.value='.58';e.dispatchEvent(new Event('input'));});
   await page.waitForFunction(()=>/** @type {{__txProjectionReceipt?:{preview:boolean}}} */(/** @type {unknown} */(window)).__txProjectionReceipt?.preview===true);await idle(page);
  }
  release();await expect(page.locator('.gpu-raster-canvas')).toHaveCSS('display','block');await expect.poll(()=>step(page)).toBe(24);
  await page.mouse.up();await expect(page.locator('#map-container')).not.toHaveClass(/is-zooming/);await expect.poll(()=>step(page)).toBe(12);
  if(mode==='satellite')await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
  await expect(page.locator('.gpu-raster-canvas')).toHaveCSS('display','block');guards.assertNoErrors();
 }finally{release();}
});
