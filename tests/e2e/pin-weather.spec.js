// @ts-check

const { test, expect } = require("@playwright/test");
const {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
} = require("./helpers");
const noaaFixture = require("../fixtures/noaa-forecast.json");
const openMeteoFixture = require("../fixtures/open-meteo-forecast.json");

test("live weather switches pin and inspect flows between NOAA and Open-Meteo", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  let noaaPointCalls = 0;
  let noaaForecastCalls = 0;
  let openMeteoCalls = 0;
  let nominatimCalls = 0;

  await page.route("https://api.weather.gov/points/**", async (route) => {
    noaaPointCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/geo+json",
      body: JSON.stringify(noaaFixture.point)
    });
  });

  await page.route("https://api.weather.gov/gridpoints/**", async (route) => {
    noaaForecastCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/geo+json",
      body: JSON.stringify(noaaFixture.forecast)
    });
  });

  await page.route("https://api.open-meteo.com/**", async (route) => {
    openMeteoCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(openMeteoFixture)
    });
  });

  await page.route("https://nominatim.openstreetmap.org/**", async (route) => {
    nominatimCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        address: {
          city: "Austin",
          state: "Texas",
          state_code: "TX",
          postcode: "78701",
          country: "United States",
          country_code: "us"
        }
      })
    });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.selectOption("#weather-provider", "noaa");
  await page.check("#toggle-weather");

  // Dispatch on the largest country so complex path hit-testing cannot make this flaky.
  await page.evaluate(() => {
    const paths = Array.from(document.querySelectorAll("path.country"));
    const country = paths.reduce((largest, candidate) => {
      const largestBounds = /** @type {SVGGraphicsElement} */ (largest).getBBox();
      const candidateBounds = /** @type {SVGGraphicsElement} */ (candidate).getBBox();
      return candidateBounds.width * candidateBounds.height > largestBounds.width * largestBounds.height
        ? candidate
        : largest;
    });
    const bounds = country.getBoundingClientRect();
    country.dispatchEvent(new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      clientX: bounds.left + bounds.width / 2,
      clientY: bounds.top + bounds.height / 2
    }));
  });

  const pinInfo = page.locator("#pin-info");
  const inspectInfo = page.locator("#hover-info");
  await expect(pinInfo).toContainText("Pinned Location");
  await expect(pinInfo).toContainText("Austin");
  await expect(pinInfo).toContainText("ZIP");
  await expect(pinInfo).toContainText("78701");
  await expect(pinInfo).toContainText("NOAA NWS");
  await expect(inspectInfo).toContainText("Inspect locked");
  await expect(inspectInfo).toContainText("NOAA NWS");

  expect(noaaPointCalls).toBeGreaterThan(0);
  expect(noaaForecastCalls).toBeGreaterThan(0);
  expect(openMeteoCalls).toBe(0);

  await page.selectOption("#weather-provider", "open-meteo");

  await expect(pinInfo).toContainText("Open-Meteo");
  await expect(pinInfo).toContainText("Temp:");
  await expect(inspectInfo).toContainText("Open-Meteo");

  expect(openMeteoCalls).toBeGreaterThan(0);
  expect(nominatimCalls).toBeGreaterThan(0);

  guards.assertNoErrors();
});
