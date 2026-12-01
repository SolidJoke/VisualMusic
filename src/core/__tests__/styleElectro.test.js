// @ts-check
import { describe, it, expect } from "vitest";
import { BRICKS } from "../bricks";

/**
 * VMU-249 — the genre conventions of the two electronic styles Gabriel
 * produces, as a net under their data (src/data/bricks.json). styleData.test.js
 * says a style is valid; this says these two are what their genre is.
 *
 *   - Hypnotic Techno (5): minor, one chord, clap on 4 and 12, open hat on
 *     the offbeat, a bass that never lands on the kick.
 *   - Nostalgic Psytrance (6): phrygian, one chord, open hat on the offbeat,
 *     a rolling bass that never shares a step with the kick.
 *
 * Steps are 0-15, the kick is on 0/4/8/12. Theme A is `drumTracks` /
 * `melodyTracks` / `nnsProgression`.
 */

const KICK = [0, 4, 8, 12];
const OFFBEAT = [2, 6, 10, 14];
const techno = BRICKS[5];
const psy = BRICKS[6];

/** @param {any} brick @param {string} name */
const drumRow = (brick, name) => brick.drumTracks.find((/** @type {any} */ t) => t.name === name);
/** @param {any} brick */
const bassSteps = (brick) => brick.melodyTracks.find((/** @type {any} */ t) => t.name === "Bass").activeSteps;

describe("VMU-249 — the electronic styles keep their genre", () => {
  it("are the styles at index 5 and 6, electronic, 4/4 kick on 0/4/8/12", () => {
    expect(techno.name.en).toBe("Hypnotic Techno");
    expect(psy.name.en).toBe("Nostalgic Psytrance");
    [techno, psy].forEach((brick) => {
      expect(brick._group).toBe("electronic");
      expect(drumRow(brick, "Kick").activeSteps).toEqual(KICK);
    });
  });

  it("techno is minor, 125-135 bpm; psytrance is phrygian, 138-148 bpm", () => {
    expect(techno.scaleKey).toBe("scale_minor");
    expect(techno.bpm).toBeGreaterThanOrEqual(125);
    expect(techno.bpm).toBeLessThanOrEqual(135);
    expect(psy.scaleKey).toBe("scale_phrygian");
    expect(psy.bpm).toBeGreaterThanOrEqual(138);
    expect(psy.bpm).toBeLessThanOrEqual(148);
  });

  it("theme A plays one chord", () => {
    [techno, psy].forEach((brick) => {
      expect(new Set(brick.nnsProgression).size, brick.name.en).toBe(1);
    });
  });

  it("the theme A bass never plays on the kick", () => {
    expect(bassSteps(techno).filter((/** @type {number} */ s) => KICK.includes(s))).toEqual([]);
    const kick = drumRow(psy, "Kick").activeSteps;
    expect(bassSteps(psy).filter((/** @type {number} */ s) => kick.includes(s))).toEqual([]);
  });

  it("an open-hat row hits 2/6/10/14", () => {
    expect(drumRow(techno, "Open Hat").activeSteps).toEqual(OFFBEAT);
    expect(drumRow(psy, "Open Hat").activeSteps).toEqual(OFFBEAT);
  });

  it("techno has a clap on 4 and 12 in both themes; psytrance in theme B", () => {
    expect(drumRow(techno, "Clap").activeSteps).toEqual([4, 12]);
    const clapB = techno.drumTracksVariation.find((/** @type {any} */ t) => t.name === "Clap");
    expect(clapB.activeSteps).toEqual([4, 12]);
    const psyClapB = psy.drumTracksVariation.find((/** @type {any} */ t) => t.name === "Clap");
    expect(psyClapB.activeSteps).toEqual([4, 12]);
  });
});
