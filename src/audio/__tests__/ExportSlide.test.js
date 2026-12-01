import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { exportMidiFiles, exportTimelineBass, exportTimelineMelody, midiFileName } from "../MidiExporter";
import { buildStudioTimeline, trackFromPattern } from "../../core/timeline";

/**
 * VMU-244 — accents and slides in the MIDI export, read back with @tonejs/midi.
 * A one-chord (C) acid line at 120 BPM: a step is 120 ticks at 480 ppq.
 */

const BPM = 120;
const PATTERN = {
  name: "Bass",
  activeSteps: [0, 1, 2, 4, 15],
  accentSteps: [0],
  slideSteps: [0, 1, 4, 15],
  pitchSteps: { 0: "R", 1: "5", 2: "5", 4: "8va", 15: "5" },
  pitchRef: "key",
  leadingTone: false,
  velocityProfile: "td3",
};

function acidDoc(pattern = PATTERN, role = "bass") {
  const doc = buildStudioTimeline({ brickIndex: 0, overrides: { customProgression: ["1"] } });
  const at = doc.tracks.findIndex((t) => t.role === "bass");
  const row = trackFromPattern(pattern, { id: "acid", role });
  return { ...doc, tracks: doc.tracks.map((t, i) => (i === at ? row : t)) };
}

const read = (bytes) => new Midi(bytes);
const notesOf = (bytes) => read(bytes).tracks[0].notes;

describe("VMU-244 — accents and slides in the export", () => {
  it("accent is written at 127 and a normal note under the td3 profile below 100", () => {
    const notes = notesOf(exportTimelineBass(acidDoc(), BPM, { measures: 1 }));
    expect(notes[0].midi).toBe(36);
    expect(Math.round(notes[0].velocity * 127)).toBe(127);
    notes.slice(1).forEach((n) => expect(Math.round(n.velocity * 127)).toBeLessThan(100));
    // 0.69 is MIDI 87.6; the file keeps the whole part.
    expect(Math.round(notes[1].velocity * 127)).toBeGreaterThanOrEqual(87);
  });

  it("a slid note ends after the next note starts", () => {
    const notes = notesOf(exportTimelineBass(acidDoc(), BPM, { measures: 1 }));
    // step 0 (R) slides into step 1 (5)
    expect(notes[0].ticks + notes[0].durationTicks).toBeGreaterThan(notes[1].ticks);
    expect(notes[0].ticks + notes[0].durationTicks).toBe(notes[1].ticks + 30);
  });

  it("a slide onto the same pitch is two separate notes", () => {
    const notes = notesOf(exportTimelineBass(acidDoc(), BPM, { measures: 1 }));
    // step 1 (5) would slide into step 2 (5): it ends where the next starts, no overlap
    expect(notes[1].midi).toBe(notes[2].midi);
    expect(notes[1].ticks + notes[1].durationTicks).toBeLessThanOrEqual(notes[2].ticks);
  });

  it("a slide on the clip's last step is cut at the clip's end", () => {
    const midi = read(exportTimelineBass(acidDoc(), BPM, { measures: 1 }));
    const last = midi.tracks[0].notes.at(-1);
    expect(last.ticks).toBe(15 * 120);
    expect(last.ticks + last.durationTicks).toBe(4 * midi.header.ppq);
  });

  it("a melody row is written with the same rule (same pitch, no overlap)", () => {
    const doc = acidDoc({ ...PATTERN, name: "Lead" }, "melody");
    // A melody row plays the tonic: every note has the same pitch, so nothing slides.
    const notes = notesOf(exportTimelineMelody(doc, BPM, { measures: 1 }));
    expect(notes.length).toBeGreaterThan(0);
    notes.forEach((n, i) => {
      if (i < notes.length - 1) expect(n.ticks + n.durationTicks).toBeLessThanOrEqual(notes[i + 1].ticks);
    });
  });

  it("the file's track is named Bass and the file is named by midiFileName", () => {
    const doc = acidDoc();
    const [file] = exportMidiFiles({ documents: [{ variation: "A", doc }], parts: ["bass"], bpm: BPM, measures: 1, styleName: "Acid", lang: "en" });
    expect(read(file.data).tracks[0].name).toBe("Bass");
    expect(file.name).toBe(midiFileName({ styleName: "Acid", key: doc.key, lang: "en", bpm: BPM, variation: "A", part: "bass" }));
  });
});
