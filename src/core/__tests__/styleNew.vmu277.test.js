// @ts-check
import { describe, it, expect, afterEach } from "vitest";
import { Midi } from "@tonejs/midi";
import { BRICKS } from "../bricks";
import { styleOptions } from "../selectionOptions";
import { buildHeldDocument, changeStyle, sourceAt, NO_HELD, NO_LOCKS } from "../heldLayers";
import { describeChord, loopSteps } from "../timeline";
import { initialArrangement } from "../sections";
import { initialGeneratorSettings } from "../generate/studio";
import { proposeProgression } from "../progressionPropose";
import { quickStartProgression } from "../quickStart";
import { chordPitches, voicingDistance } from "../chainedChords";
import { emptyKept, findKept, keepVersion } from "../keptVersions";
import { resolveChordSemitones } from "../theory";
import extendedTheoryData from "../extendedTheoryData.json";
import { brickIdAt, brickIndexOf, loadPersisted, savePersisted } from "../../utils/persistedState";
import { stepEvents } from "../../audio/dispatch";
import { keyPitchClasses } from "../../audio/degreePitch";
import { exportTimelineBass, exportTimelineChords } from "../../audio/MidiExporter";
import { td3SheetOfDocument } from "../../audio/td3SheetDoc";

/**
 * VMU-277 — the five styles at indexes 27-31: what makes each one its genre,
 * and the Studio's functions on them. Steps are 0-15.
 */

const [DEEP, ACID, ELECTRO, GARAGE, REGGAETON] = [27, 28, 29, 30, 31];
const NEW = [DEEP, ACID, ELECTRO, GARAGE, REGGAETON];
const THEMES = /** @type {const} */ (["A", "B"]);
const KICK4 = [0, 4, 8, 12];
const OFFBEAT = [2, 6, 10, 14];
/** The id of the document's chord row (core/timeline.js, not exported). */
const CHORD_ROW = "chords";

/** @param {number} i @param {"A"|"B"} theme @param {string} name @returns {any} */
const row = (i, theme, name) =>
  /** @type {any[]} */ (theme === "A" ? BRICKS[i].drumTracks : BRICKS[i].drumTracksVariation).find((/** @type {any} */ t) => t.name === name);
/** @param {number} i @param {"A"|"B"} theme */
const doc = (i, theme) => buildHeldDocument({ brickIndex: i, theme });
/** @param {any} d */
const events = (d) => Array.from({ length: loopSteps(d) }, (_, step) => stepEvents(d, step, {}).map((e) => ({ step, ...e }))).flat();
/** @param {any} d */
const bassOf = (d) => events(d).filter((e) => e.role === "bass");

describe("VMU-277 — the five styles and their place", () => {
  it("sit at the end of the data, in their groups", () => {
    expect(BRICKS.slice(27).map((b) => [b.name.en, b._group])).toEqual([
      ["Deep House", "electronic"],
      ["Acid House", "electronic"],
      ["Electro", "electronic"],
      ["UK Garage", "electronic"],
      ["Reggaeton", "urban"],
    ]);
  });

  it.each(["fr", "en", "pt", "zh"])("the style menu shows them in %s", (lang) => {
    const groups = styleOptions(lang);
    const namesIn = (/** @type {string} */ label) => groups.find((g) => g.label.includes(label))?.items.map((o) => o.label) ?? [];
    expect(namesIn("Electronic")).toEqual(expect.arrayContaining(["Deep House", "Acid House", "Electro", "UK Garage"]));
    expect(namesIn("Urban")).toContain("Reggaeton");
  });

  it("style 15 is « House » in French and keeps its other names", () => {
    expect(BRICKS[15].name).toMatchObject({ fr: "House", en: "House" });
  });
});

