// VMU-274 — « Enchaînés » in the Studio's state: it behaves like the groove.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useStudioMode } from "../useStudioMode";

beforeEach(() => window.localStorage.clear());

const setup = () => renderHook(() => useStudioMode());
const flag = (doc) => doc.chainedChords === true;
const toggle = (result) => act(() => result.current.toggleChained());

describe("VMU-274: « Enchaînés » in the hook", () => {
  it("is off in a new visit; on, the loop and both exported variations carry it", () => {
    const { result } = setup();
    expect(result.current.chained).toBe(false);
    expect(flag(result.current.timeline)).toBe(false);
    toggle(result);
    expect(flag(result.current.timeline)).toBe(true);
    expect(flag(result.current.playTimeline)).toBe(true);
    expect(["A", "B"].map((v) => flag(result.current.documentFor(v)))).toEqual([true, true]);
    expect(result.current.hasEdits).toBe(false);
  });

  it("↶ gives the button back its state, ↷ too", () => {
    const { result } = setup();
    toggle(result);
    act(() => result.current.undo());
    expect(result.current.chained).toBe(false);
    act(() => result.current.redo());
    expect(result.current.chained).toBe(true);
  });

  it("a kept version keeps it", () => {
    const { result } = setup();
    toggle(result);
    act(() => result.current.keepCurrentVersion(100));
    toggle(result);
    expect(result.current.currentKeptNumber(100)).toBeNull();
    act(() => void result.current.recallVersion(1));
    expect(result.current.chained).toBe(true);
  });

  it("stays across a change of style and a change of mode", () => {
    const { result } = setup();
    toggle(result);
    act(() => result.current.setCurrentBrickIndex(3));
    expect(result.current.chained).toBe(true);
    expect(flag(result.current.timeline)).toBe(true);
    act(() => result.current.clearEdits());
    expect(result.current.chained).toBe(true);
  });

  it("stays while the original is heard", () => {
    const { result } = setup();
    toggle(result);
    act(() => result.current.setSwing(60));
    act(() => result.current.editChords((list) => [...list].reverse()));
    act(() => result.current.setListenOriginal(true));
    expect(result.current.isHearingOriginal).toBe(true);
    expect(flag(result.current.playTimeline)).toBe(true);
  });

  it("every section of a chain carries it, each with its own loop", () => {
    const { result } = setup();
    toggle(result);
    act(() => result.current.sections.add());
    act(() => result.current.sections.addToChain("B"));
    const { segments } = result.current.chain;
    expect(segments.length).toBeGreaterThan(1);
    expect(new Set(segments.map((s) => s.section)).size).toBe(2);
    expect(segments.every((s) => flag(s.doc))).toBe(true);
  });
});
