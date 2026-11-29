// @ts-check
// VMU-222 — the loop tools through the real hook: Décaler, Doubler and Figer
// are each ONE step of the undo history, and Figer plays what was playing.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useStudioMode } from "../useStudioMode";
import { loopSteps } from "../../core/timeline";

beforeEach(() => window.localStorage.clear());

const hits = (doc) => doc.tracks.map((t) => [t.id, t.steps.slice(0, loopSteps(doc)).map((c) => (c ? (c.pitch ?? "x") : "-")).join("")]);

describe("VMU-222 in useStudioMode", () => {
  it("Varier is a setting: one step, off by default, and a gesture is one step", () => {
    const { result } = renderHook(() => useStudioMode());
    expect(result.current.vary.amount).toBe(0);
    expect(result.current.variedSteps).toEqual({});
    act(() => result.current.toggleVary());
    expect(result.current.vary.amount).toBeGreaterThan(0);
    act(() => result.current.beginGesture());
    act(() => result.current.setVaryAmount(40));
    act(() => result.current.setVaryAmount(80));
    act(() => result.current.endGesture());
    expect(result.current.vary.amount).toBe(80);
    expect(result.current.hasEdits).toBe(true);
    act(() => result.current.undo());
    expect(result.current.vary.amount).toBeGreaterThan(0);
    expect(result.current.vary.amount).toBeLessThan(40);
    act(() => result.current.undo());
    expect(result.current.vary.amount).toBe(0);
  });

  it("Décaler and Doubler are one undo step each, and Décaler then back plays the same loop", () => {
    const { result } = renderHook(() => useStudioMode());
    const start = hits(result.current.timeline);
    act(() => result.current.shiftTrack(3));
    expect(hits(result.current.timeline)).not.toEqual(start);
    act(() => result.current.shiftTrack(-3));
    expect(hits(result.current.timeline).map(([, steps]) => steps.replace(/[^-]/g, "x"))).toEqual(start.map(([, steps]) => steps.replace(/[^-]/g, "x")));
    act(() => result.current.undo());
    act(() => result.current.undo());
    expect(hits(result.current.timeline)).toEqual(start);
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.doubleTrack());
    expect(result.current.hasEdits).toBe(true);
    act(() => result.current.undo());
    expect(hits(result.current.timeline)).toEqual(start);
  });

  it("Figer plays what was playing, turns Varier off, and is ONE undo step", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.setVaryAmount(70));
    const playing = hits(result.current.timeline);
    const marks = Object.keys(result.current.variedSteps);
    expect(marks.length).toBeGreaterThan(0);
    expect(result.current.timeline.lengthMeasures).toBe(8);
    act(() => result.current.freezeVary());
    expect(result.current.vary.amount).toBe(0);
    expect(result.current.variedSteps).toEqual({});
    expect(hits(result.current.timeline).map(([, s]) => s.replace(/[^-]/g, "x"))).toEqual(playing.map(([, s]) => s.replace(/[^-]/g, "x")));
    // Now real cells: the overrides hold them.
    expect(result.current.customDrums || result.current.suggestedBassTrack).toBeTruthy();
    // One undo brings back the variation, with its marks, and the loop as it played.
    act(() => result.current.undo());
    expect(result.current.vary.amount).toBe(70);
    expect(result.current.customDrums).toBeNull();
    expect(hits(result.current.timeline)).toEqual(playing);
    // And one redo freezes it again.
    act(() => result.current.redo());
    expect(result.current.vary.amount).toBe(0);
  });

  it("\"hear the original\" leaves Varier out, like the chance", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.setVaryAmount(70));
    expect(result.current.hasEdits).toBe(true);
    act(() => result.current.setListenOriginal(true));
    expect(result.current.variedSteps).toEqual({});
    expect(result.current.timeline.lengthMeasures).toBe(4);
  });
});
