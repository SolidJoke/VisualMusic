// VMU-244b — the bassline generator in the Studio's chain: the Figer rule of the
// contract (the hits before === the hits after), "hear the original", the
// order's consequences (the chance and Varier see the generated row), and the
// freeze of a LATER generator keeping what the line is.
import { describe, it, expect } from "vitest";
import { GENERATORS } from "../registry";
import { freezeGenerator, initialGeneratorSettings, hasModifications, playedDocument } from "../studio";
import { BASSLINE_FAMILIES, emptyBassline, withFamily } from "../../bassline";
import { BRICKS } from "../../bricks";
import { buildStudioTimeline } from "../../timeline";
import { emptyChance } from "../../chance";

const styleRoot = BRICKS[0].rootValue;
const where = { theme: "A", styleRoot, cycleSteps: 0 };
const NO = { customDrums: null, customRhythm: null, customProgression: null, suggestedBassTrack: null };
const settingsWith = (change) => ({ ...initialGeneratorSettings(), ...change });
const hitsOf = (doc) => doc.tracks.map((t) => t.steps.map((c) => (c ? 1 : 0)).join(""));
const cellsOf = (doc) => JSON.stringify(doc.tracks.map((t) => t.steps));
const source = (overrides = NO) => buildStudioTimeline({ brickIndex: 0, theme: "A", overrides });

describe("VMU-244b bassline: Figer (the contract's rule)", () => {
  it.each(BASSLINE_FAMILIES)("%s: the hits before are the hits after, and so are the notes", (family) => {
    for (const bars of [1, 2, 4]) {
      const settings = settingsWith({ bassline: { ...withFamily(emptyBassline(), family), bars, slides: 40, accents: 40 } });
      const before = playedDocument(source(), settings, where).doc;
      const frozen = freezeGenerator(source(), settings, "bassline", where);
      expect(frozen.overrides.suggestedBassTrack.cycleLength).toBe(bars * 16);
      const after = playedDocument(source({ ...NO, ...frozen.overrides }), frozen.settings, where).doc;
      expect(hitsOf(after)).toEqual(hitsOf(before));
      // Not only the hits: the force, the pitch, the slide and the key reference.
      expect(cellsOf(after).replaceAll('"edit"', '"style"')).toEqual(cellsOf(before).replaceAll('"edit"', '"style"'));
      const bass = (doc) => doc.tracks.find((t) => t.name === "Bass");
      expect(bass(after).leadingTone).toBe(false);
      expect(bass(after).velocityProfile).toBe("td3");
      expect(frozen.settings.bassline.family).toBeNull();
    }
  });

  it("with the chance and Varier on, the frozen line plays what the line did", () => {
    const chance = { ...emptyChance(11), density: { melody0: 60 } };
    const settings = settingsWith({ bassline: withFamily(emptyBassline(), "acid"), chance, vary: { amount: 40, track: null } });
    const before = playedDocument(source(), settings, where).doc;
    const frozen = freezeGenerator(source(), settings, "bassline", where);
    const after = playedDocument(source({ ...NO, ...frozen.overrides }), frozen.settings, where).doc;
    expect(hitsOf(after)).toEqual(hitsOf(before));
  });
});

describe("VMU-244b bassline: the chain", () => {
  it("« écouter l'original » skips it, and it counts in « a des modifications »", () => {
    const settings = settingsWith({ bassline: withFamily(emptyBassline(), "rolling") });
    const doc = source();
    expect(hasModifications(NO, initialGeneratorSettings())).toBe(false);
    expect(hasModifications(NO, settings)).toBe(true);
    expect(playedDocument(doc, settings, where, { hearOriginal: true }).doc).toBe(doc);
    expect(playedDocument(doc, settings, where).doc).not.toBe(doc);
  });

  it("is an edit that can be frozen, and a later Figer spends it", () => {
    const generator = GENERATORS.find((g) => g.id === "bassline");
    expect(generator.kind).toBe("edit");
    expect(typeof generator.materialize).toBe("function");
    const on = withFamily(emptyBassline(), "acid");
    expect(generator.afterFreeze(on).family).toBeNull();
    const off = emptyBassline();
    expect(generator.afterFreeze(off)).toBe(off);
  });

  it("the chance thins the generated row (the line is upstream of it)", () => {
    const line = withFamily(emptyBassline(), "rolling");
    const bass = (doc) => doc.tracks.find((t) => t.name === "Bass");
    const full = bass(playedDocument(source(), settingsWith({ bassline: line }), where).doc);
    const thinned = bass(playedDocument(source(), settingsWith({ bassline: line, chance: { ...emptyChance(3), density: { [full.id]: 50 } } }), where).doc);
    expect(thinned.steps.filter(Boolean).length).toBeLessThan(full.steps.filter(Boolean).length);
  });

  it("Figer of Varier keeps the line's accents, slides, key reference and flags", () => {
    const settings = settingsWith({ bassline: withFamily(emptyBassline(), "acid"), vary: { amount: 40, track: null } });
    const frozen = freezeGenerator(source(), settings, "vary", where);
    const written = frozen.overrides.suggestedBassTrack;
    expect(written.accentSteps.length).toBeGreaterThan(0);
    expect(written.slideSteps.length).toBeGreaterThan(0);
    expect(written.pitchRef).toBe("key");
    expect(written.leadingTone).toBe(false);
    expect(written.velocityProfile).toBe("td3");
    // And the line is spent: its cells are the override's now.
    expect(frozen.settings.bassline.family).toBeNull();
    const before = playedDocument(source(), settings, where).doc;
    const after = playedDocument(source({ ...NO, ...frozen.overrides }), frozen.settings, where).doc;
    expect(hitsOf(after)).toEqual(hitsOf(before));
  });
});
