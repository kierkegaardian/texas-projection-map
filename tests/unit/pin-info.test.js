/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import nominatimFixtures from "../fixtures/nominatim-reverse.json";

/**
 * TexasPin loads lazily — it expects `window.TexasWeather` to be available at
 * call-time (not parse-time), so we stub it here.
 */
function stubWeather() {
  window.TexasWeather = {
    isEnabled: () => false,
    getLoadingHtml: () => "<div>Loading…</div>",
    getWeatherHtml: async () => "<div>Weather</div>"
  };
}

function makeD3Selection(el) {
  return {
    html(value) {
      if (value === undefined) return el.innerHTML;
      el.innerHTML = value;
      return this;
    }
  };
}

/** @type {any} */
let TexasPin;

beforeEach(async () => {
  vi.resetModules();
  delete window.TexasPin;
  delete window.TEXAS_GEOCODE_URL;
  delete window.TEXAS_GEOCODE_CONTACT;

  stubWeather();

  // Prevent Nominatim warning.
  window.TEXAS_GEOCODE_URL = "https://test-geocode.local";

  await import("../../pin-info.js");
  TexasPin = window.TexasPin;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("TexasPin", () => {
  it("uses a selected city's bundled label without a reverse geocode request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const coordsEl = document.createElement("div");
    const pinEl = document.createElement("div");
    await TexasPin.update([139.75,35.69],makeD3Selection(coordsEl),makeD3Selection(pinEl),{
      ok:true,place:"Tokyo",region:"",country:"Japan",countryCode:"",
      isUsOrCa:false,postal:"",source:"Map city data"
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pinEl.textContent).toContain("Tokyo, Japan");
    expect(TexasPin.getLastState().placeLabel).toBe("Tokyo, Japan");
  });

  it("formats a US location with ZIP label", async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => nominatimFixtures.us
    });
    vi.stubGlobal("fetch", fetchMock);

    const coordsEl = document.createElement("div");
    const pinEl = document.createElement("div");

    TexasPin.update(
      [-97.74, 30.27],
      makeD3Selection(coordsEl),
      makeD3Selection(pinEl)
    );

    // scheduleReverse fires after a timeout (throttle).
    await vi.advanceTimersByTimeAsync(1100);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(pinEl.innerHTML).toContain("Austin");
    expect(pinEl.innerHTML).toContain("TX");
    expect(pinEl.innerHTML).toContain("ZIP");
    expect(pinEl.innerHTML).toContain("78701");
  });

  it("formats a Canadian location with Postal label", async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => nominatimFixtures.ca
    });
    vi.stubGlobal("fetch", fetchMock);

    const coordsEl = document.createElement("div");
    const pinEl = document.createElement("div");

    TexasPin.update(
      [-75.70, 45.42],
      makeD3Selection(coordsEl),
      makeD3Selection(pinEl)
    );

    await vi.advanceTimersByTimeAsync(1100);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(pinEl.innerHTML).toContain("Ottawa");
    expect(pinEl.innerHTML).toContain("Postal");
    expect(pinEl.innerHTML).toContain("K1A 0B1");
    expect(pinEl.innerHTML).not.toContain("ZIP");
  });

  it("renders error message on failed reverse-geocode without crashing", async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => nominatimFixtures.error
    });
    vi.stubGlobal("fetch", fetchMock);

    const coordsEl = document.createElement("div");
    const pinEl = document.createElement("div");

    TexasPin.update(
      [2.35, 48.86],
      makeD3Selection(coordsEl),
      makeD3Selection(pinEl)
    );

    await vi.advanceTimersByTimeAsync(1100);

    expect(pinEl.innerHTML).toContain("Unable to geocode");
    expect(TexasPin.getLastState().placeLabel).toBe("");
  });

  it("renders network-failure message when fetch throws", async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn().mockRejectedValue(new Error("Network failure"));
    vi.stubGlobal("fetch", fetchMock);

    const coordsEl = document.createElement("div");
    const pinEl = document.createElement("div");

    TexasPin.update(
      [10, 20],
      makeD3Selection(coordsEl),
      makeD3Selection(pinEl)
    );

    await vi.advanceTimersByTimeAsync(1100);

    expect(pinEl.innerHTML).toContain("Location lookup failed");
    expect(TexasPin.getLastState().placeLabel).toBe("");
    expect(TexasPin.getLastState().location.ok).toBe(false);
  });

  it("does not restore a cleared pin when its lookup finishes later", async () => {
    vi.useFakeTimers();
    let finish;
    vi.stubGlobal("fetch", vi.fn(() => new Promise(resolve => {finish = resolve;})));
    const coordsEl = document.createElement("div"), pinEl = document.createElement("div");
    const pending = TexasPin.update([2.35, 48.86], makeD3Selection(coordsEl), makeD3Selection(pinEl));
    await vi.advanceTimersByTimeAsync(1100);
    await TexasPin.update(null, makeD3Selection(coordsEl), makeD3Selection(pinEl));
    finish({ok:true,json:async()=>nominatimFixtures.other});
    await pending;
    expect(TexasPin.getLastState()).toBeNull();
    expect(pinEl.innerHTML).toBe("Tap the map to pin a place.");
  });

  it("throttles rapid update() calls to a single reverse-geocode fetch", async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => nominatimFixtures.us
    });
    vi.stubGlobal("fetch", fetchMock);

    const coordsEl = document.createElement("div");
    const pinEl = document.createElement("div");
    const sel = makeD3Selection(pinEl);
    const coordsSel = makeD3Selection(coordsEl);

    // Fire three updates rapidly — only the last should result in a fetch.
    TexasPin.update([1, 1], coordsSel, sel);
    TexasPin.update([2, 2], coordsSel, sel);
    TexasPin.update([3, 3], coordsSel, sel);

    await vi.advanceTimersByTimeAsync(1100);

    // The throttle/coalescing means only 1 actual fetch fires.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // The URL should contain the last-set coordinates (rounded to 2 decimal places).
    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).toContain("lat=3");
    expect(calledUrl).toContain("lon=3");
  });

  it("shows Country row for non-US/CA locations", async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => nominatimFixtures.other
    });
    vi.stubGlobal("fetch", fetchMock);

    const coordsEl = document.createElement("div");
    const pinEl = document.createElement("div");

    TexasPin.update(
      [2.35, 48.86],
      makeD3Selection(coordsEl),
      makeD3Selection(pinEl)
    );

    await vi.advanceTimersByTimeAsync(1100);

    expect(pinEl.innerHTML).toContain("Paris");
    expect(pinEl.innerHTML).toContain("France");
    expect(pinEl.innerHTML).not.toContain("ZIP");
    expect(pinEl.innerHTML).not.toContain("Postal");
  });

  it("renders 'Unavailable' when coords are null/empty", async () => {
    const coordsEl = document.createElement("div");
    const pinEl = document.createElement("div");

    await TexasPin.update(null, makeD3Selection(coordsEl), makeD3Selection(pinEl));
    expect(coordsEl.innerHTML).toContain("Unavailable");
    expect(pinEl.innerHTML).toContain("Tap the map to pin a place.");
  });
});
