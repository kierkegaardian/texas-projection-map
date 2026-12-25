// @ts-check

const { test, expect } = require("@playwright/test");
const { attachPageGuards, blockExternalNetwork, waitForMapToRender } = require("./helpers");

test("clicking a country locks inspect panel; Close clears it", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.route("https://nominatim.openstreetmap.org/reverse?**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        address: {
          country_code: "us",
          city: "Austin",
          state: "Texas",
          postcode: "78701",
          country: "United States"
        }
      })
    });
  });
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  // Click a reliably-large country so this doesn't flake on tiny island paths.
  const idx = await page.evaluate(() => {
    const paths = Array.from(document.querySelectorAll("path.country"));
    let bestI = 0;
    let bestArea = -1;
    for (let i = 0; i < paths.length; i++) {
      const b = paths[i].getBBox();
      const area = (b?.width || 0) * (b?.height || 0);
      if (area > bestArea) {
        bestArea = area;
        bestI = i;
      }
    }
    return bestI;
  });

  // Use a synthetic click event so we don't flake on hit-testing (complex paths can have bbox centers outside fill).
  await page.evaluate((idx) => {
    const paths = document.querySelectorAll("path.country");
    const el = paths[idx];
    if (!el) throw new Error(`Missing path.country at index ${idx}`);
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  }, idx);

  await expect(page.locator("#hover-info")).toContainText("Inspect locked");
  await expect(page.locator("#inspect-clear-btn")).toBeVisible();
  await expect(page.locator("path.country.inspect-locked")).toHaveCount(1);

  await page.click("#inspect-clear-btn");

  await expect(page.locator("path.country.inspect-locked")).toHaveCount(0);
  await expect(page.locator("#hover-info")).toContainText("Tap or hover to explore.");

  guards.assertNoErrors();
});

test("clicking map background clears inspect lock", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.route("https://nominatim.openstreetmap.org/reverse?**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        address: {
          country_code: "us",
          city: "Austin",
          state: "Texas",
          postcode: "78701",
          country: "United States"
        }
      })
    });
  });
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  const idx = await page.evaluate(() => {
    const paths = Array.from(document.querySelectorAll("path.country"));
    let bestI = 0;
    let bestArea = -1;
    for (let i = 0; i < paths.length; i++) {
      const b = paths[i].getBBox();
      const area = (b?.width || 0) * (b?.height || 0);
      if (area > bestArea) {
        bestArea = area;
        bestI = i;
      }
    }
    return bestI;
  });

  await page.evaluate((idx) => {
    const paths = document.querySelectorAll("path.country");
    const el = paths[idx];
    if (!el) throw new Error(`Missing path.country at index ${idx}`);
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  }, idx);

  await expect(page.locator("#hover-info")).toContainText("Inspect locked");
  await expect(page.locator("path.country.inspect-locked")).toHaveCount(1);

  // Dispatch the click on the SVG itself to avoid accidentally hitting another country path.
  await page.evaluate(() => {
    const el = document.querySelector("#warp-svg");
    if (!el) throw new Error("Missing #warp-svg");
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });

  await expect(page.locator("path.country.inspect-locked")).toHaveCount(0);
  await expect(page.locator("#hover-info")).toContainText("Tap or hover to explore.");

  guards.assertNoErrors();
});
