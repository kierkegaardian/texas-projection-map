// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,waitForMapToRender,attachPageGuards}=require('./helpers');
/** @typedef {import('@playwright/test').Page} Page */
/** @param {Page} page */
async function idle(page){await expect(page.locator('#map-container')).toHaveAttribute('aria-busy','false');await expect(page.locator('#map-container')).not.toHaveClass(/is-zooming/);}
test('desktop sidebar changes resize the SVG and unchanged resize events do no projection work',async({page})=>{
 await page.setViewportSize({width:1280,height:800});await blockExternalNetwork(page);const guards=attachPageGuards(page);
 await page.addInitScript(()=>{const send=Worker.prototype.postMessage;const probe=/** @type {{containerRequests:number}} */(/** @type {unknown} */(window));probe.containerRequests=0;Worker.prototype.postMessage=function(/** @type {unknown} */ message,/** @type {Transferable[]|StructuredSerializeOptions|undefined} */ options){if(/** @type {{type?:string}|null} */(message)?.type==='container')probe.containerRequests++;Reflect.apply(send,this,[message,options]);};});
 await page.goto('/');await waitForMapToRender(page);await idle(page);
 for(const hidden of [true,false,true,false]){
  await page.locator('#toggle-sidebar-btn').click();await expect(page.locator('#sidebar')).toHaveAttribute('aria-hidden',String(hidden));
  await expect.poll(()=>page.evaluate(()=>Math.abs(document.getElementById('map-container').clientWidth-document.getElementById('warp-svg').getBoundingClientRect().width))).toBeLessThan(1);await idle(page);
 }
 const before=await page.evaluate(()=>/** @type {{containerRequests:number}} */(/** @type {unknown} */(window)).containerRequests);
 await page.evaluate(()=>{for(let i=0;i<12;i++)window.dispatchEvent(new Event('resize'));});await page.waitForTimeout(200);await idle(page);
 expect(await page.evaluate(()=>/** @type {{containerRequests:number}} */(/** @type {unknown} */(window)).containerRequests)).toBe(before);guards.assertNoErrors();
});
for(const warp of ['radial','mesh'])test(`rotation preserves panned and zoomed ${warp} center`,async({page})=>{
 await page.setViewportSize({width:412,height:915});await blockExternalNetwork(page);const guards=attachPageGuards(page);await page.goto('/');await waitForMapToRender(page);await idle(page);
 await page.evaluate(warp=>{const e=/** @type {HTMLSelectElement} */(document.getElementById('warp-mode'));e.value=warp;e.dispatchEvent(new Event('change'));},warp);await idle(page);
 await page.mouse.move(205,400);await page.mouse.wheel(0,-450);await page.waitForTimeout(250);await idle(page);
 await page.mouse.move(190,375);await page.mouse.down();await page.mouse.move(225,395,{steps:4});await page.mouse.up();await idle(page);
 const anchor=await page.evaluate(()=>{
  const api=/** @type {{d3:{zoomTransform:(e:Element)=>{x:number,y:number,k:number}},TexasWarp:{warpInvertApprox:(x:number,y:number)=>[number,number]}}} */(/** @type {unknown} */(window));
  const svg=document.getElementById('warp-svg'),box=svg.getBoundingClientRect(),t=api.d3.zoomTransform(svg);return{coords:api.TexasWarp.warpInvertApprox((box.width/2-t.x)/t.k,(box.height/2-t.y)/t.k),k:t.k};
 });expect(anchor.k).toBeGreaterThan(1.5);
 await page.setViewportSize({width:915,height:412});
 await expect.poll(()=>page.evaluate(anchor=>{
  const api=/** @type {{d3:{zoomTransform:(e:Element)=>{x:number,y:number,k:number}},TexasWarp:{warpPoint:(lon:number,lat:number)=>[number,number]}}} */(/** @type {unknown} */(window));
  const svg=document.getElementById('warp-svg'),box=svg.getBoundingClientRect(),t=api.d3.zoomTransform(svg),point=api.TexasWarp.warpPoint(...anchor.coords);return Math.hypot(point[0]*t.k+t.x-box.width/2,point[1]*t.k+t.y-box.height/2);
 },anchor)).toBeLessThan(1);await idle(page);guards.assertNoErrors();
});

test('resize completion does not overwrite a pan made while projection is pending',async({page})=>{
 await page.setViewportSize({width:412,height:915});await blockExternalNetwork(page);const guards=attachPageGuards(page);
 await page.addInitScript(()=>{
  const probe=/** @type {{holdResize:boolean,releaseResize?:()=>void}} */(/** @type {unknown} */(window));probe.holdResize=false;const Native=Worker;
  window.Worker=class extends Native{
   /** @param {string|URL} url @param {WorkerOptions} [options] */
   constructor(url,options){super(url,options);if(!String(url).includes('projection-worker'))return;
    this.addEventListener('message',event=>{if(!probe.holdResize||event.data?.type!=='result'||event.data?.result?.kind!=='projection')return;
     event.stopImmediatePropagation();probe.releaseResize=()=>{probe.holdResize=false;this.dispatchEvent(new MessageEvent('message',{data:event.data}));};
    });
   }
  };
 });
 await page.goto('/');await waitForMapToRender(page);await idle(page);await page.evaluate(()=>{/** @type {{holdResize:boolean}} */(/** @type {unknown} */(window)).holdResize=true;});
 await page.setViewportSize({width:915,height:412});await page.waitForFunction(()=>typeof /** @type {{releaseResize?:()=>void}} */(/** @type {unknown} */(window)).releaseResize==='function');
 await page.mouse.move(250,140);await page.mouse.down();await page.mouse.move(280,160,{steps:4});await page.mouse.up();await expect(page.locator('#map-container')).not.toHaveClass(/is-zooming/);
 const transform=await page.locator('#world-layer').evaluate(node=>node.parentElement?.getAttribute('transform'));
 await page.evaluate(()=>/** @type {{releaseResize:()=>void}} */(/** @type {unknown} */(window)).releaseResize());await idle(page);
 expect(await page.locator('#world-layer').evaluate(node=>node.parentElement?.getAttribute('transform'))).toBe(transform);guards.assertNoErrors();
});
