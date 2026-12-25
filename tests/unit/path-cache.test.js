import { describe, expect, it, vi } from "vitest";
import "../../path-cache.js";

describe("country outline cache", () => {
  it("reuses an outline without calling the projection again", () => {
    const cache = window.TexasPathCache.create();
    const path = vi.fn(() => "M0,0L1,1Z");
    const feature = {};
    expect(cache.get(path)(feature)).toBe("M0,0L1,1Z");
    expect(cache.get(path)(feature)).toBe("M0,0L1,1Z");
    expect(path).toHaveBeenCalledTimes(1);
  });

  it("refreshes a mutable projection after preview or container changes", () => {
    const cache = window.TexasPathCache.create();
    let strength = 1;
    const path = vi.fn(() => `M${strength},0Z`);
    const feature = {};
    expect(cache.get(path)(feature)).toBe("M1,0Z");
    strength = 0.5;
    cache.clear();
    expect(cache.get(path)(feature)).toBe("M0.5,0Z");
    strength = 0.75;
    cache.clear();
    expect(cache.get(path)(feature)).toBe("M0.75,0Z");
    expect(path).toHaveBeenCalledTimes(3);
  });

  it("keeps preview features, final features and different projections separate", () => {
    const cache = window.TexasPathCache.create();
    const preview = { name: "Texas", detail: "preview" };
    const final = { name: "Texas", detail: "full" };
    const warped = vi.fn(feature => feature.detail);
    const flat = vi.fn(() => "flat");
    expect(cache.get(warped)(preview)).toBe("preview");
    expect(cache.get(warped)(final)).toBe("full");
    expect(cache.get(flat)(final)).toBe("flat");
    expect(cache.get(warped)(final)).toBe("full");
    expect(warped).toHaveBeenCalledTimes(2);
    expect(flat).toHaveBeenCalledTimes(1);
  });

  it("also caches clipped or empty geometry returning null", () => {
    const cache = window.TexasPathCache.create();
    const path = vi.fn(() => null);
    const feature = {};
    expect(cache.get(path)(feature)).toBeNull();
    expect(cache.get(path)(feature)).toBeNull();
    expect(path).toHaveBeenCalledTimes(1);
  });
  it("invalidates a mutable worker-seeded path without rebuilding unchanged projections", () => {
    const cache = window.TexasPathCache.create();
    const feature = {};
    let strength = 0.5;
    const warped = vi.fn(() => `M${strength},0Z`);
    const flat = vi.fn(() => "flat");
    const ghost = vi.fn(() => null);
    cache.seed(warped, [feature], ["worker-first"]);
    expect(cache.get(warped)(feature)).toBe("worker-first");
    expect(cache.get(flat)(feature)).toBe("flat");
    expect(cache.get(ghost)(feature)).toBeNull();
    cache.invalidate(warped);
    expect(cache.get(warped)(feature)).toBe("M0.5,0Z");
    strength = 0.8;
    cache.invalidate(warped);
    cache.seed(warped, [feature], ["worker-latest"]);
    expect(cache.get(warped)(feature)).toBe("worker-latest");
    expect(cache.get(flat)(feature)).toBe("flat");
    expect(cache.get(ghost)(feature)).toBeNull();
    expect(warped).toHaveBeenCalledTimes(1);
    expect(flat).toHaveBeenCalledTimes(1);
    expect(ghost).toHaveBeenCalledTimes(1);
  });

});
