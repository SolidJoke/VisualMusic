// VMU-127 (lot 2) — F10 « Proposer une progression », « Variante de cet
// accord » and F11 « Renforcer la cadence »: the pure rules.
// The wiring (apply + undo through the Studio's history) is
// hooks/__tests__/useStudioMode.propose.test.js.
import { describe, it, expect } from "vitest";
import {
  CADENCE_KINDS,
  cadenceKinds,
  chordNotes,
  chordVariants,
  decodeChord,
  degreeLabel,
  isInKey,
  keyChords,
  motionWeight,
  proposeProgression,
  strengthenCadence,
  withinSemitoneOfScale,
} from "../progressionPropose";
import { generateChordsFromNNS, getScaleNotes, resolveNnsToChordType, toRoman, CHORDS } from "../theory";

const C_MAJOR = { rootValue: 0, scaleKey: "scale_major" };
const A_MINOR = { rootValue: 9, scaleKey: "scale_minor" };
const D_DORIAN = { rootValue: 2, scaleKey: "scale_dorian" };
const E_PENTA_MINOR = { rootValue: 4, scaleKey: "scale_pentatonic_minor" };
const KEYS = [C_MAJOR, A_MINOR, D_DORIAN, E_PENTA_MINOR, { rootValue: 7, scaleKey: "scale_mixolydian" }];
const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 1);
const LENGTHS = [1, 2, 4, 8];

/** The chord a degree plays, computed with theory.js only: pitch classes, absolute. */
function pitchClasses(key, nns) {
  const [chord] = generateChordsFromNNS(key.rootValue, key.scaleKey, [nns]);
  return CHORDS[resolveNnsToChordType(nns)].semitones.map((s) => (chord.rootNote.value + s) % 12);
}
const sameChordAs = (key, a, b) => {
  const x = decodeChord(key, a);
  const y = decodeChord(key, b);
  return x.interval === y.interval && x.type === y.type;
};
const total = (list) => list.reduce((sum, c) => sum + c.durationSteps, 0);

describe("F10 proposeProgression", () => {
  it("starts on the tonic and the last chord is not the tonic unless endOnTonic", () => {
    for (const key of KEYS) {
      for (const length of LENGTHS) {
        for (const seed of SEEDS) {
          const list = proposeProgression({ key, length, seed });
          expect(decodeChord(key, list[0].nns).interval).toBe(0);
          expect(decodeChord(key, list[list.length - 1].nns).interval).not.toBe(0);
          if (length === 1) continue; // a 1-measure loop cannot end home (two halves)
          const home = proposeProgression({ key, length, seed, endOnTonic: true });
          expect(total(home)).toBe(length * 16);
          expect(decodeChord(key, home[home.length - 1].nns).interval).toBe(0);
        }
      }
    }
  });

  it("never plays the same chord twice in a row", () => {
    for (const key of KEYS) {
      for (const length of LENGTHS) {
        for (const seed of SEEDS) {
          for (const options of [{}, { borrow: true }, { endOnTonic: true }]) {
            const list = proposeProgression({ key, length, seed, ...options });
            for (let i = 1; i < list.length; i++) expect(sameChordAs(key, list[i - 1].nns, list[i].nns)).toBe(false);
          }
        }
      }
    }
  });

  it("without borrowing, every chord is in the scale (its three notes in the key's 7-note scale)", () => {
    for (const key of [C_MAJOR, A_MINOR, D_DORIAN]) {
      const scale = getScaleNotes(key.rootValue, key.scaleKey).map((n) => n.value);
      for (const length of LENGTHS) {
        for (const seed of SEEDS) {
          for (const chord of proposeProgression({ key, length, seed })) {
            for (const pc of pitchClasses(key, chord.nns)) expect(scale).toContain(pc);
          }
        }
      }
    }
  });

  it("with borrowing, chords outside the key do appear (♭VII, ♭VI, iv in C major)", () => {
    const outside = new Set();
    for (const seed of SEEDS) {
      for (const chord of proposeProgression({ key: C_MAJOR, length: 8, seed, borrow: true })) {
        const { interval, type } = decodeChord(C_MAJOR, chord.nns);
        if (!isInKey(C_MAJOR, interval, type)) outside.add(chord.nns);
      }
    }
    expect(outside.size).toBeGreaterThan(0);
  });

  it("the same seed gives the same progression; different seeds give at least two distinct ones", () => {
    for (const key of KEYS) {
      const a = proposeProgression({ key, length: 4, seed: 1234 });
      const b = proposeProgression({ key, length: 4, seed: 1234 });
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
      const distinct = new Set(SEEDS.map((seed) => JSON.stringify(proposeProgression({ key, length: 4, seed }))));
      expect(distinct.size).toBeGreaterThanOrEqual(2);
    }
  });

  it("fills the length: one chord a measure, two half measures for a 1-measure length", () => {
    for (const length of LENGTHS) {
      const list = proposeProgression({ key: C_MAJOR, length, seed: 5 });
      expect(total(list)).toBe(length * 16);
      expect(list.length).toBe(length === 1 ? 2 : length);
    }
  });

  it("every proposed degree is read back by theory.js as the chord it stands for", () => {
    for (const key of KEYS) {
      for (const chord of keyChords(key, { borrow: true })) {
        const decoded = decodeChord(key, chord.nns);
        expect(decoded).toEqual({ interval: chord.interval, type: chord.type });
      }
    }
  });

  it("borrowed degrees are spelled with flats: ♭VII and ♭VI in C major, never #6 / #5", () => {
    expect(degreeLabel(C_MAJOR, 10, "chord_major")).toBe("b7");
    expect(degreeLabel(C_MAJOR, 8, "chord_major")).toBe("b6");
    expect(degreeLabel(C_MAJOR, 3, "chord_major")).toBe("b3");
    expect(toRoman("b7")).toBe("bVII");
    expect(toRoman("b6")).toBe("bVI");
    const labels = new Set(keyChords(C_MAJOR, { borrow: true }).map((c) => c.nns));
    expect(labels.has("b7")).toBe(true);
    expect(labels.has("b6")).toBe(true);
    for (const seed of SEEDS) {
      for (const chord of proposeProgression({ key: C_MAJOR, length: 8, seed, borrow: true })) expect(chord.nns.startsWith("#")).toBe(false);
    }
    for (const c of keyChords(C_MAJOR, { borrow: true })) {
      for (const v of chordVariants(c.nns, C_MAJOR, { borrow: true })) expect(v.nns.startsWith("#")).toBe(false);
    }
    expect(strengthenCadence([{ nns: "1", durationSteps: 16 }, { nns: "4", durationSteps: 16 }], C_MAJOR, "minorFour")[1].nns).toBe("4-");
  });

  it("weights follow the rule: fourth/fifth > third > second > tritone", () => {
    expect(motionWeight(0, 7)).toBe(motionWeight(0, 5));
    expect(motionWeight(0, 7)).toBeGreaterThan(motionWeight(0, 9));
    expect(motionWeight(0, 9)).toBeGreaterThan(motionWeight(0, 2));
    expect(motionWeight(0, 2)).toBeGreaterThan(motionWeight(0, 6));
  });

  it("the last chord favours V and IV", () => {
    const lasts = SEEDS.map((seed) => {
      const list = proposeProgression({ key: C_MAJOR, length: 4, seed });
      return decodeChord(C_MAJOR, list[3].nns).interval;
    });
    const fourOrFive = lasts.filter((i) => i === 5 || i === 7).length;
    expect(fourOrFive).toBeGreaterThan(lasts.length / 2);
  });
});

