// VMU-220 — sections A to D in the Studio (useStudioMode): one section played
// once is today's Studio exactly; each gesture is one step of the history and
// one undo gives back the loop of before byte for byte at the MIDI export; a
// change of style and "hear the original" behave as for the edited progression
// (lot 1). The pure rules: core/__tests__/sections.test.js.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useStudioMode } from "../useStudioMode";
import { exportMidiFiles, exportTimelineBass, exportTimelineChords, exportTimelineDrums } from "../../audio/MidiExporter";
import { proposeProgression } from "../../core/progressionPropose";
import { loopSteps } from "../../core/timeline";

const BPM = 100;
const bytes = (doc, chain = null) =>
  JSON.stringify([
    Array.from(new Uint8Array(exportTimelineDrums(doc, BPM, { chain }))),
    Array.from(new Uint8Array(exportTimelineChords(doc, BPM, { chain }))),
    Array.from(new Uint8Array(exportTimelineBass(doc, BPM, { chain }))),
  ]);
/** What the Studio plays and exports: the one loop, or the whole chain. */
const played = (r) => bytes(r.current.timeline, r.current.chain);

beforeEach(() => window.localStorage.clear());

describe("VMU-220: one section played once is today's Studio", () => {
  it("no chain at the opening; the export of the loop is the export without sections", () => {
    const { result } = renderHook(() => useStudioMode());
    expect(result.current.chain).toBe(null);
    expect(result.current.chainFor("A")).toBe(null);
    expect(result.current.arrangement.sections.map((s) => s.id)).toEqual(["A"]);
    expect(played(result)).toBe(bytes(result.current.timeline));
    expect(result.current.hasEdits).toBe(false);
  });

  it("adding B then removing it gives back the very loop (no chain, same bytes, same chords)", () => {
    const { result } = renderHook(() => useStudioMode());
    const before = bytes(result.current.timeline);
    act(() => result.current.sections.add());
    expect(result.current.chain).not.toBe(null);
    act(() => result.current.sections.remove("B"));
    expect(result.current.chain).toBe(null);
    expect(bytes(result.current.timeline)).toBe(before);
    expect(result.current.customChords).toBe(null);
  });
});

describe("VMU-220: the chain plays every section, in order, with repeats", () => {
  it("« A ×2 · B ×1 »: the chain's windows are A's document twice then B's", () => {
    const { result } = renderHook(() => useStudioMode());
    const aDoc = result.current.timeline;
    act(() => result.current.sections.add()); // B, edited, chain A ×1 · B ×1
    act(() => result.current.sections.cycleRepeats(0)); // A ×2
    const { segments, totalSteps } = result.current.chain;
    expect(segments.map((s) => `${s.section}${s.repetition}`)).toEqual(["A1", "A2", "B1"]);
    // A is no longer the edited section: its document is rebuilt through the
    // same generators, from its own chords (none: the style's progression).
    expect(JSON.stringify(segments[0].doc)).toBe(JSON.stringify(aDoc));
    // B, edited, IS what the chord row shows.
    expect(segments[2].doc).toBe(result.current.timeline);
    expect(totalSteps).toBe(2 * loopSteps(aDoc) + loopSteps(result.current.timeline));
    // B sounds different from A: its chords are a proposal.
    expect(JSON.stringify(segments[2].doc.chords)).not.toBe(JSON.stringify(aDoc.chords));
    expect(result.current.hasEdits).toBe(true);
  });

  it("the export holds the whole chain: one file per part, as long as the chain", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.sections.add());
    act(() => result.current.sections.cycleRepeats(1)); // B ×2
    const chain = result.current.chainFor("A");
    const files = exportMidiFiles({
      documents: [{ variation: "A", doc: result.current.documentFor("A"), chain }],
      parts: ["drums", "chords", "bass"],
      bpm: BPM,
    });
    expect(files).toHaveLength(3);
    files.forEach((file) => expect(Array.from(file.data)).toEqual(Array.from(new Uint8Array(
      file.part === "drums" ? exportTimelineDrums(result.current.timeline, BPM, { chain })
        : file.part === "chords" ? exportTimelineChords(result.current.timeline, BPM, { chain })
          : exportTimelineBass(result.current.timeline, BPM, { chain }),
    ))));
  });
});

describe("VMU-220: undo restores byte for byte, one step per gesture", () => {
  it("add, edit B, repeat, reorder, select A: each undo steps back exactly one, to the same bytes", () => {
    const { result } = renderHook(() => useStudioMode());
    const key = result.current.timeline.key;
    const states = [played(result)];
    const snap = () => states.push(played(result));
    act(() => result.current.sections.add());
    snap();
    act(() => result.current.editChords(() => proposeProgression({ key, length: 2, seed: 7 })));
    snap();
    act(() => result.current.sections.cycleRepeats(0));
    snap();
    act(() => result.current.sections.moveInChain(1, -1));
    snap();
    act(() => result.current.sections.duplicate()); // C = a copy of B
    snap();
    act(() => result.current.sections.select("A"));
    // Selecting changes what the row edits, not what plays.
    expect(played(result)).toBe(states.at(-1));
    // The select is a step of its own (the section edited is state)...
    act(() => result.current.undo());
    expect(result.current.arrangement.active).toBe("C");
    expect(played(result)).toBe(states.at(-1));
    // ...then each gesture, back to the opening.
    for (let i = states.length - 2; i >= 0; i--) {
      act(() => result.current.undo());
      expect(played(result)).toBe(states[i]);
    }
    expect(result.current.chain).toBe(null);
    expect(result.current.canUndo).toBe(false);
  });

  it("redo puts the chain back, byte for byte", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.sections.add());
    act(() => result.current.sections.cycleRepeats(1));
    const after = played(result);
    act(() => result.current.undo());
    act(() => result.current.undo());
    expect(result.current.chain).toBe(null);
    act(() => result.current.redo());
    act(() => result.current.redo());
    expect(played(result)).toBe(after);
  });
});

describe("VMU-220: style change and 'hear the original', as the edited progression (lot 1)", () => {
  it("a change of style drops the sections of unlocked chords, in the same step (one undo brings both back)", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.sections.add());
    act(() => result.current.toggleLock("chords"));
    const withSections = played(result);
    act(() => result.current.setCurrentBrickIndex(1));
    expect(result.current.chain).toBe(null);
    expect(result.current.arrangement.sections).toHaveLength(1);
    act(() => result.current.undo());
    expect(result.current.currentBrickIndex).toBe(0);
    expect(played(result)).toBe(withSections);
  });

  it("held 'hear the original' plays the style's one loop, no chain", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.sections.add());
    act(() => result.current.setListenOriginal(true));
    expect(result.current.isHearingOriginal).toBe(true);
    expect(result.current.chain).toBe(null);
    act(() => result.current.setListenOriginal(false));
    expect(result.current.chain).not.toBe(null);
  });
});