describe("VMU-277 — each one is its genre", () => {
  it("Deep House: dorian, four on the floor, clap on 2 and 4, open hat off the beat, seventh chords", () => {
    expect([BRICKS[DEEP].bpm, BRICKS[DEEP].scaleKey]).toEqual([122, "scale_dorian"]);
    for (const theme of THEMES) {
      expect(row(DEEP, theme, "Kick")?.activeSteps).toEqual(KICK4);
      expect(row(DEEP, theme, "Clap")?.activeSteps).toEqual([4, 12]);
      expect(row(DEEP, theme, "Open Hat")?.activeSteps).toEqual(OFFBEAT);
      for (const chord of doc(DEEP, theme).chords) expect(resolveChordSemitones(chord.type)?.noteCount).toBe(4);
    }
    expect(row(DEEP, "A", "Hat")?.lowVelocitySteps).toEqual([1, 5, 9, 13]);
    expect(row(DEEP, "B", "Rim")?.activeSteps).toEqual([7, 10]);
    expect(BRICKS[DEEP].chordRhythm).toEqual([2, 10]);
  });

  it("Acid House: phrygian, one chord in A, four on the floor, no chord stroke, a bass of octaves", () => {
    expect([BRICKS[ACID].bpm, BRICKS[ACID].scaleKey, BRICKS[ACID].chordRhythm]).toEqual([125, "scale_phrygian", []]);
    expect(BRICKS[ACID].nnsProgression).toEqual(["1-"]);
    for (const theme of THEMES) {
      expect(row(ACID, theme, "Kick")?.activeSteps).toEqual(KICK4);
      expect(row(ACID, theme, "Clap")?.activeSteps).toEqual([4, 12]);
      expect(row(ACID, theme, "Open Hat")?.activeSteps).toEqual(OFFBEAT);
      expect(Object.values(/** @type {any} */ (BRICKS[ACID])[theme === "A" ? "melodyTracks" : "melodyTracksVariation"][0].pitchSteps)).toContain("8va");
    }
    expect(row(ACID, "B", "Hat")?.activeSteps).toHaveLength(16);
  });

  it("Electro: a broken kick, never four on the floor, snare or clap on 2 and 4", () => {
    expect([BRICKS[ELECTRO].bpm, BRICKS[ELECTRO].scaleKey]).toEqual([128, "scale_minor"]);
    expect(row(ELECTRO, "A", "Kick")?.activeSteps).toEqual([0, 6, 10]);
    expect(row(ELECTRO, "B", "Kick")?.activeSteps).toEqual([0, 3, 10, 13]);
    expect(row(ELECTRO, "A", "Snare")?.activeSteps).toEqual([4, 12]);
    expect(row(ELECTRO, "B", "Clap")?.activeSteps).toEqual([4, 12]);
  });

  it("UK Garage: the kick skips beats 2 and 4, seventh chords in A, no swing of its own", () => {
    expect([BRICKS[GARAGE].bpm, BRICKS[GARAGE].scaleKey]).toEqual([132, "scale_minor"]);
    expect(row(GARAGE, "A", "Kick")?.activeSteps).toEqual([0, 10]);
    expect(row(GARAGE, "B", "Kick")?.activeSteps).toEqual([0, 7, 10]);
    for (const theme of THEMES) {
      const kick = row(GARAGE, theme, "Kick")?.activeSteps ?? [];
      expect(kick).not.toContain(4);
      expect(kick).not.toContain(12);
    }
    expect(row(GARAGE, "A", "Hat")?.lowVelocitySteps).toEqual([7, 15]);
    expect(row(GARAGE, "B", "Rim")?.activeSteps).toEqual([4, 12, 15]);
    expect(Object.keys(BRICKS[GARAGE])).not.toContain("swing");
  });

  it("Reggaeton: the dembow - a kick on every beat, the snare 3 6 11 14", () => {
    expect([BRICKS[REGGAETON].bpm, BRICKS[REGGAETON].scaleKey]).toEqual([95, "scale_minor"]);
    for (const theme of THEMES) {
      expect(row(REGGAETON, theme, "Kick")?.activeSteps).toEqual(KICK4);
      expect(row(REGGAETON, theme, "Snare")?.activeSteps).toEqual(expect.arrayContaining([3, 6, 11, 14]));
    }
    expect(row(REGGAETON, "B", "Snare")?.lowVelocitySteps).toEqual([9]);
    expect(BRICKS[REGGAETON].chordRhythm).toEqual([0, 3, 6, 8, 11, 14]);
  });
});

