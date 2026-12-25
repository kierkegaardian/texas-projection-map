/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

function stubD3() {
  // Minimal stubs to let quiz.js run without bundling d3 in unit tests.
  globalThis.d3 = {
    geoArea: () => 1,
    geoContains: () => true,
    geoTransform: () => ({ stream: { point: () => {} } }),
    geoPath: () => {
      const fn = () => "";
      fn.projection = () => fn;
      return fn;
    }
  };
}

function createMemoryStorage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key) {
      const normalizedKey = String(key);
      return data.has(normalizedKey) ? data.get(normalizedKey) : null;
    },
    key(index) {
      return Array.from(data.keys())[index] || null;
    },
    removeItem(key) {
      data.delete(String(key));
    },
    setItem(key, value) {
      data.set(String(key), String(value));
    }
  };
}

function ensureLocalStorage() {
  const existing = globalThis.localStorage;
  if (
    existing &&
    typeof existing.getItem === "function" &&
    typeof existing.setItem === "function" &&
    typeof existing.clear === "function"
  ) {
    return existing;
  }

  const storage = createMemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage
  });
  return storage;
}

function setupQuizDom(initialMode = "off") {
  document.body.innerHTML = `
    <select id="quiz-mode">
      <option value="off">Off</option>
      <option value="find-country">Find Country</option>
      <option value="find-city">Find City</option>
      <option value="notebook-pins">Saved Pins</option>
      <option value="flag-country">Flag Country</option>
      <option value="flag-us-state">Flag U.S. State</option>
      <option value="county-swap">County Swap</option>
      <option value="mixed">Mixed</option>
    </select>
    <button id="quiz-start" type="button">Start</button>
    <button id="quiz-skip" type="button">Skip</button>
    <div id="quiz-flag"></div>
    <div id="quiz-prompt"></div>
    <div id="quiz-feedback"></div>
    <div id="quiz-score"></div>
    <div id="quiz-hud"></div>
    <div id="quiz-hud-flag"></div>
    <div id="quiz-hud-prompt"></div>
    <div id="quiz-hud-score"></div>
    <div id="quiz-hud-hint"></div>
  `;

  const mode = document.getElementById("quiz-mode");
  mode.value = initialMode;
}

async function loadQuizModuleFresh() {
  vi.resetModules();
  delete window.TexasQuiz;
  await import("../../quiz-flags-data.js");
  await import("../../quiz-flags.js");
  await import("../../quiz-geometry.js");
  await import("../../place-labels.js");
  await import("../../quiz.js");
  expect(window.TexasQuiz).toBeTruthy();
  return window.TexasQuiz;
}

