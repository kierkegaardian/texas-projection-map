// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender,attachPageGuards}=require('./helpers');

for(const width of [412,1280]){
 test(`divider release preserves published projection preview at ${width}px`,async({page})=>{
  const guards=attachPageGuards(page);await blockExternalNetwork(page);await page.setViewportSize({width,height:915});
  await page.goto('/');await waitForMapToRender(page);
  await page.evaluate(()=>{
   const mode=/** @type {HTMLSelectElement} */(document.getElementById('view-mode'));mode.value='compare';mode.dispatchEvent(new Event('change'));
   const ghost=/** @type {HTMLInputElement} */(document.getElementById('toggle-ghost'));ghost.checked=true;ghost.dispatchEvent(new Event('change'));
   const strength=/** @type {HTMLInputElement} */(document.getElementById('warp-strength'));strength.value='.58';strength.dispatchEvent(new Event('input'));
  });
  await page.waitForFunction(()=>/** @type {{__txProjectionReceipt?:{preview:boolean}}} */(/** @type {unknown} */(window)).__txProjectionReceipt?.preview===true);
  await expect(page.locator('#map-container')).toHaveAttribute('aria-busy','false');
  await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');
  const geometry=await page.locator('#land-layer path,#compare-svg path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')));
  const handle=await page.locator('#compare-handle').boundingBox(),map=await page.locator('#map-container').boundingBox();
  if(!handle||!map)throw new Error('Missing comparison control');
  await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height*.55);await page.mouse.down();
  await page.mouse.move(map.x+map.width*.7,handle.y+handle.height*.55,{steps:5});await page.mouse.up();
  await expect(page.locator('#map-container')).toHaveCSS('--compare-split','70%');
  await expect(page.locator('#overlay-layer')).toHaveCSS('display','none');await expect(page.locator('#ghost-layer')).toHaveCSS('display','none');
  expect(await page.locator('#land-layer path,#compare-svg path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')))).toEqual(geometry);
  expect(await page.evaluate(()=>Number(localStorage.getItem('txproj.compareSplit.v1')))).toBeCloseTo(.7,2);
  await page.evaluate(()=>document.getElementById('warp-strength')?.dispatchEvent(new Event('change')));
  await expect(page.locator('#map-container')).toHaveAttribute('aria-busy','false');
  await expect(page.locator('#ghost-layer')).toHaveCSS('display','block');guards.assertNoErrors();
 });
}
