// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender,attachPageGuards}=require('./helpers');
/** @typedef {import('@playwright/test').Page} Page */
/** @param {Page} page */
const idle=page=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false');
for(const mobile of [false,true])test.describe(mobile?'Android UA':'desktop',()=>{
 test.use({viewport:{width:412,height:915},...(mobile?{userAgent:'Mozilla/5.0 Android TexasQA'}:{})});
 for(const preview of [true,false])test(`pan release preserves ${preview?'preview':'committed'} country geometry`,async({page})=>{
  const guards=attachPageGuards(page);await blockExternalNetwork(page);await page.goto('/');await waitForMapToRender(page);await idle(page);
  await page.evaluate(()=>{
   if(!document.getElementById('sidebar')?.classList.contains('hidden'))document.getElementById('toggle-sidebar-btn')?.click();
   for(const id of ['toggle-grid','toggle-heatmap','toggle-tx-counties','toggle-ghost']){const e=/** @type {HTMLInputElement} */(document.getElementById(id));e.checked=true;e.dispatchEvent(new Event('change'));}
  });await idle(page);await expect(page.locator('#counties-layer path')).toHaveCount(254);
  const map=await page.locator('#map-container').boundingBox();if(!map)throw new Error('Map unavailable');
  const transform=await page.locator('#land-layer').evaluate(node=>node.parentElement?.parentElement?.getAttribute('transform'));
  await page.mouse.move(map.x+map.width*.5,map.y+map.height*.4);await page.mouse.down();await page.mouse.move(map.x+map.width*.7,map.y+map.height*.45,{steps:4});
  await page.evaluate(preview=>{const e=/** @type {HTMLInputElement} */(document.getElementById('warp-strength'));e.value='.58';e.dispatchEvent(new Event(preview?'input':'change'));},preview);
  await page.waitForFunction(preview=>/** @type {{__txProjectionReceipt?:{preview:boolean}}} */(/** @type {unknown} */(window)).__txProjectionReceipt?.preview===preview,preview);await idle(page);
  const geometry=await page.locator('#land-layer path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')));
  await page.evaluate(()=>{
   const probe=/** @type {{countryWrites:number}} */(/** @type {unknown} */(window));probe.countryWrites=0;
   new MutationObserver(records=>{probe.countryWrites+=records.filter(r=>r.attributeName==='d').length;}).observe(/** @type {HTMLElement} */(document.getElementById('land-layer')),{attributes:true,subtree:true});
  });
  await page.mouse.up();await expect(page.locator('#map-container')).not.toHaveClass(/is-zooming/);await idle(page);
  expect(await page.locator('#land-layer').evaluate(node=>node.parentElement?.parentElement?.getAttribute('transform'))).not.toBe(transform);
  expect(await page.evaluate(()=>/** @type {{countryWrites:number}} */(/** @type {unknown} */(window)).countryWrites)).toBe(0);
  expect(await page.locator('#land-layer path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')))).toEqual(geometry);
  if(preview){
   for(const id of ['overlay-layer','grid-layer','heatmap-layer','counties-layer','ghost-layer'])await expect(page.locator('#'+id)).toHaveCSS('display','none');
   await page.evaluate(()=>document.getElementById('warp-strength')?.dispatchEvent(new Event('change')));await idle(page);
  }
  for(const id of ['grid-layer','heatmap-layer','counties-layer','ghost-layer'])await expect(page.locator('#'+id)).toHaveCSS('display','block');
  await expect.poll(()=>page.locator('#grid-layer path').count()).toBeGreaterThan(0);await expect.poll(()=>page.locator('#heatmap-layer circle').count()).toBeGreaterThan(0);
  await expect(page.locator('#counties-layer path')).toHaveCount(254);guards.assertNoErrors();
 });
});
