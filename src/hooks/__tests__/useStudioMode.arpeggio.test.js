// VMU-224 — the arpeggio in the Studio's state.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useStudioMode } from "../useStudioMode";
import { loopSteps } from "../../core/timeline";
import { stepEvents } from "../../audio/dispatch";

beforeEach(() => window.localStorage.clear());

const setup = () => renderHook(() => useStudioMode());
const set = (result, change) => act(() => result.current.setArpeggio(change));
const notes = (doc) => {
  const out = [];
  for (let step = 0; step < loopSteps(doc); step++) for (const e of stepEvents(doc, step)) if (e.voice === "chords") out.push([step, ...e.midi]);
  return out;
};

describe("VMU-224: the arpeggio in the hook", () => {
  it("is off in a new visit; on, the loop and both exported variations play it", () => {
    const { result } = setup();
    expect(result.current.arpeggio).toMatchObject({ on: false, pattern: "up", speed: 8 });
    const struck = notes(result.current.timeline);
    set(result, { on: true });
    expect(result.current.hasEdits).toBe(true);
    expect(notes(result.current.timeline)).toHaveLength(32);
    expect(notes(result.current.playTimeline)).toEqual(notes(result.current.timeline));
    expect(notes(result.current.documentFor("A"))).toEqual(notes(result.current.timeline));
    expect(notes(result.current.documentFor("B")).every((hit) => hit.length === 2)).toBe(true);
    set(result, { on: false });
    expect(notes(result.current.timeline)).toEqual(struck);
    expect(result.current.hasEdits).toBe(false);
  });

  it("↶ and ↷", () => {
    const { result } = setup();
    set(result, { on: true, pattern: "down" });
    act(() => result.current.undo());
    expect(result.current.arpeggio.on).toBe(false);
    act(() => result.current.redo());
    expect(result.current.arpeggio).toMatchObject({ on: true, pattern: "down" });
  });

  it("« Garder cette version » and its reload", () => {
    const { result } = setup();
    set(result, { on: true, pattern: "broken", speed: 16 });
    const kept = notes(result.current.timeline);
    act(() => result.current.keepCurrentVersion(100));
    set(result, { on: false });
    expect(result.current.currentKeptNumber(100)).toBeNull();
    act(() => void result.current.recallVersion(1));
    expect(result.current.arpeggio).toMatchObject({ on: true, pattern: "broken", speed: 16 });
    expect(notes(result.current.timeline)).toEqual(kept);
  });

  it("every section of a chain plays it, each over its own chords", () => {
    const { result } = setup();
    set(result, { on: true });
    act(() => result.current.sections.add());
    act(() => result.current.sections.addToChain("B"));
    const { segments } = result.current.chain;
    expect(new Set(segments.map((s) => s.section)).size).toBe(2);
    for (const { doc } of segments) expect(notes(doc).every((hit) => hit.length === 2)).toBe(true);
    const [a, b] = ["A", "B"].map((section) => notes(segments.find((s) => s.section === section).doc));
    expect(b).not.toEqual(a);
  });

  it("with « Enchaînés » on, the notes are the chained chords'", () => {
    const { result } = setup();
    set(result, { on: true });
    const plain = notes(result.current.timeline);
    act(() => result.current.toggleChained());
    expect(notes(result.current.timeline)).not.toEqual(plain);
    expect(notes(result.current.timeline).every((hit) => hit.length === 2)).toBe(true);
  });

  it("a chord rhythm sent afterwards wins: the arpeggio goes off, one step", () => {
    const { result } = setup();
    set(result, { on: true });
    act(() => result.current.setCustomRhythm([0, 6, 10]));
    expect(result.current.arpeggio.on).toBe(false);
    expect(notes(result.current.timeline)[0]).toHaveLength(4);
    act(() => result.current.undo());
    expect(result.current.arpeggio.on).toBe(true);
    expect(result.current.customRhythm).toBeNull();
  });

  it("Varier offers the arpeggiated chord row, and Figer is one step that plays the same", () => {
    const { result } = setup();
    expect(result.current.varyTracks.map((t) => t.id)).not.toContain("chords");
    set(result, { on: true, speed: 16 });
    expect(result.current.varyTracks.map((t) => t.id)).toContain("chords");
    act(() => result.current.setVaryAmount(80));
    const playing = notes(result.current.timeline);
    act(() => result.current.freezeVary());
    expect(result.current.vary.amount).toBe(0);
    expect(notes(result.current.timeline)).toEqual(playing);
    expect(result.current.customRhythm).toBeNull();
    act(() => result.current.undo());
    expect(result.current.vary.amount).toBe(80);
    expect(result.current.arpeggio.frozen).toBeNull();
  });
});
