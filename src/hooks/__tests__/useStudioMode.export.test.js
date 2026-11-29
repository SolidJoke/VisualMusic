// VMU-228 — the document each variation exports is the document it plays.
//
// documentFor(variation) is what the one "Exporter MIDI" panel hands the
// exporter. The test pins the golden rule: for A and for B, with every kind of
// edit laid on (a swing, a humanisation, a key, a density), the document the
// export reads is, value for value, the one the page shows and the loop plays
// once that variation is the one that plays — and so is the file.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { Midi } from "@tonejs/midi";
import { useStudioMode } from "../useStudioMode";
import { BRICKS } from "../../core/bricks";
import { DRUM_ROLES, buildStudioTimeline } from "../../core/timeline";
import { exportTimelineDrums, exportTimelineChords, exportTimelineBass } from "../../audio/MidiExporter";

beforeEach(() => window.localStorage.clear());

const BPM = 100;
const setup = () => renderHook(() => useStudioMode());
const withB = BRICKS.findIndex((b) => b.drumTracksVariation || b.melodyTracksVariation || b.nnsProgressionVariation);
const withoutB = BRICKS.findIndex((b) => !b.drumTracksVariation && !b.melodyTracksVariation && !b.nnsProgressionVariation);
const files = (doc) =>
  JSON.stringify([
    Array.from(exportTimelineDrums(doc, BPM, { header: true })),
    Array.from(exportTimelineChords(doc, BPM, { header: true })),
    Array.from(exportTimelineBass(doc, BPM, { header: true })),
  ]);

describe("which styles have a variation B", () => {
  it("knows a style with one and a style without", () => {
    expect(withB).toBeGreaterThanOrEqual(0);
    expect(withoutB).toBeGreaterThanOrEqual(0);
    const { result } = setup();
    act(() => result.current.setCurrentBrickIndex(withB));
    expect(result.current.hasVariationB).toBe(true);
    act(() => result.current.setCurrentBrickIndex(withoutB));
    expect(result.current.hasVariationB).toBe(false);
  });
});

describe("documentFor", () => {
  it("is the very document the page shows for the variation that plays", () => {
    const { result } = setup();
    act(() => result.current.setCurrentBrickIndex(withB));
    expect(result.current.documentFor("A")).toBe(result.current.timeline);
  });

  it.each([
    ["nothing set", () => {}],
    ["a swing of 66 % and a humanisation", (r) => { r.setSwing(66); r.setHumanize(40); }],
    ["another key", (r) => r.setKeyRoot(7)],
    ["a density on the first drum row", (r) => r.setTrackDensity(r.timeline.tracks[0].id, 50)],
  ])("for B, played from A (%s), is what B plays, file for file", (_name, edit) => {
    const { result } = setup();
    act(() => result.current.setCurrentBrickIndex(withB));
    act(() => edit(result.current));
    const aDoc = result.current.documentFor("A");
    const bFromA = result.current.documentFor("B");
    const filesOfA = files(aDoc);
    const filesOfBFromA = files(bFromA);

    act(() => result.current.setCurrentTheme("B"));
    expect(result.current.timeline).toEqual(bFromA);
    expect(files(result.current.timeline)).toBe(filesOfBFromA);
    // and A, asked while B plays, is what A played
    expect(files(result.current.documentFor("A"))).toBe(filesOfA);
    // the two variations are really two documents for this style
    expect(filesOfA).not.toBe(filesOfBFromA);
  });
});

describe("the swing reaches the file", () => {
  it("at 66 %, a hit on an odd step is written late by 0.32 of a step, every other hit where the straight file has it", () => {
    const { result } = setup();
    // Style 0 plays eighth notes only: pick a style with a drum hit on an odd step.
    const busy = BRICKS.findIndex((_, i) =>
      buildStudioTimeline({ brickIndex: i }).tracks.some((t) => DRUM_ROLES.includes(t.role) && t.steps.some((cell, step) => cell && step % 2 === 1)),
    );
    expect(busy).toBeGreaterThanOrEqual(0);
    act(() => result.current.setCurrentBrickIndex(busy));
    const notesOf = () =>
      new Midi(exportTimelineDrums(result.current.documentFor("A"), BPM, { header: true })).tracks[0].notes.map((n) => [n.midi, n.ticks]);
    const straight = notesOf();
    act(() => result.current.setSwing(66));
    const swung = notesOf();
    expect(swung).toHaveLength(straight.length);

    const ticksPerStep = 120; // 480 ticks per quarter note, 4 steps per quarter note
    const shift = (2 * 0.66 - 1) * ticksPerStep; // 38.4 ticks
    let lateHits = 0;
    straight.forEach(([note, tick], i) => {
      expect(swung[i][0]).toBe(note);
      const odd = (tick / ticksPerStep) % 2 === 1;
      if (odd) {
        lateHits += 1;
        expect(Math.abs(swung[i][1] - (tick + shift))).toBeLessThanOrEqual(1);
      } else {
        expect(swung[i][1]).toBe(tick);
      }
    });
    expect(lateHits).toBeGreaterThan(0);
  });
});
