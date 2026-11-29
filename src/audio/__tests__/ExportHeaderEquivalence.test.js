import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { exportDrums, exportChords, exportBass, midiKeySignature } from "../MidiExporter";
import { timelineFromSelection } from "../../core/timeline";
import { BRICKS, GOLDEN_BPM, THEMES, SPECIAL_CASES, studioState } from "./goldenCases";

/**
 * VMU-228 — the golden files moved, and only their header and their end.
 *
 * ExportGolden.test.js re-froze the fingerprints of all 58 cases x 3 files
 * because the 4/4 measure, the key signature and the clip's end-of-track are
 * now in every file. A fingerprint cannot say WHAT moved. This test does: for
 * every case of the goldens, the file written now and the file written before
 * (`{ header: false }`, frozen by ExportGolden.test.js, byte for byte) are
 * parsed with @tonejs/midi and compared.
 *
 *   - every note: pitch, tick, duration in ticks, force and time — identical;
 *   - the tempo, the track's name, channel and instrument — identical;
 *   - no controller or pitch bend appears;
 *   - what differs is exactly three things: the time signature (4/4), the key
 *     signature (the document's tonic, major or minor), and the track's end.
 */

const cases = [];
BRICKS.forEach((brick, index) => {
  THEMES.forEach((theme) => cases.push([`${index}:${theme} ${brick.name.en}`, () => studioState(index, theme)]));
});
Object.entries(SPECIAL_CASES).forEach(([name, build]) => cases.push([name, build]));

const WRITERS = {
  drums: (state, options) => exportDrums(state.drums, GOLDEN_BPM, "Genre", options),
  chords: (state, options) =>
    exportChords(state.brick, state.progression, state.rhythm, state.octaveOffset, GOLDEN_BPM, "Genre", options),
  bass: (state, options) => exportBass(state.melody, state.brick, state.progression, GOLDEN_BPM, options),
};

const noteRows = (midi) => midi.tracks.flatMap((track) => track.notes.map((n) => [n.midi, n.ticks, n.durationTicks, n.velocity, n.time]));

describe("the notes of every golden case are those of the old export", () => {
  it("covers all 58 cases", () => {
    expect(cases).toHaveLength(58);
  });

  describe.each(cases)("%s", (_name, build) => {
    it.each(Object.keys(WRITERS))("%s: same notes, same tempo, same track; only the header and the end differ", (part) => {
      const state = build();
      const before = new Midi(WRITERS[part](state, { header: false }));
      const after = new Midi(WRITERS[part](state));

      // identical: every note, to the tick and to the force
      expect(noteRows(after)).toEqual(noteRows(before));
      expect(after.tracks).toHaveLength(before.tracks.length);
      expect(after.header.tempos).toEqual(before.header.tempos);
      expect(after.header.ppq).toBe(before.header.ppq);
      after.tracks.forEach((track, i) => {
        expect(track.name).toBe(before.tracks[i].name);
        expect(track.channel).toBe(before.tracks[i].channel);
        expect(track.instrument.number).toBe(before.tracks[i].instrument.number);
        expect(Object.keys(track.controlChanges)).toEqual([]);
        expect(track.pitchBends).toEqual([]);
      });

      // different: the measure, the key, the end
      expect(before.header.timeSignatures).toEqual([]);
      expect(before.header.keySignatures).toEqual([]);
      expect(after.header.timeSignatures.map((s) => s.timeSignature)).toEqual([[4, 4]]);
      // The pre-T3 drum entry builds its document from the rows alone (no style),
      // so the drum golden has no key to write; the panel's drum file does (ExportHeader.test.js).
      const timeline = timelineFromSelection({ brick: state.brick, melody: state.melody, progression: state.progression });
      const expectedKey = part === "drums" ? null : midiKeySignature({ rootValue: state.brick.rootValue, scaleKey: state.brick.scaleKey });
      expect(timeline.key.rootValue).toBe(state.brick.rootValue);
      expect(after.header.keySignatures.map(({ key, scale }) => ({ key, scale }))).toEqual(expectedKey ? [expectedKey] : []);

      // the end: the loop's last tick, or — never cutting a note — where the last note ends
      const windowEnd = 4 * 4 * after.header.ppq;
      const lastNoteEnd = Math.max(0, ...after.tracks[0].notes.map((n) => n.ticks + n.durationTicks));
      expect(after.tracks[0].endOfTrackTicks).toBe(Math.max(windowEnd, lastNoteEnd));
    });
  });
});

describe("the end of the clip, over the 58 cases x 3 files", () => {
  it("is exactly the window's end in 172 of 174 files; the two others hold a chord that rings past it", () => {
    const exceptions = [];
    cases.forEach(([name, build]) => {
      Object.entries(WRITERS).forEach(([part, write]) => {
        const midi = new Midi(write(build()));
        const windowEnd = 4 * 4 * midi.header.ppq;
        const end = midi.tracks[0].endOfTrackTicks;
        if (end !== windowEnd) exceptions.push(`${name} / ${part}: ends at ${end}, window at ${windowEnd}`);
      });
    });
    // Joyful Reggae's last chord is held for two beats beyond the 4th measure.
    // The notes are never cut (the equivalence above), so its clip is half a
    // measure longer than the loop: a finding for the owner, kept visible here.
    expect(exceptions).toEqual([
      "8:A Joyful Reggae / chords: ends at 7920, window at 7680",
      "8:B Joyful Reggae / chords: ends at 7920, window at 7680",
    ]);
    expect(cases.length * 3 - exceptions.length).toBe(172);
  });
});
