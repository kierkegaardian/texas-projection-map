// @ts-check

const { test, expect } = require("@playwright/test");
const { attachPageGuards, blockExternalNetwork, waitForMapToRender } = require("./helpers");

const STORE = {
  schemaVersion: 2,
  activeProfileId: "default",
  profiles: {
    default: {
      name: "Learner 1",
      createdAt: "2026-07-17T00:00:00.000Z",
      completedLessonIds: [],
      activeLessonId: "distortion-basics",
      notebookEntries: [{
        placeLabel: "Austin",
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
      createdAt: "2026-07-17T00:00:00.000Z",
      completedLessonIds: [],
      activeLessonId: null,
      notebookEntries: [{
        placeLabel: "Quito",
        lat: -0.1807,
        lon: -78.4678,
        containerName: "Texas",
        texasCounty: "El Paso",
        lessonId: null,
        note: "Avery private note"
      }],
      bestQuizStreak: 0,
      lastOpenedAt: ""
    },
    empty: {
      name: "New Learner",
      createdAt: "2026-07-17T00:00:00.000Z",
      completedLessonIds: [],
      activeLessonId: null,
      notebookEntries: [],
      bestQuizStreak: 0,
      lastOpenedAt: ""
    }
  }
};

/** @param {import("@playwright/test").Page} page @param {boolean} [android] */
async function seedWorksheet(page, android = false) {
  await page.addInitScript(({ store, useAndroid }) => {
    localStorage.clear();
    localStorage.setItem("txproj.learning.v1", JSON.stringify(store));
    window.__worksheetPrintCalls = 0;
    window.__worksheetWrites = [];
    window.__worksheetShares = [];
    window.print = () => { window.__worksheetPrintCalls += 1; };
    if (useAndroid) {
      window.Capacitor = {
        getPlatform: () => "android",
        Plugins: {
          Filesystem: {
            writeFile: async (options) => {
              window.__worksheetWrites.push(options);
              return { uri: "file:///cache/field-notebook-worksheet.html" };
            }
          },
          Share: {
            share: async (options) => {
              window.__worksheetShares.push(options);
              return {};
            }
          }
        }
      };
    }
  }, { store: STORE, useAndroid: android });
}

test("worksheet preview keeps learner data isolated and exposes deliberate student/key modes", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await seedWorksheet(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  const openButton = page.getByRole("button", { name: "Preview Worksheet" });
  await expect(openButton).toBeEnabled();
  await openButton.click();
  const modal = page.locator("#notebook-worksheet-modal");
  const preview = modal.locator(".worksheet-page");
  await expect(modal).toBeVisible();
  await expect(preview).toContainText("Learner: Learner 1");
  await expect(preview).toContainText("Place: ____________________");
  await expect(preview).not.toContainText("Austin");
  await expect(preview).not.toContainText("Learner 1 private note");
  await expect(preview).toContainText("What do you notice about this place?");

  await modal.getByLabel("Blank place labels").uncheck();
  await expect(preview).toContainText("Austin");
  await modal.getByLabel("Worksheet mode").selectOption("answer-key");
  await expect(preview).toContainText("Answer Key");
  await expect(preview).toContainText("Learner 1 private note");
  await expect(modal.getByLabel("Blank place labels")).toBeDisabled();
  await modal.getByLabel("Include writing prompts").uncheck();
  await expect(preview).not.toContainText("What do you notice about this place?");

  await modal.getByRole("button", { name: "Print / Save PDF" }).click();
  await expect.poll(() => page.evaluate(() => window.__worksheetPrintCalls)).toBe(1);
  await page.emulateMedia({ media: "print" });
  await expect(preview).toBeVisible();
  await expect(modal.locator(".worksheet-screen-only").first()).toBeHidden();
  await expect(page.locator("#sidebar")).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  await modal.getByRole("button", { name: "Close" }).click();
  await expect(modal).toBeHidden();
  await page.locator("#learner-profile-select").selectOption("avery");
  await openButton.click();
  await expect(preview).toContainText("Learner: Avery");
  await expect(preview).not.toContainText("Learner 1");
  await modal.getByLabel("Blank place labels").uncheck();
  await expect(preview).toContainText("Quito");
  await expect(preview).not.toContainText("Austin");
  await modal.getByRole("button", { name: "Close" }).click();

  await page.locator("#learner-profile-select").selectOption("empty");
  await expect(openButton).toBeDisabled();
  guards.assertNoErrors();
});

test("Capacitor Android exports the offline worksheet through native Share and closes on Back", async ({ page }) => {
  const guards = attachPageGuards(page);
  await blockExternalNetwork(page);
  await seedWorksheet(page, true);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await waitForMapToRender(page);

  await page.getByRole("button", { name: "Preview Worksheet" }).click();
  const modal = page.locator("#notebook-worksheet-modal");
  await expect(modal).toBeVisible();
  await expect(modal.locator(".worksheet-page")).toContainText("Learner: Learner 1");
  await expect(modal.getByRole("button", { name: "Print / Save PDF" })).toBeDisabled();
  await expect(modal).toContainText("Export an offline HTML worksheet");

  await modal.getByRole("button", { name: "Export / Share Worksheet" }).click();
  await expect.poll(() => page.evaluate(() => window.__worksheetShares.length)).toBe(1);
  const nativeExport = await page.evaluate(() => ({
    write: window.__worksheetWrites[0],
    share: window.__worksheetShares[0]
  }));
  expect(nativeExport.write.path).toBe("field-notebook-worksheet.html");
  expect(nativeExport.write.directory).toBe("CACHE");
  expect(nativeExport.write.encoding).toBe("utf8");
  expect(nativeExport.write.data).toContain("<!doctype html>");
  expect(nativeExport.write.data).toContain("Learner 1");
  expect(nativeExport.write.data).not.toContain("Avery private note");
  expect(nativeExport.share.files).toEqual(["file:///cache/field-notebook-worksheet.html"]);
  await expect(modal).toContainText("share sheet opened");

  await page.evaluate(() => window.dispatchEvent(new Event("backbutton", { cancelable: true })));
  await expect(modal).toBeHidden();
  guards.assertNoErrors();
});