describe("VMU-277 — the bass of the five styles stays in the key", () => {
  it("no note outside the scale in the played document, A and B", () => {
    /** @type {string[]} */
    const out = [];
    let notes = 0;
    for (const i of NEW) {
      for (const theme of THEMES) {
        const d = doc(i, theme);
        const pcs = /** @type {Set<number>} */ (keyPitchClasses(d.key));
        for (const event of bassOf(d)) {
          notes++;
          if (!pcs.has(event.midi[0] % 12)) out.push(`${BRICKS[i].name.en} ${theme} step ${event.step}`);
        }
      }
    }
    expect(out).toEqual([]);
    expect(notes).toBeGreaterThan(150);
  });
});

describe("VMU-277 — Acid House: no chord is played, the chord is still Am", () => {
  it.each(THEMES)("theme %s: silent in the loop, the grid and the MIDI file", (theme) => {
    const d = doc(ACID, theme);
    expect(events(d).filter((e) => e.voice === "chords")).toEqual([]);
    const chordRow = d.tracks.find((t) => t.id === CHORD_ROW);
    expect(chordRow?.steps.filter(Boolean)).toEqual([]);
    expect(chordRow?.steps.length).toBeGreaterThan(0);
    expect(new Midi(exportTimelineChords(d, 125)).tracks.flatMap((t) => t.notes)).toEqual([]);
  });

  it("the other chord screens still read Am", () => {
    const d = doc(ACID, "A");
    expect(d.chords.length).toBeGreaterThan(0);
    expect(describeChord(/** @type {any} */ (d.key), d.chords[0]).chordNameUS).toBe("Am");
  });
});

describe("VMU-277 — Acid House A: accents and slides are heard and exported", () => {
  const d = doc(ACID, "A");
  const notes = bassOf(d).filter((e) => e.step < 16);
  const at = (/** @type {number} */ step) => /** @type {any} */ (notes.find((e) => e.step === step));

  it("accents on steps 3 and 11 are louder; slides from 2 and 10 are tied", () => {
    expect(notes.filter((e) => e.accent).map((e) => e.step)).toEqual([3, 11]);
    expect(notes.filter((e) => e.slide).map((e) => e.step)).toEqual([2, 10]);
    expect(at(3).velocity).toBeGreaterThan(at(5).velocity);
  });

  it("the MIDI file writes the louder force and the overlap", () => {
    const written = new Midi(exportTimelineBass(d, 125)).tracks[0].notes;
    const ticks = new Midi(exportTimelineBass(d, 125)).header.ppq / 4;
    const atStep = (/** @type {number} */ s) => /** @type {any} */ (written.find((n) => n.ticks === s * ticks));
    expect(atStep(3).velocity).toBeGreaterThan(atStep(5).velocity);
    expect(atStep(2).durationTicks).toBeGreaterThan(ticks);
    expect(atStep(5).durationTicks).toBe(ticks);
  });

  it("the TD-3 sheet marks them", () => {
    const patterns = td3SheetOfDocument(d, { measures: 1 });
    expect(patterns[0].notes.filter((n) => n.accent).map((n) => n.step)).toEqual([4, 12]);
    expect(patterns[0].notes.filter((n) => n.slide).map((n) => n.step)).toEqual([3, 11]);
  });
});

