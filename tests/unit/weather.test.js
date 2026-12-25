/* @vitest-environment jsdom */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/** @type {any} */
let W;

beforeEach(async () => {
  vi.resetModules();
  delete window.TexasWeather;
  await import("../../weather.js");
  W = window.TexasWeather;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("TexasWeather", () => {
  it("getLoadingHtml returns a stable snippet", () => {
    expect(W.getLoadingHtml()).toContain("Loading forecast");
  });

  it("setProvider accepts only supported values (defaults to auto)", () => {
    W.setProvider("noaa");
    expect(W.getProvider()).toBe("noaa");

    W.setProvider("open-meteo");
    expect(W.getProvider()).toBe("open-meteo");

    W.setProvider("garbage");
    expect(W.getProvider()).toBe("auto");
  });

  it("getWeatherHtml returns empty string when disabled", async () => {
    W.setEnabled(false);
    vi.stubGlobal("fetch", vi.fn());

    const html = await W.getWeatherHtml(30, -97);
    expect(html).toBe("");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("auto provider falls back from NOAA to Open-Meteo on failure", async () => {
    W.setEnabled(true);
    W.setProvider("auto");

    const fetchMock = vi.fn(async (url) => {
      const u = String(url);
      if (u.startsWith("https://api.weather.gov/points/")) {
        return { ok: false, json: async () => ({}) };
      }
      if (u.startsWith("https://api.open-meteo.com/v1/forecast?")) {
        return {
          ok: true,
          json: async () => ({
            current: { temperature_2m: 72, wind_speed_10m: 5, weather_code: 0 },
            current_units: { temperature_2m: "°F", wind_speed_10m: "mph" }
          })
        };
      }
      throw new Error(`Unexpected URL: ${u}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const html = await W.getWeatherHtml(30, -97);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(html).toContain("Open-Meteo");
    expect(html).toContain("Temp:");
  });

  it("caches results for the same provider/coordinates", async () => {
    W.setEnabled(true);
    W.setProvider("open-meteo");

    vi.spyOn(Date, "now").mockReturnValue(1_000);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        current: { temperature_2m: 10, wind_speed_10m: 1, weather_code: 0 },
        current_units: { temperature_2m: "°C", wind_speed_10m: "m/s" }
      })
    }));
    vi.stubGlobal("fetch", fetchMock);

    const a = await W.getWeatherHtml(10, 20);
    const b = await W.getWeatherHtml(10, 20);

    expect(a).toContain("Temp:");
    expect(b).toContain("Temp:");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("escapes HTML in rendered output", async () => {
    W.setEnabled(true);
    W.setProvider("open-meteo");

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        current: { temperature_2m: 70, wind_speed_10m: 1, weather_code: 0 },
        current_units: { temperature_2m: '<b onmouseover="x">F</b>', wind_speed_10m: "mph" }
      })
    }));
    vi.stubGlobal("fetch", fetchMock);

    const html = await W.getWeatherHtml(1, 2);
    expect(html).toContain("&lt;b onmouseover=&quot;x&quot;&gt;F&lt;/b&gt;");
    expect(html).not.toContain('<b onmouseover="x">F</b>');
  });

  it("handles network failures without throwing", async () => {
    W.setEnabled(true);
    W.setProvider("open-meteo");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      })
    );

    await expect(W.getWeatherHtml(1, 2)).resolves.toContain("Weather lookup failed");
  });
});
