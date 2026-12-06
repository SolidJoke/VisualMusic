import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { buildStudioTimeline } from "../../core/timeline";
import { stepEvents } from "../dispatch";
import { exportTimelineBass } from "../MidiExporter";
import { degreeSemitones, degreePitch, parseDegreePitch, pitchDisplayLabel } from "../degreePitch";

/**
 * VMU-257 — "A melody that spins" writes degrees of the chord ("deg:3"), not
 * note names: the note follows the chord of its cell and the key.
 */

/** The line Math & Rythmes sends to the Bass row: 1 · 3 · 5 · 7 on steps 0, 4, 8, 12 of each measure. */
const line = (degrees = [1, 3, 5, 7]) => ({
  name: "Bass",
  activeSteps: [0, 4, 8, 12],
  pitchSteps: Object.fromEntries(degrees.map((d, i) => [i * 4, degreePitch(d)])),
  cycleLength: 16,
  leadingTone: false,
});

const docWith = (brickIndex, suggestedBassTrack = line()) =>
  buildStudioTimeline({ brickIndex, overrides: { suggestedBassTrack } });

/** MIDI of the bass notes of measure `m`, in step order. */
const measure = (doc, m) =>
  [0, 4, 8, 12].map((s) => stepEvents(doc, m * 16 + s, { rootValue: 0 }).find((e) => e.track === "Bass").midi[0]);

describe("VMU-257 — degrees above the chord of each cell", () => {
  it("1 · 3 · 5 · 7 on C · G · Am · F: C-E-G-B, G-B-D-F, A-C-E-G, F-A-C-E", () => {
    const doc = docWith(0);
    expect(measure(doc, 0)).toEqual([36, 40, 43, 47]); // C E G B
    expect(measure(doc, 1)).toEqual([43, 47, 50, 53]); // G B D F  (the G's seventh: the key's F, not F#)
    expect(measure(doc, 2)).toEqual([45, 48, 52, 55]); // A C E G  (minor third)
    expect(measure(doc, 3)).toEqual([41, 45, 48, 52]); // F A C E
  });

  it("the third is the chord's own: major on C, minor on Am", () => {
    const doc = docWith(0, line([3, 3, 3, 3]));
    expect(measure(doc, 0)[0] - 36).toBe(4);
    expect(measure(doc, 2)[0] - 45).toBe(3);
  });

  it("the seventh is the chord's own when it has one, else the key's diatonic seventh", () => {
    // Jazz ii-V-I in D (Em7 · A7 · Dmaj7): D, G, C#.
    const doc = docWith(4, line([7, 7, 7, 7]));
    expect(measure(doc, 0)[0]).toBe(40 + 10); // Em7: minor seventh
    expect(measure(doc, 1)[0]).toBe(45 + 10); // A7: dominant seventh
    expect(measure(doc, 2)[0]).toBe(38 + 11); // Dmaj7: major seventh
    // A plain triad has none: C in C major takes the key's B, G takes F.
    expect(degreeSemitones("chord_major", 0, 7, { rootValue: 0, scaleKey: "scale_major" })).toBe(11);
    expect(degreeSemitones("chord_major", 7, 7, { rootValue: 0, scaleKey: "scale_major" })).toBe(10);
    // Without a key: the minor seventh.
    expect(degreeSemitones("chord_major", 0, 7, null)).toBe(10);
  });

  it("the octave is the root, one octave up; 1 is the root", () => {
    const doc = docWith(0, line([1, 8, 1, 8]));
    expect(measure(doc, 1)).toEqual([43, 55, 43, 55]);
  });

  it("a key change transposes the line: the same degrees in G (Reggae: G · C · D · C)", () => {
    const doc = docWith(8);
    expect(measure(doc, 0)).toEqual([43, 47, 50, 54]); // G B D F#
    expect(measure(doc, 1)).toEqual([36, 40, 43, 47]); // C E G B
    expect(measure(doc, 2)).toEqual([38, 42, 45, 48]); // D F# A C (the key's C, not C#)
  });

  it("no leading tone is forced on the line, even on a chord's last step", () => {
    const doc = docWith(0, { ...line([1, 3, 5, 7]), activeSteps: [0, 15], pitchSteps: { 0: "deg:1", 15: "deg:1" } });
    expect(doc.tracks.find((t) => t.role === "bass").leadingTone).toBe(false);
    const last = stepEvents(doc, 15, { rootValue: 0 }).find((e) => e.track === "Bass").midi;
    expect(last).toEqual([36]); // C, not the F#2 leading into G
    // a degree is never replaced by a leading tone, even if the row's flag were lost
    const { leadingTone: _dropped, ...open } = { ...line(), activeSteps: [15], pitchSteps: { 15: "deg:1" } };
    const doc2 = docWith(0, open);
    expect(stepEvents(doc2, 15, { rootValue: 0 }).find((e) => e.track === "Bass").midi).toEqual([36]);
  });

  it("interval labels and note names keep their behaviour", () => {
    const labels = (pitch, step = 0) => {
      const d = docWith(0, { name: "Bass", activeSteps: [step], pitchSteps: { [step]: pitch } });
      return stepEvents(d, step, { rootValue: 0 }).find((e) => e.track === "Bass").midi;
    };
    expect(labels("3")).toEqual([40]); // a fixed major third above the root
    expect(labels("b3")).toEqual([39]);
    expect(labels("5")).toEqual([43]);
    expect(labels("C3")).toEqual([48]); // an old note-name pitch still plays as written
    expect(labels("deg:9")).toEqual([36]); // not a degree: falls back to the root, no crash
  });

  it("parsing and display", () => {
    expect(parseDegreePitch("deg:5")).toBe(5);
    expect(parseDegreePitch("5")).toBeNull();
    expect(parseDegreePitch("deg:0")).toBeNull();
    expect(pitchDisplayLabel("deg:3")).toBe("3");
    expect(pitchDisplayLabel("b3")).toBe("b3");
  });
});

describe("VMU-257 — the bass file carries the degree-resolved notes", () => {
  it("1 · 3 · 5 · 7 on C · G · Am · F exports C-E-G-B, G-B-D-F, A-C-E-G, F-A-C-E", () => {
    const midi = new Midi(exportTimelineBass(docWith(0), 120));
    const notes = midi.tracks[0].notes.slice().sort((a, b) => a.time - b.time).map((n) => n.midi);
    expect(notes.slice(0, 16)).toEqual([36, 40, 43, 47, 43, 47, 50, 53, 45, 48, 52, 55, 41, 45, 48, 52]);
  });
});
