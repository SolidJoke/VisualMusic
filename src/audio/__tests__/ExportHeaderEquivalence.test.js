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
 *   - every note: pitch, tick, force and time — identical; its duration too,
 *     except the 6 notes of Joyful Reggae's last chord that the clip's end cuts
 *     (EXPECTED_CUT below: the owner's decision, no note sounds past the clip);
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

/** Every note of the file; with `durations` false, without its duration. */
const noteRows = (midi, durations = true) =>
  midi.tracks.flatMap((track) => track.notes.map((n) => (durations ? [n.midi, n.ticks, n.durationTicks, n.velocity, n.time] : [n.midi, n.ticks, n.velocity, n.time])));

// The only notes whose duration changes: the last chord of Joyful Reggae (A and B),
// struck on the last offbeat of measure 4 (tick 7440) and held a beat (480 ticks),
// which is half a beat past the end of the clip. Cut to 240 ticks, the end of the clip.
const EXPECTED_CUT = [
  "8:A Joyful Reggae / chords: note 60 at tick 7440, 480 -> 240 ticks",
  "8:A Joyful Reggae / chords: note 64 at tick 7440, 480 -> 240 ticks",
  "8:A Joyful Reggae / chords: note 67 at tick 7440, 480 -> 240 ticks",
  "8:B Joyful Reggae / chords: note 67 at tick 7440, 480 -> 240 ticks",
  "8:B Joyful Reggae / chords: note 71 at tick 7440, 480 -> 240 ticks",
  "8:B Joyful Reggae / chords: note 74 at tick 7440, 480 -> 240 ticks",
];

/** Every note the clip's end cut, over the whole table. */
const cut = [];

describe("the notes of every golden case are those of the old export", () => {
  it("covers all 58 cases", () => {
    expect(cases).toHaveLength(58);
  });

  describe.each(cases)("%s", (_name, build) => {
    it.each(Object.keys(WRITERS))("%s: same notes, same tempo, same track; only the header and the end differ", (part) => {
      const state = build();
      const before = new Midi(WRITERS[part](state, { header: false }));
      const after = new Midi(WRITERS[part](state));

      // identical: every note, to the tick and to the force; a duration differs
      // only by the cut at the clip's end (and then it is exactly that cut)
      const windowEnd = 4 * 4 * after.header.ppq;
      expect(after.tracks[0].notes).toHaveLength(before.tracks[0].notes.length);
      expect(noteRows(after, false)).toEqual(noteRows(before, false));
      before.tracks[0].notes.forEach((note, i) => {
        const kept = after.tracks[0].notes[i];
        if (note.ticks + note.durationTicks <= windowEnd) {
          expect(kept.durationTicks).toBe(note.durationTicks);
        } else {
          cut.push(`${_name} / ${part}: note ${note.midi} at tick ${note.ticks}, ${note.durationTicks} -> ${kept.durationTicks} ticks`);
          expect(kept.durationTicks).toBe(windowEnd - note.ticks);
        }
      });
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

      // the end: the loop's last tick, always
      expect(after.tracks[0].endOfTrackTicks).toBe(windowEnd);
    });
  });
});

describe("the end of the clip, over the 58 cases x 3 files", () => {
  it("is exactly the window's end in all 174 files, and no note sounds past it", () => {
    cases.forEach(([name, build]) => {
      Object.entries(WRITERS).forEach(([part, write]) => {
        const midi = new Midi(write(build()));
        const windowEnd = 4 * 4 * midi.header.ppq;
        expect(midi.tracks[0].endOfTrackTicks, `${name} / ${part}`).toBe(windowEnd);
        midi.tracks[0].notes.forEach((n) => {
          expect(n.ticks + n.durationTicks, `${name} / ${part} / note ${n.midi}`).toBeLessThanOrEqual(windowEnd);
        });
      });
    });
  });

  it("changes the duration of these notes and no others (decision of the owner: cut the tail at the clip's end)", () => {
    expect(cut).toEqual(EXPECTED_CUT);
  });
});
