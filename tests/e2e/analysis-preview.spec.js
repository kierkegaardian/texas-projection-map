// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender,attachPageGuards}=require('./helpers');
/** @typedef {import('@playwright/test').Page} Page */
/** @param {Page} page */
const idle=page=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false');
/** @param {Page} page */
async function preview(page){
 await page.evaluate(()=>{const e=/** @type {HTMLInputElement} */(document.getElementById('warp-strength'));e.value='.58';e.dispatchEvent(new Event('input'));});
 await page.waitForFunction(()=>/** @type {{__txProjectionReceipt?:{preview:boolean}}} */(/** @type {unknown} */(window)).__txProjectionReceipt?.preview===true);
 await idle(page);
}

for(const mobile of [false,true])test.describe(mobile?'Android UA':'desktop',()=>{
 test.use({viewport:{width:412,height:915},...(mobile?{userAgent:'Mozilla/5.0 Android TexasQA'}:{})});
 test('analysis toggles defer work until the projection preview is committed',async({page})=>{
  const guards=attachPageGuards(page);await blockExternalNetwork(page);
  await page.addInitScript(()=>{
   const probe=/** @type {{analysisRequests:number}} */(/** @type {unknown} */(window));probe.analysisRequests=0;
   const send=Worker.prototype.postMessage;
   Worker.prototype.postMessage=function(/** @type {unknown} */ message,/** @type {Transferable[]|StructuredSerializeOptions|undefined} */ options){
    const packet=/** @type {{type?:string,payload?:{analysisOnly?:boolean}}|null} */(message);
    if(packet?.type==='compute'&&packet.payload?.analysisOnly)probe.analysisRequests++;
    Reflect.apply(send,this,[message,options]);
   };
  });
  await page.goto('/');await waitForMapToRender(page);await idle(page);
  await page.evaluate(()=>{for(const id of ['toggle-grid','toggle-heatmap','toggle-tx-counties']){const e=/** @type {HTMLInputElement} */(document.getElementById(id));e.checked=false;e.dispatchEvent(new Event('change'));}});
  await preview(page);
  await page.evaluate(()=>{
   /** @type {{analysisRequests:number}} */(/** @type {unknown} */(window)).analysisRequests=0;
   for(const id of ['toggle-grid','toggle-heatmap','toggle-tx-counties']){const e=/** @type {HTMLInputElement} */(document.getElementById(id));e.checked=true;e.dispatchEvent(new Event('change'));}
  });
  await idle(page);
  for(const id of ['grid-layer','heatmap-layer','counties-layer'])await expect(page.locator('#'+id)).toHaveCSS('display','none');
  expect(await page.evaluate(()=>/** @type {{analysisRequests:number}} */(/** @type {unknown} */(window)).analysisRequests)).toBe(0);
  await page.evaluate(()=>document.getElementById('warp-strength')?.dispatchEvent(new Event('change')));await idle(page);
  for(const id of ['grid-layer','heatmap-layer','counties-layer'])await expect(page.locator('#'+id)).toHaveCSS('display','block');
  await expect.poll(()=>page.locator('#grid-layer path').count()).toBeGreaterThan(0);
  await expect.poll(()=>page.locator('#heatmap-layer circle').count()).toBeGreaterThan(0);
  await expect(page.locator('#counties-layer path')).toHaveCount(254);guards.assertNoErrors();
 });
});

test('a county load finishing during preview stays hidden until commit',async({page})=>{
 const guards=attachPageGuards(page);await blockExternalNetwork(page);
 /** @type {()=>void} */ let release=()=>{};
 const held=new Promise(resolve=>{release=()=>resolve(undefined);});
 await page.route('**/tx_counties.json',async route=>{await held;await route.continue();});
 await page.goto('/');await waitForMapToRender(page);await idle(page);
 await page.evaluate(()=>{const e=/** @type {HTMLInputElement} */(document.getElementById('toggle-tx-counties'));e.checked=true;e.dispatchEvent(new Event('change'));});
 await preview(page);release();await page.waitForLoadState('networkidle');
 await expect(page.locator('#counties-layer')).toHaveCSS('display','none');
 await page.evaluate(()=>document.getElementById('warp-strength')?.dispatchEvent(new Event('change')));await idle(page);
 await expect(page.locator('#counties-layer')).toHaveCSS('display','block');await expect(page.locator('#counties-layer path')).toHaveCount(254);guards.assertNoErrors();
});
