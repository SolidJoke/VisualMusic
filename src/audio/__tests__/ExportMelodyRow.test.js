import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { exportMidiFiles, exportRows, exportTimelineBass, exportTimelineMelody, midiFileName } from "../MidiExporter";
import { buildStudioTimeline, setLength, STEPS_PER_MEASURE } from "../../core/timeline";
import { withMelodyRow } from "../../core/melodyRow";
import { expandChain, initialArrangement, mutedTracks, toggleMute, withMutedTracks } from "../../core/sections";
import { stepEvents } from "../dispatch";
import { BRICKS } from "../../core/bricks";

/**
 * VMU-259 — the « Mélodie » row (VMU-258) reaches the DAW as a MIDI file of its
 * own: its degrees resolved per chord, the names, the one-gesture export, the
 * bass file's EXPORT-3, the row's mute. Read back from the written bytes.
 */
const BPM = 120;
/** « Une mélodie qui tourne » 1 · 3 · 5 · 7 on the first four steps of every measure. */
const LINE = { name: "Melody", activeSteps: [0, 1, 2, 3], pitchSteps: { 0: "deg:1", 1: "deg:3", 2: "deg:5", 3: "deg:7" } };
/** Brick 0: Pop, C major, C · G · Am · F. */
const docWith = (pattern) => withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: "A" }), pattern);
const read = (bytes) => new Midi(bytes);
const request = (doc, extra = {}) => ({ documents: [{ variation: "A", doc }], bpm: BPM, styleName: "Pop", lang: "fr", ...extra });
const stepTicks = (midi) => midi.header.ppq / 4;
const melodyNotes = (doc, extra) => read(exportTimelineMelody(doc, BPM, extra)).tracks[0].notes;

describe("VMU-259 the Mélodie row is offered once it has a cell", () => {
  it("offered when filled, not when empty", () => {
    expect(exportRows(docWith(LINE)).melody).toEqual([{ name: "Melody" }]);
    expect(exportRows(docWith(null)).melody).toEqual([]);
    expect(exportMidiFiles(request(docWith(null), { parts: ["melody"] }))).toEqual([]);
  });
});

describe("VMU-259 the file holds what playback plays", () => {
  it("C · G · Am · F: C-E-G-B / G-B-D-F / A-C-E-G / F-A-C-E in octave 5", () => {
    const notes = melodyNotes(docWith(LINE));
    expect(notes.map((n) => n.midi)).toEqual([72, 76, 79, 83, 79, 83, 86, 89, 81, 84, 88, 91, 77, 81, 84, 88]);
    expect(notes.map((n) => n.name)).toEqual(["C5", "E5", "G5", "B5", "G5", "B5", "D6", "F6", "A5", "C6", "E6", "G6", "F5", "A5", "C6", "E6"]);
  });

  it("note for note, time for time the events stepEvents gives the melody voice", () => {
    const doc = docWith(LINE);
    const midi = read(exportTimelineMelody(doc, BPM));
    const want = [];
    for (let step = 0; step < 4 * STEPS_PER_MEASURE; step += 1) {
      stepEvents(doc, step).filter((e) => e.role === "melody").forEach((e) => want.push([step * stepTicks(midi), e.midi[0]]));
    }
    expect(midi.tracks[0].notes.map((n) => [n.ticks, n.midi])).toEqual(want);
    // one 16th (a step) long: the event's own length
    midi.tracks[0].notes.forEach((n) => expect(n.durationTicks).toBeCloseTo(stepTicks(midi), 0));
  });

  it("every file of the export has the loop's length (4 measures)", () => {
    const midi = read(exportTimelineMelody(docWith(LINE), BPM));
    expect(midi.tracks[0].endOfTrackTicks).toBe(4 * 4 * midi.header.ppq);
  });

  it("a section chain: every section and repeat, each at its own chords", () => {
    const docA = setLength(docWith(LINE), 2);
    const plan = expandChain({ sections: [{ id: "A", chords: null }], chain: [{ section: "A", repeats: 2 }], active: "A" }, () => docA);
    const midi = read(exportTimelineMelody(docA, BPM, { chain: plan }));
    expect(midi.tracks[0].endOfTrackTicks).toBe((plan.totalSteps / STEPS_PER_MEASURE) * 4 * midi.header.ppq);
    const perPass = melodyNotes(docA).map((n) => n.midi);
    expect(midi.tracks[0].notes.map((n) => n.midi)).toEqual([...perPass, ...perPass]);
  });
});

