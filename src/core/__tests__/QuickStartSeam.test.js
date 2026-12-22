import { describe, it, expect } from "vitest";
import { BRICKS } from "../bricks";
import extendedTheoryData from "../extendedTheoryData.json";
import { chordsFromProgression } from "../timeline";
import { quickStartProgression } from "../quickStart";

/**
 * VMU-152 — a loop must not end on the chord it restarts on.
 *
 * The timeline gives one chord per measure and repeats the progression, so a
 * three-chord Quick Start over a four-measure loop played ii V I ii and then
 * restarted on ii. Every Quick Start of the data is checked, through the app's
 * own path, on every style's key, with and without the classic cadence.
 */

const QUICK_STARTS = extendedTheoryData.axiomRules.progressions;

/** The loop lengths the Studio offers, in measures. */
const LOOP_MEASURES = [4, 8];

const CASES = QUICK_STARTS.flatMap((quickStart) => LOOP_MEASURES.map((measures) => [quickStart.id, measures, quickStart]));

it("has Quick Starts to check (the table below cannot pass on nothing)", () => {
  expect(QUICK_STARTS.length).toBeGreaterThanOrEqual(5);
  expect(BRICKS).toHaveLength(27);
});

describe("VMU-152 — the last chord of the loop differs from the first", () => {
  it.each(CASES)("%s over %i measures", (_id, measures, quickStart) => {
    const seams = [];
    BRICKS.forEach((brick) => {
      const key = { rootValue: brick.rootValue, scaleKey: brick.scaleKey };
      [false, true].forEach((classicCadence) => {
        const chords = chordsFromProgression(key, quickStartProgression(quickStart, key, { classicCadence }));
        const first = chords[0];
        const last = chords[measures - 1];
        if (first.rootPc === last.rootPc && first.type === last.type) {
          seams.push(`${brick.name.en} / cadence ${classicCadence}: ${first.nns} … ${last.nns}`);
        }
      });
    });
    expect(seams).toEqual([]);
  });
});
