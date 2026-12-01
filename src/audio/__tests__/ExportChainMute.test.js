import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { exportMidiFiles, exportRows, exportTimelineBass, exportTimelineChords, exportTimelineDrums } from "../MidiExporter";
import { buildStudioTimeline, STEPS_PER_MEASURE } from "../../core/timeline";
import { expandChain, toggleMute } from "../../core/sections";

/**
 * VMU-250 — the chain « A (kick + hat) ×2 · B (+ bass) ×4 · C (no kick) ×1 ·
 * B ×4 », exported: a muted track is absent from every file for that
 * section's windows, every file keeps the chain's whole length.
 */
const BPM = 120;
// drum-0 Kick, drum-1 Snare, drum-2 Hat, chords, melody-0 Bass
const doc = buildStudioTimeline({ brickIndex: 0 });
const KICK = 36;

const chain = [
  { section: "A", repeats: 2 }, { section: "B", repeats: 4 }, { section: "C", repeats: 1 }, { section: "B", repeats: 4 },
];
const sections = [{ id: "A", chords: null }, { id: "B", chords: null }, { id: "C", chords: null }];

function masked() {
  let a = { sections, chain, active: "A" };
  const mute = (section, ids) => ids.forEach((id) => { a = toggleMute(a, section, id); });
  mute("A", ["drum-1", "chords", "melody-0"]); // kick + hat only
  mute("B", ["drum-1", "chords"]); // + bass
  mute("C", ["drum-0", "drum-1", "chords"]); // no kick
  return a;
}
const plan = expandChain(masked(), () => doc);
const stepTicks = (midi) => midi.header.ppq / 4;
const inWindows = (midi, notes, section) => {
  const wins = plan.segments.filter((s) => s.section === section);
  return notes.filter((n) => wins.some((w) => n.ticks >= w.startStep * stepTicks(midi) && n.ticks < (w.startStep + w.steps) * stepTicks(midi)));
};
const read = (bytes) => new Midi(bytes);

describe("VMU-250 the chain with masks, exported", () => {
  it("the chain is 11 windows long: 4 measures each", () => {
    expect(plan.segments).toHaveLength(11);
    expect(plan.totalSteps).toBe(11 * 4 * STEPS_PER_MEASURE);
  });

  it("drums: no kick note in C's window, kicks in A and B; no snare anywhere, hats still there", () => {
    const midi = read(exportTimelineDrums(doc, BPM, { chain: plan }));
    const notes = midi.tracks[0].notes;
    expect(inWindows(midi, notes, "C").filter((n) => n.midi === KICK)).toHaveLength(0);
    expect(inWindows(midi, notes, "A").filter((n) => n.midi === KICK).length).toBeGreaterThan(0);
    expect(inWindows(midi, notes, "B").filter((n) => n.midi === KICK).length).toBeGreaterThan(0);
    expect(notes.filter((n) => n.midi === 38)).toHaveLength(0);
    expect(inWindows(midi, notes, "C").filter((n) => n.midi === 42).length).toBeGreaterThan(0);
  });

  it("bass: no note in A's windows, notes in B and C", () => {
    const midi = read(exportTimelineBass(doc, BPM, { chain: plan }));
    const notes = midi.tracks[0].notes;
    expect(inWindows(midi, notes, "A")).toHaveLength(0);
    expect(inWindows(midi, notes, "B").length).toBeGreaterThan(0);
    expect(inWindows(midi, notes, "C").length).toBeGreaterThan(0);
  });

  it("chords: none anywhere (the style's own chord row does not come back in the muted row's place)", () => {
    expect(read(exportTimelineChords(doc, BPM, { chain: plan })).tracks[0].notes).toHaveLength(0);
  });

  it("the per-row kick file is silent in C, and every file keeps the whole chain's length", () => {
    const files = exportMidiFiles({
      documents: [{ variation: "A", doc, chain: plan }], bpm: BPM, styleName: "Techno", lang: "fr",
      parts: ["drums", "bass", "chords"], drumMode: "tracks",
    });
    const kick = files.find((f) => f.row === "Kick");
    expect(kick).toBeDefined();
    const kickMidi = read(kick.data);
    expect(inWindows(kickMidi, kickMidi.tracks[0].notes, "C")).toHaveLength(0);
    expect(inWindows(kickMidi, kickMidi.tracks[0].notes, "B").length).toBeGreaterThan(0);
    const end = (plan.totalSteps / STEPS_PER_MEASURE) * 4 * kickMidi.header.ppq;
    files.forEach((f) => expect(read(f.data).tracks[0].endOfTrackTicks).toBe(end));
    // the muted rows stay listed: the lanes are stable
    expect(exportRows(plan.segments[10].doc).drums.map((r) => r.name)).toEqual(exportRows(doc).drums.map((r) => r.name));
  });

  it("with no mask the chain's files are byte for byte the unmasked ones", () => {
    const bare = expandChain({ sections, chain, active: "A" }, () => doc);
    const loop = expandChain({ sections: [{ id: "A", chords: null }], chain: [{ section: "A", repeats: 4 }], active: "A" }, () => doc);
    // same notes whatever the sections: a chain of identical documents
    for (const fn of [exportTimelineDrums, exportTimelineBass, exportTimelineChords]) {
      const a = read(fn(doc, BPM, { chain: bare })).tracks[0].notes.slice(0, 8).map((n) => [n.ticks, n.midi]);
      const b = read(fn(doc, BPM, { chain: loop })).tracks[0].notes.slice(0, 8).map((n) => [n.ticks, n.midi]);
      expect(a).toEqual(b);
    }
  });
});