describe("VMU-259 names", () => {
  it("the file is « Mélodie » in French, per language like the other parts, with no data name after it", () => {
    const names = (lang) => exportMidiFiles(request(docWith(LINE), { parts: ["melody"], lang })).map((f) => f.name);
    expect(names("fr")).toEqual(["VMU_Pop_Do_120bpm_A_Mélodie.mid"]);
    expect(names("en")).toEqual(["VMU_Pop_C_120bpm_A_Melody.mid"]);
    expect(names("pt")).toEqual(["VMU_Pop_Do_120bpm_A_Melodia.mid"]);
    expect(names("zh")).toEqual(["VMU_Pop_C_120bpm_A_旋律.mid"]);
  });

  it("another melody row keeps its own name after the part", () => {
    expect(midiFileName({ styleName: "Pop", key: { rootValue: 0 }, lang: "fr", bpm: 120, part: "melody", row: "Lead" })).toBe("VMU_Pop_Do_120bpm_A_Mélodie-Lead.mid");
  });
});

describe("VMU-259 one gesture", () => {
  it("drums, chords, bass and Mélodie, in that order, when the row is filled; four files named apart", () => {
    const files = exportMidiFiles(request(docWith(LINE), { parts: ["drums", "chords", "bass", "melody"] }));
    expect(files.map((f) => f.part)).toEqual(["drums", "chords", "bass", "melody"]);
    expect(new Set(files.map((f) => f.name)).size).toBe(4);
    expect(read(files[3].data).tracks[0].notes).toHaveLength(16);
  });

  it("three files when the row is empty", () => {
    expect(exportMidiFiles(request(docWith(null), { parts: ["drums", "chords", "bass", "melody"] })).map((f) => f.part)).toEqual(["drums", "chords", "bass"]);
  });
});

describe("VMU-259 the bass file and the style's own melody rows", () => {
  it("the bass file does not carry the Mélodie row (EXPORT-3)", () => {
    const withRow = read(exportTimelineBass(docWith(LINE), BPM)).tracks[0].notes.map((n) => [n.ticks, n.midi]);
    const without = read(exportTimelineBass(docWith(null), BPM)).tracks[0].notes.map((n) => [n.ticks, n.midi]);
    expect(withRow.length).toBeGreaterThan(0);
    expect(withRow).toEqual(without);
  });

  it("a style melody row (tonic fallback) is still its own file, beside the Mélodie row", () => {
    const doc = docWith(LINE);
    const bass = doc.tracks.find((t) => t.role === "bass");
    const lead = { ...doc, tracks: [...doc.tracks, { ...bass, id: "melody-lead", name: "Lead", role: "melody" }] };
    expect(exportRows(lead).melody.map((r) => r.name)).toEqual(["Melody", "Lead"]);
    const files = exportMidiFiles(request(lead, { parts: ["melody"] }));
    expect(files.map((f) => f.row)).toEqual(["Melody", "Lead"]);
    // the Mélodie file holds only its row; the style's row, only its own
    expect(read(files[0].data).tracks[0].notes.map((n) => n.midi).slice(0, 4)).toEqual([72, 76, 79, 83]);
    const leadNotes = read(files[1].data).tracks[0].notes;
    expect(leadNotes.length).toBeGreaterThan(0);
    expect(leadNotes.every((n) => n.midi < 72)).toBe(true);
  });
});

describe("VMU-259 the row's mute: listed, silent, as the drums are", () => {
  const muted = () => {
    const a = toggleMute(initialArrangement(), "A", "melody-row");
    return withMutedTracks(docWith(LINE), mutedTracks(a, "A"));
  };

  it("a muted Mélodie row stays listed (the lanes are stable) and its file is silent, whole length", () => {
    expect(exportRows(muted()).melody).toEqual([{ name: "Melody" }]);
    const [file] = exportMidiFiles(request(muted(), { parts: ["melody"] }));
    const midi = read(file.data);
    expect(midi.tracks[0].notes).toHaveLength(0);
    expect(midi.tracks[0].endOfTrackTicks).toBe(4 * 4 * midi.header.ppq);
  });

  it("muted in the section whose document is exported, filled in another: the chain's file keeps the other section's melody", () => {
    const docA = muted();
    const docB = docWith(LINE);
    const plan = expandChain({ sections: [{ id: "A", chords: null }, { id: "B", chords: null }], chain: [{ section: "A", repeats: 1 }, { section: "B", repeats: 1 }], active: "A" }, (id) => (id === "A" ? docA : docB));
    const files = exportMidiFiles(request(docA, { parts: ["melody"], chain: undefined, documents: [{ variation: "A", doc: docA, chain: plan }] }));
    expect(files).toHaveLength(1);
    const midi = read(files[0].data);
    expect(midi.tracks[0].notes).toHaveLength(16);
    expect(midi.tracks[0].notes[0].ticks).toBe(4 * STEPS_PER_MEASURE * stepTicks(midi));
  });
});

void BRICKS;
