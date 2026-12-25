/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, vi } from "vitest";

/** @type {any} */
let V;

beforeEach(async () => {
  V?.init({mapContainer:null,noticeEl:null});
  vi.resetModules();
  delete window.TexasViewModes;
  await import("../../lesson-setup.js");
  await import("../../map-panels.js");
  await import("../../view-modes.js");
  V = window.TexasViewModes;

  // Reset body state between tests.
  document.body.dataset.viewMode = "";
});

describe("TexasViewModes", () => {
  it("init sets default viewMode on body and map container and hides notice", () => {
    const mapContainer = document.createElement("div");
    const noticeEl = document.createElement("div");
    noticeEl.style.display = "block";
    noticeEl.innerHTML = "x";

    V.init({ mapContainer, noticeEl });

    expect(document.body.dataset.viewMode).toBe("warped");
    expect(mapContainer.dataset.viewMode).toBe("warped");
    expect(noticeEl.querySelector(".map-panel-content").innerHTML).toBe("");
    expect(noticeEl.style.display).toBe("none");
  });

  it("setMode updates both viewMode datasets", () => {
    const mapContainer = document.createElement("div");
    const noticeEl = document.createElement("div");

    V.init({ mapContainer, noticeEl });
    for (const mode of ["flat", "compare", "satellite", "topo2d", "topo3d", "warped"]) {
      V.setMode(mode);
      expect(document.body.dataset.viewMode).toBe(mode);
      expect(mapContainer.dataset.viewMode).toBe(mode);
    }
  });

  it("replaces mode-specific notices and hides them in modes without notes", () => {
    const mapContainer = document.createElement("div");
    const noticeEl = document.createElement("div");

    V.init({ mapContainer, noticeEl });
    V.setContainerName("France");

    const messages = [
      ["compare", "base projection (left) vs France warp (right)"],
      ["satellite", "NASA Blue Marble imagery over the France warp"],
      ["topo2d", "global relief texture over the France warp"],
      ["topo3d", "unwarped global terrain surface"]
    ];
    for (const [mode, message] of messages) {
      V.setMode(mode);
      expect(noticeEl.textContent).toContain(message);
      expect(noticeEl.style.display).toBe("flex");
    }

    V.setMode("warped");
    expect(noticeEl.querySelector(".map-panel-content").innerHTML).toBe("");
    expect(noticeEl.style.display).toBe("none");
  });

  it("adds weather notice with the correct provider label", () => {
    const mapContainer = document.createElement("div");
    const noticeEl = document.createElement("div");

    V.init({ mapContainer, noticeEl });
    V.setMode("compare");
    V.setWeatherEnabled(true);

    V.setWeatherProvider("auto");
    expect(noticeEl.innerHTML).toContain("Live weather: NOAA (US) + Open-Meteo.");

    V.setWeatherProvider("noaa");
    expect(noticeEl.innerHTML).toContain("Live weather: NOAA only (US).");

    V.setWeatherProvider("open-meteo");
    expect(noticeEl.innerHTML).toContain("Live weather: Open-Meteo.");

    V.setMode("topo3d");
    expect(noticeEl.textContent).toContain("Live weather: Open-Meteo.");
    expect(noticeEl.textContent).toContain("Switch to a 2D map to inspect or pin a place.");

    V.setWeatherEnabled(false);
    expect(noticeEl.textContent).not.toContain("Live weather");
  });

  it("keeps lesson copy and flags setup mismatches across view and container changes", () => {
    const mapContainer = document.createElement("div");
    const noticeEl = document.createElement("div");

    V.init({ mapContainer, noticeEl });
    V.setLessonNotice(
      "<div class=\"notice-title\">Current Lesson</div><div class=\"notice-body\">Try compare mode.</div>",
      { containerName: "Texas", viewMode: "compare" }
    );
    V.setMode("compare");

    expect(noticeEl.innerHTML).toContain("notice-lesson");
    expect(noticeEl.innerHTML).toContain("Current Lesson");
    expect(noticeEl.innerHTML).toContain("notice-system");
    expect(noticeEl.innerHTML).toContain("Compare mode");
    expect(noticeEl.innerHTML.indexOf("notice-lesson")).toBeLessThan(noticeEl.innerHTML.indexOf("notice-system"));
    expect(noticeEl.innerHTML).not.toContain("notice-warning");

    V.setMode("satellite");
    expect(noticeEl.textContent).toContain("Current Lesson");
    expect(noticeEl.textContent).toContain("Satellite view");
    expect(noticeEl.textContent).not.toContain("Compare mode");
    expect(noticeEl.textContent).toContain("this lesson expects Texas in Compare Maps");

    V.setMode("compare");
    V.setContainerName("France");
    expect(noticeEl.textContent).toContain("base projection (left) vs France warp (right)");
    expect(noticeEl.textContent).toContain("this lesson expects Texas in Compare Maps");

    V.setContainerName("Texas");
    expect(noticeEl.innerHTML).not.toContain("notice-warning");
  });
});
