// @ts-check
// VMU-130 (step C) — the « Mélodie » row written by hand in the Studio
// (useStudioMode.writeMelodyCell): one note per cell, stored as a degree; one
// undo step each; a hand edit while « Proposer » or Math & Rythmes' line owns
// the row freezes it first (never a mix); « Une autre version » afterwards
// replaces the written line; the written notes follow the key and the chords,
// and leave in the Melody MIDI file.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { Midi } from "@tonejs/midi";
import { useStudioMode } from "../useStudioMode";
import { MELODY_ROW_ID } from "../../core/melodyRow";
import { replaceChord } from "../../core/progressionEdit";
import { stepEvents } from "../../audio/dispatch";
import { exportTimelineMelody } from "../../audio/MidiExporter";
import { writtenPitch } from "../../core/melodyWrite";

beforeEach(() => window.localStorage.clear());

const row = (doc) => doc.tracks.find((t) => t.id === MELODY_ROW_ID);
const cellsOf = (doc) => row(doc).steps.slice(0, 64);
const litSteps = (doc) => cellsOf(doc).flatMap((c, i) => (c ? [i] : []));
/** The MIDI the melody voice plays on `step`. */
const melodyMidi = (doc, step) => stepEvents(doc, step).find((e) => e.instrument === "melody")?.midi[0];
/** What Math & Rythmes' « Une mélodie qui tourne » sends to the row (a circle of 12). */
const ISO = { name: "Melody", activeSteps: [0, 4, 8], pitchSteps: { 0: "deg:1", 4: "deg:3", 8: "deg:5" }, cycleLength: 12 };

