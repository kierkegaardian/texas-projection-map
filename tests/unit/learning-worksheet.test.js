/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** @type {any} */
let Worksheet;

beforeEach(async () => {
  vi.resetModules();
  delete window.TexasLearningWorksheet;
  document.body.innerHTML = "";
  await import("../../place-labels.js");
  await import("../../learning-worksheet.js");
  Worksheet = window.TexasLearningWorksheet;
});

afterEach(() => Worksheet?.close());

function openWorksheet({ entries = [], canPrint = true, onPrint = vi.fn() } = {}) {
  const openButton = document.createElement("button");
  openButton.textContent = "Preview Worksheet";
  document.body.appendChild(openButton);
  Worksheet.init({
    openButton,
    getSnapshot: () => ({ learnerName: "Avery <Learner>", entries }),
    lessons: [{ id: "distortion-basics", title: "Lesson 1: Distortion Basics" }],
    canPrint,
    onPrint
  });
  openButton.click();
  return { openButton, onPrint };
}

const ENTRY = {
  placeLabel: "Austin <img src=x onerror=alert(1)>",
  lat: 30.2672,
  lon: -97.7431,
  containerName: "Texas & beyond",
  texasCounty: "Travis",
  lessonId: "distortion-basics",
  note: "Capital <script>alert(1)</script>"
};

describe("TexasLearningWorksheet", () => {
  it("requires the active-learner boundary", () => {
    const openButton = document.createElement("button");
    expect(() => Worksheet.init({ openButton })).toThrow("active learner snapshot");
  });

  it("renders safe student and answer-key variants with the two content toggles", () => {
    openWorksheet({ entries: [ENTRY] });

    const modal = document.getElementById("notebook-worksheet-modal");
    const preview = modal.querySelector(".worksheet-page");
    expect(modal.classList.contains("hidden")).toBe(false);
    expect(preview.textContent).toContain("Learner: Avery <Learner>");
    expect(preview.textContent).toContain("Place: ____________________");
    expect(preview.textContent).not.toContain("Austin <img");
    expect(preview.textContent).not.toContain("Capital <script>");
    expect(preview.textContent).toContain("Container: Texas & beyond");
    expect(preview.textContent).toContain("Texas county: Travis");
    expect(preview.textContent).toContain("Lesson: Lesson 1: Distortion Basics");
    expect(preview.textContent).toContain("Coordinates: 30.27, -97.74");
    expect(preview.textContent).toContain("What do you notice about this place?");
    expect(preview.querySelector("img, script")).toBeNull();

    const blankLabels = modal.querySelector("input[type='checkbox']");
    blankLabels.checked = false;
    blankLabels.dispatchEvent(new Event("change"));
    expect(preview.textContent).toContain("Austin <img src=x onerror=alert(1)>");
    expect(preview.querySelector("img, script")).toBeNull();

    const mode = modal.querySelector("select");
    mode.value = "answer-key";
    mode.dispatchEvent(new Event("change"));
    expect(blankLabels.disabled).toBe(true);
    expect(preview.textContent).toContain("Answer Key");
    expect(preview.textContent).toContain("Saved note: Capital <script>alert(1)</script>");

    const prompts = modal.querySelectorAll("input[type='checkbox']")[1];
    prompts.checked = false;
    prompts.dispatchEvent(new Event("change"));
    expect(preview.textContent).not.toContain("What do you notice about this place?");
    expect(preview.textContent).toContain("Saved note: Capital");
  });

  it("preserves stored order, caps the worksheet at ten entries, and uses safe fallbacks", () => {
    const entries = Array.from({ length: 11 }, (_, index) => ({
      placeLabel: index === 0 ? "" : `Place ${index}`,
      note: index === 0 ? "" : `Note ${index}`,
      lat: index === 0 ? Number.NaN : index,
      lon: index === 0 ? Number.POSITIVE_INFINITY : -index
    }));
    openWorksheet({ entries });
    const modal = document.getElementById("notebook-worksheet-modal");
    const mode = modal.querySelector("select");
    mode.value = "answer-key";
    mode.dispatchEvent(new Event("change"));
    const preview = modal.querySelector(".worksheet-page");

    expect(preview.querySelectorAll(".worksheet-entry")).toHaveLength(10);
    expect(preview.querySelector(".worksheet-entry-heading").textContent).toBe("1. Pinned place");
    expect(preview.textContent).toContain("No note was saved.");
    expect(preview.textContent).not.toContain("Coordinates: NaN");
    expect(preview.textContent).toContain("10. Place 9");
    expect(preview.textContent).not.toContain("Place 10");
  });

  it("prints on the web, then closes, purges learner text, and restores focus", () => {
    const onPrint = vi.fn();
    const { openButton } = openWorksheet({ entries: [ENTRY], onPrint });
    const modal = document.getElementById("notebook-worksheet-modal");
    const printButton = Array.from(modal.querySelectorAll("button"))
      .find((button) => button.textContent === "Print / Save PDF");

    printButton.click();
    expect(onPrint).toHaveBeenCalledOnce();
    expect(document.body.classList.contains("worksheet-preview-open")).toBe(true);

    const outsideButton = document.createElement("button");
    document.body.appendChild(outsideButton);
    outsideButton.focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    expect(document.activeElement).toBe(modal.querySelector("button"));

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(modal.classList.contains("hidden")).toBe(true);
    expect(modal.querySelector(".worksheet-page").textContent).toBe("");
    expect(document.activeElement).toBe(openButton);
  });

  it("keeps Android preview available while disabling direct print", () => {
    openWorksheet({ entries: [ENTRY], canPrint: false });
    const modal = document.getElementById("notebook-worksheet-modal");
    const printButton = Array.from(modal.querySelectorAll("button"))
      .find((button) => button.textContent === "Print / Save PDF");
    expect(modal.classList.contains("hidden")).toBe(false);
    expect(printButton.disabled).toBe(true);
    expect(modal.textContent).toContain("Direct printing is not available in the Android app");
  });

  it("does not open a stale empty worksheet", () => {
    const { openButton } = openWorksheet({ entries: [] });
    expect(openButton.disabled).toBe(true);
    expect(document.getElementById("notebook-worksheet-modal").classList.contains("hidden")).toBe(true);
  });

  it("re-initializes without duplicate dialogs or open handlers", () => {
    const { openButton } = openWorksheet({ entries: [ENTRY] });
    Worksheet.init({
      openButton,
      getSnapshot: () => ({ learnerName: "Avery", entries: [ENTRY] }),
      canPrint: false
    });
    expect(Worksheet.isOpen()).toBe(false);
    expect(document.querySelectorAll("#notebook-worksheet-modal")).toHaveLength(1);
    openButton.click();
    expect(document.querySelectorAll("#notebook-worksheet-modal:not(.hidden)")).toHaveLength(1);
  });
});
