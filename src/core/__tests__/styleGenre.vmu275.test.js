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
