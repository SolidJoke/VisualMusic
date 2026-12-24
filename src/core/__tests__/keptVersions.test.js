// VMU-229 — the kept versions, as a pure value (core/keptVersions.js).
import { describe, it, expect } from "vitest";
import { MAX_KEPT, emptyKept, findKept, isKeptFull, keepVersion, removeKept } from "../keptVersions";

const state = (n) => ({ style: n, tracks: { Kick: [0, 4] } });
const numbers = (kept) => kept.versions.map((version) => version.number);
const fill = (count) => Array.from({ length: count }, (_, i) => i).reduce((kept, i) => keepVersion(kept, state(i)), emptyKept());

describe("keptVersions", () => {
  it("keeps states under 1, 2, 3…", () => {
    const kept = fill(3);
    expect(numbers(kept)).toEqual([1, 2, 3]);
    expect(kept.versions[1].state).toEqual(state(1));
    expect(findKept(kept, state(2)).number).toBe(3);
    expect(findKept(kept, state(7))).toBeNull();
  });

  it("keeps the same value once, and returns the very same list", () => {
    const kept = fill(2);
    expect(keepVersion(kept, { tracks: { Kick: [0, 4] }, style: 0 })).toBe(kept);
  });

  it("holds eight and drops nothing for a ninth", () => {
    expect(MAX_KEPT).toBe(8);
    const full = fill(MAX_KEPT);
    expect(isKeptFull(full)).toBe(true);
    expect(isKeptFull(fill(MAX_KEPT - 1))).toBe(false);
    expect(keepVersion(full, state(99))).toBe(full);
    expect(numbers(full)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("removes one by its number; an unknown number changes nothing", () => {
    const kept = fill(3);
    expect(numbers(removeKept(kept, 2))).toEqual([1, 3]);
    expect(removeKept(kept, 9)).toBe(kept);
  });

  it("never gives a number twice", () => {
    let kept = removeKept(fill(3), 3);
    kept = keepVersion(kept, state(3));
    expect(numbers(kept)).toEqual([1, 2, 4]);
    kept = removeKept(removeKept(removeKept(kept, 1), 2), 4);
    expect(numbers(keepVersion(kept, state(0)))).toEqual([5]);
  });
});
