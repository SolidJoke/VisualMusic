import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { exportMidiFiles, exportRows, exportTimelineDrums, midiFileName } from "../MidiExporter";
import { buildStudioTimeline, setLength } from "../../core/timeline";
import { expandChain } from "../../core/sections";
import { BRICKS } from "../../core/bricks";

/**
 * VMU-252 — per-instrument MIDI export: the drums combined or one file per
 * row, every file of one export on the same end tick, names with the row.
 * Everything is read back from the written bytes with @tonejs/midi.
 */

const BPM = 120;
const read = (bytes) => new Midi(bytes);
const keysOf = (midi) => [...new Set(midi.tracks[0].notes.map((n) => n.midi))].sort((a, b) => a - b);
const endTick = (midi) => midi.tracks[0].endOfTrackTicks;
const measureTicks = (midi) => 4 * midi.header.ppq;

/** A style whose variation B has four drum rows (VMU-275: Kick, Clap, Open Hat, Rim). */
const RICH = BRICKS.findIndex((b) => (b.drumTracksVariation || []).length >= 4 && b.drumTracksVariation.some((t) => t.name === "Clap"));
const richDoc = () => buildStudioTimeline({ brickIndex: RICH, theme: "B" });

/** The rich document plus a non-bass melody row named "Lead" (the bass row's pattern). */
function withLead() {
  const doc = richDoc();
  const bass = doc.tracks.find((t) => t.role === "bass");
  return { ...doc, tracks: [...doc.tracks, { ...bass, id: "melody-lead", name: "Lead", role: "melody" }] };
}

const request = (extra) => ({ documents: [{ variation: "B", doc: richDoc() }], bpm: BPM, styleName: "Pop", lang: "fr", ...extra });

describe("VMU-252 per-row drum files", () => {
  it("the style has several drum rows to split", () => {
    expect(RICH).toBeGreaterThanOrEqual(0);
    expect(exportRows(richDoc()).drums.length).toBeGreaterThanOrEqual(4);
  });

  it("each per-row file holds only that row's notes, on that row's GM key", () => {
    const doc = richDoc();
    const combined = read(exportTimelineDrums(doc, BPM));
    const files = exportMidiFiles(request({ parts: ["drums"], drumMode: "tracks" }));
    const rows = exportRows(doc).drums;
    expect(files.map((f) => f.row)).toEqual(rows.map((r) => r.name));
    files.forEach((file, i) => {
      const midi = read(file.data);
      expect(midi.tracks[0].notes.length).toBeGreaterThan(0);
      expect(keysOf(midi)).toEqual([rows[i].key]);
      // the same notes the combined file has on that key, time for time
      const want = combined.tracks[0].notes.filter((n) => n.midi === rows[i].key).map((n) => [n.ticks, n.velocity.toFixed(3)]);
      expect(midi.tracks[0].notes.map((n) => [n.ticks, n.velocity.toFixed(3)])).toEqual(want);
    });
  });

  it("the per-row files together hold exactly the combined file's notes", () => {
    const combined = read(exportTimelineDrums(richDoc(), BPM)).tracks[0].notes.length;
    const parts = exportMidiFiles(request({ parts: ["drums"], drumMode: "tracks" })).reduce((n, f) => n + read(f.data).tracks[0].notes.length, 0);
    expect(parts).toBe(combined);
  });

  it("the combined file by default is today's file, byte for byte", () => {
    const [file] = exportMidiFiles(request({ parts: ["drums"] }));
    expect(Array.from(file.data)).toEqual(Array.from(exportTimelineDrums(richDoc(), BPM, { header: true })));
    expect(file.row).toBeUndefined();
  });

  it("picking rows keeps only those, combined or per row", () => {
    const combined = exportMidiFiles(request({ parts: ["drums"], drumRows: ["Kick", "Clap"] }));
    expect(combined).toHaveLength(1);
    expect(keysOf(read(combined[0].data))).toEqual([36, 39]);
    const perRow = exportMidiFiles(request({ parts: ["drums"], drumMode: "tracks", drumRows: ["Clap"] }));
    expect(perRow.map((f) => f.row)).toEqual(["Clap"]);
    expect(exportMidiFiles(request({ parts: ["drums"], drumMode: "tracks", drumRows: [] }))).toEqual([]);
  });
});

