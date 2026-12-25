/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, vi } from "vitest";

/** @type {any} */
let UI;

function buildDistortionDom() {
  document.body.innerHTML = `
    <select id="projection-select">
      <option value="mercator">Mercator</option>
      <option value="equal-area">Equal Area</option>
    </select>
    <input id="warp-strength" type="range" min="0" max="1" step="0.01" value="0.25" />
    <span id="warp-strength-value"></span>
    <input id="radial-exponent" type="range" min="0.5" max="2" step="0.01" value="1.5" />
    <span id="radial-exponent-value"></span>
    <select id="warp-mode">
      <option value="radial">Radial</option>
      <option value="mesh">Mesh</option>
    </select>
    <input id="mesh-segments" type="range" min="24" max="256" step="1" value="128" />
    <span id="mesh-segments-value"></span>
    <input id="pole-lat" type="range" min="-90" max="90" step="1" value="30" />
    <span id="pole-lat-value"></span>
    <input id="pole-lon" type="range" min="-180" max="180" step="1" value="60" />
    <span id="pole-lon-value"></span>
    <input id="pole-spin" type="range" min="-180" max="180" step="1" value="45" />
    <span id="pole-spin-value"></span>
  `;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback) => setTimeout(callback, 16));
  vi.stubGlobal("cancelAnimationFrame", (id) => clearTimeout(id));
  vi.resetModules();
  delete window.TexasUI;
  buildDistortionDom();
  await import("../../ui.js");
  UI = window.TexasUI;
});

describe("TexasUI distortion controls", () => {
  it("commits after returning a preview to its original value and deduplicates release events", () => {
    const onChange=vi.fn();UI.bindDistortionControls(onChange);
    const input=document.getElementById("warp-strength");
    for(const value of ["0.5","0.25"]){
      input.value=value;input.dispatchEvent(new Event("input"));vi.advanceTimersByTime(160);
    }
    input.dispatchEvent(new Event("pointerup"));input.dispatchEvent(new Event("change"));
    expect(onChange.mock.calls.map(([options,phase])=>[phase,options.warpStrength])).toEqual([
      ["commit",0.25],["preview",0.5],["preview",0.25],["commit",0.25]
    ]);
  });

  it("readDistortionOptions reads DOM values, updates badges, and returns typed options", () => {
    document.getElementById("projection-select").value = "equal-area";
    document.getElementById("warp-strength").value = "0.6";
    document.getElementById("radial-exponent").value = "1.23";
    document.getElementById("warp-mode").value = "mesh";
    document.getElementById("mesh-segments").value = "96";
    document.getElementById("pole-lat").value = "-15";
    document.getElementById("pole-lon").value = "120";
    document.getElementById("pole-spin").value = "-45";

    const options = UI.readDistortionOptions();

    expect(options).toEqual({
      baseProjection: "equal-area",
      warpStrength: 0.6,
      radialExponent: 1.23,
      warpMode: "mesh",
      meshSegments: 96,
      poleLat: -15,
      poleLon: 120,
      poleSpin: -45
    });

    expect(document.getElementById("warp-strength-value").textContent).toBe("0.60");
    expect(document.getElementById("radial-exponent-value").textContent).toBe("1.23");
    expect(document.getElementById("mesh-segments-value").textContent).toBe("96");
    expect(document.getElementById("pole-lat-value").textContent).toBe("-15");
    expect(document.getElementById("pole-lon-value").textContent).toBe("120");
    expect(document.getElementById("pole-spin-value").textContent).toBe("-45");
  });

  it("previews throttled range input and commits it exactly once", () => {
    const onChange = vi.fn();

    UI.bindDistortionControls(onChange);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][1]).toBe("commit");

    const warpStrength = document.getElementById("warp-strength");
    warpStrength.value = "0.5";
    warpStrength.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(160);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.calls.at(-1)[0].warpStrength).toBe(0.5);
    expect(onChange.mock.calls.at(-1)[1]).toBe("preview");
    expect(document.getElementById("warp-strength-value").textContent).toBe("0.50");

    warpStrength.dispatchEvent(new Event("pointerup", { bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange.mock.calls.at(-1)[1]).toBe("commit");
    warpStrength.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(3);

    const projectionSelect = document.getElementById("projection-select");
    projectionSelect.value = "equal-area";
    projectionSelect.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(4);
    expect(onChange.mock.calls.at(-1)[0].baseProjection).toBe("equal-area");
    expect(onChange.mock.calls.at(-1)[1]).toBe("commit");
  });
});
