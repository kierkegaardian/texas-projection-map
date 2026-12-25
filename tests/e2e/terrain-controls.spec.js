// @ts-check
const { test, expect } = require('@playwright/test');
const { attachPageGuards, blockExternalNetwork, waitForMapToRender } = require('./helpers');

test('terrain toolbar, wheel and pinch share camera zoom without changing the 2D map', async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForMapToRender(page);
  await page.locator('#btn-zoom-in').click();
  await expect(page.locator('#btn-zoom-reset')).toHaveText('125%');
  await page.waitForFunction(() => !document.getElementById('map-container')?.classList.contains('is-zooming'));
  const flatCamera = () => page.evaluate(() => {
    const svg = /** @type {SVGSVGElement & {__zoom:{k:number,x:number,y:number}}} */ (document.querySelector('#warp-svg'));
    return { k: svg.__zoom.k, x: svg.__zoom.x, y: svg.__zoom.y };
  });
  const flatBefore = await flatCamera();
  await page.addScriptTag({ url: '/vendor/three.min.js' });
  await page.evaluate(() => {
    /** @typedef {{position:{length:()=>number}}} Camera */
    /** @typedef {{render:(scene:unknown,camera:Camera)=>void}} Renderer */
    const api = /** @type {{THREE:{WebGLRenderer:new(options:object)=>Renderer}}} */ (/** @type {unknown} */ (window));
    const Native = api.THREE.WebGLRenderer;
    api.THREE.WebGLRenderer = class extends Native {
      /** @param {object} options */
      constructor(options) {
        super(options);
        const render = this.render.bind(this);
        this.render = (scene, camera) => {
          document.getElementById('topo-3d').dataset.cameraDistance = String(camera.position.length());
          render(scene, camera);
        };
      }
    };
  });
  await page.getByRole('button', { name: 'Toggle menu', exact: true }).click();
  await page.getByRole('button', { name: 'Advanced Map Controls +' }).click();
  await page.selectOption('#view-mode', 'topo3d');
  await page.getByRole('button', { name: 'Close menu', exact: true }).click();
  await expect(page.locator('.topo3d-loading')).toBeHidden();
  const distance = async () => Number(await page.locator('#topo-3d').getAttribute('data-camera-distance'));
  await expect.poll(distance).toBeGreaterThan(0);
  const overview = await distance();
  await expect(page.locator('#btn-zoom-reset')).toHaveText('100%');
  await page.locator('#btn-zoom-in').click();
  await expect(page.locator('#btn-zoom-reset')).toHaveText('125%');
  await expect.poll(distance).toBeCloseTo(overview / 1.25, 6);
  await page.locator('#btn-zoom-out').click();
  await expect(page.locator('#btn-zoom-reset')).toHaveText('100%');
  await expect.poll(distance).toBeCloseTo(overview, 6);

  const box = await page.locator('#topo-3d canvas').boundingBox();
  if (!box) throw new Error('Terrain canvas missing');
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -100);
  await expect(page.locator('#btn-zoom-reset')).not.toHaveText('100%');
  await expect.poll(distance).toBeLessThan(overview);
  await page.locator('#btn-zoom-reset').click();
  await expect.poll(distance).toBeCloseTo(overview, 6);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 30, y }, { x: x + 30, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 60, y }, { x: x + 60, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await expect.poll(distance).toBeLessThan(overview);
  await expect(page.locator('#btn-zoom-reset')).not.toHaveText('100%');
  await page.locator('#btn-zoom-reset').click();
  await expect.poll(distance).toBeCloseTo(overview, 6);
  for (let i = 0; i < 20 && !await page.locator('#btn-zoom-in').isDisabled(); i++) await page.locator('#btn-zoom-in').click();
  await expect(page.locator('#btn-zoom-in')).toBeDisabled();
  await expect.poll(distance).toBeCloseTo(Math.hypot(0.6, 1.6), 6);
  for (let i = 0; i < 30 && !await page.locator('#btn-zoom-out').isDisabled(); i++) await page.locator('#btn-zoom-out').click();
  await expect(page.locator('#btn-zoom-out')).toBeDisabled();
  await page.locator('#btn-zoom-reset').click();
  await expect(page.locator('#btn-zoom-reset')).toHaveText('100%');
  expect(await flatCamera()).toEqual(flatBefore);
  await page.getByRole('button', { name: 'Toggle menu', exact: true }).click();
  await page.selectOption('#view-mode', 'warped');
  await expect(page.locator('#btn-zoom-reset')).toHaveText('125%');
  expect(await flatCamera()).toEqual(flatBefore);
  await page.setViewportSize({ width: 915, height: 412 });
  // Compact resize closes the menu; wait for that handler before reopening it.
  await expect(page.locator('#sidebar')).toHaveClass(/hidden/);
  await page.getByRole('button', { name: 'Toggle menu', exact: true }).click();
  await expect(page.locator('#sidebar')).not.toHaveClass(/hidden/);
  const advanced = page.getByRole('button', { name: 'Advanced Map Controls +' });
  if (await advanced.isVisible()) await advanced.click();
  await page.selectOption('#view-mode', 'topo3d');
  await page.getByRole('button', { name: 'Close menu', exact: true }).click();
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#topo-3d canvas');
    return canvas && canvas.getBoundingClientRect().width > canvas.getBoundingClientRect().height;
  });
  await expect.poll(distance).toBeLessThan(overview);
  const landscapeOverview = await distance(), landscapeFlat = await flatCamera();
  await page.locator('#btn-zoom-in').click();
  await expect(page.locator('#btn-zoom-reset')).toHaveText('125%');
  await expect.poll(distance).toBeCloseTo(landscapeOverview / 1.25, 6);
  await page.locator('#btn-zoom-reset').click();
  await expect.poll(distance).toBeCloseTo(landscapeOverview, 6);
  expect(await flatCamera()).toEqual(landscapeFlat);
  guards.assertNoErrors();
});
