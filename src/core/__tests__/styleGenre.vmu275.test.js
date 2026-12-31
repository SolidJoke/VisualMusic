// @ts-check
import { describe, it, expect } from "vitest";
import { BRICKS } from "../bricks";
import { getScaleNotes, resolveChordSemitones } from "../theory";
import { chordsFromProgression } from "../timeline";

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

describe("VMU-275 — Jazz Standard (22): a jazz kit, not the pop one", () => {
  it.each(THEMES)("theme %s: ride figure, pedal hat on 2 and 4, no backbeat snare", (theme) => {
    expect(row(22, theme, "Ride")?.activeSteps).toEqual([0, 4, 7, 8, 12, 15]);
    expect(row(22, theme, "Pedal Hat")?.activeSteps).toEqual([4, 12]);
    const kick = row(22, theme, "Kick");
    expect(kick?.lowVelocitySteps).toEqual(kick?.activeSteps);
    const snare = row(22, theme, "Snare")?.activeSteps ?? [];
    expect(snare.filter((/** @type {number} */ s) => s === 4 || s === 12)).toEqual([]);
  });

  it("no two styles have the same drums in A", () => {
    const signature = (/** @type {any} */ brick) =>
      JSON.stringify(
        (brick.drumTracks || [])
          // names and steps only: a lighter stroke is still the same pattern
          .map((/** @type {any} */ t) => [t.name, t.activeSteps])
          .sort(),
      );
    const signatures = BRICKS.filter((b) => (b.drumTracks || []).length > 0).map(signature);
    expect(new Set(signatures).size).toBe(signatures.length);
    expect(signature(BRICKS[22])).not.toBe(signature(BRICKS[0]));
  });
});

describe("VMU-275 — Turnaround Jazz (4) and Jazz Standard (22): the key announced holds the chords", () => {
  it.each([4, 22])("style %i: every note of every chord is in the key's scale", (index) => {
    const brick = BRICKS[index];
    const scale = getScaleNotes(brick.rootValue, brick.scaleKey).map((/** @type {any} */ n) => n.value);
    for (const progression of [brick.nnsProgression, brick.nnsProgressionVariation].filter(Boolean)) {
      for (const chord of chordsFromProgression({ rootValue: brick.rootValue, scaleKey: brick.scaleKey }, progression)) {
        const pcs = (resolveChordSemitones(chord.type)?.semitones ?? []).map((s) => (chord.rootPc + s) % 12);
        expect(scale).toEqual(expect.arrayContaining(pcs));
      }
    }
  });
});
