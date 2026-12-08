// @ts-check
// VMU-130 (step C) — writing the « Mélodie » row by hand: the notes a cell
// offers under its chord (chord tones / other notes of the key / outside),
// the degree-only cell form, one note per cell, « Silence ».
import { describe, it, expect } from "vitest";
import { buildStudioTimeline, setChords } from "../timeline";
import { MELODY_ROW_ID, melodyRowTrack, withMelodyRow } from "../melodyRow";
import {
  WRITE_DEGREES,
  cellChoices,
  cellDegree,
  isWrittenRow,
  noteName,
  rowPattern,
  writeCell,
  writtenMidi,
  writtenPitch,
  writtenRow,
} from "../melodyWrite";

const C_MAJOR = { rootValue: 0, scaleKey: "scale_major" };
const bar = (rootPc, type = "chord_major") => ({ rootPc, type, durationSteps: 16 });
/** C · G · Am · F in C major, one chord a measure, with its « Mélodie » row. */
function docOf(chords = [bar(0), bar(7), bar(9, "chord_minor"), bar(5)], key = C_MAJOR) {
  const doc = withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: "A" }));
  return { ...setChords(doc, chords), key };
}
const names = (choices, kind) => choices.notes.filter((n) => n.kind === kind).map((n) => noteName(n.pc, "us"));
const degrees = (choices, kind) => choices.notes.filter((n) => n.kind === kind).map((n) => n.degree);

describe("VMU-130 the notes a cell offers", () => {
  it.each([
    ["C", 0, ["C", "E", "G"], ["D", "F", "A", "B"]],
    ["G", 16, ["G", "B", "D"], ["A", "C", "E", "F"]],
    ["Am", 32, ["A", "C", "E"], ["B", "D", "F", "G"]],
    ["F", 48, ["F", "A", "C"], ["G", "B", "D", "E"]],
  ])("on %s in C major: the chord's notes filled, the rest of the key dotted", (_, step, chord, key) => {
    const choices = cellChoices(docOf(), step);
    expect(choices).not.toBeNull();
    expect(names(choices, "chord")).toEqual(chord);
    expect(degrees(choices, "chord")).toEqual([1, 3, 5]);
    expect(names(choices, "key")).toEqual(key);
    expect(degrees(choices, "key")).toEqual([2, 4, 6, 7]);
    expect(names(choices, "outside")).toEqual([]);
    // The seven notes of the key, each once.
    expect(new Set(choices.notes.map((n) => n.pc)).size).toBe(7);
  });

  it("follows the cell's chord, wherever it is in its measure", () => {
    const doc = docOf();
    expect(cellChoices(doc, 21)?.chord.rootPc).toBe(7);
    expect(names(cellChoices(doc, 63), "chord")).toEqual(["F", "A", "C"]);
  });

  it("on a chord outside the key: its own notes stay « chord » (F♯ of D in C), the others fall on the key", () => {
    const choices = cellChoices(docOf([bar(2)]), 3);
    expect(names(choices, "chord")).toEqual(["D", "F#", "A"]);
    expect(names(choices, "key")).toEqual(["E", "G", "B", "C"]);
    // A seventh chord: the seventh is one of the chord's notes.
    const g7 = cellChoices(docOf([bar(7, "chord_7")]), 0);
    expect(degrees(g7, "chord")).toEqual([1, 3, 5, 7]);
    expect(names(g7, "chord")).toEqual(["G", "B", "D", "F"]);
  });

  it("without a key, the notes that are not the chord's are « outside »", () => {
    const choices = cellChoices(docOf(undefined, /** @type {any} */ (null)), 0);
    expect(names(choices, "chord")).toEqual(["C", "E", "G"]);
    expect(degrees(choices, "outside")).toEqual([2, 4, 6, 7]);
  });

  it("no chord over the cell: nothing to offer", () => {
    expect(cellChoices(docOf([bar(0)]), 40)).toBeNull();
  });

  it("names the notes in the page's notation", () => {
    expect(noteName(11, "eu")).toBe("Si");
    expect(noteName(11, "us")).toBe("B");
    expect(noteName(2, "eu")).toBe("Ré");
  });
});

