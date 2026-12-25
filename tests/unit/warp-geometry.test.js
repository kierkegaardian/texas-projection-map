/* @vitest-environment jsdom */

import { describe, expect, it } from "vitest";

import "../../warp-utils.js";
import "../../warp-geometry.js";

describe("TexasWarpGeometry", () => {
  it("caps compute and clip rings while retaining a closed edge list", () => {
    const points = Array.from({ length: 2000 }, (_, index) => {
      const angle = (index / 2000) * Math.PI * 2;
      return [Math.cos(angle), Math.sin(angle)];
    });

    const warpRing = window.TexasWarpGeometry.boundedRing(points, 512);
    const clipRing = window.TexasWarpGeometry.boundedRing(warpRing, 96);
    const edges = window.TexasWarpGeometry.buildEdges(warpRing);

    expect(warpRing).toHaveLength(512);
    expect(clipRing).toHaveLength(96);
    expect(edges).toBeInstanceOf(Float64Array);
    expect(edges).toHaveLength(512 * 4);
    expect(edges.slice(-2)).toEqual(new Float64Array([warpRing[0][0], warpRing[0][1]]));
  });
});
