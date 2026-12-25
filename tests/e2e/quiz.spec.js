// @ts-check

const { test, expect } = require("@playwright/test");
const { attachPageGuards, blockExternalNetwork, waitForMapToRender } = require("./helpers");

test("quiz find-country: deterministic start, score updates on click, stop resets UI", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => {
    localStorage.clear();
    let seed = 123456789;
    Math.random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.selectOption("#quiz-mode", "find-country");
  await expect(page.locator("#quiz-prompt")).toHaveText("Press Start to begin.");

  await page.click("#quiz-start");
  await expect(page.locator("#quiz-start")).toHaveText("Stop");
  await expect(page.locator("#quiz-prompt")).toContainText("Click:");

  // Click the map. When quiz is active, country paths don't stop propagation, so the SVG click handler runs.
  const map = page.locator("#warp-svg");
  const bb = await map.boundingBox();
  if (!bb) throw new Error("Expected #warp-svg to have a bounding box");
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);

  await expect(page.locator("#quiz-score")).toContainText("Score:");
  await expect(page.locator("#quiz-score")).toContainText("/1");
  await expect.poll(async () => page.locator("path.country.quiz-target").count()).toBeGreaterThan(0);

  await page.click("#quiz-start");
  await expect(page.locator("#quiz-start")).toHaveText("Start");
  await expect(page.locator("#quiz-prompt")).toHaveText("Choose a practice mode, then press Start.");
  await expect(page.locator("#quiz-feedback")).toHaveText("");
  await expect(page.locator("#quiz-score")).toHaveText("");
  await expect(page.locator("path.country.quiz-target")).toHaveCount(0);
  await expect(page.locator("path.country.quiz-clicked")).toHaveCount(0);

  guards.assertNoErrors();
});

test("Field Notebook starts an offline saved-pin quiz for only the active learner", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => {
    Math.random = () => 0;
    localStorage.setItem("txproj.learning.v1", JSON.stringify({
      schemaVersion: 2,
      activeProfileId: "default",
      profiles: {
        default: {
          name: "Learner 1",
          notebookEntries: [{ placeLabel: "Austin notebook pin", lat: 30.2672, lon: -97.7431 }],
          bestQuizStreak: 0
        },
        avery: {
          name: "Avery",
          notebookEntries: [{ placeLabel: "Quito private pin", lat: -0.1807, lon: -78.4678 }],
          bestQuizStreak: 0
        }
      }
    }));
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await expect(page.locator("#notebook-quiz-start")).toBeEnabled();
  await page.locator("#notebook-quiz-start").click();
  await expect(page.locator("#quiz-mode")).toHaveValue("notebook-pins");
  await expect(page.locator("#quiz-start")).toHaveText("Stop");
  await expect(page.locator("#quiz-prompt")).toContainText("Austin notebook pin");
  await expect(page.locator("#quiz-prompt")).not.toContainText("Quito private pin");

  await page.locator("#learner-profile-select").selectOption("avery");
  await expect(page.locator("#quiz-start")).toHaveText("Start");
  await page.locator("#notebook-quiz-start").click();
  await expect(page.locator("#quiz-prompt")).toContainText("Quito private pin");
  await expect(page.locator("#quiz-prompt")).not.toContainText("Austin notebook pin");

  guards.assertNoErrors();
});

test("country quiz scores a visible compressed Venezuela point correctly", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await page.addInitScript(() => {
    let seed = 123456789;
    Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);
  await page.selectOption("#view-mode", "warped");
  await page.waitForFunction(() => document.getElementById("map-container").getAttribute("aria-busy") === "false");
  await page.selectOption("#quiz-mode", "find-country");
  await page.click("#quiz-start");
  for (const name of ["Democratic Republic of the Congo", "Venezuela"]) {
    await expect(page.locator("#quiz-prompt")).toHaveText(`Click: ${name}`);
    const point = await page.evaluate((name) => {
      const api = /** @type {{d3:{geoCentroid:(feature:object)=>[number,number]},TexasWarp:{warpPoint:(lon:number,lat:number)=>[number,number]}}} */ (/** @type {unknown} */ (window));
      const nodes = /** @type {(SVGPathElement & {__data__:{properties:{name:string}}})[]} */ (Array.from(document.querySelectorAll("path.country")));
      const node = nodes.find((n) => n.__data__.properties.name === name);
      const matrix = node?.getScreenCTM();
      if (!node || !matrix) throw new Error("Missing country or camera");
      const xy = api.TexasWarp.warpPoint(...api.d3.geoCentroid(node.__data__));
      const screen = new DOMPoint(...xy).matrixTransform(matrix);
      const x = Math.round(screen.x), y = Math.round(screen.y);
      const local = new DOMPoint(x, y).matrixTransform(matrix.inverse());
      if (!node.isPointInFill(local)) throw new Error("Fixture click is outside the rendered country");
      return { x, y };
    }, name);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator("#quiz-feedback")).toContainText(`Correct. ${name}`);
  }
  await expect(page.locator("#quiz-score")).toContainText("Score: 2/2 | Streak: 2");
  guards.assertNoErrors();
});
