// @ts-check
// VMU-225 — « Proposer » in the Studio (useStudioMode + the melody generator):
// off by default (the very document of before), « Proposer » fills the
// « Mélodie » row, « Une autre version » changes the line, Figer keeps it as the
// row's own editable cells, undo / redo, the Figer rule of the contract, and the
// coexistence with Math & Rythmes' isorhythm (the last action wins, visibly).
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useStudioMode } from "../useStudioMode";
import { MELODY_ROW_ID, withMelodyRow } from "../../core/melodyRow";
import { buildStudioTimeline } from "../../core/timeline";
import { freezeGenerator, initialGeneratorSettings, playedDocument } from "../../core/generate/studio";
import { emptyMelody, MELODY_RHYTHMS } from "../../core/melody";
import { emptyChance } from "../../core/chance";
import { stepEvents } from "../../audio/dispatch";

beforeEach(() => window.localStorage.clear());

const row = (doc) => doc.tracks.find((t) => t.id === MELODY_ROW_ID);
const rowCells = (doc) => JSON.stringify(row(doc).steps);
const filled = (doc) => row(doc).steps.filter(Boolean).length;
/** What Math & Rythmes' « Une mélodie qui tourne » sends to the row. */
const ISO = { name: "Melody", activeSteps: [0, 4, 8], pitchSteps: { 0: "deg:1", 4: "deg:3", 8: "deg:5" }, cycleLength: 16 };

describe("VMU-225 the proposal in the Studio", () => {
  it("is off by default: the row is empty and nothing counts as an edit", () => {
    const { result } = renderHook(() => useStudioMode());
    expect(result.current.melody.on).toBe(false);
    expect(filled(result.current.timeline)).toBe(0);
    expect(result.current.hasEdits).toBe(false);
  });

  it("« Proposer » fills the row; it is an edit, and « hear the original » leaves it out", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    expect(result.current.melody.on).toBe(true);
    expect(filled(result.current.timeline)).toBeGreaterThan(0);
    expect(result.current.hasEdits).toBe(true);
    act(() => result.current.setListenOriginal(true));
    expect(filled(result.current.timeline)).toBe(0);
  });

  it("the row's notes sound on the melody voice", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    const doc = result.current.timeline;
    const step = row(doc).steps.findIndex(Boolean);
    expect(stepEvents(doc, step).some((e) => e.instrument === "melody")).toBe(true);
  });

  it("« Une autre version » draws another line (a new seed), the rest of the loop untouched", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.setMelody({ rhythm: "free", density: "many" }));
    act(() => result.current.toggleMelody());
    const first = rowCells(result.current.timeline);
    const others = result.current.timeline.tracks.filter((t) => t.id !== MELODY_ROW_ID);
    const seeds = new Set([result.current.melody.seed]);
    const lines = new Set([first]);
    for (let i = 0; i < 4; i++) {
      act(() => result.current.newMelodyVersion());
      seeds.add(result.current.melody.seed);
      lines.add(rowCells(result.current.timeline));
    }
    expect(seeds.size).toBe(5);
    expect(lines.size).toBeGreaterThan(1);
    result.current.timeline.tracks.filter((t) => t.id !== MELODY_ROW_ID).forEach((t, i) => expect(t).toEqual(others[i]));
    // The Studio's seed (the chance's) does not move: the melody has its own.
    expect(result.current.chance.seed).toBe(result.current.generators.chance.seed);
  });

  it("each setting changes the line through the generator", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    const lines = new Set();
    for (const rhythm of MELODY_RHYTHMS) {
      act(() => result.current.setMelody({ rhythm }));
      lines.add(rowCells(result.current.timeline));
    }
    expect(lines.size).toBe(MELODY_RHYTHMS.length);
  });

  it("« du cercle » follows Math & Rythmes' circle", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    act(() => result.current.setMathCircle({ activeSteps: [0, 1], cycleLength: 8 }));
    const steps = row(result.current.timeline).steps.slice(0, 64).flatMap((c, i) => (c ? [i] : []));
    expect(steps).toEqual(Array.from({ length: 8 }, (_, t) => [8 * t, 8 * t + 1]).flat());
  });

  it("Figer keeps the line as the row's own cells, the proposal off, in one undo step", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    const line = rowCells(result.current.timeline);
    act(() => result.current.freezeMelody());
    expect(result.current.melody.on).toBe(false);
    expect(result.current.customMelody).not.toBeNull();
    expect(rowCells(result.current.timeline).replaceAll('"math"', '"edit"')).toBe(line);
    // Editable: the frozen cells are an override like any other (a new version no longer moves them once the proposal is off).
    act(() => result.current.undo());
    expect(result.current.melody.on).toBe(true);
    expect(result.current.customMelody).toBeNull();
    expect(rowCells(result.current.timeline)).toBe(line);
    act(() => result.current.redo());
    expect(result.current.melody.on).toBe(false);
    expect(rowCells(result.current.timeline).replaceAll('"math"', '"edit"')).toBe(line);
  });

  it("undo / redo walk the settings back, one step each", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    const one = rowCells(result.current.timeline);
    act(() => result.current.setMelody({ leaps: "large" }));
    act(() => result.current.setMelody({ range: "two" }));
    const three = rowCells(result.current.timeline);
    act(() => result.current.undo());
    expect(result.current.melody.range).toBe("one");
    act(() => result.current.undo());
    expect(result.current.melody.leaps).toBe("small");
    expect(rowCells(result.current.timeline)).toBe(one);
    act(() => result.current.undo());
    expect(result.current.melody.on).toBe(false);
    expect(filled(result.current.timeline)).toBe(0);
    act(() => result.current.redo());
    act(() => result.current.redo());
    act(() => result.current.redo());
    expect(rowCells(result.current.timeline)).toBe(three);
  });

  it("Figer of the melody leaves the bass line on (the melody sits before the bassline)", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.chooseBasslineFamily("offbeat"));
    act(() => result.current.toggleMelody());
    act(() => result.current.freezeMelody());
    expect(result.current.bassline.family).toBe("offbeat");
  });
});