describe("F10 chordVariants", () => {
  it("a variant shares exactly two notes with the source triad", () => {
    for (const key of KEYS) {
      for (const source of keyChords(key, { borrow: true })) {
        for (const variant of chordVariants(source.nns, key, { borrow: true })) {
          const a = new Set(chordNotes(source.interval, source.type));
          const shared = chordNotes(variant.interval, variant.type).filter((n) => a.has(n));
          expect(shared.length).toBe(2);
        }
      }
    }
  });

  it("major on r: minor on r+9 (relative) and r+4 (mediant); minor on r: major on r+3 and r+8", () => {
    expect(chordVariants("1", C_MAJOR).map((v) => [v.kind, v.nns])).toEqual([["relative", "6-"], ["mediant", "3-"]]);
    // A minor: i → C (relative, III) and F (mediant, VI).
    const am = chordVariants("1-", A_MINOR);
    expect(am.map((v) => v.kind)).toEqual(["relative", "mediant"]);
    expect(am.map((v) => pitchClasses(A_MINOR, v.nns)[0])).toEqual([0, 5]);
  });

  it("is filtered by the key unless borrowing, and never more than two", () => {
    // D minor (ii) in C: relative F (in), mediant Bb (out).
    expect(chordVariants("2-", C_MAJOR).map((v) => v.nns)).toEqual(["4"]);
    expect(chordVariants("2-", C_MAJOR, { borrow: true }).length).toBe(2);
    for (const key of KEYS) for (const c of keyChords(key)) expect(chordVariants(c.nns, key).length).toBeLessThanOrEqual(2);
    for (const key of [C_MAJOR, A_MINOR]) {
      for (const c of keyChords(key)) {
        for (const v of chordVariants(c.nns, key)) expect(isInKey(key, v.interval, v.type)).toBe(true);
      }
    }
  });

  it("a diminished chord has no variant", () => {
    expect(chordVariants("7°", C_MAJOR)).toEqual([]);
  });
});

