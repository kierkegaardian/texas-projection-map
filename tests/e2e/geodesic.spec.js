// @ts-check

const { test, expect } = require("@playwright/test");
const {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
} = require("./helpers");

async function clickCenter(page, locator) {
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("geodesic tool draws great-circle and rhumb overlays", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.check("#toggle-geodesic");
  await expect(page.locator("#geo-readout")).toContainText("Click two points");

  const a = page.locator("path.country").nth(0);
  const b = page.locator("path.country").nth(20);

  await clickCenter(page, a);
  await expect(page.locator("#geo-readout")).toContainText("A");
  await expect(page.locator("circle.geodesic-point")).toHaveCount(1);

  await clickCenter(page, b);
  await expect(page.locator("#geo-readout")).toContainText("Great-circle");
  await expect(page.locator("#geo-readout")).toContainText("Rhumb");
  await expect(page.locator("circle.geodesic-point")).toHaveCount(2);
  await expect(page.locator("path.geodesic-line.great")).toHaveCount(1);
  await expect(page.locator("path.geodesic-line.rhumb")).toHaveCount(1);

  await page.click("#geo-clear");
  await expect(page.locator("circle.geodesic-point")).toHaveCount(0);
  await expect(page.locator("#geo-readout")).toContainText("Click two points");

  guards.assertNoErrors();
});

