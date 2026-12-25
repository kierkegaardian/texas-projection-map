// @ts-check

const { test, expect } = require("@playwright/test");
const {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
} = require("./helpers");

/** @typedef {import("@playwright/test").Page} Page */

/** @param {Page} page */
async function clickLargestCountry(page) {
  const index = await page.evaluate(() => {
    const paths = Array.from(document.querySelectorAll("path.country"));
    let largestIndex = 0;
    let largestArea = -1;
    paths.forEach((path, candidateIndex) => {
      const bounds = /** @type {SVGGraphicsElement} */ (path).getBBox();
      const area = bounds.width * bounds.height;
      if (area > largestArea) {
        largestIndex = candidateIndex;
        largestArea = area;
      }
    });
    return largestIndex;
  });
  await page.evaluate((candidateIndex) => {
    const path = document.querySelectorAll("path.country")[candidateIndex];
    if (!path) throw new Error(`Missing path.country at index ${candidateIndex}`);
    path.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  }, index);
}

/**
 * @param {Page} page
 * @param {string} lessonId
 */
async function completeLesson(page, lessonId) {
  await page.locator(`[data-action="start"][data-lesson-id="${lessonId}"]`).click();
  const pendingSteps = page.locator("#learning-current [data-action='step']:not([disabled])");
  while (await pendingSteps.count()) await pendingSteps.first().click();
  await page.locator("#learning-current [data-action='complete']").click();
}

test("local learner lifecycle preserves separate progress, notebook entries, and streaks", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("learner-profile-test-ready")) return;
    localStorage.clear();
    sessionStorage.setItem("learner-profile-test-ready", "1");
  });
  await page.route("https://nominatim.openstreetmap.org/reverse?**", async (route) => {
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
  await expect(page.locator("#learner-profile-select")).toHaveValue("default");
  await expect(page.locator("#learner-profile-select option:checked")).toHaveText("Learner 1");

  await page.selectOption("#view-mode", "flat");
  await clickLargestCountry(page);
  await page.locator("#notebook-note-input").fill("Learner 1 notebook");
  await page.locator("#notebook-save-btn").click();
  await completeLesson(page, "distortion-basics");
  await page.evaluate(() => window.TexasLearningUI.setBestQuizStreak(4));
  await expect(page.locator("#learning-progress")).toContainText("Best practice streak: 4");

  await page.locator("#learner-profile-create-toggle").click();
  await page.locator("#learner-profile-name").fill("Avery");
  await page.locator("#learner-profile-form button[type='submit']").click();
  await expect(page.locator("#learner-profile-select option:checked")).toHaveText("Avery");
  await expect(page.locator("#learning-progress")).toContainText("0/5");
  await expect(page.locator("#notebook-list .notebook-entry")).toHaveCount(0);
  await expect(page.locator("#view-mode")).toHaveValue("warped");
  await expect(page.locator("#notebook-current")).toContainText("No pinned place yet");
  await expect(page.locator("#notebook-save-btn")).toBeDisabled();

  await clickLargestCountry(page);
  await page.locator("#notebook-note-input").fill("Avery notebook");
  await page.locator("#notebook-save-btn").click();
  await completeLesson(page, "projection-story");
  await page.evaluate(() => window.TexasLearningUI.setBestQuizStreak(2));

  await page.locator("#learner-profile-rename-toggle").click();
  await page.locator("#learner-profile-name").fill("Avery T.");
  await page.locator("#learner-profile-submit").click();
  await expect(page.locator("#learner-profile-select option:checked")).toHaveText("Avery T.");
  await expect(page.locator("#notebook-list")).toContainText("Avery notebook");
  await expect(page.locator("#learning-progress")).toContainText("Best practice streak: 2");

  await page.locator("#learner-profile-select").selectOption({ label: "Learner 1" });
  await expect(page.locator("#learning-progress")).toContainText("1/5");
  await expect(page.locator("#learning-current .learning-title")).toContainText("Distortion Basics");
  await expect(page.locator("#notebook-list")).toContainText("Learner 1 notebook");
  await expect(page.locator("#notebook-list")).not.toContainText("Avery notebook");
  await expect(page.locator("#learning-progress")).toContainText("Best practice streak: 4");

  await page.locator("#learner-profile-select").selectOption({ label: "Avery T." });
  await expect(page.locator("#learning-progress")).toContainText("1/5");
  await expect(page.locator("#learning-progress")).toContainText("Best practice streak: 2");
  await expect(page.locator("#learning-current .learning-title")).toContainText("Projection Story");
  await expect(page.locator("#notebook-list")).toContainText("Avery notebook");
  await expect(page.locator("#notebook-list")).not.toContainText("Learner 1 notebook");

  await page.locator("#learner-profile-create-toggle").click();
  await page.locator("#learner-profile-name").fill("Guest");
  await page.locator("#learner-profile-submit").click();
  await expect(page.locator("#learner-profile-select option:checked")).toHaveText("Guest");
  await page.locator("#learner-profile-delete-toggle").click();
  await expect(page.locator("#learner-profile-delete-message")).toContainText("Delete Guest");
  await page.locator("#learner-profile-delete-submit").click();
  await expect(page.locator("#learner-profile-select option:checked")).toHaveText("Learner 1");
  await expect(page.locator("#learner-profile-select option", { hasText: "Guest" })).toHaveCount(0);

  await page.locator("#learner-profile-select").selectOption({ label: "Avery T." });

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);
  await expect(page.locator("#learner-profile-select option:checked")).toHaveText("Avery T.");
  await expect(page.locator("#notebook-list")).toContainText("Avery notebook");
  await expect(page.locator("#learning-progress")).toContainText("Best practice streak: 2");

  const profiles = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem("txproj.learning.v1") || "null");
    return Object.values(store?.profiles || {});
  });
  expect(profiles).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "Learner 1", completedLessonIds: ["distortion-basics"], bestQuizStreak: 4 }),
    expect.objectContaining({ name: "Avery T.", completedLessonIds: ["projection-story"], bestQuizStreak: 2 })
  ]));
  expect(profiles).toHaveLength(2);
  guards.assertNoErrors();
});
