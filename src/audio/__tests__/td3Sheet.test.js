import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { toTd3Patterns, TD3_BASE_OCTAVE } from "../td3Sheet";
import { td3SheetOfDocument } from "../td3SheetDoc";
import { exportTimelineBass } from "../MidiExporter";
import { buildStudioTimeline, trackFromPattern } from "../../core/timeline";
import { applyBassline, emptyBassline } from "../../core/bassline";

/** VMU-245 — the TD-3 sheet: PITCH and TIME lines from the played bass events. */

// C2 = 36 is the TD-3 keyboard's unshifted octave in the assumption (TD3_BASE_OCTAVE = 2).
const ev = (step, midi, durationSteps = 1, extra = {}) => ({ step, event: { midi: [midi], durationSteps, ...extra } });
const names = (p) => p.notes.map((n) => `${n.key}${n.octave > 0 ? "+" : n.octave < 0 ? "-" : ""}${n.accent ? "A" : ""}${n.slide ? "S" : ""}`);

describe("toTd3Patterns", () => {
  it("writes a reference 16-step line: notes, a 3-step note, rests, an accent and a slide", () => {
    const [p] = toTd3Patterns([
      ev(0, 36, 1, { accent: true }), // C, accent
      ev(2, 43, 3), // G, NOTE + 2 TIE
      ev(6, 48, 1, { slide: true }), // C an octave up, slide
      ev(7, 34, 1), // A# an octave down
      ev(12, 38, 2), // D, NOTE + 1 TIE
    ]);
    expect(p.length).toBe(16);
    expect(p.time).toEqual([
      "note", "rest", "note", "tie", "tie", "rest", "note", "note",
      "rest", "rest", "rest", "rest", "note", "tie", "rest", "rest",
    ]);
    expect(names(p)).toEqual(["CA", "G", "C+S", "A#-", "D"]);
    expect(p.notes.map((n) => n.step)).toEqual([1, 3, 7, 8, 13]);
    expect(p.warnings).toEqual([]);
  });

  it("gives rests and ties nothing on the pitch line", () => {
    const [p] = toTd3Patterns([ev(0, 36, 4), ev(8, 36, 1)]);
    expect(p.time.filter((t) => t === "note")).toHaveLength(p.notes.length);
    expect(p.notes).toHaveLength(2);
    expect(p.time.filter((t) => t === "tie")).toHaveLength(3);
  });

  it("cuts a note at the next note's start, never makes a tie across it", () => {
    const [p] = toTd3Patterns([ev(0, 36, 4), ev(2, 38, 1)]);
    expect(p.time.slice(0, 4)).toEqual(["note", "tie", "note", "rest"]);
  });

  it("splits 32 steps into 2 patterns and 64 into 4, keeping a slide on a pattern's last note", () => {
    const events = [ev(0, 36), ev(15, 38, 1, { slide: true }), ev(16, 40)];
    const two = toTd3Patterns(events, { totalSteps: 32 });
    expect(two).toHaveLength(2);
    expect(two.every((p) => p.length === 16)).toBe(true);
    expect(two[0].notes.at(-1)).toMatchObject({ key: "D", slide: true, step: 16 });
    expect(two[1].notes[0]).toMatchObject({ key: "E", step: 1 });
    expect(toTd3Patterns(events, { totalSteps: 64 })).toHaveLength(4);
  });

  it("warns (and does not fold) a note two octaves from the base octave", () => {
    const [p] = toTd3Patterns([ev(0, 36 + 24), ev(1, 36 - 12)]);
    expect(p.notes[0]).toMatchObject({ key: "C", octave: 2, outOfRange: true });
    expect(p.warnings).toEqual([{ kind: "range", pattern: 1, step: 1, midi: 60, octave: 2 }]);
    expect(p.notes[1]).toMatchObject({ octave: -1, outOfRange: false });
    // the base octave is a parameter
    const [q] = toTd3Patterns([ev(0, 60)], { baseOctave: 4 });
    expect(q.notes[0]).toMatchObject({ octave: 0, outOfRange: false });
  });

  it("warns when a note outlasts its pattern, and cuts it there", () => {
    const [a] = toTd3Patterns([ev(14, 36, 4)], { totalSteps: 16 });
    expect(a.time.slice(14)).toEqual(["note", "tie"]);
    expect(a.warnings[0]).toMatchObject({ kind: "boundary", step: 15 });
  });

  it("shortens the last pattern to the window", () => {
    const ps = toTd3Patterns([ev(16, 36)], { totalSteps: 24 });
    expect(ps.map((p) => p.length)).toEqual([16, 8]);
  });
});

describe("td3SheetOfDocument — the sheet's notes are the export's notes", () => {
  const settings = (pedal) => ({ ...emptyBassline(), family: "acid", pedal, accents: 40, slides: 40, bars: 2 });
  const doc = (pedal) => {
    const base = buildStudioTimeline({ brickIndex: 0, overrides: { customProgression: ["1", "4", "5", "1"] } });
    return applyBassline(base, settings(pedal), 7).doc;
  };

  for (const pedal of [true, false]) {
    it(`${pedal ? "pedal" : "follow"} mode: same pitches, in the same order, as exportTimelineBass`, () => {
      const d = doc(pedal);
      const sheet = td3SheetOfDocument(d, { measures: 2 });
      expect(sheet).toHaveLength(2);
      const written = new Midi(exportTimelineBass(d, 120, { measures: 2, header: false })).tracks[0].notes.map((n) => n.midi);
      const keyed = sheet.flatMap((p) => p.notes.map((n) => n.midi));
      expect(keyed.length).toBeGreaterThan(0);
      // the export writes one note per event; the sheet drops none of them
      expect(keyed).toEqual(written);
      // and the key + octave is the pitch, under the assumed base octave
      sheet.forEach((p) => p.notes.forEach((n) => expect(Math.floor(n.midi / 12) - 1 - TD3_BASE_OCTAVE).toBe(n.octave)));
    });
  }

  it("carries the accent and slide the cells mark", () => {
    const row = trackFromPattern({ name: "Bass", activeSteps: [0, 1, 2, 4], accentSteps: [0], slideSteps: [1], pitchSteps: { 0: "R", 1: "5", 2: "R", 4: "R" }, pitchRef: "key", leadingTone: false, velocityProfile: "td3" }, { id: "b", role: "bass" });
    const base = buildStudioTimeline({ brickIndex: 0, overrides: { customProgression: ["1"] } });
    const d = { ...base, tracks: base.tracks.map((t) => (t.role === "bass" ? row : t)) };
    const [p] = td3SheetOfDocument(d, { measures: 1 });
    expect(p.notes.map((n) => [n.accent, n.slide])).toEqual([[true, false], [false, true], [false, false], [false, false]]);
  });
});
