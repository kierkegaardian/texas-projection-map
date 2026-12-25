// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender}=require('./helpers');
/** @typedef {import('@playwright/test').Page} Page */
/** @param {Page} page */
const ready=page=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false');
/** @param {Page} page */
const move=page=>page.evaluate(()=>document.getElementById('warp-svg').dispatchEvent(new MouseEvent('mousemove',{clientX:200,clientY:350,bubbles:true})));
for(const width of [412,1280]){
 test(`cursor leaves and stationary projection changes stay current at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:915});await blockExternalNetwork(page);await page.goto('/');await waitForMapToRender(page);await ready(page);
  const cursor=page.locator('#distortion-cursor');await move(page);await expect(cursor).toContainText('Cursor');const before=await cursor.textContent();
  await page.evaluate(()=>{const e=document.getElementById('warp-strength');e.value='.45';e.dispatchEvent(new Event('change'));});await ready(page);
  await expect(cursor).toContainText('Cursor');await expect(cursor).not.toHaveText(before);const stationary=await cursor.textContent();await move(page);await expect(cursor).toHaveText(stationary);
  await page.evaluate(()=>{const svg=document.getElementById('warp-svg');svg.dispatchEvent(new MouseEvent('mousemove',{clientX:210,clientY:355,bubbles:true}));svg.dispatchEvent(new MouseEvent('mouseleave'));});
  await expect(cursor).toBeEmpty();await page.waitForTimeout(100);await expect(cursor).toBeEmpty();
  await page.evaluate(()=>{const e=document.getElementById('warp-strength');e.value='.7';e.dispatchEvent(new Event('change'));});await ready(page);await page.waitForTimeout(80);await expect(cursor).toBeEmpty();
 });
}
test('learner switch cancels pending pin statistics and prevents later restoration',async({page})=>{
 await page.setViewportSize({width:412,height:915});await blockExternalNetwork(page);await page.goto('/');await waitForMapToRender(page);await ready(page);
 await page.evaluate(()=>{document.getElementById('learner-profile-create-toggle').click();document.getElementById('learner-profile-name').value='Cursor Learner';document.getElementById('learner-profile-submit').click();});
 const select=page.locator('#learner-profile-select');await expect(select).not.toHaveValue('default');const other=await select.inputValue();await page.evaluate(()=>{const e=document.getElementById('learner-profile-select');e.value='default';e.dispatchEvent(new Event('change'));});
 await page.evaluate(other=>{
  document.getElementById('warp-svg').dispatchEvent(new MouseEvent('click',{clientX:200,clientY:350,bubbles:true}));
  if(!document.querySelector('#pin-layer circle.pin'))throw new Error('Pin fixture did not select a location');
  const e=document.getElementById('learner-profile-select');e.value=other;e.dispatchEvent(new Event('change'));
 },other);
 await expect(page.locator('#pin-layer circle.pin')).toHaveCount(0);await expect(page.locator('#distortion-cursor')).toBeEmpty();
 await page.evaluate(()=>{const e=document.getElementById('warp-strength');e.value='.62';e.dispatchEvent(new Event('change'));});await ready(page);await page.waitForTimeout(100);
 await expect(page.locator('#distortion-cursor')).toBeEmpty();await expect(page.locator('#pin-layer circle.pin')).toHaveCount(0);
});
