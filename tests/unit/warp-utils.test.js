/* @vitest-environment jsdom */

import { describe, it, expect } from "vitest";

import "../../warp-utils.js";

function expectVectorClose(actual, expected, precision = 10) {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, index) => {
    expect(value).toBeCloseTo(expected[index], precision);
  });
}

describe("TexasWarpUtils", () => {
  const U = window.TexasWarpUtils;

  it("clamp clamps to the provided range", () => {
    expect(U.clamp(5, 0, 3)).toBe(3);
    expect(U.clamp(-1, 0, 3)).toBe(0);
    expect(U.clamp(2, 0, 3)).toBe(2);
    expect(U.clamp(0, 0, 3)).toBe(0);
    expect(U.clamp(3, 0, 3)).toBe(3);
  });

  it("clamp intentionally resolves an inverted range to the supplied minimum", () => {
    // This documents the Math.max(min, Math.min(max, value)) behavior. The
    // helper does not reorder bounds, so min > max always produces min.
    expect(U.clamp(-10, 3, 1)).toBe(3);
    expect(U.clamp(2, 3, 1)).toBe(3);
    expect(U.clamp(10, 3, 1)).toBe(3);
  });

  it("clamp saturates infinities and intentionally propagates NaN", () => {
    // Non-finite values follow native Math.min/Math.max semantics.
    expect(U.clamp(Infinity, -2, 4)).toBe(4);
    expect(U.clamp(-Infinity, -2, 4)).toBe(-2);
    expect(U.clamp(7, -Infinity, Infinity)).toBe(7);
    expect(U.clamp(NaN, -2, 4)).toBeNaN();
    expect(U.clamp(1, NaN, 4)).toBeNaN();
    expect(U.clamp(1, -2, NaN)).toBeNaN();
  });

  it("squareToDisk returns the origin for (0,0)", () => {
    expect(U.squareToDisk(0, 0)).toEqual([0, 0]);
  });

  it("squareToDisk stays finite and inside the disk over [-1,1]²", () => {
    const samples = [-1, -0.75, -0.25, 0, 0.25, 0.75, 1];
    samples.forEach((u) => {
      samples.forEach((v) => {
        const out = U.squareToDisk(u, v);
        expect(out.every(Number.isFinite)).toBe(true);
        expect(Math.hypot(out[0], out[1])).toBeLessThanOrEqual(1 + 1e-12);
      });
    });
  });

  it.each([
    [0.25, -0.6],
    [0.8, 0.2],
    [-0.4, -1]
  ])("squareToDisk preserves reflection and coordinate-swap symmetry at (%s,%s)", (u, v) => {
    const base = U.squareToDisk(u, v);
    expectVectorClose(U.squareToDisk(-u, v), [-base[0], base[1]]);
    expectVectorClose(U.squareToDisk(u, -v), [base[0], -base[1]]);
    expectVectorClose(U.squareToDisk(v, u), [base[1], base[0]]);
  });

  it("resamplePolygon returns the requested number of points", () => {
    const tri = [
      [0, 0],
      [2, 0],
      [0, 1]
    ];
    const out = U.resamplePolygon(tri, 12);
    expect(out).toHaveLength(12);
    out.forEach((p) => {
      expect(p).toHaveLength(2);
      expect(Number.isFinite(p[0])).toBe(true);
      expect(Number.isFinite(p[1])).toBe(true);
    });
  });

  it("resamplePolygon treats open and explicitly closed rings identically", () => {
    const open = [
      [0, 0],
      [3, 0],
      [3, 1],
      [0, 1]
    ];
    const closed = [...open, open[0]];
    expect(U.resamplePolygon(open, 16)).toEqual(U.resamplePolygon(closed, 16));
  });

  it("resamplePolygon returns available vertices for a zero-length perimeter", () => {
    const degenerate = [
      [2, 3],
      [2, 3],
      [2, 3]
    ];
    // With no distance to interpolate, the intentional fallback is the input
    // ring (up to count), rather than invented duplicate samples.
    expect(U.resamplePolygon(degenerate, 8)).toEqual(degenerate);
  });

  it("meanValueWeights matches polygon length and sums to ~1 inside it", () => {
    const square = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ];
    const w = U.meanValueWeights([0.5, 0.5], square);
    const sum = w.reduce((acc, v) => acc + v, 0);
    expect(w).toHaveLength(square.length);
    expect(sum).toBeCloseTo(1, 8);
    w.forEach((v) => expect(Number.isFinite(v)).toBe(true));
  });

  it("meanValueWeights returns a one-hot weight when point equals a vertex", () => {
    const square = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ];
    const w = U.meanValueWeights([0, 0], square);
    expect(w).toEqual([1, 0, 0, 0]);
  });

  it.each([
    [0, 0],
    [90, 0],
    [-90, 0],
    [45.123, -23.75],
    [180, 0],
    [-180, 0],
    [179.999, 45],
    [-179.999, -45]
  ])("lonLatToVector/vectorToLonLat round-trips (%s,%s)", (lon, lat) => {
    const vec = U.lonLatToVector(lon, lat);
    const [lon2, lat2] = U.vectorToLonLat(vec);
    const lonDelta = ((lon2 - lon + 540) % 360) - 180;
    expect(U.norm3(vec)).toBeCloseTo(1, 10);
    expect(lonDelta).toBeCloseTo(0, 6);
    expect(lat2).toBeCloseTo(lat, 6);
  });

  it.each([
    [30, 90],
    [-135, 90],
    [75, -90],
    [-160, -90]
  ])("round-trips latitude at the pole (%s,%s), where longitude is undefined", (lon, lat) => {
    const vec = U.lonLatToVector(lon, lat);
    const [, lat2] = U.vectorToLonLat(vec);
    expect(U.norm3(vec)).toBeCloseTo(1, 10);
    expect(lat2).toBeCloseTo(lat, 6);
  });

  it("rotateVector preserves norm for deterministic pseudo-random unit axes", () => {
    let seed = 0x5eed1234;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (let i = 0; i < 32; i++) {
      const vec = [next() * 20 - 10, next() * 20 - 10, next() * 20 - 10];
      const axisRaw = [next() * 2 - 1, next() * 2 - 1, next() * 2 - 1];
      const axisLength = U.norm3(axisRaw);
      const axis = axisRaw.map((value) => value / axisLength);
      const angle = (next() * 4 - 2) * Math.PI;
      const out = U.rotateVector(vec, axis, angle);
      expect(U.norm3(out)).toBeCloseTo(U.norm3(vec), 9);
    }
  });

  it.each([
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]]
  ])("rotateVector handles a quarter-turn around principal axis %j", (axis, vec, expected) => {
    expectVectorClose(U.rotateVector(vec, axis, Math.PI / 2), expected);
  });

  it("rotateVector leaves vectors parallel to a unit axis unchanged", () => {
    const scale = 4 / Math.sqrt(3);
    const axis = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)];
    const vec = axis.map((value) => value * scale);
    expectVectorClose(U.rotateVector(vec, axis, 1.2345), vec);
  });

  it("rotateVector uses non-unit and zero axes as supplied", () => {
    // This helper implements raw Rodrigues terms and intentionally leaves axis
    // normalization/validation to callers (warp.js always supplies a unit axis).
    expectVectorClose(
      U.rotateVector([1, 0, 0], [0, 0, 2], Math.PI / 2),
      [0, 2, 0]
    );
    expectVectorClose(
      U.rotateVector([1, 2, 3], [0, 0, 0], Math.PI / 3),
      [0.5, 1, 1.5]
    );
  });
});