describe("F11 strengthenCadence", () => {
  const cMajor4 = [
    { nns: "1", durationSteps: 16 },
    { nns: "6-", durationSteps: 16 },
    { nns: "2-", durationSteps: 16 },
    { nns: "4", durationSteps: 16 },
  ];

  it("guard: every note of every changed chord is within one semitone of the scale", () => {
    for (const key of KEYS) {
      for (const seed of SEEDS.slice(0, 15)) {
        for (const length of [2, 4, 8]) {
          const list = proposeProgression({ key, length, seed });
          for (const kind of CADENCE_KINDS) {
            const out = strengthenCadence(list, key, kind);
            const before = new Set(list.map((c) => c.nns));
            for (const chord of out) {
              if (before.has(chord.nns)) continue;
              const { interval, type } = decodeChord(key, chord.nns);
              expect(withinSemitoneOfScale(key, interval, type)).toBe(true);
            }
          }
        }
      }
    }
  });

  it("the guard refuses a chord more than a semitone from the scale (hirajoshi has 4-semitone gaps)", () => {
    const hirajoshi = { rootValue: 0, scaleKey: "scale_hirajoshi" }; // C D Eb G Ab
    expect(withinSemitoneOfScale(hirajoshi, 10, "chord_major")).toBe(false); // Bb D F: Bb and F are 2 from the scale
    expect(withinSemitoneOfScale(hirajoshi, 7, "chord_major")).toBe(true); // G B D: B is 1 from C
    expect(withinSemitoneOfScale(C_MAJOR, 7, "chord_7")).toBe(true);
  });

  it("dominant in A minor: E minor becomes E major and its third is G#", () => {
    const list = [{ nns: "1-", durationSteps: 16 }, { nns: "4-", durationSteps: 16 }, { nns: "6", durationSteps: 16 }, { nns: "5-", durationSteps: 16 }];
    const out = strengthenCadence(list, A_MINOR, "dominant");
    expect(out.slice(0, 3)).toEqual(list.slice(0, 3));
    expect(pitchClasses(A_MINOR, out[3].nns)).toEqual([4, 8, 11]);
    expect(total(out)).toBe(total(list));
  });

  it("turnaround in C major: the last measure (C) becomes Dm7 | G7, two halves, total unchanged", () => {
    const endsHome = [...cMajor4.slice(0, 3), { nns: "1", durationSteps: 16 }];
    const out = strengthenCadence(endsHome, C_MAJOR, "turnaround");
    expect(out.length).toBe(5);
    expect(out.slice(-2).map((c) => c.durationSteps)).toEqual([8, 8]);
    expect(pitchClasses(C_MAJOR, out[3].nns)).toEqual([2, 5, 9, 0]);
    expect(pitchClasses(C_MAJOR, out[4].nns)).toEqual([7, 11, 2, 5]);
    expect(total(out)).toBe(total(endsHome));
  });

  it("secondary: the chord before the last is cut in two, its second half the V7 of the last", () => {
    const list = [{ nns: "1", durationSteps: 16 }, { nns: "6-", durationSteps: 16 }, { nns: "5", durationSteps: 16 }];
    const out = strengthenCadence(list, C_MAJOR, "secondary");
    expect(out.map((c) => c.durationSteps)).toEqual([16, 8, 8, 16]);
    expect(out[1].nns).toBe("6-");
    expect(pitchClasses(C_MAJOR, out[2].nns)).toEqual([2, 6, 9, 0]); // D7 → G
    expect(total(out)).toBe(total(list));
  });

  it("minorFour in C major: the last chord becomes F minor; not offered in a minor key", () => {
    const list = [{ nns: "1", durationSteps: 16 }, { nns: "4", durationSteps: 16 }];
    expect(pitchClasses(C_MAJOR, strengthenCadence(list, C_MAJOR, "minorFour")[1].nns)).toEqual([5, 8, 0]);
    expect(cadenceKinds([{ nns: "1-", durationSteps: 16 }, { nns: "4-", durationSteps: 16 }], A_MINOR)).not.toContain("minorFour");
  });

  it("is idempotent, and gives back the same list when the kind does not apply", () => {
    for (const kind of CADENCE_KINDS) {
      const once = strengthenCadence(cMajor4, C_MAJOR, kind);
      expect(strengthenCadence(once, C_MAJOR, kind)).toBe(once);
    }
    const single = [{ nns: "1", durationSteps: 16 }];
    for (const kind of CADENCE_KINDS) expect(strengthenCadence(single, C_MAJOR, kind)).toBe(single);
  });

  it("cadenceKinds lists only the kinds that change the progression (2 to 4 on a typical loop)", () => {
    expect(cadenceKinds(cMajor4, C_MAJOR)).toEqual(["dominant", "turnaround", "secondary", "minorFour"]);
    const endsOnFive = [{ nns: "1", durationSteps: 16 }, { nns: "5", durationSteps: 16 }];
    expect(cadenceKinds(endsOnFive, C_MAJOR)).not.toContain("dominant");
    for (const seed of SEEDS) {
      const kinds = cadenceKinds(proposeProgression({ key: C_MAJOR, length: 4, seed }), C_MAJOR);
      expect(kinds.length).toBeGreaterThanOrEqual(2);
      expect(kinds.length).toBeLessThanOrEqual(4);
    }
  });
});
