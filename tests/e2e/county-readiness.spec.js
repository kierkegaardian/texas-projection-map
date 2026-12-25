// @ts-check
const {test, expect} = require('@playwright/test');
const {attachPageGuards, blockExternalNetwork, waitForMapToRender} = require('./helpers');

test('County Swap waits for lazy counties and late data does not start another mode', async ({page}) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  let release = () => {};
  const held = new Promise(resolve => { release = () => resolve(undefined); });
  let requests = 0;
  await page.route('**/tx_counties.json', async route => {
    ++requests;
    await held;
    await route.continue();
  });
  try {
    await page.goto('/');
    await waitForMapToRender(page);
    await page.selectOption('#view-mode', 'warped');
    await page.waitForFunction(() => document.getElementById('map-container').getAttribute('aria-busy') === 'false');
    await page.selectOption('#quiz-mode', 'county-swap');
    await expect.poll(() => requests).toBe(1);
    await expect(page.locator('#quiz-prompt')).toHaveText('Loading Texas counties…');
    await expect(page.locator('#quiz-start')).toBeDisabled();
    await expect(page.locator('#toggle-tx-counties')).not.toBeChecked();
    await page.selectOption('#quiz-mode', 'find-country');
    await expect(page.locator('#quiz-start')).toBeEnabled();
    release();
    await page.selectOption('#quiz-mode', 'county-swap');
    await expect(page.locator('#quiz-start')).toBeEnabled();
    await expect(page.locator('#quiz-start')).toHaveText('Start');
    await page.click('#quiz-start');
    await expect(page.locator('#quiz-prompt')).toContainText('County Swap: Which Texas county contains');
    await expect(page.locator('#toggle-tx-counties')).toBeChecked();
    await expect(page.locator('.tx-county')).toHaveCount(254);
    await page.click('#quiz-skip');
    await expect(page.locator('#quiz-score')).toContainText('Score: 0/1');
    await page.click('#quiz-start');
    await expect(page.locator('#quiz-start')).toHaveText('Start');
    guards.assertNoErrors();
  } finally { release(); }
});

test('County Swap retries malformed local county data without reusing the bad cache', async ({page}) => {
  await blockExternalNetwork(page);
  let fail = true, requests = 0;
  await page.route('**/tx_counties.json', route => {
    ++requests;
    return fail ? route.fulfill({status: 200, contentType: 'application/json', body: '{}'}) : route.continue();
  });
  // Exercise the existing compatibility fallback without providing a dataset.
  await page.route('**/data.js', route => route.fulfill({contentType:'text/javascript', body:'window.txCountiesData = {type: "FeatureCollection", features: []};'}));
  await page.goto('/');
  await waitForMapToRender(page);
  await page.selectOption('#view-mode', 'warped');
  await page.waitForFunction(() => document.getElementById('map-container').getAttribute('aria-busy') === 'false');
  await page.selectOption('#quiz-mode', 'county-swap');
  await expect(page.locator('#quiz-prompt')).toHaveText('County data unavailable. Retry to start this practice.');
  await expect(page.locator('#quiz-start')).toBeDisabled();
  await expect(page.locator('#quiz-county-retry')).toBeVisible();
  fail = false;
  await page.click('#quiz-county-retry');
  await expect(page.locator('#quiz-start')).toBeEnabled();
  await expect(page.locator('#quiz-county-retry')).toBeHidden();
  expect(requests).toBe(2);
  await page.click('#quiz-start');
  await expect(page.locator('#quiz-prompt')).toContainText('County Swap: Which Texas county contains');
});
