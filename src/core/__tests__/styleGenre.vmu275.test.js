// @ts-check
import { describe, it, expect } from "vitest";
import { BRICKS } from "../bricks";

/**
 * VMU-275 — styles that sounded wrong, as a net under their data
 * (src/data/bricks.json). styleData.test.js says a style is valid; this says
 * these are what their genre is. Steps are 0-15.
 */

const OFFBEAT = [2, 6, 10, 14];

/** @param {number} index @param {"A"|"B"} theme @returns {any[]} */
const drums = (index, theme) => (theme === "A" ? BRICKS[index].drumTracks : BRICKS[index].drumTracksVariation);
/** @param {number} index @param {"A"|"B"} theme @param {string} name */
const row = (index, theme, name) => drums(index, theme).find((/** @type {any} */ t) => t.name === name);
const THEMES = /** @type {const} */ (["A", "B"]);

describe("VMU-275 — House (15): a clap and an open hat", () => {
  it.each(THEMES)("theme %s", (theme) => {
    expect(row(15, theme, "Clap")?.activeSteps).toEqual([4, 12]);
    expect(row(15, theme, "Open Hat")?.activeSteps).toEqual(OFFBEAT);
    expect(row(15, theme, "Snare")).toBeUndefined();
    expect(row(15, theme, "Hat")).toBeUndefined();
  });
});

describe("VMU-275 — Funk / Disco (19): an open hat off the beat, never on the closed one", () => {
  it.each(THEMES)("theme %s", (theme) => {
    expect(row(19, theme, "Open Hat")?.activeSteps).toEqual(OFFBEAT);
    const closed = row(19, theme, "Hat")?.activeSteps ?? [];
    expect(closed.filter((/** @type {number} */ s) => OFFBEAT.includes(s))).toEqual([]);
  });
});

describe("VMU-275 — Bossa Nova (21): the surdo's kick", () => {
  it("theme A: 0, 6 (light), 8, 14 (light)", () => {
    expect(row(21, "A", "Kick")?.activeSteps).toEqual([0, 6, 8, 14]);
    expect(row(21, "A", "Kick")?.lowVelocitySteps).toEqual([6, 14]);
  });
  it("theme B keeps full strokes on 0 and 8", () => {
    const kick = row(21, "B", "Kick");
    expect(kick?.activeSteps).toEqual(expect.arrayContaining([0, 8]));
    expect(kick?.lowVelocitySteps).not.toContain(0);
    expect(kick?.lowVelocitySteps).not.toContain(8);
  });
});
