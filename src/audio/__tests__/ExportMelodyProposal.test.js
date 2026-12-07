import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { exportMidiFiles, exportRows, exportTimelineMelody } from "../MidiExporter";
import { buildStudioTimeline } from "../../core/timeline";
import { withMelodyRow } from "../../core/melodyRow";
import { applyMelody, DEFAULT_CIRCLE, emptyMelody, melodyNotes } from "../../core/melody";
import { degreeMidi, lineAnchorMidi, lineDegreeMidi, lineDegreePitch, parseDegreePitch, parseLineDegreePitch, pitchDisplayLabel } from "../degreePitch";

/**
 * VMU-225 — the proposed melody leaves through the « Mélodie » MIDI file
 * (VMU-259): the file holds the generated notes, at their pitches and steps.
 * And the cell form it writes, `deg:N@o` (degreePitch.js).
 */
const BPM = 120;
const doc = () => withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: "A" }));
const C_MAJOR = { rootValue: 0, scaleKey: "scale_major" };

describe("VMU-225 the Melody file holds the generated notes", () => {
  it.each(["one", "two"])("range %s: same notes, same steps", (range) => {
    const settings = { ...emptyMelody(21), on: true, range, leaps: "large" };
    const { doc: played } = applyMelody(doc(), settings, DEFAULT_CIRCLE);
    expect(exportRows(played).melody).toEqual([{ name: "Melody" }]);
    const midi = new Midi(exportTimelineMelody(played, BPM));
    const stepTicks = midi.header.ppq / 4;
    const want = melodyNotes(doc(), settings, DEFAULT_CIRCLE).map((n) => [n.step * stepTicks, n.midi]);
    expect(midi.tracks[0].notes.map((n) => [n.ticks, n.midi])).toEqual(want);
  });

  it("one gesture: the Melody file is among the files written", () => {
    const { doc: played } = applyMelody(doc(), { ...emptyMelody(3), on: true }, DEFAULT_CIRCLE);
    const files = exportMidiFiles({ documents: [{ variation: "A", doc: played }], bpm: BPM, styleName: "Pop", lang: "fr", parts: ["melody"] });
    expect(files).toHaveLength(1);
    expect(new Midi(files[0].data).tracks[0].notes.length).toBeGreaterThan(0);
  });
});

describe("VMU-225 the line form deg:N@o", () => {
  it("parses and writes N = 1..7, o = -2..2; the plain form is left to parseDegreePitch", () => {
    expect(parseLineDegreePitch(lineDegreePitch(5, -1))).toEqual({ degree: 5, octave: -1 });
    expect(parseLineDegreePitch("deg:3@0")).toEqual({ degree: 3, octave: 0 });
    for (const bad of ["deg:3", "deg:8@0", "deg:0@0", "deg:3@3", "deg:3@", "3@0", null]) expect(parseLineDegreePitch(/** @type {any} */ (bad))).toBeNull();
    expect(parseDegreePitch("deg:3@0")).toBeNull();
  });

  it("anchors on the key's tonic in F#4..F5", () => {
    expect(lineAnchorMidi(0)).toBe(72);
    expect(lineAnchorMidi(5)).toBe(77);
    expect(lineAnchorMidi(6)).toBe(66);
    expect(lineAnchorMidi(11)).toBe(71);
  });

  it("in C: each chord's root is laid nearest the tonic, the degrees as deg:N", () => {
    const C = { type: "chord_major", rootPc: 0 };
    const G = { type: "chord_major", rootPc: 7 };
    const Am = { type: "chord_minor", rootPc: 9 };
    const F = { type: "chord_major", rootPc: 5 };
    expect(lineDegreeMidi(C, 1, 0, C_MAJOR)).toBe(72); // C5
    expect(lineDegreeMidi(G, 1, 0, C_MAJOR)).toBe(67); // G4
    expect(lineDegreeMidi(Am, 3, 0, C_MAJOR)).toBe(72); // A4 + minor third = C5
    expect(lineDegreeMidi(F, 1, 0, C_MAJOR)).toBe(77); // F5
    expect(lineDegreeMidi(G, 5, 1, C_MAJOR)).toBe(86); // D6
    // Same semitones above the root as deg:N, an octave of the line apart.
    for (let n = 1; n <= 7; n++) expect(Math.abs((lineDegreeMidi(G, n, 0, C_MAJOR) - degreeMidi(G, n, 5, C_MAJOR)) % 12)).toBe(0);
    // The chord octave setting moves the whole line.
    expect(lineDegreeMidi(G, 1, 0, C_MAJOR, -1)).toBe(55);
  });

  it("shows the degree, with an arrow per octave of the line", () => {
    expect(pitchDisplayLabel("deg:5@0")).toBe("5");
    expect(pitchDisplayLabel("deg:3@1")).toBe("3↑");
    expect(pitchDisplayLabel("deg:1@-2")).toBe("1↓↓");
    expect(pitchDisplayLabel("deg:7")).toBe("7");
    expect(pitchDisplayLabel("R")).toBe("R");
  });
});
