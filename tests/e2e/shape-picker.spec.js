// @ts-check

const { test, expect } = require("@playwright/test");
const {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
} = require("./helpers");

/**
 * @param {import("@playwright/test").Page} page
 * @param {string} name
 */
async function clickCountryByName(page, name) {
  await page.locator("path.country").evaluateAll((paths, countryName) => {
    const path = paths.find((candidate) => candidate.__data__?.properties?.name === countryName);
    if (!path) throw new Error(`Missing path.country for ${countryName}`);
    path.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  }, name);
}

test("shape picker selects a container and persists recents", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  // Start from a clean recent list, but don't wipe all storage on reload.
  await page.evaluate(() => localStorage.removeItem("txproj.recentContainers.v1"));

  await page.click("#container-picker-btn");
  const modal = page.locator("#shape-picker");
  await expect(modal).not.toHaveClass(/hidden/);

  const search = page.locator("#shape-picker-search");
  await search.fill("France");

  const franceButton = page
    .locator("button.picker-item")
    .filter({ has: page.locator(".picker-item-name", { hasText: /^France$/ }) })
    .first();
  await franceButton.click();

  await expect(modal).toHaveClass(/hidden/);
  await expect(page.locator("#container-current")).toHaveText("France");

  const recents = await page.evaluate(() => localStorage.getItem("txproj.recentContainers.v1") || "");
  expect(recents).toContain("France");

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.click("#container-picker-btn");
  await expect(page.locator("#shape-picker-results")).toContainText("Recent");
  await expect(page.locator("#shape-picker-results")).toContainText("France");

  guards.assertNoErrors();
});

test("click-to-select mode switches the container to the clicked country", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await expect(page.locator("#container-current")).toHaveText("Texas");
  await page.check("#toggle-click-container");
  await clickCountryByName(page, "France");

  await expect(page.locator("#container-current")).toHaveText("France");
  await expect(page.locator("#container-select")).toHaveValue("France");
  await expect(page.locator("#main-title")).toHaveText("The France Projection");
  await expect(page.locator("path.country.inspect-locked")).toHaveCount(0);

  guards.assertNoErrors();
});
