// @ts-check

const {test,expect} = require('@playwright/test');
const {attachPageGuards,blockExternalNetwork,waitForMapToRender} = require('./helpers');

test('city and pin inspection survives real pointer input and city keyboard navigation',async ({page})=>{
    const guards=attachPageGuards(page);
    await blockExternalNetwork(page);
    await page.addInitScript(()=>localStorage.clear());
    await page.goto('/',{waitUntil:'domcontentloaded'});
    await waitForMapToRender(page);
    await page.locator('#toggle-cities').check();

    const cities=page.locator('#cities-layer circle.city');
    await expect(cities.first()).toBeVisible();
    await cities.first().click();
    await expect(page.locator('#hover-info')).toContainText('Tokyo');
    await expect(cities.first()).toHaveClass(/inspect-locked/);

    await page.getByRole('button',{name:'Inspect pinned location'}).click();
    await expect(page.locator('#pin-layer circle.pin')).toHaveClass(/inspect-locked/);
    await expect(page.locator('#hover-info')).toContainText('Pinned Location');

    await cities.first().focus();
    await cities.first().press('ArrowRight');
    await expect(cities.nth(1)).toBeFocused();
    await cities.nth(1).press('Enter');
    await expect(page.locator('#hover-info')).toContainText('New York');
    guards.assertNoErrors();
});