describe("VMU-225 the proposal and Math & Rythmes' isorhythm: the last action wins", () => {
  it("« Proposer » after the isorhythm: the proposal replaces its line (cleared, one undo step)", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.setCustomMelody(ISO));
    const iso = rowCells(result.current.timeline);
    act(() => result.current.toggleMelody());
    expect(result.current.customMelody).toBeNull();
    expect(rowCells(result.current.timeline)).not.toBe(iso);
    act(() => result.current.undo());
    expect(result.current.customMelody).toEqual(ISO);
    expect(result.current.melody.on).toBe(false);
    expect(rowCells(result.current.timeline)).toBe(iso);
  });

  it("the isorhythm after « Proposer »: its line replaces the proposal, which turns off", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    act(() => result.current.setCustomMelody(ISO));
    expect(result.current.melody.on).toBe(false);
    const cells = row(result.current.timeline).steps.slice(0, 16).flatMap((c, i) => (c ? [[i, c.pitch]] : []));
    expect(cells).toEqual([[0, "deg:1"], [4, "deg:3"], [8, "deg:5"]]);
    act(() => result.current.undo());
    expect(result.current.melody.on).toBe(true);
    expect(result.current.customMelody).toBeNull();
  });

  it("taking the isorhythm's line away does not touch the proposal", () => {
    const { result } = renderHook(() => useStudioMode());
    act(() => result.current.toggleMelody());
    act(() => result.current.setCustomMelody(null));
    expect(result.current.melody.on).toBe(true);
  });
});

describe("VMU-225 the contract's Figer rule (the chain)", () => {
  const where = { theme: "A", styleRoot: 0, cycleSteps: 0, circle: null };
  const NO = { customDrums: null, customRhythm: null, customProgression: null, suggestedBassTrack: null };
  const source = (customMelody = null) => withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: "A", overrides: NO }), customMelody);
  const strip = (doc) => JSON.stringify(doc.tracks.map((t) => t.steps)).replaceAll('"math"', '"edit"');

  it.each(MELODY_RHYTHMS)("%s: the cells before are the cells after, with the chance thinning the row", (rhythm) => {
    const base = initialGeneratorSettings();
    const settings = { ...base, melody: { ...emptyMelody(4), on: true, rhythm, leaps: "medium", range: "oneHalf" }, chance: { ...emptyChance(2), density: { [MELODY_ROW_ID]: 60 } } };
    const before = playedDocument(source(), settings, where).doc;
    const frozen = freezeGenerator(source(), settings, "melody", where);
    expect(frozen.settings.melody.on).toBe(false);
    // The chance is downstream: it stays, and thins the frozen cells the same way.
    expect(frozen.settings.chance).toBe(settings.chance);
    const after = playedDocument(source(frozen.overrides.customMelody), frozen.settings, where).doc;
    expect(strip(after)).toBe(strip(before));
  });
});