describe("VMU-252 melody rows", () => {
  it("the bass row stays in the bass file; a melody row is a file of its own on the tonic", () => {
    const doc = withLead();
    expect(exportRows(doc).melody.map((r) => r.name)).toEqual(["Lead"]);
    const files = exportMidiFiles({ documents: [{ variation: "A", doc }], parts: ["bass", "melody"], bpm: BPM, styleName: "Pop", lang: "fr" });
    expect(files.map((f) => f.part)).toEqual(["bass", "melody"]);
    expect(read(files[1].data).tracks[0].notes.length).toBeGreaterThan(0);
  });
});

describe("VMU-252 every file of one export ends on the same tick", () => {
  const every = { parts: ["drums", "chords", "bass", "melody"], drumMode: "tracks" };
  const ends = (files) => files.map((f) => endTick(read(f.data)));

  it.each([1, 2, 4, 8])("%i measure(s): the same end tick, the length asked for", (measures) => {
    const files = exportMidiFiles({ ...every, documents: [{ variation: "A", doc: withLead() }], bpm: BPM, measures });
    expect(files.length).toBeGreaterThan(6);
    const first = read(files[0].data);
    ends(files).forEach((tick) => expect(tick).toBe(measures * measureTicks(first)));
    files.forEach((f) => read(f.data).tracks[0].notes.forEach((n) => expect(n.ticks + n.durationTicks).toBeLessThanOrEqual(measures * measureTicks(first))));
  });

  it("a section chain: every file, per row or combined, covers the whole chain", () => {
    const docA = setLength(withLead(), 2);
    const docB = setLength(withLead(), 4);
    const plan = expandChain({ chain: [{ section: "A", repeats: 2 }, { section: "B", repeats: 1 }] }, (id) => (id === "A" ? docA : docB));
    const files = exportMidiFiles({ ...every, documents: [{ variation: "A", doc: docA, chain: plan }], bpm: BPM, measures: 1 });
    const first = read(files[0].data);
    const total = (plan.totalSteps / 16) * measureTicks(first);
    expect(total).toBe(8 * measureTicks(first));
    ends(files).forEach((tick) => expect(tick).toBe(total));
  });
});

describe("VMU-252 file names", () => {
  const base = { styleName: "Bossa Nova", key: { rootValue: 7 }, lang: "fr", bpm: 130, variation: "A" };
  it("names a row after its part, stable and without forbidden characters", () => {
    expect(midiFileName({ ...base, part: "drums", row: "Kick" })).toBe("VMU_Bossa-Nova_Sol_130bpm_A_Batterie-Kick.mid");
    expect(midiFileName({ ...base, part: "drums" })).toBe("VMU_Bossa-Nova_Sol_130bpm_A_Batterie.mid");
    expect(midiFileName({ ...base, part: "melody", row: "Lead 2" })).toBe("VMU_Bossa-Nova_Sol_130bpm_A_Mélodie-Lead-2.mid");
    expect(midiFileName({ ...base, part: "drums", row: 'Hi/Hat: "x"' })).toBe("VMU_Bossa-Nova_Sol_130bpm_A_Batterie-HiHat-x.mid");
    expect(midiFileName({ ...base, lang: "en", part: "drums", row: "Snare" })).toBe("VMU_Bossa-Nova_G_130bpm_A_Drums-Snare.mid");
  });

  it("an export's names are unique and match the files", () => {
    const files = exportMidiFiles(request({ parts: ["drums", "chords", "bass"], drumMode: "tracks" }));
    const names = files.map((f) => f.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((n) => n.includes("_Batterie-"))).toHaveLength(exportRows(richDoc()).drums.length);
  });
});
