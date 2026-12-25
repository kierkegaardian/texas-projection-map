// @ts-check

const { test, expect } = require("@playwright/test");
const { attachPageGuards, blockExternalNetwork, waitForMapToRender } = require("./helpers");

test("distortion heatmap toggle adds/removes heat-dot circles", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  const dots = page.locator("#heatmap-layer circle.heat-dot");
  await expect(dots).toHaveCount(0);

  await page.click("#toggle-heatmap");
  await expect(page.locator("#toggle-heatmap")).toBeChecked();

  await expect.poll(async () => dots.count()).toBeGreaterThan(0);

  await page.click("#toggle-heatmap");
  await expect(page.locator("#toggle-heatmap")).not.toBeChecked();

  await expect.poll(async () => dots.count()).toBe(0);

  guards.assertNoErrors();
});

