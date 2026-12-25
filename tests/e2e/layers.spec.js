// @ts-check

const { test, expect } = require("@playwright/test");
const {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
} = require("./helpers");

test("choropleth enables legend and river overlay toggles on/off", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  const beforeFills = await page.$$eval("path.country", (els) =>
    els.slice(0, 50).map((e) => e.getAttribute("fill"))
  );

  const legend = page.locator("#legend");
  await expect(legend).toHaveClass(/hidden/);

  await page.selectOption("#choropleth-select", "population");
  await expect(legend).not.toHaveClass(/hidden/);
  await expect(page.locator("#legend-title")).toHaveText("Population (est.)");
  await expect(page.locator("#legend-bar")).toHaveCSS("background-image", /linear-gradient/);

  const afterFills = await page.$$eval("path.country", (els) =>
    els.slice(0, 50).map((e) => e.getAttribute("fill"))
  );
  expect(afterFills.length).toBe(beforeFills.length);
  expect(afterFills.some((v, i) => v !== beforeFills[i])).toBe(true);

  const rivers = page.locator("path.river");
  await expect(rivers).toHaveCount(0);

  await page.check("#toggle-rivers");
  await expect.poll(async () => rivers.count()).toBeGreaterThan(0);

  await page.uncheck("#toggle-rivers");
  await expect(rivers).toHaveCount(0);

  guards.assertNoErrors();
});
