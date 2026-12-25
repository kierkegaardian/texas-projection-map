// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender}=require('./helpers');
/** @typedef {import('@playwright/test').Page} Page */

/** @param {Page} page */
async function ready(page){
 await page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false');
}
/** @param {Page} page @param {number[]} coords */
async function clickPlace(page,coords){
 const pixel=await page.evaluate(coords=>{
  const app=/** @type {{TexasLayersCore:{getState:()=>{lastWarpPath:{projection:()=>((coords:number[])=>number[])}}}}} */(/** @type {unknown} */(window));
  const point=app.TexasLayersCore.getState().lastWarpPath.projection()(coords);
  const layer=/** @type {SVGGElement} */(document.querySelector('#pin-layer'));
  const matrix=layer.getScreenCTM();if(!matrix)throw new Error("Pin layer is detached.");
  const screen=new DOMPoint(point[0],point[1]).matrixTransform(matrix);
  return {x:screen.x,y:screen.y};
 },coords);
 await page.mouse.click(pixel.x,pixel.y);
}
/** @param {Page} page */
const savedEntries=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('txproj.learning.v1')||'{}').profiles.default.notebookEntries);

for(const viewport of [{width:1280,height:800},{width:412,height:915}]){
 test(`pins follow the globe horizon and notebook reopening at ${viewport.width}px`,async({page})=>{
  await page.setViewportSize(viewport);await blockExternalNetwork(page);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');await waitForMapToRender(page);await ready(page);
  const menu=page.locator('#sidebar');
  const layoutReady=async()=>{
   const hidden=await menu.evaluate(e=>e.classList.contains('hidden'));
   await expect(menu).toHaveCSS('margin-left',hidden?'-320px':'0px');
   await page.waitForFunction(()=>Math.abs(document.getElementById('map-container').clientWidth-document.getElementById('warp-svg').getBoundingClientRect().width)<1);
   await ready(page);
  };
  const openMenu=async()=>{if(await menu.evaluate(e=>e.classList.contains('hidden')))await page.locator('#toggle-sidebar-btn').click();await layoutReady();};
  const closeMenu=async()=>{if(!await menu.evaluate(e=>e.classList.contains('hidden')))await page.locator('#toggle-sidebar-btn').click();await layoutReady();};
  const select=async(/** @type {string} */ id,/** @type {string} */ value)=>{await openMenu();const advanced=page.locator('#advanced-section h3[aria-expanded]');if(await advanced.getAttribute('aria-expanded')==='false')await advanced.click();await page.selectOption(id,value);await ready(page);};
  await select('#view-mode','flat');await select('#projection-select','equirectangular');await closeMenu();
  await clickPlace(page,[140,35]);await expect(page.locator('#pin-layer circle.pin')).toHaveCount(1);
  await openMenu();await page.locator('#notebook-note-input').fill('Keep this hidden-hemisphere location.');
  await page.locator('#notebook-save-btn').click();
  const entries=await savedEntries(page);expect(entries).toHaveLength(1);
  expect(entries[0].lon).toBeGreaterThan(130);expect(entries[0].lat).toBeGreaterThan(30);
  const label=(await page.locator('#notebook-current').textContent())||'';expect(label).not.toBe('');
  await select('#projection-select','orthographic');await expect(page.locator('#pin-layer circle.pin')).toHaveCount(0);
  await expect(page.locator('#notebook-current')).toHaveText(label);
  await closeMenu();await clickPlace(page,[20,20]);await expect(page.locator('#pin-layer circle.pin')).toHaveCount(1);
  await expect(page.locator('#notebook-current')).not.toHaveText(label);
  await openMenu();
  const camera=()=>page.locator('#pin-layer').evaluate(e=>e.parentElement?.getAttribute('transform'));
  const before=await camera();await page.locator('[data-action="reopen-notebook"]').click();
  await expect(page.locator('#notebook-current')).toHaveText(label);await expect(page.locator('#pin-layer circle.pin')).toHaveCount(0);
  expect(await camera()).toBe(before);expect(await savedEntries(page)).toEqual(entries);
  for(const projection of ['equirectangular','mercator','equal-area','azimuthal','orthographic','equirectangular']){
   await select('#projection-select',projection);
   await expect(page.locator('#pin-layer circle.pin')).toHaveCount(projection==='orthographic'?0:1);
   if(projection!=='orthographic'){
    const error=await page.evaluate(coords=>{
     const app=/** @type {{TexasLayersCore:{getState:()=>{lastWarpPath:{projection:()=>((coords:number[])=>number[])}}}}} */(/** @type {unknown} */(window));
     const expected=app.TexasLayersCore.getState().lastWarpPath.projection()(coords);
     const pin=document.querySelector('#pin-layer circle.pin');
     return Math.hypot(Number(pin?.getAttribute('cx'))-expected[0],Number(pin?.getAttribute('cy'))-expected[1]);
    },[entries[0].lon,entries[0].lat]);
    expect(error).toBeLessThan(1e-8);
   }
  }
  // Reopen immediately as the desktop sidebar changes the map width.
  await select('#projection-select','orthographic');await closeMenu();await clickPlace(page,[20,20]);
  await page.evaluate(()=>{document.getElementById('toggle-sidebar-btn')?.click();/** @type {HTMLButtonElement} */(document.querySelector('[data-action="reopen-notebook"]')).click();});
  await expect(page.locator('#notebook-current')).toHaveText(label);await layoutReady();
  await expect(page.locator('#pin-layer circle.pin')).toHaveCount(0);expect(await savedEntries(page)).toEqual(entries);
  await select('#view-mode','warped');await expect(page.locator('#pin-layer circle.pin')).toHaveCount(1);
  expect(await savedEntries(page)).toEqual(entries);expect(errors).toEqual([]);
 });
}
