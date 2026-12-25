// @ts-check

const { test, expect } = require("@playwright/test");
const {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
} = require("./helpers");

async function setRangeValue(page, selector, value) {
  await page.evaluate(
    ({ selector, value }) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`Missing element: ${selector}`);
      el.value = String(value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    },
    { selector, value }
  );
  await expect(page.locator("#map-container")).toHaveAttribute("aria-busy", "false");
}

async function warpPoint(page, lon, lat) {
  return page.evaluate(
    ({ lon, lat }) => window.TexasWarp.warpPoint(lon, lat),
    { lon, lat }
  );
}

function dist(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return Math.hypot(dx, dy);
}

test("projection presets update projection-select and re-render", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await expect(page.locator("#projection-select")).toHaveValue("mercator");

  const dBefore = await page.locator("path.country").first().getAttribute("d");
  expect(dBefore).toBeTruthy();

  const pBefore = await warpPoint(page, 20, 30);
  expect(pBefore.every(Number.isFinite)).toBe(true);

  await page.click("#projection-presets button[data-projection=\"equal-area\"]");
  await expect(page.locator("#projection-select")).toHaveValue("equal-area");

  await expect
    .poll(async () => page.locator("path.country").first().getAttribute("d"))
    .not.toBe(dBefore);

  const pAfter = await warpPoint(page, 20, 30);
  expect(pAfter.every(Number.isFinite)).toBe(true);
  expect(dist(pBefore, pAfter)).toBeGreaterThan(0.5);

  guards.assertNoErrors();
});

test("warp strength, mesh warp, and pole controls change warpPoint without producing NaN", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  const sampleLonLat = { lon: 60, lat: 20 };
  const w1 = await warpPoint(page, sampleLonLat.lon, sampleLonLat.lat);

  await setRangeValue(page, "#warp-strength", 0);
  await expect(page.locator("#warp-strength-value")).toHaveText("0.00");
  const w0 = await warpPoint(page, sampleLonLat.lon, sampleLonLat.lat);
  expect(dist(w1, w0)).toBeGreaterThan(0.5);

  await setRangeValue(page, "#warp-strength", 1);
  await expect(page.locator("#warp-strength-value")).toHaveText("1.00");
  const w1b = await warpPoint(page, sampleLonLat.lon, sampleLonLat.lat);
  expect(dist(w1, w1b)).toBeLessThan(1e-6);

  await page.selectOption("#warp-mode", "mesh");
  await expect(page.locator("#warp-mode")).toHaveValue("mesh");

  await setRangeValue(page, "#mesh-segments", 24);
  await expect(page.locator("#mesh-segments-value")).toHaveText("24");
  const m24 = await warpPoint(page, sampleLonLat.lon, sampleLonLat.lat);
  expect(m24.every(Number.isFinite)).toBe(true);

  await setRangeValue(page, "#mesh-segments", 256);
  await expect(page.locator("#mesh-segments-value")).toHaveText("256");
  const m256 = await warpPoint(page, sampleLonLat.lon, sampleLonLat.lat);
  expect(m256.every(Number.isFinite)).toBe(true);

  await setRangeValue(page, "#pole-lat", 30);
  await setRangeValue(page, "#pole-lon", 60);
  await setRangeValue(page, "#pole-spin", 45);
  await expect(page.locator("#pole-lat-value")).toHaveText("30");
  await expect(page.locator("#pole-lon-value")).toHaveText("60");
  await expect(page.locator("#pole-spin-value")).toHaveText("45");

  const pointsOk = await page.evaluate(() => {
    const pts = [
      [0, 0],
      [45, 30],
      [-120, 60],
      [170, -45],
      [-170, 10]
    ];
    const out = pts.map(([lon, lat]) => window.TexasWarp.warpPoint(lon, lat));
    return out.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
  });
  expect(pointsOk).toBe(true);

  guards.assertNoErrors();
});

test("radial exponent updates badge and changes warpPoint", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await setRangeValue(page, "#warp-strength", 1);
  await expect(page.locator("#warp-strength-value")).toHaveText("1.00");

  await page.selectOption("#warp-mode", "radial");
  await expect(page.locator("#warp-mode")).toHaveValue("radial");

  const sampleLonLat = { lon: 60, lat: 20 };

  await setRangeValue(page, "#radial-exponent", 1);
  await expect(page.locator("#radial-exponent-value")).toHaveText("1.00");
  const r1 = await warpPoint(page, sampleLonLat.lon, sampleLonLat.lat);
  expect(r1.every(Number.isFinite)).toBe(true);

  await setRangeValue(page, "#radial-exponent", 0.5);
  await expect(page.locator("#radial-exponent-value")).toHaveText("0.50");
  const r05 = await warpPoint(page, sampleLonLat.lon, sampleLonLat.lat);
  expect(r05.every(Number.isFinite)).toBe(true);
  expect(dist(r1, r05)).toBeGreaterThan(0.5);

  await setRangeValue(page, "#radial-exponent", 2);
  await expect(page.locator("#radial-exponent-value")).toHaveText("2.00");
  const r2 = await warpPoint(page, sampleLonLat.lon, sampleLonLat.lat);
  expect(r2.every(Number.isFinite)).toBe(true);
  expect(dist(r1, r2)).toBeGreaterThan(0.5);

  guards.assertNoErrors();
});
