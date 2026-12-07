import { describe, it, expect, vi } from "vitest";
import { BRICKS } from "../bricks";
import { buildStudioTimeline, loopSteps, timelineErrors } from "../timeline";
import { MELODY_ROW_ID, MELODY_ROW_NAME, melodyRowTrack, withMelodyRow } from "../melodyRow";
import { stepEvents, MELODY_OCTAVE } from "../../audio/dispatch";
import { playStepEvents } from "../../audio/playStep";
import { transposeTimeline } from "../keyChoice";
import { initialArrangement, mutedTracks, soloTrack, toggleMute, withMutedTracks } from "../sections";
import { maxCycleLength } from "../loopWindow";
import { hasStyleOverrides } from "../generate/studio";
import { exportRows } from "../../audio/MidiExporter";

/**
 * VMU-258 — the « Mélodie » row: plays its cells as degrees above the chord
 * of the cell, on its own voice; empty, it adds nothing.
 */

/** The degrees 1 · 3 · 5 · 7 on the first four steps of every measure. */
const LINE = { name: "Melody", activeSteps: [0, 1, 2, 3], pitchSteps: { 0: "deg:1", 1: "deg:3", 2: "deg:5", 3: "deg:7" } };

/** Brick 0: Pop, C major, 1 · 5 · 6- · 4 = C · G · Am · F. */
const docWith = (pattern) => withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: "A" }), pattern);
const melodyEvents = (doc, step, options = {}) => stepEvents(doc, step, { rootValue: 0, ...options }).filter((e) => e.role === "melody");
const notesOfMeasure = (doc, measure, options) => [0, 1, 2, 3].map((i) => melodyEvents(doc, measure * 16 + i, options)[0]?.midi[0]);

describe("VMU-258 — the row in the Studio's document", () => {
  it("is appended under the bass, empty, as a valid document; once only", () => {
    const doc = docWith(null);
    const last = doc.tracks[doc.tracks.length - 1];
    expect(last).toMatchObject({ id: MELODY_ROW_ID, name: MELODY_ROW_NAME, role: "melody" });
    expect(last.steps.every((cell) => cell === null)).toBe(true);
    expect(doc.tracks.findIndex((t) => t.role === "bass")).toBeLessThan(doc.tracks.length - 1);
    expect(doc.base.tracks.at(-1).id).toBe(MELODY_ROW_ID);
    expect(timelineErrors(doc)).toEqual([]);
    expect(withMelodyRow(doc, LINE)).toBe(doc);
  });

  it("empty, adds no event: every style and variation plays exactly what it did", () => {
    for (let brickIndex = 0; brickIndex < BRICKS.length; brickIndex += 1) {
      for (const theme of ["A", "B"]) {
        const plain = buildStudioTimeline({ brickIndex, theme });
        const withRow = withMelodyRow(plain);
        for (let step = 0; step < loopSteps(plain); step += 1) {
          expect(stepEvents(withRow, step, { rootValue: 0 })).toEqual(stepEvents(plain, step, { rootValue: 0 }));
        }
      }
    }
  });

  it("empty, is not offered to the MIDI export; filled, it is", () => {
    expect(exportRows(docWith(null)).melody).toEqual([]);
    expect(exportRows(docWith(LINE)).melody).toEqual([{ name: MELODY_ROW_NAME }]);
  });

  it("its pattern is an edit and sets the loop's cycle", () => {
    expect(hasStyleOverrides({ customMelody: LINE })).toBe(true);
    expect(maxCycleLength({ customMelody: { ...LINE, cycleLength: 112 } })).toBe(112);
    expect(melodyRowTrack({ ...LINE, cycleLength: 112 }).provenance[0]).toBe("math");
  });
});

