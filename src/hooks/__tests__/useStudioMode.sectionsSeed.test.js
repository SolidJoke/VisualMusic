// VMU-258 — a new section never proposes the active section's very chords.
// Seed 32 proposes 1 · 5 · 6- · 4 on Pop, the style's own progression: before
// the fix, « + Section » then gave a B identical to A (about one press in a
// hundred, which made useStudioMode.sections.test.js flaky).
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useStudioMode } from "../useStudioMode";
import { proposeProgression } from "../../core/progressionPropose";

afterEach(() => vi.restoreAllMocks());

describe("VMU-258 — « + Section » sounds different at once", () => {
  it("with the seed that proposes the active chords, the next draw is taken", () => {
    window.localStorage.clear();
    const { result } = renderHook(() => useStudioMode());
    const aDoc = result.current.timeline;
    // The premise: seed 32 alone proposes the style's own progression.
    expect(proposeProgression({ key: aDoc.key, length: 4, seed: 32 }).map((c) => c.nns)).toEqual(["1", "5", "6-", "4"]);
    vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation((buf) => { buf[0] = 32; return buf; });
    act(() => result.current.sections.add());
    expect(JSON.stringify(result.current.timeline.chords)).not.toBe(JSON.stringify(aDoc.chords));
  });
});
