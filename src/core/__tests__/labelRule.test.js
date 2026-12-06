// VMU-155 — ONE label rule on the necks: Noms = names only, Degrés = degrees
// only, Doigts unchanged; the same chord reads the same in the Dictionary and
// in the Studio. Expectations come from the domain (C major = C E G = 1 3 5;
// A minor pentatonic = A C D E G = 1 b3 4 5 b7), not from the code's output.
import { describe, it, expect } from "vitest";
import { computeFretMetadata } from "../fretboardUtils.js";
import { degreeLabel, labelModeOf, resolveNoteLabel } from "../labelRule.js";

const GUITAR = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
const BASS = [28, 33, 38, 43]; // E1 A1 D2 G2

const pcs = (...values) => values;
const orderOf = { 0: 1, 3: "b3", 4: 3, 7: 5 }; // what the engine's activeNote.order says for a chord

/** The labels the lit cells of one neck read, frets 0..21, deduplicated. */
function litLabels({ tuning, rootValue, tones, dictType, appMode, mode = {}, notation = "eu", scale = false, fingering = null }) {
  const activeNotes = [];
  for (let abs = 24; abs < 100; abs++) {
    const rel = (((abs - rootValue) % 12) + 12) % 12;
    if (tones.includes(abs % 12)) activeNotes.push({ value: abs % 12, absoluteValue: abs, order: scale ? undefined : orderOf[rel] });
  }
  const labels = new Set();
  tuning.forEach((open, stringIndex) => {
    for (let fret = 0; fret <= 21; fret++) {
      const m = computeFretMetadata({
        stringIndex, fret, openStringAbsValue: open, activeNotes, currentlyPlayingNotes: [],
        contextualScaleAbsoluteValues: [], activePath: [], dictType, fingering, instrument: tuning === BASS ? "bass" : "guitar",
        rootValue, targetValues: [], showFingering: false, showFingerNumbers: false, showDegrees: false,
        singlePlayContext: null, notation, scaleAnchor: null, appMode, shapeCells: null, tuning, numFrets: 21,
        ...mode,
      });
      if (m.isActive) labels.add(m.label);
    }
  });
  return [...labels].sort();
}

const C_MAJOR = { rootValue: 0, tones: pcs(0, 4, 7), dictType: "chord_major" };
const A_PENTA = { rootValue: 9, tones: pcs(9, 0, 2, 4, 7), dictType: "scale_pentatonic_minor", scale: true };

describe("VMU-155 — Noms: names only, never a degree", () => {
  for (const [name, tuning] of [["guitar", GUITAR], ["bass", BASS]]) {
    it(`C major chord, EU, ${name}: Do / Mi / Sol only (no 1, 3, 5)`, () => {
      expect(litLabels({ ...C_MAJOR, tuning, appMode: "dictionary" })).toEqual(["Do", "Mi", "Sol"].sort());
    });
    it(`A minor pentatonic, US, ${name}: A C D E G only (the root is not a "1")`, () => {
      expect(litLabels({ ...A_PENTA, tuning, appMode: "dictionary", notation: "us" })).toEqual(["A", "C", "D", "E", "G"]);
    });
  }
});

describe("VMU-155 — Degrés: degrees only, never a name", () => {
  for (const [name, tuning] of [["guitar", GUITAR], ["bass", BASS]]) {
    it(`C major chord, ${name}: 1 / 3 / 5`, () => {
      expect(litLabels({ ...C_MAJOR, tuning, appMode: "dictionary", mode: { showDegrees: true } })).toEqual(["1", "3", "5"]);
    });
    it(`A minor pentatonic, ${name}: 1 b3 4 5 b7`, () => {
      expect(litLabels({ ...A_PENTA, tuning, appMode: "dictionary", mode: { showDegrees: true } })).toEqual(["1", "4", "5", "b3", "b7"]);
    });
  }
  it("C major scale reads 1 2 3 4 5 6 7 (a 6th is a 6, not the chord's bb7)", () => {
    const labels = litLabels({ rootValue: 0, tones: pcs(0, 2, 4, 5, 7, 9, 11), dictType: "scale_major", scale: true, tuning: GUITAR, appMode: "dictionary", mode: { showDegrees: true } });
    expect(labels).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
  });
  it("a minor seventh chord reads 1 b3 5 b7", () => {
    const labels = litLabels({ rootValue: 8, tones: pcs(8, 11, 3, 6), dictType: "chord_m7", tuning: GUITAR, appMode: "dictionary", mode: { showDegrees: true } });
    expect(labels).toEqual(["1", "5", "b7", "b3"].sort());
  });
});

describe("VMU-155 — the same chord reads the same in the Dictionary and in the Studio", () => {
  for (const [label, mode, expected] of [
    ["Noms EU", {}, ["Do", "Mi", "Sol"].sort()],
    ["Degrés", { showDegrees: true }, ["1", "3", "5"]],
  ]) {
    it(`C major on the bass, ${label}`, () => {
      const dict = litLabels({ ...C_MAJOR, tuning: BASS, appMode: "dictionary", mode });
      const studio = litLabels({ ...C_MAJOR, dictType: null, tuning: BASS, appMode: "studio", mode });
      expect(dict).toEqual(expected);
      expect(studio).toEqual(dict);
    });
  }
});

describe("VMU-155 — Doigts: finger numbers where there is one, the note name elsewhere", () => {
  const fingering = { fingeringMap: { 0: { status: "played", fret: 3, finger: 2 } } };
  const params = {
    stringIndex: 0, fret: 3, openStringAbsValue: 60, activeNotes: [{ value: 3, absoluteValue: 63, order: "3" }],
    currentlyPlayingNotes: [], contextualScaleAbsoluteValues: [], activePath: [], dictType: "chord_major", fingering,
    instrument: "guitar", rootValue: 0, targetValues: [], showFingering: true, notation: "us", appMode: "dictionary",
  };
  it("a fingered cell reads its finger", () => {
    expect(computeFretMetadata({ ...params, showFingerNumbers: true }).label).toBe("2");
  });
  it("an unfingered chord cell reads its NAME, not its degree", () => {
    const noFinger = { fingeringMap: { 0: { status: "played", fret: 3 } } };
    expect(computeFretMetadata({ ...params, fingering: noFinger, showFingerNumbers: true }).label).toBe("D#");
  });
});

describe("labelRule helpers", () => {
  it("labelModeOf: degrees wins, then fingers, else names", () => {
    expect(labelModeOf({})).toBe("names");
    expect(labelModeOf({ showFingerNumbers: true })).toBe("fingers");
    expect(labelModeOf({ showDegrees: true, showFingerNumbers: true })).toBe("degrees");
  });
  it("degreeLabel: scale from the interval alone, chord from its own order else the interval", () => {
    expect(degreeLabel({ semitone: -3, isScale: true })).toBe("6");
    expect(degreeLabel({ semitone: 4, order: "3" })).toBe("3");
    expect(degreeLabel({ semitone: 10 })).toBe("b7");
  });
  it("resolveNoteLabel falls back to the name when there is no degree / finger", () => {
    const noteInfo = { eu: "Do", us: "C" };
    expect(resolveNoteLabel({ mode: "degrees", notation: "eu", noteInfo, degree: null })).toBe("Do");
    expect(resolveNoteLabel({ mode: "fingers", notation: "us", noteInfo, degree: "1" })).toBe("C");
  });
});