describe("VMU-130 writing the « Mélodie » row by hand", () => {
  it("a choice writes the degree on that one cell; one undo step; redo", () => {
    const { result } = renderHook(() => useStudioMode());
    const before = JSON.stringify(cellsOf(result.current.timeline));
    let froze;
    act(() => {
      froze = result.current.writeMelodyCell(5, writtenPitch(3, 0));
    });
    expect(froze).toBe("none");
    expect(litSteps(result.current.timeline)).toEqual([5]);
    expect(row(result.current.timeline).steps[5]).toEqual({ vel: "normal", pitch: "deg:3@0" });
    expect(result.current.customMelody.written).toBe(true);
    expect(result.current.hasEdits).toBe(true);
    // It sounds on the melody voice.
    expect(melodyMidi(result.current.timeline, 5)).toBeTypeOf("number");
    act(() => result.current.undo());
    expect(JSON.stringify(cellsOf(result.current.timeline))).toBe(before);
    expect(result.current.customMelody).toBeNull();
    act(() => result.current.redo());
    expect(litSteps(result.current.timeline)).toEqual([5]);
  });

  it("one note per cell: a second choice replaces the first; « Silence » empties the cell; each is one step", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => void result.current.writeMelodyCell(5, writtenPitch(3, 0)));
    act(() => void result.current.writeMelodyCell(5, writtenPitch(5, 1)));
    expect(litSteps(result.current.timeline)).toEqual([5]);
    expect(row(result.current.timeline).steps[5].pitch).toBe("deg:5@1");
    act(() => void result.current.writeMelodyCell(5, null));
    expect(litSteps(result.current.timeline)).toEqual([]);
    act(() => result.current.undo());
    expect(row(result.current.timeline).steps[5].pitch).toBe("deg:5@1");
    act(() => result.current.undo());
    expect(row(result.current.timeline).steps[5].pitch).toBe("deg:3@0");
  });

  it("nothing changed, nothing recorded: the same note again, or « Silence » on an empty cell", () => {
    const { result } = renderHook(() => useStudioMode());
    let froze;
    act(() => {
      froze = result.current.writeMelodyCell(5, null);
    });
    expect(froze).toBeNull();
    expect(result.current.canUndo).toBe(false);
    act(() => void result.current.writeMelodyCell(5, writtenPitch(2, 0)));
    act(() => {
      froze = result.current.writeMelodyCell(5, writtenPitch(2, 0));
    });
    expect(froze).toBeNull();
    act(() => result.current.undo());
    expect(result.current.canUndo).toBe(false);
  });

  it("while « Proposer » owns the row, an edit freezes the line first (as « Figer »): the proposal off, its other notes kept, one undo step", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    const proposed = cellsOf(result.current.timeline);
    const lit = litSteps(result.current.timeline);
    const step = lit[1];
    const pitch = proposed[step].pitch === "deg:6@1" ? writtenPitch(2, 1) : writtenPitch(6, 1);
    let froze;
    act(() => {
      froze = result.current.writeMelodyCell(step, pitch);
    });
    expect(froze).toBe("proposal");
    expect(result.current.melody.on).toBe(false);
    const written = cellsOf(result.current.timeline);
    written.forEach((cell, i) => {
      if (i === step) expect(cell.pitch).toBe(pitch);
      else expect(cell).toEqual(proposed[i]);
    });
    // Undo: the proposal is back, on, with its own line — in ONE step.
    act(() => result.current.undo());
    expect(result.current.melody.on).toBe(true);
    expect(result.current.customMelody).toBeNull();
    expect(cellsOf(result.current.timeline).map((c) => c && c.pitch)).toEqual(proposed.map((c) => c && c.pitch));
  });

  it("Math & Rythmes' line is frozen the same way: its cells over the whole window, one changed", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.setCustomMelody(ISO));
    const fed = cellsOf(result.current.timeline);
    let froze;
    act(() => {
      froze = result.current.writeMelodyCell(13, writtenPitch(7, 0));
    });
    expect(froze).toBe("line");
    const written = cellsOf(result.current.timeline);
    written.forEach((cell, i) => {
      if (i === 13) expect(cell.pitch).toBe("deg:7@0");
      else expect(cell).toEqual(fed[i]);
    });
    // The next edit finds a hand-written row: nothing more to freeze.
    act(() => {
      froze = result.current.writeMelodyCell(14, writtenPitch(1, 0));
    });
    expect(froze).toBe("none");
    act(() => result.current.undo());
    act(() => result.current.undo());
    expect(result.current.customMelody).toEqual(ISO);
  });

  // VMU-265: the new version's seed comes from newSeed() (crypto.getRandomValues), so the test
  // pins the draw. Seed 2 draws degree 4 on cell 3 — the very note written by hand —, which an
  // assertion « cell 3 is no longer deg:4@0 » wrongly forbade (~10 % of the seeds). Seed 1 does
  // not. The line must be the generator's own for that seed, whatever it holds.
  it.each([1, 2])("« Une autre version » after a hand edit replaces the line (the last action wins), undoable — seed %i", (seed) => {
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation((buf) => {
      /** @type {any} */ (buf)[0] = seed;
      return buf;
    });
    try {
      // The generator's own line for this seed: the proposal alone, nothing written.
      const ref = renderHook(() => useStudioMode());
      act(() => ref.result.current.toggleMelody());
      const generated = JSON.stringify(cellsOf(ref.result.current.timeline));
      ref.unmount();

      const { result } = renderHook(() => useStudioMode());
      act(() => void result.current.writeMelodyCell(3, writtenPitch(4, 0)));
      const handWritten = JSON.stringify(cellsOf(result.current.timeline));
      expect(litSteps(result.current.timeline)).toEqual([3]);
      act(() => result.current.newMelodyVersion());
      expect(result.current.melody.on).toBe(true);
      expect(result.current.customMelody).toBeNull();
      expect(result.current.melody.seed).toBe(seed);
      // Replaced by the generator's line — not merged with the written note.
      expect(JSON.stringify(cellsOf(result.current.timeline))).toBe(generated);
      expect(generated).not.toBe(handWritten);
      act(() => result.current.undo());
      expect(result.current.melody.on).toBe(false);
      expect(result.current.customMelody).not.toBeNull();
      expect(row(result.current.timeline).steps[3].pitch).toBe("deg:4@0");
      expect(JSON.stringify(cellsOf(result.current.timeline))).toBe(handWritten);
    } finally {
      spy.mockRestore();
    }
  });

  it("the written note moves with the key", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => void result.current.writeMelodyCell(0, writtenPitch(3, 0)));
    const before = /** @type {number} */ (melodyMidi(result.current.timeline, 0));
    const tonic = result.current.keyRoot;
    act(() => result.current.setKeyRoot((tonic + 2) % 12));
    // Still the degree, not a note name.
    expect(row(result.current.timeline).steps[0].pitch).toBe("deg:3@0");
    const after = /** @type {number} */ (melodyMidi(result.current.timeline, 0));
    // A tone up (the line is anchored on the tonic, between F#4 and F5: it may wrap an octave).
    expect([2, -10]).toContain(after - before);
  });

  it("the written note moves with its chord", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => void result.current.writeMelodyCell(0, writtenPitch(1, 0)));
    const chord = result.current.timeline.chords[0];
    const before = melodyMidi(result.current.timeline, 0);
    const other = result.current.editedChords?.[0]?.nns === "4" ? "5" : "4";
    act(() => result.current.editChords((list) => replaceChord(list, 0, other)));
    const changed = result.current.timeline.chords[0];
    expect(changed.rootPc).not.toBe(chord.rootPc);
    expect(row(result.current.timeline).steps[0].pitch).toBe("deg:1@0");
    // Degree 1 is the chord's root: its pitch class follows the chord.
    expect(/** @type {number} */ (melodyMidi(result.current.timeline, 0)) % 12).toBe(changed.rootPc);
    expect(melodyMidi(result.current.timeline, 0)).not.toBe(before);
  });

  it("the written notes leave in the Melody MIDI file", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => void result.current.writeMelodyCell(2, writtenPitch(1, 0)));
    act(() => void result.current.writeMelodyCell(9, writtenPitch(5, -1)));
    act(() => void result.current.writeMelodyCell(20, writtenPitch(3, 1)));
    const doc = result.current.documentFor("A");
    const midi = new Midi(exportTimelineMelody(doc, 120));
    const stepTicks = midi.header.ppq / 4;
    const want = [2, 9, 20].map((step) => [step * stepTicks, melodyMidi(doc, step)]);
    // The loop's window repeats: the file holds the window once.
    expect(midi.tracks[0].notes.map((n) => [n.ticks, n.midi])).toEqual(want);
  });
});
