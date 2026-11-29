// @ts-check
// VMU-222 — Varier, Décaler, Doubler, Figer (core/vary.js).
import { describe, it, expect } from "vitest";
import { BRICKS } from "../bricks";
import { buildStudioTimeline, loopSteps, STEPS_PER_MEASURE } from "../timeline";
import { loopLengthForCycle, maxCycleLength } from "../loopWindow";
import { emptyChance, cycleChance } from "../chance";
import { playedDocument, freezeGenerator, initialGeneratorSettings } from "../generate/studio";
import {
  applyVary, clampAmount, doublePattern, emptyVary, isVaryActive, loopPeriod, materializeVary, rotatePattern,
  tracksPatch, varyCycles, varyCycle, VARY_SHARE,
} from "../vary";

const SEED = 0x1a2b3c4;
const INDEXES = [0, 3, 7, 12, 20].filter((i) => BRICKS[i]);

/** @param {number} brickIndex @param {any} [overrides] */
function sourceFor(brickIndex, overrides = {}) {
  const cycleSteps = maxCycleLength(overrides);
  const { lengthMeasures } = loopLengthForCycle(cycleSteps);
  return { source: buildStudioTimeline({ brickIndex, theme: "A", overrides, lengthMeasures }), cycleSteps };
}
const hits = (track) => track.steps.flatMap((cell, i) => (cell ? [i] : []));
const lane = (doc, role) => doc.tracks.find((t) => t.role === role);
const pattern = (activeSteps, extra = {}) => ({ activeSteps, lowVelocitySteps: [], pitchSteps: {}, period: 16, ...extra });

