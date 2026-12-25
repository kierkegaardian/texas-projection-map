// @ts-check

const { test, expect } = require("@playwright/test");
const { attachPageGuards, blockExternalNetwork, waitForMapToRender } = require("./helpers");

test("default startup keeps warp geometry bounded and optional renderers idle", async ({ page }) => {
  const guards = attachPageGuards(page);
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  // The default build uses the bundle; TXPROJ_BUNDLE_CORE=0 tests separate scripts.
  if (process.env.TXPROJ_BUNDLE_CORE !== '0') {
    expect(await page.locator('script[defer]').evaluateAll(scripts =>
      scripts.map(script => script.getAttribute('src')))).toEqual(['app.bundle.js']);
    expect(requests.some(url => new URL(url).pathname === '/app.bundle.js')).toBe(true);
    expect(requests.some(url => new URL(url).pathname === '/app.js')).toBe(false);
  }

  const info = await page.evaluate(() => window.TexasWarp.getPerformanceInfo());
  expect(info.warpVertices).toBeLessThanOrEqual(512);
  expect(info.clipVertices).toBeLessThanOrEqual(96);
  expect(info.edgeCount).toBeLessThanOrEqual(512);
  expect(info.inverseDirty).toBe(false);

  expect(requests.some((url) => /blue_marble|topography_|gebco_bathy|three\.min\.js/.test(url))).toBe(false);
  expect(requests.some((url) => /ne_(110m|10m)_populated_places|place-search-worker\.js/.test(url))).toBe(false);
  expect(await page.locator(".gpu-raster-canvas").count()).toBe(0);
  expect(await page.locator("#topo-3d canvas").count()).toBe(0);
  guards.assertNoErrors();
});

test("slider previews and latest commits publish geometry with a matching inverse", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.evaluate(() => {
    const input = document.getElementById("warp-strength");
    input.value = "0.73";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect.poll(() => page.evaluate(() => window.__txProjectionReceipt?.preview)).toBe(true);
  expect(await page.evaluate(() => window.TexasWarp.getPerformanceInfo().inverseDirty)).toBe(false);

  await page.evaluate(() => {
    const input = document.getElementById("warp-strength");
    for (const value of ["0.21", "0.64", "0.89"]) {
      input.value = value;
      input.dispatchEvent(new Event("change", {bubbles:true}));
    }
  });
  await expect.poll(() => page.evaluate(() => window.TexasWarp.prepareOptions({}).options.warpStrength)).toBe(0.89);
  await expect(page.locator("#map-container")).toHaveAttribute("aria-busy", "false");
  const proof = await page.evaluate(() => {
    const countries = [...document.querySelectorAll("#land-layer .country")];
    const point = window.TexasWarp.warpPoint(20,30);
    return {
      count: countries.length,
      mismatch: countries.filter(el => el.getAttribute("d") !== window.TexasWarp.getWarpPath()(el.__data__)).length,
      inverse: window.TexasWarp.warpInvertApprox(...point),
      dirty: window.TexasWarp.getPerformanceInfo().inverseDirty,
      preview: window.__txProjectionReceipt.preview
    };
  });
  expect(proof.count).toBeGreaterThan(150);
  expect(proof.mismatch).toBe(0);
  expect(proof.inverse).toEqual([20,30]);
  expect(proof.dirty).toBe(false);
  expect(proof.preview).toBe(false);
  guards.assertNoErrors();
});
