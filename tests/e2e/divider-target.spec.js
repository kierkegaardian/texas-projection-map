// @ts-check
const { test, expect } = require('@playwright/test');
const { blockExternalNetwork, waitForMapToRender } = require('./helpers');

test('comparison divider can be grabbed beside the thin line after zoom and resize', async ({ page }) => {
  await blockExternalNetwork(page);
  await page.goto('/');
  await waitForMapToRender(page);
  await page.selectOption('#view-mode', 'compare');
  for (const size of [{ width: 831, height: 371 }, { width: 371, height: 831 }]) {
    await page.setViewportSize(size);
    await page.waitForFunction(() => {
      const map = document.getElementById('map-container');
      if (!map) return false;
      return map.style.getPropertyValue('--map-width') === `${map.clientWidth}px`
        && map.style.getPropertyValue('--map-height') === `${map.clientHeight}px`;
    });
    await waitForMapToRender(page);
    await page.locator('#btn-zoom-in').click();
    await page.waitForFunction(() => !document.getElementById('map-container')?.classList.contains('is-zooming'));
    for (const [offset, fraction] of [[-20, .2], [20, .8]]) {
      const map = await page.locator('#map').boundingBox();
      const handle = await page.locator('#compare-handle').boundingBox();
      if (!map || !handle) throw new Error('Missing map or divider');
      expect(handle.width).toBeGreaterThanOrEqual(44);
      const start = { x: handle.x + handle.width / 2 + offset, y: handle.y + handle.height * .7 };
      expect(await page.evaluate(({x, y}) => document.elementFromPoint(x, y)?.id, start)).toBe('compare-handle');
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(map.x + map.width * fraction, start.y, { steps: 5 });
      await page.mouse.up();
      await expect.poll(async () => page.locator('#compare-handle').evaluate((element) => {
        const h = element.getBoundingClientRect();
        const m = document.getElementById('map')?.getBoundingClientRect();
        return m ? (h.x + h.width / 2 - m.x) / m.width : NaN;
      })).toBeCloseTo(fraction, 2);
    }
  }
});
