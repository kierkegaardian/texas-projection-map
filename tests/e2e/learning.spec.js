// @ts-check

const { test, expect } = require("@playwright/test");
const {
  attachPageGuards,
  blockExternalNetwork,
  waitForMapToRender
} = require("./helpers");

/** @typedef {import("@playwright/test").Page} Page */

const LESSON_PRESETS = [
  {
    id: "distortion-basics",
    title: "Lesson 1: Distortion Basics",
    viewMode: "compare",
    projection: "equirectangular",
    ghost: true,
    grid: true,
    choropleth: "none",
    cities: false,
    counties: false,
    quizMode: "off"
  },
  {
    id: "projection-story",
    title: "Lesson 2: Projection Story",
    viewMode: "compare",
    projection: "mercator",
    ghost: false,
    grid: false,
    choropleth: "none",
    cities: false,
    counties: false,
    quizMode: "off"
  },
  {
    id: "data-vs-shape",
    title: "Lesson 3: Data vs Shape",
    viewMode: "warped",
    projection: "mercator",
    ghost: false,
    grid: false,
    choropleth: "population",
    cities: true,
    counties: false,
    quizMode: "off"
  },
  {
    id: "county-swap",
    title: "Lesson 4: County Swap",
    viewMode: "warped",
    projection: "mercator",
    ghost: false,
    grid: false,
    choropleth: "none",
    cities: false,
    counties: true,
    quizMode: "county-swap"
  },
  {
    id: "flag-command",
    title: "Lesson 5: Flag Command",
    viewMode: "warped",
    projection: "mercator",
    ghost: false,
    grid: false,
    choropleth: "none",
    cities: false,
    counties: false,
    quizMode: "flag-country"
  }
];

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
        largestArea = area;
        largestIndex = candidateIndex;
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
 * @param {string} selector
 * @param {boolean} checked
 */
async function expectChecked(page, selector, checked) {
  const assertion = expect(page.locator(selector));
  if (checked) await assertion.toBeChecked();
  else await assertion.not.toBeChecked();
}

test("Start Here lesson actions apply their map presets and active lesson UI", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await expect(page.locator("#learning-section h3")).toHaveText("Start Here");

  for (const preset of LESSON_PRESETS) {
    const action = page.locator(
      `#learning-cards button[data-action="start"][data-lesson-id="${preset.id}"]`
    );
    await action.click();

    await expect(page.locator("#learning-current .learning-title")).toHaveText(preset.title);
    await expect(action).toHaveText("Resume");
    await expect(page.locator("#view-notice")).toContainText(preset.title);
    await expect(page.locator("#container-current")).toHaveText("Texas");
    await expect(page.locator("#view-mode")).toHaveValue(preset.viewMode);
    await expect(page.locator("body")).toHaveAttribute("data-view-mode", preset.viewMode);
    await expect(page.locator("#projection-select")).toHaveValue(preset.projection);
    await expect(page.locator("#warp-strength")).toHaveValue("1");
    await expect(page.locator("#radial-exponent")).toHaveValue("1");
    await expect(page.locator("#warp-mode")).toHaveValue("radial");
    await expect(page.locator("#mesh-segments")).toHaveValue("96");
    await expect(page.locator("#pole-lat")).toHaveValue("90");
    await expect(page.locator("#pole-lon")).toHaveValue("0");
    await expect(page.locator("#pole-spin")).toHaveValue("0");
    await expect(page.locator("#choropleth-select")).toHaveValue(preset.choropleth);
    await expect(page.locator("#quiz-mode")).toHaveValue(preset.quizMode);

    await expectChecked(page, "#toggle-ghost", preset.ghost);
    await expectChecked(page, "#toggle-grid", preset.grid);
    await expectChecked(page, "#toggle-cities", preset.cities);
    await expectChecked(page, "#toggle-tx-counties", preset.counties);
    await expect(page.locator("#toggle-heatmap")).not.toBeChecked();
    await expect(page.locator("#toggle-weather")).not.toBeChecked();
    await expect(page.locator("#toggle-rivers")).not.toBeChecked();
    await expect(page.locator("#toggle-lakes")).not.toBeChecked();
    await expect(page.locator("#toggle-roads")).not.toBeChecked();
    await expect(page.locator("#toggle-peaks")).not.toBeChecked();
    await expect(page.locator("#toggle-container")).toBeChecked();
    await expect(page.locator("#toggle-clip")).toBeChecked();
    await expect(page.locator("#toggle-click-container")).not.toBeChecked();

    if (preset.viewMode === "compare") {
      await expect(page.locator("#compare-handle")).toBeVisible();
    } else {
      await expect(page.locator("#compare-handle")).toBeHidden();
    }
  }

  guards.assertNoErrors();
});

