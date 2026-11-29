// VMU-127 (lot 2) — a proposal, a variant and a stronger arrival are edits of
// the progression like any other (useStudioMode editChords): what plays is
// the proposed list, and one undo gives back the progression of before, byte
// for byte at the MIDI export. The pure rules: core/__tests__/progressionPropose.test.js.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useStudioMode } from "../useStudioMode";
import { exportTimelineChords, exportTimelineDrums, exportTimelineBass } from "../../audio/MidiExporter";
import { chordVariants, proposeProgression, strengthenCadence } from "../../core/progressionPropose";
import { progressionFromDoc, replaceChord } from "../../core/progressionEdit";

const BPM = 100;
const bytes = (doc) =>
  JSON.stringify([
    Array.from(new Uint8Array(exportTimelineDrums(doc, BPM))),
    Array.from(new Uint8Array(exportTimelineChords(doc, BPM))),
    Array.from(new Uint8Array(exportTimelineBass(doc, BPM))),
  ]);

beforeEach(() => window.localStorage.clear());

describe("VMU-127 lot 2: apply + undo restores the progression byte for byte", () => {
  it("Proposer: the proposal plays, one undo gives the loop of before", () => {
    const { result } = renderHook(() => useStudioMode());
    const start = bytes(result.current.timeline);
    const startChords = JSON.stringify(progressionFromDoc(result.current.timeline));
    const proposal = proposeProgression({ key: result.current.timeline.key, length: 4, seed: 42 });
    act(() => result.current.editChords(() => proposal));
    expect(result.current.editedChords).toEqual(proposal);
    expect(bytes(result.current.timeline)).not.toBe(start);
    act(() => result.current.undo());
    expect(bytes(result.current.timeline)).toBe(start);
    expect(JSON.stringify(progressionFromDoc(result.current.timeline))).toBe(startChords);
    expect(result.current.customChords).toBe(null);
  });

  it("two proposals in a row, then a variant and a stronger arrival: each undo steps back exactly one", () => {
    const { result } = renderHook(() => useStudioMode());
    const key = result.current.timeline.key;
    const states = [bytes(result.current.timeline)];
    act(() => result.current.editChords(() => proposeProgression({ key, length: 4, seed: 1 })));
    states.push(bytes(result.current.timeline));
    act(() => result.current.editChords(() => proposeProgression({ key, length: 4, seed: 2 })));
    states.push(bytes(result.current.timeline));
    const [variant] = chordVariants(result.current.editedChords[1].nns, key, { borrow: true });
    act(() => result.current.editChords((l) => replaceChord(l, 1, variant.nns)));
    states.push(bytes(result.current.timeline));
    act(() => result.current.editChords((l) => strengthenCadence(l, key, "turnaround")));
    states.push(bytes(result.current.timeline));
    for (let i = states.length - 2; i >= 0; i--) {
      act(() => result.current.undo());
      expect(bytes(result.current.timeline)).toBe(states[i]);
    }
  });
});
