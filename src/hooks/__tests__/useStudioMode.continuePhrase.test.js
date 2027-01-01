// @ts-check
// VMU-284 — « Continuer ma phrase » in the Studio (useStudioMode.continueMelody):
// one undo step, a live proposal frozen in it, a kept version, several
// sections, the arpeggio and « Enchaînés » on.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { Midi } from "@tonejs/midi";
import { useStudioMode } from "../useStudioMode";
import { MELODY_ROW_ID } from "../../core/melodyRow";
import { writtenPitch } from "../../core/melodyWrite";
import { stepEvents } from "../../audio/dispatch";
import { exportTimelineMelody } from "../../audio/MidiExporter";

beforeEach(() => window.localStorage.clear());

const row = (doc) => doc.tracks.find((t) => t.id === MELODY_ROW_ID);
const cellsOf = (doc) => JSON.stringify(row(doc).steps.slice(0, 64));
const litSteps = (doc) => row(doc).steps.slice(0, 64).flatMap((c, i) => (c ? [i] : []));
const midiAt = (doc, step) => stepEvents(doc, step).find((e) => e.instrument === "melody")?.midi[0];
const STEPS = [0, 3, 6, 9, 12];
const OPTIONS = { phraseBars: 1 };

/** A Studio holding a phrase in the first measure. */
function withPhrase() {
  const hook = renderHook(() => useStudioMode());
  [3, 2, 3, 5, 3].forEach((degree, i) => act(() => void hook.result.current.writeMelodyCell(STEPS[i], writtenPitch(degree, 0))));
  return hook.result;
}
const WHOLE = [0, 1, 2, 3].flatMap((b) => STEPS.map((s) => b * 16 + s));

describe("VMU-284 continuing the phrase in the Studio", () => {
  it("fills the loop with the phrase's rhythm; one undo step; redo", () => {
    const result = withPhrase();
    const before = cellsOf(result.current.timeline);
    act(() => result.current.continueMelody(OPTIONS));
    expect(litSteps(result.current.timeline)).toEqual(WHOLE);
    const after = cellsOf(result.current.timeline);
    act(() => result.current.undo());
    expect(cellsOf(result.current.timeline)).toBe(before);
    act(() => result.current.redo());
    expect(cellsOf(result.current.timeline)).toBe(after);
  });

  it("what is written is what plays and what is exported", () => {
    const result = withPhrase();
    const preview = result.current.previewContinuation(OPTIONS);
    act(() => result.current.continueMelody(OPTIONS));
    const doc = result.current.timeline;
    expect(preview.notes.map((n) => [n.step, n.midi])).toEqual(WHOLE.map((s) => [s, midiAt(doc, s)]));
    const midi = new Midi(exportTimelineMelody(doc, 120));
    const ticks = midi.header.ppq / 4;
    expect(midi.tracks[0].notes.map((n) => [Math.round(n.ticks / ticks), n.midi])).toEqual(WHOLE.map((s) => [s, midiAt(doc, s)]));
    expect(result.current.previewContinuation(OPTIONS).written).toBe(true);
  });

  it("pressing it twice is one step", () => {
    const result = withPhrase();
    const before = cellsOf(result.current.timeline);
    act(() => result.current.continueMelody(OPTIONS));
    act(() => result.current.continueMelody(OPTIONS));
    act(() => result.current.undo());
    expect(cellsOf(result.current.timeline)).toBe(before);
  });

  it("a live proposal is frozen and continued in one undo step", () => {
    const hook = renderHook(() => useStudioMode());
    const { result } = hook;
    act(() => result.current.toggleMelody());
    const proposed = cellsOf(result.current.timeline);
    // The proposal may leave the scale nowhere: a phrase of the key's notes.
    expect(result.current.previewContinuation(OPTIONS).reason).toBeNull();
    act(() => result.current.continueMelody(OPTIONS));
    expect(result.current.melody.on).toBe(false);
    expect(result.current.customMelody.written).toBe(true);
    expect(cellsOf(result.current.timeline)).not.toBe(proposed);
    act(() => result.current.undo());
    expect(result.current.melody.on).toBe(true);
    expect(cellsOf(result.current.timeline)).toBe(proposed);
  });

  it("a kept version keeps the continued melody", () => {
    const result = withPhrase();
    act(() => result.current.continueMelody(OPTIONS));
    const continued = cellsOf(result.current.timeline);
    act(() => result.current.keepCurrentVersion(120));
    act(() => result.current.undo());
    expect(cellsOf(result.current.timeline)).not.toBe(continued);
    act(() => void result.current.recallVersion(result.current.keptVersions[0].number));
    expect(cellsOf(result.current.timeline)).toBe(continued);
  });

  it("with several sections the row stays one: every section reads the same cells", () => {
    const result = withPhrase();
    act(() => result.current.sections.add());
    act(() => result.current.continueMelody(OPTIONS));
    const second = cellsOf(result.current.timeline);
    const first = result.current.sections.arrangement.sections[0].id;
    act(() => result.current.sections.select(first));
    expect(cellsOf(result.current.timeline)).toBe(second);
    expect(litSteps(result.current.timeline)).toEqual(WHOLE);
  });

  it("with the arpeggio on", () => {
    const result = withPhrase();
    act(() => result.current.setArpeggio({ on: true }));
    const expected = result.current.previewContinuation(OPTIONS).pattern.pitchSteps;
    act(() => result.current.continueMelody(OPTIONS));
    expect(result.current.arpeggio.on).toBe(true);
    expect(litSteps(result.current.timeline)).toEqual(WHOLE);
    expect(result.current.customMelody.pitchSteps).toEqual(expected);
  });

  it("with « Enchaînés » on the notes are the same as without", () => {
    const plain = withPhrase();
    act(() => plain.current.continueMelody(OPTIONS));
    const notes = WHOLE.map((s) => midiAt(plain.current.timeline, s));
    window.localStorage.clear();
    const chained = withPhrase();
    act(() => chained.current.toggleChained());
    act(() => chained.current.continueMelody(OPTIONS));
    expect(chained.current.chained).toBe(true);
    expect(WHOLE.map((s) => midiAt(chained.current.timeline, s))).toEqual(notes);
  });

  it("does nothing on an empty row", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.continueMelody(OPTIONS));
    expect(result.current.customMelody).toBeNull();
    expect(result.current.canUndo).toBe(false);
  });
});