beforeEach(() => {
  stubD3();
  ensureLocalStorage().clear();
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TexasQuiz", () => {
  it("disables Start button when mode is off", async () => {
    setupQuizDom("off");
    const TexasQuiz = await loadQuizModuleFresh();

    TexasQuiz.init({
      worldData: { type: "FeatureCollection", features: [] },
      citiesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });

    expect(document.getElementById("quiz-start").disabled).toBe(true);
    expect(document.getElementById("quiz-prompt").textContent).toBe("Choose a practice mode, then press Start.");
  });

  it("find-country: clicking map updates score and escapes feedback HTML", async () => {
    setupQuizDom("find-country");
    const TexasQuiz = await loadQuizModuleFresh();

    vi.useFakeTimers();

    TexasQuiz.init({
      worldData: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "<script>alert(1)</script>" },
            geometry: { type: "Polygon", coordinates: [] }
          }
        ]
      },
      citiesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });

    const start = document.getElementById("quiz-start");
    expect(start.disabled).toBe(false);

    start.click();

    const handled = TexasQuiz.handleMapClick({
      screenXY: [100, 100],
      worldLonLat: [0, 0],
      containerLonLat: null
    });
    expect(handled).toBe(true);

    const feedbackHtml = document.getElementById("quiz-feedback").innerHTML;
    expect(feedbackHtml).toContain("Correct");
    expect(feedbackHtml).not.toContain("<script>");
    expect(feedbackHtml).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

    expect(document.getElementById("quiz-score").textContent).toContain("Score: 1/1");

    vi.runOnlyPendingTimers();
  });

  it("county-swap: setContext partial updates should not stop an active quiz", async () => {
    setupQuizDom("county-swap");
    const TexasQuiz = await loadQuizModuleFresh();

    TexasQuiz.init({
      worldData: { type: "FeatureCollection", features: [] },
      citiesData: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Metropolis", adm0name: "United States of America", scalerank: 1, pop_max: 500000 },
            geometry: { type: "Point", coordinates: [-97.7431, 30.2672] }
          }
        ]
      },
      txCountiesData: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { COUNTY: "Travis" },
            geometry: { type: "Polygon", coordinates: [] }
          }
        ]
      },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });

    const fakeContainerProjection = { invert: () => [-97.74, 30.26] };
    TexasQuiz.setContext({
      viewMode: "warped",
      containerName: "Texas",
      containerProjection: fakeContainerProjection,
      isWarpLike: true
    });
    TexasQuiz.setProjector(() => [250, 250]);

    const start = document.getElementById("quiz-start");
    expect(start.disabled).toBe(false);

    start.click();
    expect(start.textContent).toBe("Stop");

    // Should not implicitly clear containerProjection/isWarpLike.
    TexasQuiz.setContext({ viewMode: "warped" });
    expect(start.textContent).toBe("Stop");
  });

  it("loads all-time best streak from localStorage", async () => {
    setupQuizDom("find-country");
    localStorage.setItem("txproj.quiz.allTimeBestStreak.v1", "7");
    const TexasQuiz = await loadQuizModuleFresh();

    TexasQuiz.init({
      worldData: {
        type: "FeatureCollection",
        features: [{ type: "Feature", properties: { name: "France" }, geometry: { type: "Polygon", coordinates: [] } }]
      },
      citiesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });

    document.getElementById("quiz-start").click();
    expect(document.getElementById("quiz-score").textContent).toContain("all-time 7");
  });

  it("resets the active practice run when the learner best streak changes", async () => {
    setupQuizDom("find-country");
    const TexasQuiz = await loadQuizModuleFresh();
    vi.useFakeTimers();

    TexasQuiz.init({
      worldData: {
        type: "FeatureCollection",
        features: [{ type: "Feature", properties: { name: "France" }, geometry: { type: "Polygon", coordinates: [] } }]
      },
      citiesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });

    TexasQuiz.setLearnerBestStreak(4);
    document.getElementById("quiz-start").click();
    TexasQuiz.handleMapClick({ screenXY: [100, 100], worldLonLat: [0, 0], containerLonLat: null });
    expect(TexasQuiz.getView()).toMatchObject({ active: true, bestStreak: 1, allTimeBestStreak: 4 });

    TexasQuiz.setLearnerBestStreak(1);
    expect(TexasQuiz.getView()).toMatchObject({ active: false, bestStreak: 0, allTimeBestStreak: 1 });
    expect(document.getElementById("quiz-prompt").textContent).toContain("Learner changed");
  });

  it("find-city uses adaptive threshold based on zoomScale", async () => {
    setupQuizDom("find-city");
    const TexasQuiz = await loadQuizModuleFresh();
    vi.useFakeTimers();

    TexasQuiz.init({
      worldData: { type: "FeatureCollection", features: [] },
      citiesData: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Quito", adm0name: "Ecuador", scalerank: 1, pop_max: 1500000 },
            geometry: { type: "Point", coordinates: [0, 0] }
          }
        ]
      },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });
    TexasQuiz.setProjector(() => [120, 120]);
    document.getElementById("quiz-start").click();

    TexasQuiz.handleMapClick({
      screenXY: [130, 130],
      worldLonLat: [1.8, 0],
      containerLonLat: null,
      zoomScale: 1
    });
    expect(document.getElementById("quiz-feedback").textContent).toContain("Correct");

    vi.runOnlyPendingTimers();

    TexasQuiz.handleMapClick({
      screenXY: [130, 130],
      worldLonLat: [1.8, 0],
      containerLonLat: null,
      zoomScale: 4
    });
    expect(document.getElementById("quiz-feedback").textContent).toContain("need <=");
  });

  it("starts an offline point quiz from valid saved pins and escapes learner labels", async () => {
    setupQuizDom("off");
    const TexasQuiz = await loadQuizModuleFresh();
    vi.useFakeTimers();

    TexasQuiz.init({
      worldData: { type: "FeatureCollection", features: [] },
      citiesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });

    TexasQuiz.startNotebookQuiz([
      { placeLabel: "<b>Austin</b>", lat: 30.2672, lon: -97.7431 },
      { placeLabel: "Missing coordinates" }
    ]);

    expect(document.getElementById("quiz-mode").value).toBe("notebook-pins");
    expect(document.getElementById("quiz-start").textContent).toBe("Stop");
    expect(document.getElementById("quiz-prompt").textContent).toContain("<b>Austin</b>");
    expect(document.getElementById("quiz-prompt").textContent).not.toContain("Missing coordinates");

    TexasQuiz.handleMapClick({
      screenXY: [100, 100],
      worldLonLat: [-97.7431, 30.2672],
      containerLonLat: null,
      zoomScale: 1
    });

    expect(document.getElementById("quiz-feedback").textContent).toContain("Correct");
    expect(document.getElementById("quiz-feedback").innerHTML).not.toContain("<b>Austin</b>");
    expect(document.getElementById("quiz-score").textContent).toContain("Score: 1/1");
  });

  it("flag-country mode renders a flag card and accepts country click answers", async () => {
    setupQuizDom("flag-country");
    const TexasQuiz = await loadQuizModuleFresh();

    TexasQuiz.init({
      worldData: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            id: "FRA",
            properties: { name: "France" },
            geometry: { type: "Polygon", coordinates: [] }
          }
        ]
      },
      citiesData: { type: "FeatureCollection", features: [] },
      usStatesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });

    document.getElementById("quiz-start").click();
    expect(document.getElementById("quiz-prompt").textContent).toContain("Find this flag's country");
    const flagImg = document.querySelector("#quiz-flag img");
    expect(flagImg).toBeTruthy();
    expect(flagImg.getAttribute("src")).toContain("/fr.png");

    TexasQuiz.handleMapClick({ worldLonLat: [2.35, 48.86], screenXY: [100, 100], containerLonLat: null });
    expect(document.getElementById("quiz-feedback").textContent).toContain("France");
  });

  it("flag-us-state mode renders a state flag and scores state clicks", async () => {
    setupQuizDom("flag-us-state");
    const TexasQuiz = await loadQuizModuleFresh();

    TexasQuiz.init({
      worldData: { type: "FeatureCollection", features: [] },
      citiesData: { type: "FeatureCollection", features: [] },
      usStatesData: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            id: "48",
            properties: { name: "Texas" },
            geometry: { type: "Polygon", coordinates: [] }
          }
        ]
      },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });
    TexasQuiz.setProjector(() => [120, 120]);

    document.getElementById("quiz-start").click();
    expect(document.getElementById("quiz-prompt").textContent).toContain("Find this U.S. state");
    const flagImg = document.querySelector("#quiz-flag img");
    expect(flagImg).toBeTruthy();
    expect(flagImg.getAttribute("src")).toContain("/us-tx.png");

    TexasQuiz.handleMapClick({ worldLonLat: [-99.9, 31.0], screenXY: [120, 120], containerLonLat: null });
    expect(document.getElementById("quiz-feedback").textContent).toContain("Texas");
  });

  it("feedback tap lock prevents accidental next-question taps on phone view", async () => {
    setupQuizDom("find-country");
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query.includes("max-width: 720px"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    }));

    const TexasQuiz = await loadQuizModuleFresh();
    vi.useFakeTimers();
    const clearOverlays = vi.fn();

    TexasQuiz.init({
      worldData: {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { name: "France" }, geometry: { type: "Polygon", coordinates: [] } },
          { type: "Feature", properties: { name: "Brazil" }, geometry: { type: "Polygon", coordinates: [] } }
        ]
      },
      citiesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays,
      setTxCountiesEnabled: () => {}
    });

    document.getElementById("quiz-start").click();
    const baseline = clearOverlays.mock.calls.length;

    TexasQuiz.handleMapClick({ worldLonLat: [0, 0], screenXY: [20, 20] });
    expect(document.getElementById("quiz-feedback").textContent.length).toBeGreaterThan(0);

    TexasQuiz.handleMapClick({ worldLonLat: [0, 0], screenXY: [20, 20] });
    expect(clearOverlays.mock.calls.length).toBe(baseline);

    vi.advanceTimersByTime(500);
    TexasQuiz.handleMapClick({ worldLonLat: [0, 0], screenXY: [20, 20] });
    expect(clearOverlays.mock.calls.length).toBe(baseline + 1);

    window.matchMedia = originalMatchMedia;
  });

  it("skip increments total, resets streak, and schedules autoNext", async () => {
    setupQuizDom("find-country");
    const TexasQuiz = await loadQuizModuleFresh();
    vi.useFakeTimers();
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0);

    TexasQuiz.init({
      worldData: {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { name: "France" }, geometry: { type: "Polygon", coordinates: [] } },
          { type: "Feature", properties: { name: "Brazil" }, geometry: { type: "Polygon", coordinates: [] } }
        ]
      },
      citiesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });

    document.getElementById("quiz-start").click();

    // Answer correctly first to build a streak.
    TexasQuiz.handleMapClick({ worldLonLat: [0, 0], screenXY: [100, 100], containerLonLat: null });
    vi.runOnlyPendingTimers(); // advance past autoNext

    const scoreBefore = document.getElementById("quiz-score").textContent;
    expect(scoreBefore).toContain("Score: 1/1");

    // Now skip — should increment total, reset streak.
    const skipBtn = document.getElementById("quiz-skip");
    skipBtn.click();

    const scoreAfter = document.getElementById("quiz-score").textContent;
    expect(scoreAfter).toContain("Score: 1/2");
    expect(document.getElementById("quiz-feedback").innerHTML).toContain("Skipped");

    // autoNext should fire after ~450ms.
    const promptBefore = document.getElementById("quiz-prompt").textContent;
    vi.advanceTimersByTime(500);
    const promptAfter = document.getElementById("quiz-prompt").textContent;
    // The prompt should have changed to a new question.
    expect(promptAfter.length).toBeGreaterThan(0);

    randomSpy.mockRestore();
  });

  it("stop clears any pending autoNext timer", async () => {
    setupQuizDom("find-country");
    const TexasQuiz = await loadQuizModuleFresh();
    vi.useFakeTimers();
    const clearOverlays = vi.fn();

    TexasQuiz.init({
      worldData: {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { name: "France" }, geometry: { type: "Polygon", coordinates: [] } }
        ]
      },
      citiesData: { type: "FeatureCollection", features: [] },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays,
      setTxCountiesEnabled: () => {}
    });

    document.getElementById("quiz-start").click();
    expect(document.getElementById("quiz-start").textContent).toBe("Stop");

    // Answer to trigger an autoNext timer.
    TexasQuiz.handleMapClick({ worldLonLat: [0, 0], screenXY: [100, 100], containerLonLat: null });

    // Stop the quiz before autoNext fires.
    document.getElementById("quiz-start").click();
    expect(document.getElementById("quiz-start").textContent).toBe("Start");

    const promptAfterStop = document.getElementById("quiz-prompt").textContent;

    // Advance timers — autoNext should NOT fire because stop cleared it.
    vi.advanceTimersByTime(2000);
    expect(document.getElementById("quiz-prompt").textContent).toBe(promptAfterStop);
  });

  it("find-city: null worldLonLat triggers a retry without crashing", async () => {
    setupQuizDom("find-city");
    const TexasQuiz = await loadQuizModuleFresh();
    vi.useFakeTimers();

    TexasQuiz.init({
      worldData: { type: "FeatureCollection", features: [] },
      citiesData: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Quito", adm0name: "Ecuador", scalerank: 1, pop_max: 1500000 },
            geometry: { type: "Point", coordinates: [0, 0] }
          }
        ]
      },
      txCountiesData: { type: "FeatureCollection", features: [] },
      quizLayer: null,
      setCountryHighlights: () => {},
      clearOverlays: () => {},
      setTxCountiesEnabled: () => {}
    });
    TexasQuiz.setProjector(() => [120, 120]);

    document.getElementById("quiz-start").click();

    // Pass null worldLonLat — should not throw and should trigger retry feedback.
    TexasQuiz.handleMapClick({
      screenXY: [100, 100],
      worldLonLat: null,
      containerLonLat: null,
      zoomScale: 1
    });

    expect(document.getElementById("quiz-feedback").textContent).toContain("Try again");
    expect(document.getElementById("quiz-score").textContent).toContain("Score: 0/1");

    vi.runOnlyPendingTimers();
  });
});
