// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender,attachPageGuards}=require('./helpers');
test.use({launchOptions:{args:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']}});
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {{writes:Record<string,number>,observer:MutationObserver}} Probe */
/** @param {Page} page */
const idle=page=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false');
/** @param {Page} page @param {string} id @param {string} value @param {string} [event] */
async function change(page,id,value,event='change'){
 await page.evaluate(({id,value,event})=>{const input=/** @type {HTMLInputElement} */(document.getElementById(id));input.value=value;input.dispatchEvent(new Event(event));},{id,value,event});await idle(page);
}
/** @param {Page} page */
async function observe(page){
 await page.evaluate(()=>{
  const app=/** @type {Window & {publicationProbe:Probe}} */(/** @type {unknown} */(window));
  const writes={'land-layer':0,'ghost-layer':0,'compare-land-layer':0};
  const observer=new MutationObserver(records=>{for(const record of records){const id=/** @type {Element} */(record.target).parentElement?.id;if(id&&id in writes)writes[/** @type {keyof typeof writes} */(id)]++;}});
  for(const id of Object.keys(writes))observer.observe(/** @type {Element} */(document.getElementById(id)),{subtree:true,attributes:true,attributeFilter:['d']});
  app.publicationProbe={writes,observer};
 });
}
/** @param {Page} page */
const counts=page=>page.evaluate(()=>({.../** @type {Window & {publicationProbe:Probe}} */(/** @type {unknown} */(window)).publicationProbe.writes}));
/** @param {Page} page @param {string} [id] */
const geometry=(page,id='land-layer')=>page.locator('#'+id+' path').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('d')));

for(const mobile of [false,true])test.describe(mobile?'Android UA':'desktop',()=>{
 test.use({viewport:{width:412,height:915},...(mobile?{userAgent:'Mozilla/5.0 Android TexasQA'}:{})});
 test('mode composition reuses published country and ghost geometry',async({page})=>{
  const guards=attachPageGuards(page);await blockExternalNetwork(page);await page.goto('/');await waitForMapToRender(page);await idle(page);
  await page.evaluate(()=>{const e=/** @type {HTMLInputElement} */(document.getElementById('toggle-ghost'));e.checked=true;e.dispatchEvent(new Event('change'));});
  await change(page,'view-mode','compare');const main=await geometry(page),ghost=await geometry(page,'ghost-layer'),compare=await geometry(page,'compare-land-layer');
  await observe(page);
  for(const mode of ['warped','satellite','topo2d','compare','warped','compare']){
   await change(page,'view-mode',mode);expect(await geometry(page)).toEqual(main);expect(await geometry(page,'ghost-layer')).toEqual(ghost);expect(await geometry(page,'compare-land-layer')).toEqual(compare);
  }
  expect(await counts(page)).toEqual({'land-layer':0,'ghost-layer':0,'compare-land-layer':0});guards.assertNoErrors();
 });
});

test('flat outlines stay current across warped updates, previews and base changes',async({page})=>{
 const guards=attachPageGuards(page);await blockExternalNetwork(page);await page.goto('/');await waitForMapToRender(page);await idle(page);
 await change(page,'view-mode','flat');const original=await geometry(page);await observe(page);
 await change(page,'warp-strength','.63');expect(await geometry(page)).toEqual(original);expect((await counts(page))['land-layer']).toBe(0);
 await change(page,'warp-strength','.47','input');await page.waitForFunction(()=>/** @type {Window & {__txProjectionReceipt:{preview:boolean}}} */(/** @type {unknown} */(window)).__txProjectionReceipt.preview);await idle(page);
 const preview=await geometry(page);expect(preview).not.toEqual(original);
 await change(page,'warp-strength','.47');expect(await geometry(page)).toEqual(original);
 await change(page,'projection-select','equirectangular');expect(await geometry(page)).not.toEqual(original);
 await change(page,'view-mode','compare');const compare=await geometry(page,'compare-land-layer'),warped=await geometry(page),before=await counts(page);
 await change(page,'warp-strength','.82');expect(await geometry(page)).not.toEqual(warped);expect(await geometry(page,'compare-land-layer')).toEqual(compare);
 expect((await counts(page))['compare-land-layer']).toBe(before['compare-land-layer']);guards.assertNoErrors();
});