describe("VMU-277 — the Studio's functions on a new style", () => {
  const stateOf = (/** @type {number} */ brickIndex, extra = {}) => ({
    brickIndex, theme: "A", customDrums: null, customRhythm: null, customProgression: null, suggestedBassTrack: null, customMelody: null,
    generators: initialGeneratorSettings(), arrangement: initialArrangement(), circle: null, locks: NO_LOCKS, held: NO_HELD, ...extra,
  });
  const keyOf = (/** @type {number} */ i) => ({ rootValue: BRICKS[i].rootValue, scaleKey: BRICKS[i].scaleKey });
  const inKey = (/** @type {number} */ i, /** @type {string[]} */ progression) => {
    const d = buildHeldDocument({ brickIndex: i, theme: "A", overrides: { customProgression: progression } });
    const pcs = /** @type {Set<number>} */ (keyPitchClasses(d.key));
    return d.chords.every((c) => (resolveChordSemitones(c.type)?.semitones ?? []).every((s) => pcs.has((c.rootPc + s) % 12)));
  };

  it("Quick Start: a II-V-I in UK Garage stays in C minor", () => {
    const quickStart = extendedTheoryData.axiomRules.progressions.find((p) => p.id === "jazz_251_maj");
    const degrees = quickStartProgression(/** @type {any} */ (quickStart), keyOf(GARAGE));
    expect(inKey(GARAGE, degrees)).toBe(true);
  });

  it("« Proposer »: a progression drawn for Electro stays in E minor", () => {
    const proposal = proposeProgression({ key: keyOf(ELECTRO), length: 4, seed: 7 });
    expect(proposal).toHaveLength(4);
    expect(inKey(ELECTRO, proposal.map((c) => c.nns))).toBe(true);
  });

  it("« Enchaînés »: Deep House travels no more than without it", () => {
    const d = doc(DEEP, "B");
    const travel = (/** @type {any} */ source) => {
      const list = source.chords.map((/** @type {any} */ _, /** @type {number} */ i) => chordPitches(source, i, 0));
      return list.reduce((sum, v, i) => sum + voicingDistance(v, list[(i + 1) % list.length]), 0);
    };
    expect(travel({ ...d, chainedChords: true })).toBeLessThanOrEqual(travel(d));
  });

  it("« Garder cette version » keeps a new style once", () => {
    const state = stateOf(ELECTRO);
    const kept = keepVersion(emptyKept(), state);
    const same = structuredClone(state);
    expect(findKept(kept, same)?.number).toBe(1);
    expect(keepVersion(kept, same)).toBe(kept);
    expect(findKept(kept, { ...same, brickIndex: DEEP })).toBeNull();
  });

  it("layer locks: Reggaeton's drums stay under Deep House, Acid House's silent chords too", () => {
    const rows = (/** @type {any} */ state, /** @type {string} */ prefix) =>
      JSON.stringify(sourceAt({ brickIndex: state.brickIndex, held: state.held, overrides: {} }, "A", state.arrangement.active).doc.tracks.filter((t) => t.id.startsWith(prefix)).map((t) => t.steps));
    expect(rows(stateOf(REGGAETON), CHORD_ROW)).not.toBe("[]");
    const drums = changeStyle(stateOf(REGGAETON, { locks: { drums: true } }), DEEP);
    expect(drums.held).toEqual({ drums: REGGAETON });
    expect(rows(drums, "drum-")).toBe(rows(stateOf(REGGAETON), "drum-"));
    const chords = changeStyle(stateOf(ACID, { locks: { chords: true } }), DEEP);
    expect(chords.held).toEqual({ chords: ACID });
    expect(rows(chords, CHORD_ROW)).toBe(rows(stateOf(ACID), CHORD_ROW));
  });

  describe("reload", () => {
    afterEach(() => window.localStorage.clear());

    it.each(NEW)("style %i comes back after a reload", (i) => {
      savePersisted({ brickId: brickIdAt(i) });
      expect(brickIndexOf(loadPersisted().brickId)).toBe(i);
    });
  });
});