describe("VMU-222 Varier: the draw", () => {
  it("is reproducible: the same seed, track and cycle give the same cells", () => {
    for (const brickIndex of INDEXES) {
      const { source } = sourceFor(brickIndex);
      const a = applyVary(source, { amount: 60, track: null }, SEED);
      const b = applyVary(source, { amount: 60, track: null }, SEED);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
    const { source } = sourceFor(0);
    const hat = lane(source, "hat") ?? source.tracks[0];
    expect(varyCycle(hat, 64, 1, SEED, 80)).toEqual(varyCycle(hat, 64, 1, SEED, 80));
  });

  it("depends on the seed, the track and the cycle", () => {
    const { source } = sourceFor(0);
    const [first, second] = source.tracks.filter((t) => t.role === "hat" || t.role === "kick" || t.role === "snare");
    const one = (track, cycle, seed) => varyCycle(track, 64, cycle, seed, 100).changed.join();
    expect(one(first, 1, SEED)).not.toBe(one(first, 1, SEED + 1));
    expect(one(first, 1, SEED)).not.toBe(one(first, 2, SEED));
    expect(one(first, 1, SEED)).not.toBe(one(second, 1, SEED));
  });

  it("0 % changes nothing: the very same document", () => {
    const { source } = sourceFor(0);
    expect(applyVary(source, { amount: 0, track: null }, SEED).doc).toBe(source);
    expect(isVaryActive({ amount: 0, track: null })).toBe(false);
    expect(isVaryActive({ amount: 5, track: null })).toBe(true);
  });

  it("respects the amount: the touched steps only grow with it, and stay under its share", () => {
    const { source } = sourceFor(0);
    const kick = lane(source, "kick");
    const hat = lane(source, "hat");
    for (const track of [kick, hat]) {
      let before = new Set();
      for (const amount of [0, 10, 25, 50, 75, 100]) {
        const { changed } = varyCycle(track, 64, 1, SEED, amount);
        const now = new Set(changed);
        for (const step of before) expect(now.has(step)).toBe(true);
        before = now;
      }
    }
    // Over many seeds the share is the amount's, never more.
    let touched = 0;
    let candidates = 0;
    for (let seed = 1; seed <= 60; seed++) {
      touched += varyCycle(hat, 64, 1, seed, 100).changed.length;
      candidates += 64;
    }
    expect(touched / candidates).toBeLessThanOrEqual(VARY_SHARE + 0.03);
    expect(touched / candidates).toBeGreaterThan(VARY_SHARE - 0.06);
    expect(clampAmount(250)).toBe(100);
    expect(clampAmount(-3)).toBe(0);
  });

  it("keeps the beats of the kick and the snare, and the start of each measure of the bass", () => {
    for (const brickIndex of INDEXES) {
      const { source } = sourceFor(brickIndex);
      for (const track of source.tracks) {
        for (let seed = 1; seed <= 20; seed++) {
          const { changed } = varyCycle(track, 64, 1, seed, 100);
          if (track.role === "kick" || track.role === "snare") expect(changed.every((s) => s % 4 !== 0)).toBe(true);
          if (track.role === "bass") expect(changed.every((s) => s % STEPS_PER_MEASURE !== 0)).toBe(true);
        }
      }
    }
  });

  it("unrolls the 4-measure loop over 8: cycle 0 is the loop, cycle 1 the varied copy; the marks name exactly the changed cells", () => {
    const { source } = sourceFor(0);
    expect(loopSteps(source)).toBe(64);
    expect(varyCycles(source)).toBe(2);
    const { doc, modified } = applyVary(source, { amount: 100, track: null }, SEED);
    expect(doc.lengthMeasures).toBe(8);
    for (const track of doc.tracks) {
      const original = source.tracks.find((t) => t.id === track.id);
      expect(track.steps.slice(0, 64)).toEqual(original.steps.slice(0, 64));
    }
    const marks = modified ?? {};
    expect(Object.keys(marks).length).toBeGreaterThan(0);
    for (const [id, steps] of Object.entries(marks)) {
      const track = doc.tracks.find((t) => t.id === id);
      const original = source.tracks.find((t) => t.id === id);
      for (const step of steps) {
        expect(step).toBeGreaterThanOrEqual(64);
        expect(Boolean(track.steps[step])).not.toBe(Boolean(original.steps[step - 64]));
      }
      // And no other cell of cycle 1 differs from the loop.
      const differing = track.steps.slice(64).flatMap((cell, i) => (Boolean(cell) !== Boolean(original.steps[i]) ? [i + 64] : []));
      expect(differing).toEqual(steps);
    }
  });

  it("only the chosen track varies when one is chosen, and the chord row never does", () => {
    const { source } = sourceFor(0);
    const kick = lane(source, "kick");
    const { doc, modified } = applyVary(source, { amount: 100, track: kick.id }, SEED);
    expect(Object.keys(modified ?? {})).toEqual([kick.id]);
    const chords = doc.tracks.find((t) => t.role === "chordHits");
    expect(chords.steps.slice(64)).toEqual(chords.steps.slice(0, 64));
  });
});

describe("VMU-222 Décaler", () => {
  it("rotates inside the period, wrapping round", () => {
    expect(rotatePattern(pattern([0, 6, 10]), 1).activeSteps).toEqual([1, 7, 11]);
    expect(rotatePattern(pattern([0, 6, 15]), 1).activeSteps).toEqual([0, 1, 7]);
    expect(rotatePattern(pattern([0, 6, 10]), -1).activeSteps).toEqual([5, 9, 15]);
    expect(rotatePattern(pattern([0, 6, 10]), 16).activeSteps).toEqual([0, 6, 10]);
  });

  it("then back is the identity, with the pitches and the ghosts", () => {
    const p = pattern([0, 3, 8, 14], { lowVelocitySteps: [3, 14], pitchSteps: { 0: "R", 8: "5" } });
    for (const n of [1, 4, -3, 7, 15, 16, 21]) {
      expect(rotatePattern(rotatePattern(p, n), -n)).toEqual(p);
    }
  });

  it("on a real loop: shift 3, then back 3, plays the very same hits as the style", () => {
    for (const brickIndex of INDEXES) {
      const { source } = sourceFor(brickIndex);
      const first = tracksPatch(source, null, (p) => rotatePattern(p, 3));
      expect(Object.keys(first).length).toBeGreaterThan(0);
      const { source: shifted } = sourceFor(brickIndex, { customDrums: first.customDrums, suggestedBassTrack: first.suggestedBassTrack });
      // At least one lane really moved.
      expect(shifted.tracks.some((t, i) => hits(t).join() !== hits(source.tracks[i]).join())).toBe(true);
      const back = tracksPatch(shifted, null, (p) => rotatePattern(p, -3));
      const { source: restored } = sourceFor(brickIndex, {
        customDrums: { ...first.customDrums, ...back.customDrums },
        suggestedBassTrack: back.suggestedBassTrack ?? first.suggestedBassTrack,
      });
      for (const track of source.tracks) {
        const again = restored.tracks.find((t) => t.id === track.id);
        expect(hits(again).filter((s) => s < 64)).toEqual(hits(track).filter((s) => s < 64));
      }
    }
  });
});

describe("VMU-222 Doubler (the first half of the pattern over its second half)", () => {
  it("copies steps 0-7 onto 8-15 and is idempotent", () => {
    const doubled = doublePattern(pattern([0, 6, 10, 13]));
    expect(doubled.activeSteps).toEqual([0, 6, 8, 14]);
    expect(doublePattern(doubled)).toEqual(doubled);
    expect(doublePattern(pattern([0, 6, 20, 29], { period: 32 })).activeSteps).toEqual([0, 6, 16, 22]);
  });

  it("carries the pitches of the bass with the copied hits", () => {
    const doubled = doublePattern(pattern([0, 4, 12], { pitchSteps: { 0: "R", 4: "5", 12: "b7" } }));
    expect(doubled.activeSteps).toEqual([0, 4, 8, 12]);
    expect(doubled.pitchSteps).toEqual({ 0: "R", 4: "5", 8: "R", 12: "5" });
  });

  it("on a real loop: the second half of every measure repeats the first, and a second Doubler changes nothing", () => {
    const { source } = sourceFor(0);
    const patch = tracksPatch(source, null, doublePattern);
    expect(Object.keys(patch).length).toBeGreaterThan(0);
    const { source: doubled } = sourceFor(0, { customDrums: patch.customDrums, suggestedBassTrack: patch.suggestedBassTrack });
    for (const track of doubled.tracks.filter((t) => t.role === "kick" || t.role === "snare" || t.role === "hat")) {
      for (let measure = 0; measure < 4; measure++) {
        const base = measure * 16;
        for (let s = 0; s < 8; s++) expect(Boolean(track.steps[base + s])).toBe(Boolean(track.steps[base + 8 + s]));
      }
    }
    expect(tracksPatch(doubled, null, doublePattern)).toEqual({});
  });
});

describe("VMU-222 Figer", () => {
  /** What plays, as the hits (and the bass pitches) of each track in the window. */
  const played = (doc) =>
    doc.tracks.map((t) => ({
      id: t.id,
      hits: hits(t).filter((s) => s < loopSteps(doc)),
      pitch: t.steps.slice(0, loopSteps(doc)).map((c) => c?.pitch ?? null).join(),
    }));

  for (const brickIndex of INDEXES) {
    it(`gives the notes that were playing, style #${brickIndex}, with and without a chance upstream`, () => {
      for (const withChance of [false, true]) {
        const { source, cycleSteps } = sourceFor(brickIndex);
        let chance = emptyChance(SEED);
        if (withChance) {
          const kick = lane(source, "kick");
          chance = cycleChance(chance, kick.id, hits(kick)[1]);
          chance = { ...chance, density: { [(lane(source, "hat") ?? kick).id]: 60 } };
        }
        const before = { ...initialGeneratorSettings(), chance, vary: { amount: 70, track: null } };
        const where = { theme: "A", styleRoot: BRICKS[brickIndex].rootValue, cycleSteps };
        const playing = playedDocument(source, before, where).doc;
        const frozen = freezeGenerator(source, before, "vary", where);
        expect(frozen).not.toBeNull();
        expect(frozen.settings.vary.amount).toBe(0);
        expect(Object.keys(frozen.overrides).length).toBeGreaterThan(0);
        // The thinning is in the frozen cells: the chance starts again from neutral (the seed stays).
        expect(frozen.settings.chance).toEqual(emptyChance(SEED));
        // The same chain, from the cells the freeze wrote, with the neutral settings.
        const after = sourceFor(brickIndex, {
          customDrums: frozen.overrides.customDrums ?? null,
          suggestedBassTrack: frozen.overrides.suggestedBassTrack ?? null,
          customRhythm: frozen.overrides.customRhythm ?? null,
        });
        const heard = playedDocument(after.source, frozen.settings, { ...where, cycleSteps: after.cycleSteps }).doc;
        expect(loopSteps(heard)).toBe(loopSteps(playing));
        expect(played(heard)).toEqual(played(playing));
      }
    });
  }

  it("turns the variation off, keeps the track choice, and writes nothing for a track that did not change", () => {
    const { source } = sourceFor(0);
    const kick = lane(source, "kick");
    const result = materializeVary(source, { amount: 90, track: kick.id }, { seed: SEED, source });
    expect(result.settings).toEqual({ amount: 0, track: kick.id });
    expect(Object.keys(result.overrides.customDrums ?? {})).toEqual([kick.name]);
    expect(result.overrides.suggestedBassTrack).toBeUndefined();
  });

  it("is refused for a generator without materialize", () => {
    const { source } = sourceFor(0);
    expect(freezeGenerator(source, initialGeneratorSettings(), "groove", { theme: "A", styleRoot: 0, cycleSteps: 0 })).toBeNull();
  });

  it("loopPeriod finds the pattern's own period", () => {
    /** @type {any[]} */
    const cells = Array.from({ length: 64 }, (_, i) => (i % 16 === 0 ? { vel: "normal" } : null));
    expect(loopPeriod(cells, 64, false)).toBe(16);
    cells[40] = { vel: "normal" };
    expect(loopPeriod(cells, 64, false)).toBe(64);
    expect(emptyVary()).toEqual({ amount: 0, track: null });
  });
});
