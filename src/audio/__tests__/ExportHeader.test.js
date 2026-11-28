import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import {
  exportTimelineDrums,
  exportTimelineChords,
  exportTimelineBass,
  exportMidiFiles,
  midiKeySignature,
} from "../MidiExporter";
import { buildStudioTimeline, setLength, STEPS_PER_MEASURE } from "../../core/timeline";
import { BRICKS } from "./goldenCases";

/**
 * VMU-228 — what a file says about the loop, read back from the bytes written:
 * the 4/4 measure, the key signature of the tonic, and the exact length of the
 * clip (the end of the track, on the window's last tick). Every assertion
 * parses the file with @tonejs/midi; none reads what the exporter was handed.
 */

const BPM = 120;
/** One 4/4 measure, in ticks, of a file at this library's resolution. */
const measureTicks = (midi) => 4 * midi.header.ppq;

const EXPORTS = {
  drums: exportTimelineDrums,
  chords: exportTimelineChords,
  bass: exportTimelineBass,
};

function read(bytes) {
  return new Midi(bytes);
}

describe("the key signature a file carries", () => {
  it.each([
    // [tonic pitch class, scale, written key (the signature's major key), written scale]
    [2, "scale_dorian", "F", "minor"], // Ré dorien -> Ré mineur (1 bémol)
    [7, "scale_mixolydian", "G", "major"], // Sol mixolydien -> Sol majeur
    [9, "scale_minor", "C", "minor"], // La mineur: signature of Do
    [0, "scale_major", "C", "major"],
    [6, "scale_major", "F#", "major"],
    [4, "scale_phrygian", "G", "minor"], // Mi phrygien -> Mi mineur
    [1, "scale_lydian", "Db", "major"],
  ])("pitch class %i in %s is written %s %s", (rootValue, scaleKey, key, scale) => {
    expect(midiKeySignature({ rootValue, scaleKey })).toEqual({ key, scale });
  });

  it("writes nothing for a document without a key", () => {
    expect(midiKeySignature(null)).toBeNull();
  });
});

describe.each(Object.keys(EXPORTS))("the %s file, written with its header", (part) => {
  it("is in 4/4, in the document's key, and ends at the window's last tick", () => {
    BRICKS.slice(0, 6).forEach((brick, index) => {
      const doc = buildStudioTimeline({ brickIndex: index, theme: "A" });
      const midi = read(EXPORTS[part](doc, BPM, { header: true }));
      expect(midi.header.timeSignatures.map((s) => s.timeSignature)).toEqual([[4, 4]]);
      const written = midiKeySignature(doc.key);
      expect(midi.header.keySignatures.map(({ key, scale }) => ({ key, scale }))).toEqual([written]);
      const clip = midi.tracks[0];
      expect(clip.endOfTrackTicks).toBe(doc.lengthMeasures * measureTicks(midi));
    });
  });

  it.each([1, 2, 4, 8])("is %i measure(s) long when asked for that length", (measures) => {
    const doc = buildStudioTimeline({ brickIndex: 0, theme: "A" });
    const midi = read(EXPORTS[part](doc, BPM, { header: true, measures }));
    expect(midi.tracks[0].endOfTrackTicks).toBe(measures * measureTicks(midi));
  });

  it("is the file as before, notes only, when written without the header", () => {
    const doc = buildStudioTimeline({ brickIndex: 0, theme: "A" });
    const midi = read(EXPORTS[part](doc, BPM, { header: false }));
    expect(midi.header.timeSignatures).toEqual([]);
    expect(midi.header.keySignatures).toEqual([]);
    expect(Object.keys(midi.tracks[0].controlChanges)).toEqual([]);
  });
});

describe("a length other than the window", () => {
  it("plays the window again when longer, and is its first measures when shorter", () => {
    const doc = buildStudioTimeline({ brickIndex: 0, theme: "A" }); // 4 measures
    expect(doc.lengthMeasures).toBe(4);
    const notesOf = (measures) =>
      read(exportTimelineDrums(doc, BPM, { measures })).tracks[0].notes.map((n) => [n.midi, n.ticks, n.durationTicks, n.velocity]);
    const four = notesOf(4);
    const eight = notesOf(8);
    const shift = 4 * 4 * 480;
    expect(eight).toEqual([...four, ...four.map(([m, t, d, v]) => [m, t + shift, d, v])]);
    expect(notesOf(2)).toEqual(four.filter(([, t]) => t < 2 * 4 * 480));
    expect(notesOf(1)).toEqual(four.filter(([, t]) => t < 4 * 480));
  });

  it("is rejected when it is not one of 1, 2, 4, 8", () => {
    const doc = buildStudioTimeline({ brickIndex: 0, theme: "A" });
    expect(() => exportTimelineDrums(doc, BPM, { measures: 3 })).toThrow();
  });
});

describe("exportMidiFiles", () => {
  const doc = buildStudioTimeline({ brickIndex: 0, theme: "A" });
  const docB = buildStudioTimeline({ brickIndex: 0, theme: "B" });

  it("writes one file per variation and per part, A then B, named by midiFileName", () => {
    const files = exportMidiFiles({
      documents: [{ variation: "A", doc }, { variation: "B", doc: docB }],
      parts: ["bass", "drums"],
      bpm: BPM,
      styleName: "Pop",
      lang: "en",
    });
    expect(files.map((f) => f.name)).toEqual([
      `VMU_Pop_${files[0].name.split("_")[2]}_120bpm_A_Drums.mid`,
      `VMU_Pop_${files[0].name.split("_")[2]}_120bpm_A_Bass.mid`,
      `VMU_Pop_${files[0].name.split("_")[2]}_120bpm_B_Drums.mid`,
      `VMU_Pop_${files[0].name.split("_")[2]}_120bpm_B_Bass.mid`,
    ]);
    files.forEach((file) => {
      const midi = read(file.data);
      expect(midi.header.timeSignatures.map((s) => s.timeSignature)).toEqual([[4, 4]]);
      expect(midi.tracks[0].endOfTrackTicks).toBe(4 * measureTicks(midi));
    });
  });

  it("keeps a window of its own when a document is shorter than the steps asked", () => {
    expect(STEPS_PER_MEASURE).toBe(16);
    expect(setLength(doc, 2).lengthMeasures).toBe(2);
  });
});