test("active lesson notice stays visible and truthful across optional map views", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => localStorage.clear());

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.locator(
    "#learning-cards button[data-action='start'][data-lesson-id='distortion-basics']"
  ).click();

  const notice = page.locator("#view-notice");
  await expect(notice).toContainText("Lesson 1: Distortion Basics");
  await expect(notice).toContainText("Compare mode");
  await expect(notice.locator(".notice-warning[role='status']")).toHaveCount(0);

  await page.selectOption("#view-mode", "satellite");
  await expect(notice).toContainText("Lesson 1: Distortion Basics");
  await expect(notice).toContainText("Satellite view");
  await expect(notice).not.toContainText("Compare mode");
  await expect(notice.locator(".notice-warning[role='status']")).toContainText(
    "this lesson expects Texas in Compare Maps"
  );

  await page.selectOption("#weather-provider", "open-meteo");
  await page.check("#toggle-weather");
  await expect(notice).toContainText("Live weather: Open-Meteo.");

  await page.selectOption("#view-mode", "topo2d");
  await expect(notice).toContainText("Lesson 1: Distortion Basics");
  await expect(notice).toContainText("2D topography");
  await expect(notice).not.toContainText("Satellite view");
  await expect(notice).toContainText("Live weather: Open-Meteo.");

  await page.selectOption("#view-mode", "topo3d");
  await expect(notice).toContainText("Lesson 1: Distortion Basics");
  await expect(notice).toContainText("unwarped global terrain surface");
  await expect(notice).toContainText("selected container shape is not applied");
  await expect(notice).toContainText("Switch to a 2D map to inspect or pin a place.");

  await page.selectOption("#view-mode", "compare");
  await expect(notice).toContainText("Compare mode");
  await expect(notice.locator(".notice-warning[role='status']")).toContainText("Weather");
  await page.locator("#learning-return-btn").click();
  await expect(notice).not.toContainText("Map setup changed");
  await expect(page.locator("#toggle-weather")).not.toBeChecked();
  await expect(page.locator("#weather-provider")).toHaveValue("auto");
  await expect(page.locator("#learning-current .learning-title")).toHaveText("Lesson 1: Distortion Basics");

  guards.assertNoErrors();
});