describe("VMU-258 — it plays degrees of the cell's chord", () => {
  it("C · G · Am · F: 1 · 3 · 5 · 7 of each chord, in octave 5, on the melody voice", () => {
    const doc = docWith(LINE);
    // C5 E5 G5 B5 · G5 B5 D6 F6 · A5 C6 E6 G6 · F5 A5 C6 E6
    expect(notesOfMeasure(doc, 0)).toEqual([72, 76, 79, 83]);
    expect(notesOfMeasure(doc, 1)).toEqual([79, 83, 86, 89]);
    expect(notesOfMeasure(doc, 2)).toEqual([81, 84, 88, 91]);
    expect(notesOfMeasure(doc, 3)).toEqual([77, 81, 84, 88]);
    const event = melodyEvents(doc, 0)[0];
    expect(event).toMatchObject({ voice: "melody", instrument: "melody", role: "melody", tonicFallback: false });
    expect(MELODY_OCTAVE).toBe(5);
  });

  it("sits above the chord: every note is higher than the chord's top note", () => {
    const doc = docWith(LINE);
    for (let measure = 0; measure < 4; measure += 1) {
      const chordTop = Math.max(...stepEvents(doc, measure * 16).find((e) => e.voice === "chords").midi);
      for (const note of notesOfMeasure(doc, measure)) expect(note).toBeGreaterThan(chordTop);
    }
  });

  it("follows a key change (the line moves with the chords)", () => {
    const moved = transposeTimeline(docWith(LINE), 2); // D major: D · A · Bm · G
    expect(notesOfMeasure(moved, 0)).toEqual([74, 78, 81, 85]);
    expect(notesOfMeasure(moved, 2)).toEqual([83, 86, 90, 93]);
  });

  it("follows the chord octave setting", () => {
    expect(notesOfMeasure(docWith(LINE), 0, { octaveOffset: 1 })).toEqual([84, 88, 91, 95]);
  });

  it("never plays a forced leading tone, even on a chord's last step", () => {
    const line = { name: "Melody", activeSteps: [15], pitchSteps: { 15: "deg:1" } };
    const doc = docWith(line);
    // Last step of C, before G: the bass would lead with F#; the melody plays C.
    expect(melodyEvents(doc, 15)[0].midi).toEqual([72]);
    expect(melodyEvents(doc, 31)[0].midi).toEqual([79]);
  });

  it("a cell that is not a degree keeps today's behaviour: the tonic in octave 4, on the bass synth", () => {
    const doc = docWith({ name: "Melody", activeSteps: [0], pitchSteps: { 0: "R" } });
    expect(melodyEvents(doc, 0)[0]).toMatchObject({ midi: [60], instrument: "bass", tonicFallback: true });
  });
});

describe("VMU-258 — its own voice, mute and solo", () => {
  it("playStep sends a degree to the melody voice, not the bass synth", () => {
    const synths = { bassSynth: { triggerAttackRelease: vi.fn() }, playMelody: vi.fn(), playDictionaryNote: vi.fn() };
    const events = melodyEvents(docWith(LINE), 0);
    const notes = playStepEvents(synths, events, 0);
    expect(synths.playMelody).toHaveBeenCalledWith("C5", "16n", 0, 0.9);
    expect(synths.bassSynth.triggerAttackRelease).not.toHaveBeenCalled();
    expect(notes).toEqual([{ absoluteValue: 72, instrument: "melody" }]);
  });

  it("mute silences it; solo leaves only it", () => {
    const doc = docWith(LINE);
    const ids = doc.tracks.map((t) => t.id);
    const muted = toggleMute(initialArrangement(), "A", MELODY_ROW_ID);
    expect(melodyEvents(withMutedTracks(doc, mutedTracks(muted, "A")), 0)).toEqual([]);
    const solo = soloTrack(initialArrangement(), "A", MELODY_ROW_ID, ids);
    const events = stepEvents(withMutedTracks(doc, mutedTracks(solo, "A")), 0, { rootValue: 0 });
    expect(events.map((e) => e.role)).toEqual(["melody"]);
  });
});
