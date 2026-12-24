// VMU-229 — the hook's side of « Garder cette version »: what a version holds,
// and that bringing one back is one step of the history.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useStudioMode } from "../useStudioMode";

beforeEach(() => window.localStorage.clear());

const setup = () => renderHook(() => useStudioMode());

describe("VMU-229: kept versions in the hook", () => {
  it("is current only with the same loop, tempo and chord octave", () => {
    const { result } = setup();
    act(() => result.current.keepCurrentVersion(100));
    expect(result.current.currentKeptNumber(100)).toBe(1);
    expect(result.current.currentKeptNumber(101)).toBeNull();
    act(() => result.current.setChordOctaveOffset(1));
    expect(result.current.currentKeptNumber(100)).toBeNull();
    act(() => result.current.setChordOctaveOffset(0));
    act(() => result.current.setCurrentTheme("B"));
    expect(result.current.currentKeptNumber(100)).toBeNull();
  });

  it("keeping is not a step of the history; a recall is exactly one", () => {
    const { result } = setup();
    act(() => result.current.keepCurrentVersion(100));
    expect(result.current.canUndo).toBe(false);
    act(() => result.current.setCurrentBrickIndex(3));
    act(() => result.current.setCurrentTheme("B"));
    let tempo;
    act(() => {
      tempo = result.current.recallVersion(1);
    });
    expect(tempo).toBe(100);
    expect(result.current.currentBrickIndex).toBe(0);
    expect(result.current.currentTheme).toBe("A");
    // One undo goes back to before the recall (style 3, variation B), not through a half state.
    act(() => result.current.undo());
    expect(result.current.currentBrickIndex).toBe(3);
    expect(result.current.currentTheme).toBe("B");
  });

  it("hands the tempo to the page's style effect once, only when the recall changes the style", () => {
    const { result } = setup();
    act(() => result.current.keepCurrentVersion(77));
    act(() => result.current.setCurrentTheme("B"));
    act(() => void result.current.recallVersion(1));
    expect(result.current.consumeRecalledTempo()).toBeNull();
    act(() => result.current.setCurrentBrickIndex(3));
    act(() => void result.current.recallVersion(1));
    expect(result.current.consumeRecalledTempo()).toBe(77);
    expect(result.current.consumeRecalledTempo()).toBeNull();
  });

  it("removes a version, and an unknown number recalls nothing", () => {
    const { result } = setup();
    act(() => result.current.keepCurrentVersion(100));
    act(() => result.current.removeKeptVersion(1));
    expect(result.current.keptVersions).toEqual([]);
    let tempo;
    act(() => {
      tempo = result.current.recallVersion(1);
    });
    expect(tempo).toBeNull();
    act(() => result.current.keepCurrentVersion(100));
    expect(result.current.keptVersions.map((v) => v.number)).toEqual([2]);
  });
});