test("Field Notebook reopens only the active learner entry with its pin and lesson preset", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem("txproj.learning.v1", JSON.stringify({
      schemaVersion: 2,
      activeProfileId: "default",
      profiles: {
        default: {
          name: "Learner 1",
          createdAt: "2026-07-23T00:00:00.000Z",
          completedLessonIds: [],
          activeLessonId: "projection-story",
          notebookEntries: [{
            placeLabel: "Austin, TX (ZIP 78701)",
            lat: 30.2672,
            lon: -97.7431,
            containerName: "Texas",
            texasCounty: "Travis",
            lessonId: "distortion-basics",
            note: "Learner 1 private note"
          }],
          bestQuizStreak: 0,
          lastOpenedAt: ""
        },
        avery: {
          name: "Avery",
          createdAt: "2026-07-23T00:00:00.000Z",
          completedLessonIds: [],
          activeLessonId: null,
          notebookEntries: [{
            placeLabel: "Quito, Ecuador",
            lat: -0.1807,
            lon: -78.4678,
            containerName: "Texas",
            texasCounty: "El Paso",
            lessonId: "data-vs-shape",
            note: "Avery private note"
          }],
          bestQuizStreak: 0,
          lastOpenedAt: ""
        }
      }
    }));
  });
  await page.route("https://nominatim.openstreetmap.org/reverse?**", async (route) => {
    const lat = Number(new URL(route.request().url()).searchParams.get("lat"));
    const isQuito = lat < 0;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        address: isQuito ? {
          city: "Quito",
          state: "Pichincha",
          country: "Ecuador",
          country_code: "ec"
        } : {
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
  await expect(page.locator("#learning-current .learning-title")).toContainText("Projection Story");

  await page.getByRole("button", { name: "Reopen Austin" }).click();
  await expect(page.locator("#learning-current .learning-title")).toContainText("Distortion Basics");
  await expect(page.locator("#notebook-current")).toContainText("Austin");
  await expect(page.locator("#pin-layer circle.pin")).toHaveCount(1);
  await expect(page.locator("#view-mode")).toHaveValue("compare");
  await expect(page.locator("#projection-select")).toHaveValue("equirectangular");
  await expect(page.locator("#toggle-ghost")).toBeChecked();
  await expect(page.locator("#toggle-grid")).toBeChecked();

  await page.locator("#learner-profile-select").selectOption("avery");
  await expect(page.locator("#notebook-list")).toContainText("Quito");
  await expect(page.locator("#notebook-list")).not.toContainText("Austin");
  await expect(page.getByRole("button", { name: "Reopen Austin" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reopen Quito" }).click();
  await expect(page.locator("#learning-current .learning-title")).toContainText("Data vs Shape");
  await expect(page.locator("#notebook-current")).toContainText("Quito");
  await expect(page.locator("#view-mode")).toHaveValue("warped");
  await expect(page.locator("#choropleth-select")).toHaveValue("population");
  await expect(page.locator("#toggle-cities")).toBeChecked();

  const store = await page.evaluate(() => JSON.parse(localStorage.getItem("txproj.learning.v1") || "null"));
  expect(store.profiles.default).toMatchObject({
    activeLessonId: "distortion-basics",
    notebookEntries: [expect.objectContaining({ note: "Learner 1 private note" })]
  });
  expect(store.profiles.avery).toMatchObject({
    activeLessonId: "data-vs-shape",
    notebookEntries: [expect.objectContaining({ note: "Avery private note" })]
  });
  guards.assertNoErrors();
});

test("Field Notebook keeps a saved pinned note in localStorage after reload", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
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

  await page.selectOption("#view-mode", "flat");
  await clickLargestCountry(page);
  await expect(page.locator("#notebook-current")).toContainText("Austin");
  await expect(page.locator("#notebook-current")).toContainText("ZIP 78701");
  await expect(page.locator("#notebook-county-status")).toBeVisible();
  await expect(page.locator("#notebook-county-status")).toContainText("Texas county context is unavailable in this view");
  await expect(page.locator("#notebook-save-btn")).toBeEnabled();

  await page.selectOption("#view-mode", "warped");
  await expect(page.locator("#notebook-county-status")).toBeHidden();

  const note = "Compare this pin with the Texas county landing.";
  await page.locator("#notebook-note-input").fill(note);
  await page.locator("#notebook-save-btn").click();

  await expect(page.locator("#notebook-list .notebook-entry")).toHaveCount(1);
  await expect(page.locator("#notebook-list")).toContainText("Austin");
  await expect(page.locator("#notebook-list")).toContainText(note);

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await expect(page.locator("#notebook-list .notebook-entry")).toHaveCount(1);
  await expect(page.locator("#notebook-list")).toContainText("Austin");
  await expect(page.locator("#notebook-list")).toContainText(note);

  const savedEntry = await page.evaluate(() => {
    const raw = localStorage.getItem("txproj.learning.v1");
    if (!raw) return null;
    const store = JSON.parse(raw);
    return store.profiles?.default?.notebookEntries?.[0] || null;
  });
  expect(savedEntry).toMatchObject({
    placeLabel: "Austin, TX (ZIP 78701)",
    note
  });

  guards.assertNoErrors();
});

test('partial lesson steps persist after reload and remain separate between learners',async({page})=>{
  const guards=attachPageGuards(page);await blockExternalNetwork(page);
  await page.goto('/');await waitForMapToRender(page);
  const start=()=>page.locator('[data-action="start"][data-lesson-id="projection-story"]').click();
  const step=(/** @type {number} */ index)=>page.locator(`#learning-current [data-action="step"][data-step-index="${index}"]`);
  await start();await step(0).click();await expect(step(0)).toBeDisabled();
  await page.reload();await waitForMapToRender(page);await expect(step(0)).toBeDisabled();await expect(step(1)).toBeEnabled();
  await page.locator('#learner-profile-create-toggle').click();await page.locator('#learner-profile-name').fill('Step Progress Learner');await page.locator('#learner-profile-submit').click();
  const otherId=await page.locator('#learner-profile-select').inputValue();
  await start();await expect(step(0)).toBeEnabled();await step(1).click();
  await page.selectOption('#learner-profile-select','default');await expect(step(0)).toBeDisabled();await expect(step(1)).toBeEnabled();
  await page.reload();await waitForMapToRender(page);await expect(step(0)).toBeDisabled();await expect(step(1)).toBeEnabled();
  await page.selectOption('#learner-profile-select',otherId);await expect(step(0)).toBeEnabled();await expect(step(1)).toBeDisabled();
  guards.assertNoErrors();
});