describe("VMU-130 a written cell holds a degree, never a note name", () => {
  it("writes the line form deg:N@o, read back as a degree and an octave", () => {
    expect(writtenPitch(3, 0)).toBe("deg:3@0");
    expect(writtenPitch(5, -1)).toBe("deg:5@-1");
    expect(cellDegree({ vel: "normal", pitch: "deg:6@1" })).toEqual({ degree: 6, octave: 1 });
    // The isorhythm's plain form reads as octave 0 (deg:8, the octave, one up).
    expect(cellDegree({ vel: "normal", pitch: "deg:3" })).toEqual({ degree: 3, octave: 0 });
    expect(cellDegree({ vel: "normal", pitch: "deg:8" })).toEqual({ degree: 1, octave: 1 });
    expect(cellDegree(null)).toBeNull();
    expect(cellDegree({ vel: "normal", pitch: "C4" })).toBeNull();
    expect(WRITE_DEGREES).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("the same cell moves with its chord and with the key", () => {
    const pitch = writtenPitch(3, 0);
    // The third: E5 over C, B4 over G, C5 over Am.
    expect(writtenMidi(docOf(), 0, pitch)).toBe(76);
    expect(writtenMidi(docOf(), 16, pitch)).toBe(71);
    expect(writtenMidi(docOf(), 32, pitch)).toBe(72);
    // The whole progression a tone up, in D major: every note a tone up.
    const inD = docOf([bar(2), bar(9), bar(11, "chord_minor"), bar(7)], { rootValue: 2, scaleKey: "scale_major" });
    for (const step of [0, 16, 32, 48]) expect(writtenMidi(inD, step, pitch)).toBe(/** @type {number} */ (writtenMidi(docOf(), step, pitch)) + 2);
  });
});

describe("VMU-130 one note per cell", () => {
  const ISO = { name: "Melody", activeSteps: [0, 4, 8], pitchSteps: { 0: "deg:1", 4: "deg:3", 8: "deg:5" }, lowVelocitySteps: [4], cycleLength: 16 };

  it("freezes the row as it stands over the window, marked written", () => {
    const doc = docOf();
    const pattern = rowPattern(melodyRowTrack(ISO), 64);
    expect(pattern.cycleLength).toBe(64);
    expect(pattern.activeSteps).toEqual([0, 4, 8, 16, 20, 24, 32, 36, 40, 48, 52, 56]);
    expect(pattern.pitchSteps[20]).toBe("deg:3");
    expect(pattern.lowVelocitySteps).toEqual([4, 20, 36, 52]);
    expect(isWrittenRow(pattern)).toBe(true);
    expect(isWrittenRow(ISO)).toBe(false);
    // The frozen row is the row: the same cells.
    const row = doc.tracks.find((t) => t.id === MELODY_ROW_ID);
    expect(rowPattern(row, 64).activeSteps).toEqual([]);
    expect(JSON.stringify(melodyRowTrack(pattern).steps.slice(0, 64))).toBe(JSON.stringify(melodyRowTrack(ISO).steps.slice(0, 64)));
  });

  it("a choice replaces the cell's note (keeping its force); « Silence » empties it", () => {
    const pattern = rowPattern(melodyRowTrack(ISO), 64);
    const replaced = writeCell(pattern, 4, "deg:6@0");
    expect(replaced.activeSteps).toEqual(pattern.activeSteps);
    expect(replaced.pitchSteps[4]).toBe("deg:6@0");
    expect(replaced.lowVelocitySteps).toContain(4);
    const added = writeCell(pattern, 5, "deg:2@1");
    expect(added.activeSteps.slice(0, 4)).toEqual([0, 4, 5, 8]);
    const silenced = writeCell(added, 4, null);
    expect(silenced.activeSteps).not.toContain(4);
    expect(silenced.pitchSteps[4]).toBeUndefined();
    expect(silenced.lowVelocitySteps).not.toContain(4);
    // Nothing changes: the same object.
    expect(writeCell(pattern, 4, "deg:3")).toBe(pattern);
    expect(writeCell(pattern, 5, null)).toBe(pattern);
  });

  it("writtenRow: the row frozen, one cell changed; null outside the window or with nothing changed", () => {
    const doc = docOf();
    const row = doc.tracks.find((t) => t.id === MELODY_ROW_ID);
    const next = writtenRow(doc, row, 18, "deg:5@0");
    expect(next?.activeSteps).toEqual([18]);
    expect(next?.pitchSteps).toEqual({ 18: "deg:5@0" });
    expect(writtenRow(doc, row, 18, null)).toBeNull();
    expect(writtenRow(doc, row, 64, "deg:5@0")).toBeNull();
    expect(writtenRow(doc, row, -1, "deg:5@0")).toBeNull();
  });
});
