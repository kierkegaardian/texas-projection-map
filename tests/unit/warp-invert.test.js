/* @vitest-environment jsdom */

import { describe, it, expect } from "vitest";

import "../../warp-utils.js";
import "../../warp-invert.js";

/** The 4-degree grid provides a coarse seed. Bounded Newton refinement improves
 * smooth round trips without changing grid size. Singular/folded projections
 * can still be ambiguous; those require forward-error checks, not a claim of
 * unique geographic inversion. */

describe("TexasWarpInverse", () => {
  const I = window.TexasWarpInverse;

  it("rebuild creates an inverse grid with the expected resolution", () => {
    const state = {};
    const warpPoint = (lon, lat) => [lon, lat];

    I.rebuild(state, warpPoint);

    expect(state.inverseGrid).toBeTruthy();
    expect(state.inverseGrid.step).toBe(4);

    // Lat: -90..90 step 4 => 46 values. Lon: -180..180 step 4 => 91 values.
    expect(state.inverseGrid.points).toHaveLength(46 * 91);
  });

  it("invert returns null if rebuild was not called", () => {
    const state = {};
    const warpPoint = (lon, lat) => [lon, lat];

    const out = I.invert(state, warpPoint, 0, 0);
    expect(out).toBeNull();
  });

  it("invert round-trips an identity warp within a reasonable tolerance", () => {
    const state = {};
    const warpPoint = (lon, lat) => [lon, lat];
    I.rebuild(state, warpPoint);

    const cases = [
      [0, 0],
      [12.5, -33.5],
      [-77.25, 38.9],
      [179.2, -89.8],
      [-179.7, 89.7]
    ];

    for (const [lon, lat] of cases) {
      const [x, y] = warpPoint(lon, lat);
      const out = I.invert(state, warpPoint, x, y);
      expect(out).toBeTruthy();
      const [lon2, lat2] = out;
      expect(lon2).toBeCloseTo(lon, 0); // ~1 degree
      expect(lat2).toBeCloseTo(lat, 0);
    }
  });

  it("invert can recover lon/lat for a simple affine warp", () => {
    const state = {};
    const warpPoint = (lon, lat) => [lon * 2 + 10, lat * -3 + 5];
    I.rebuild(state, warpPoint);

    const cases = [
      [0, 0],
      [45.5, 10.25],
      [-123.75, 55.5]
    ];

    for (const [lon, lat] of cases) {
      const [x, y] = warpPoint(lon, lat);
      const out = I.invert(state, warpPoint, x, y);
      expect(out).toBeTruthy();
      const [lon2, lat2] = out;
      expect(lon2).toBeCloseTo(lon, 0); // ~1 degree
      expect(lat2).toBeCloseTo(lat, 0);
    }
  });

  it("invert clamps output lon/lat to valid ranges", () => {
    const state = {};
    const warpPoint = (lon, lat) => [lon, lat];
    I.rebuild(state, warpPoint);

    const out = I.invert(state, warpPoint, 10_000, 10_000);
    expect(out).toEqual([180, 90]);
  });
});

