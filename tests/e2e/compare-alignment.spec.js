// @ts-check
const { test, expect } = require('@playwright/test');
const { attachPageGuards, blockExternalNetwork, waitForMapToRender } = require('./helpers');

test('divider reveals stationary maps and keeps their shared origin after resize', async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.goto('/');
  await waitForMapToRender(page);
  await page.selectOption('#view-mode', 'compare');
  for (const size of [{ width: 1280, height: 800 }, { width: 831, height: 371 }]) {
    await page.setViewportSize(size);
    await page.waitForFunction(() => {
      const map = document.getElementById('map-container');
      return map?.style.getPropertyValue('--map-width') === `${map.clientWidth}px`
        && map.style.getPropertyValue('--map-height') === `${map.clientHeight}px`;
    });
    await expect(page.locator('#map-container')).toHaveAttribute('aria-busy', 'false');
    const map = await page.locator('#map').boundingBox();
    if (!map) throw new Error('Missing map');
    for (const fraction of [.2, .5, .8]) {
      const handle = await page.locator('#compare-handle').boundingBox();
      if (!handle) throw new Error('Missing divider');
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height * .65);
      await page.mouse.down();
      await page.mouse.move(map.x + map.width * fraction, handle.y + handle.height * .65);
      // Check during movement, before the release renderer can correct anything.
      await expect.poll(async () => page.locator('#warp-svg').evaluate(e => e.getBoundingClientRect().x)).toBeCloseTo(map.x, 1);
      await page.mouse.up();
      for (const id of ['#warp-svg', '#compare-svg']) {
        const svg = await page.locator(id).boundingBox();
        expect(svg?.x).toBeCloseTo(map.x, 1);
        expect(svg?.width).toBeCloseTo(map.width, 1);
      }
      // Hidden right-map geometry must not intercept the left comparison side.
      const hit = await page.evaluate(({x, y}) => document.elementFromPoint(x, y)?.closest('#warp-pane') !== null,
        {x: map.x + map.width * .1, y: map.y + map.height * .75});
      expect(hit).toBe(false);
    }
  }
  await page.evaluate(() => {
    const mode = /** @type {HTMLSelectElement} */ (document.getElementById('view-mode'));
    mode.value = 'warped'; mode.dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#map-container')).toHaveAttribute('data-view-mode', 'warped');
  const reset = await page.locator('#warp-pane').evaluate(e => ({
    clip: getComputedStyle(e).clipPath,
    hint: getComputedStyle(/** @type {Element} */ (e.firstElementChild)).willChange
  }));
  expect(reset).toEqual({clip: 'none', hint: 'auto'});
  guards.assertNoErrors();
});
