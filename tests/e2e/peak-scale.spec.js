// @ts-check
const {test,expect}=require('@playwright/test');
const {blockExternalNetwork,attachPageGuards}=require('./helpers');
test.use({video:'off',viewport:{width:412,height:915},userAgent:'Mozilla/5.0 Android TexasQA',
 launchOptions:{args:['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']}});
const ready=page=>page.waitForFunction(()=>document.getElementById('map-container')?.getAttribute('aria-busy')==='false'&&!TexasLayers.getRenderState().pending&&!window.__txOverlayProjection.getState().pending&&!document.getElementById('map-container').classList.contains('is-zooming'));
const toggle=(page,id,value)=>page.evaluate(({id,value})=>{const e=document.getElementById(id);e.checked=value;e.dispatchEvent(new Event('change'));},{id,value});
const select=(page,id,value)=>page.evaluate(({id,value})=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('change'));},{id,value});
async function measure(page){
 const value=await page.evaluate(()=>{
  const circles=[...document.querySelectorAll('#peaks-layer circle.peak')];
  const widths=circles.map(node=>node.getBoundingClientRect().width);
  const errors=circles.map(node=>{const point=window.__txOverlayProjection.centroid(node.__data__);return Math.hypot(Number(node.getAttribute('cx'))-point[0],Number(node.getAttribute('cy'))-point[1]);});
  return{count:circles.length,min:Math.min(...widths),max:Math.max(...widths),error:Math.max(...errors),stroke:[...new Set(circles.map(node=>getComputedStyle(node).vectorEffect))],camera:document.querySelector('#warp-svg > g').getAttribute('transform')};
 });
 expect(value.count).toBeGreaterThan(0);expect(value.min).toBeCloseTo(5,3);expect(value.max).toBeCloseTo(5,3);
 expect(value.error).toBeLessThan(1e-8);expect(value.stroke).toEqual(['non-scaling-stroke']);return value;
}
for(const gpu of [false,true])test(`peak markers keep screen size through ${gpu?'GPU':'SVG'} camera changes`,async({page})=>{
 test.setTimeout(90000);const guards=attachPageGuards(page);await blockExternalNetwork(page);
 await page.goto(gpu?'/?lineRenderer=gpu':'/');await ready(page);
 await toggle(page,'toggle-peaks',true);await toggle(page,'toggle-rivers',true);await ready(page);await measure(page);
 await page.evaluate(()=>{const e=document.getElementById('country-search');e.value='Uvalde';e.dispatchEvent(new Event('input'));});
 await page.waitForFunction(()=>document.getElementById('search-status').textContent.includes('Centered on Uvalde'));await ready(page);
 for(let i=0;i<4;i++)await page.locator('#btn-zoom-in').click();await ready(page);await measure(page);
 await page.screenshot({path:test.info().outputPath('peaks-dense.png')});
 // Observe real zoom frames, not just the final settled radius.
 await page.evaluate(()=>{
  window.__peakFrames=[];window.__watchPeaks=true;
  const watch=()=>{if(!window.__watchPeaks)return;const node=document.querySelector('#peaks-layer circle.peak');
   if(node&&document.getElementById('map-container').classList.contains('is-zooming')){
    const matrix=document.querySelector('#warp-svg > g').transform.baseVal.consolidate().matrix,k=Math.hypot(matrix.a,matrix.b);
    window.__peakFrames.push({width:2*parseFloat(getComputedStyle(node).r)*k,k});
   }
   requestAnimationFrame(watch);
  };requestAnimationFrame(watch);
 });
 const target=await page.evaluate(()=>{
  const box=document.getElementById('warp-svg').getBoundingClientRect();
  for(let row=2;row<8;row++)for(let col=2;col<8;col++){const x=box.x+box.width*col/10,y=box.y+box.height*row/10;if(document.elementFromPoint(x,y)?.closest('#warp-svg'))return{x,y};}
  throw Error('No map wheel target');
 });
 await page.mouse.move(target.x,target.y);await page.mouse.wheel(0,-250);
 await page.waitForFunction(()=>window.__peakFrames.length>0);await ready(page);
 const frames=await page.evaluate(()=>{window.__watchPeaks=false;return window.__peakFrames;});
 expect(frames.some(frame=>frame.k>19.6)).toBe(true);for(const frame of frames)expect(frame.width).toBeCloseTo(5,3);
 await measure(page);
 // Pure panning changes positions without rewriting the peak layer's zoom style.
 await page.evaluate(()=>{window.__peakStyleWrites=0;window.__peakObserver=new MutationObserver(rows=>window.__peakStyleWrites+=rows.length);window.__peakObserver.observe(document.getElementById('peaks-layer'),{attributes:true,attributeFilter:['style']});});
 const before=await measure(page);await page.mouse.move(target.x,target.y);await page.mouse.down();await page.mouse.move(target.x+20,target.y+10,{steps:5});await page.mouse.up();await ready(page);
 expect((await measure(page)).camera).not.toBe(before.camera);
 const writes=await page.evaluate(()=>{window.__peakObserver.disconnect();return window.__peakStyleWrites;});
 // Publishing may reassert display, but the inverse zoom itself must stay unchanged.
 expect(writes).toBeLessThanOrEqual(1);
 for(const mode of ['flat','compare','warped']){await select(page,'view-mode',mode);await ready(page);await measure(page);}
 await toggle(page,'toggle-peaks',false);await ready(page);await page.locator('#btn-zoom-out').click();await ready(page);
 await toggle(page,'toggle-peaks',true);await ready(page);await measure(page);
 await page.setViewportSize({width:915,height:412});
 await page.waitForFunction(()=>{const map=document.getElementById('map-container');return map.style.getPropertyValue('--map-width')===map.clientWidth+'px';});await ready(page);await measure(page);
 await page.evaluate(()=>document.getElementById('btn-reset').click());
 // Reset schedules a D3 transition: idle can still be true before its first frame.
 // Require the reset camera before testing the settled marker bounds.
 await page.waitForFunction(()=>{
  const camera=document.querySelector('#warp-svg > g').transform.baseVal.consolidate().matrix;
  return camera.a===1&&camera.d===1&&camera.e===0&&camera.f===0;
 });
 await ready(page);await measure(page);
 if(gpu)expect(await page.evaluate(()=>window.__txGpuLines.getState().disabled)).toBe(false);
 guards.assertNoErrors();
});
