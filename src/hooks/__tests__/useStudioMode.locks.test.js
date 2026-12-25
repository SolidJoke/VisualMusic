// VMU-229 — the locks in the Studio's state: what a change of style keeps, what
// a click on a switch does, and an edit made on a layer held from another style.
// Exactness over every pair of styles: src/core/__tests__/heldLayers.exact.test.js.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import * as MidiLib from "@tonejs/midi";
import { useStudioMode } from "../useStudioMode";
import { BRICKS } from "../../core/bricks";
import { buildStudioTimeline } from "../../core/timeline";
import { layerOfRow } from "../../core/layers";
import { replaceChord } from "../../core/progressionEdit";
import { stepEvents, DRUM_GM_KEY } from "../../audio/dispatch";
import { exportTimelineBass, exportTimelineChords, exportTimelineDrums } from "../../audio/MidiExporter";

const Midi = MidiLib.Midi ?? MidiLib.default.Midi;
beforeEach(() => window.localStorage.clear());

const styleNamed = (part) => {
  const index = BRICKS.findIndex((b) => b.name.en.includes(part));
  expect(index).toBeGreaterThanOrEqual(0);
  return index;
};
const BOSSA = styleNamed("Bossa");
const METAL = styleNamed("Epic Metal");
const NEO = styleNamed("Neo");

function studio(style = BOSSA) {
  const { result } = renderHook(() => useStudioMode());
  if (style !== 0) act(() => result.current.setCurrentBrickIndex(style));
  return result;
}
const rows = (doc, layer) => doc.tracks.filter((t) => layerOfRow(t.id) === layer).map(({ id, name, steps }) => ({ id, name, steps }));
const plain = (style, layer, theme = "A") => rows(buildStudioTimeline({ brickIndex: style, theme }), layer);
const degrees = (doc) => doc.chords.map((c) => [(c.rootPc - doc.key.rootValue + 12) % 12, c.type, c.durationSteps]);
const lock = (result, layer) => result.current.layerLocks.find((l) => l.layer === layer);
const loop = (result) => structuredClone(["A", "B"].map((v) => [result.current.documentFor(v), result.current.chainFor(v)]));
const toggle = (result, layer) => act(() => result.current.toggleLock(layer));
const change = (result, style) => act(() => result.current.setCurrentBrickIndex(style));

const EDIT = {
  drums: (s) => s.setCustomDrums({ [s.timeline.tracks[0].name]: [0, 5, 9] }),
  chords: (s) => s.editChords((l) => replaceChord(l, 0, "b3")),
  bass: (s) => s.setSuggestedBassTrack({ name: "Bass", activeSteps: [0, 7], pitchSteps: { 0: "R", 7: "5" } }),
  melody: (s) => s.writeMelodyCell(0, "deg:3@0"),
};
const LAYERS = Object.keys(EDIT);

describe("rule 2 - who is locked", () => {
  it("nothing chosen: a modified layer is locked, the others are not", () => {
    for (const layer of LAYERS) {
      const result = studio();
      expect(result.current.layerLocks.map((l) => l.locked)).toEqual([false, false, false, false]);
      act(() => void EDIT[layer](result.current));
      expect(result.current.layerLocks.filter((l) => l.locked).map((l) => l.layer)).toEqual([layer]);
      expect(result.current.lostLayers).toEqual([]);
    }
  });

  it("a click overrides in both directions, each one step", () => {
    const result = studio();
    toggle(result, "bass");
    expect(lock(result, "bass").locked).toBe(true);
    act(() => void EDIT.drums(result.current));
    toggle(result, "drums");
    expect(lock(result, "drums").locked).toBe(false);
    act(() => result.current.undo());
    expect(lock(result, "drums").locked).toBe(true);
    act(() => result.current.undo());
    act(() => result.current.undo());
    expect(lock(result, "bass").locked).toBe(false);
  });

  it("the other ways to change a layer count: rhythm, sections, chance, « Basse électro », the proposal, Varier on one row", () => {
    const cases = [
      ["chords", (s) => s.setCustomRhythm([0, 6, 10])],
      ["chords", (s) => s.setCustomProgression(["1", "5"])],
      ["chords", (s) => s.sections.add()],
      ["drums", (s) => s.setTrackDensity("drum-0", 50)],
      ["drums", (s) => (s.setVaryTrack("drum-1"), s.setVaryAmount(40))],
      ["bass", (s) => s.chooseBasslineFamily("acid")],
      ["bass", (s) => s.cycleCellChance("melody-0", 0)],
      ["melody", (s) => s.toggleMelody()],
    ];
    for (const [layer, edit] of cases) {
      const result = studio();
      act(() => void edit(result.current));
      expect(result.current.layerLocks.filter((l) => l.locked).map((l) => l.layer)).toEqual([layer]);
    }
    // Neither a mute, nor Varier on every row, nor an emptied drum override changes a layer.
    const result = studio();
    act(() => result.current.sections.toggleMute("drum-0"));
    act(() => result.current.setVaryAmount(40));
    act(() => result.current.setCustomDrums({}));
    expect(result.current.layerLocks.some((l) => l.locked)).toBe(false);
  });
});

describe("rule 3 - a change of style", () => {
  it("Bossa drums under Neo-soul chords: an unmodified layer can be locked", () => {
    const result = studio();
    toggle(result, "drums");
    change(result, NEO);
    for (const theme of ["A", "B"]) {
      const doc = result.current.documentFor(theme);
      expect(rows(doc, "drums")).toEqual(plain(BOSSA, "drums", theme));
      expect(rows(doc, "chords")).toEqual(plain(NEO, "chords", theme));
      expect(rows(doc, "bass")).toEqual(plain(NEO, "bass", theme));
    }
    expect(lock(result, "drums")).toEqual({ layer: "drums", locked: true, from: BRICKS[BOSSA].name });
    expect(result.current.activeBrick).toBe(BRICKS[NEO]);
    act(() => result.current.undo());
    expect(rows(result.current.timeline, "bass")).toEqual(plain(BOSSA, "bass"));
    expect(lock(result, "drums")).toEqual({ layer: "drums", locked: true, from: null });
  });

  it("through a third style and back to its own: the layer is still the same one", () => {
    const result = studio();
    toggle(result, "drums");
    change(result, NEO);
    change(result, METAL);
    expect(rows(result.current.timeline, "drums")).toEqual(plain(BOSSA, "drums"));
    expect(lock(result, "drums").from).toBe(BRICKS[BOSSA].name);
    change(result, BOSSA);
    expect(lock(result, "drums")).toEqual({ layer: "drums", locked: true, from: null });
    expect(result.current.hasHeld).toBe(false);
  });

  it("held chords keep their degrees and qualities from a major style to a minor one, and the panels read their scale", () => {
    const result = studio();
    act(() => result.current.editChords((l) => replaceChord(l, 1, "6")));
    const before = degrees(result.current.timeline);
    const scale = result.current.keyedBrick.scaleKey;
    change(result, METAL);
    expect(BRICKS[METAL].scaleKey).not.toBe(scale);
    expect(degrees(result.current.timeline)).toEqual(before);
    expect(result.current.timeline.key.rootValue).toBe(BRICKS[METAL].rootValue);
    expect(result.current.keyedBrick).toMatchObject({ scaleKey: scale, rootValue: BRICKS[METAL].rootValue, bpm: BRICKS[METAL].bpm });
  });

  it("settings keyed by a row follow a held layer and go with a replaced one", () => {
    const result = studio();
    act(() => result.current.setTrackDensity("drum-1", 50));
    act(() => result.current.setTrackDensity("melody-0", 50));
    act(() => result.current.sections.toggleMute("drum-0"));
    act(() => result.current.sections.toggleMute("melody-0"));
    toggle(result, "bass");
    change(result, NEO);
    expect(result.current.chance.density).toEqual({ "drum-1": 50 });
    expect(result.current.sections.mutedIds).toEqual(["drum-0"]);
  });

  it("Varier aimed at a replaced row does not start on a held layer", () => {
    const result = studio();
    act(() => (result.current.setVaryTrack("melody-0"), result.current.setVaryAmount(60)));
    toggle(result, "bass");
    toggle(result, "drums");
    change(result, NEO);
    expect(result.current.vary).toEqual({ amount: 0, track: null });
    expect(rows(result.current.timeline, "drums")).toEqual(plain(BOSSA, "drums"));
  });

  it("kept sections each keep their own chords and their own proposed line", () => {
    const result = studio();
    act(() => result.current.toggleMelody());
    act(() => result.current.sections.add());
    const of = (r) => ["A", "B"].map((v) => r.current.chainFor(v).segments.map(({ section, doc }) => [section, degrees(doc), rows(doc, "melody")]));
    const before = of(result);
    expect(before[0][0][2]).not.toEqual(before[0][1][2]);
    change(result, METAL);
    expect(of(result)).toEqual(before);
    // A copied section starts with the line it copies.
    act(() => result.current.sections.duplicate());
    const [, b, c] = result.current.chainFor("A").segments;
    expect(rows(c.doc, "melody")).toEqual(rows(b.doc, "melody"));
  });
});

describe("rule 6 - the key", () => {
  it("a chosen key stays; else held layers move to the new style's tonic", () => {
    const result = studio();
    toggle(result, "chords");
    act(() => result.current.setKeyRoot((BRICKS[BOSSA].rootValue + 1) % 12));
    const { rootValue } = result.current.timeline.key;
    const before = result.current.timeline.chords;
    change(result, METAL);
    expect(result.current.timeline.key.rootValue).toBe(rootValue);
    expect(result.current.timeline.chords).toEqual(before);
  });
});

describe("rule 7 - unlocking", () => {
  it("a layer from another style: the current style's is back, in one step", () => {
    for (const layer of LAYERS) {
      const result = studio();
      act(() => void EDIT[layer](result.current));
      change(result, NEO);
      const held = loop(result);
      expect(lock(result, layer).from).toBe(BRICKS[BOSSA].name);
      toggle(result, layer);
      const fresh = studio(NEO);
      expect(loop(result)).toEqual(loop(fresh));
      expect(lock(result, layer)).toEqual({ layer, locked: false, from: null });
      act(() => result.current.undo());
      expect(loop(result)).toEqual(held);
    }
  });

  it("a layer edited in the current style: nothing is erased, it is only not kept", () => {
    for (const layer of LAYERS) {
      const result = studio();
      act(() => void EDIT[layer](result.current));
      const before = loop(result);
      toggle(result, layer);
      expect(loop(result)).toEqual(before);
      expect(result.current.lostLayers).toEqual([layer]);
      change(result, NEO);
      expect(loop(result)).toEqual(loop(studio(NEO)));
      expect(result.current.layerLocks.some((l) => l.locked)).toBe(false);
    }
  });
});

describe("rule 9 - the original, undo, a kept version", () => {
  function heldLoop() {
    const result = studio();
    act(() => result.current.toggleMelody());
    act(() => void EDIT.drums(result.current));
    toggle(result, "chords");
    return result;
  }

  it("« Écouter l'original » plays the current style alone", () => {
    const result = heldLoop();
    change(result, METAL);
    act(() => result.current.setListenOriginal(true));
    expect(result.current.isHearingOriginal).toBe(true);
    expect(result.current.timeline).toEqual(studio(METAL).current.timeline);
    expect(result.current.keyedBrick).toBe(BRICKS[METAL]);
    expect(result.current.activeTracks).toBeDefined();
  });

  it("one ↶ gives everything back, locks included, and ↷ the held loop", () => {
    const result = heldLoop();
    const before = loop(result);
    const locks = result.current.layerLocks;
    change(result, METAL);
    const after = loop(result);
    act(() => result.current.undo());
    expect(loop(result)).toEqual(before);
    expect(result.current.layerLocks).toEqual(locks);
    act(() => result.current.redo());
    expect(loop(result)).toEqual(after);
  });

  it("a kept version holds the locks and the held layers", () => {
    const result = heldLoop();
    change(result, METAL);
    const before = loop(result);
    const locks = result.current.layerLocks;
    act(() => result.current.keepCurrentVersion(100));
    for (const layer of ["drums", "chords", "melody"]) toggle(result, layer);
    change(result, NEO);
    act(() => void result.current.recallVersion(1));
    expect(loop(result)).toEqual(before);
    expect(result.current.layerLocks).toEqual(locks);
    expect(result.current.currentKeptNumber(100)).toBe(1);
  });
});

describe("an edit after the change lands on what is heard", () => {
  function held(layer) {
    const result = studio();
    toggle(result, layer);
    change(result, METAL);
    return result;
  }

  it("Math & Rythmes on a held kit: that row of the held kit changes, no other", () => {
    const result = held("drums");
    const before = rows(result.current.timeline, "drums");
    act(() => result.current.setCustomDrums({ [before[1].name]: [1, 9] }));
    const after = rows(result.current.timeline, "drums");
    expect(after.map((r) => r.name)).toEqual(before.map((r) => r.name));
    after.forEach((row, i) => (i === 1 ? expect(row).not.toEqual(before[i]) : expect(row).toEqual(before[i])));
    expect(after[1].steps.slice(0, 16).flatMap((c, i) => (c ? [i] : []))).toEqual([1, 9]);
  });

  it("a chord edit starts from the held chords", () => {
    const result = held("chords");
    const before = degrees(result.current.timeline);
    act(() => result.current.editChords((l) => replaceChord(l, 0, "4")));
    const after = degrees(result.current.timeline);
    expect(after[0]).not.toEqual(before[0]);
    expect(after.slice(1, 4)).toEqual(before.slice(1, 4));
  });

  it("a suggested bass replaces the held bass, and taking it away gives the held one back", () => {
    const result = held("bass");
    act(() => void EDIT.bass(result.current));
    expect(rows(result.current.timeline, "bass")[0].steps.slice(0, 16).flatMap((c, i) => (c ? [i] : []))).toEqual([0, 7]);
    act(() => result.current.setSuggestedBassTrack(null));
    expect(rows(result.current.timeline, "bass")).toEqual(plain(BOSSA, "bass"));
  });

  it("Figer of Varier writes the held rows as they were heard", () => {
    const result = held("drums");
    act(() => result.current.setVaryAmount(60));
    const heard = rows(result.current.timeline, "drums").map((r) => r.steps.map(Boolean));
    act(() => result.current.freezeVary());
    expect(result.current.vary.amount).toBe(0);
    expect(rows(result.current.timeline, "drums").map((r) => r.steps.map(Boolean))).toEqual(heard);
  });

  it("a note written on a held melody changes the line that plays, not the other variation's", () => {
    const result = studio();
    act(() => result.current.toggleMelody());
    change(result, METAL);
    const [a, b] = ["A", "B"].map((v) => rows(result.current.documentFor(v), "melody")[0].steps);
    const step = a.findIndex((c) => !c);
    act(() => void result.current.writeMelodyCell(step, "deg:5@0"));
    const [a2, b2] = ["A", "B"].map((v) => rows(result.current.documentFor(v), "melody")[0].steps);
    expect(a2[step]).toMatchObject({ pitch: "deg:5@0" });
    expect(a2.slice(0, 64).filter((c, i) => i !== step && JSON.stringify(c) !== JSON.stringify(a[i]))).toEqual([]);
    expect(b2).toEqual(b);
  });

  it("a new melody is this style's: it no longer comes from the other one", () => {
    const result = studio();
    act(() => void EDIT.melody(result.current));
    change(result, METAL);
    act(() => result.current.newMelodyVersion());
    expect(lock(result, "melody")).toEqual({ layer: "melody", locked: true, from: null });
  });

  it("« Rythme du style » gives the held rows back to the current style", () => {
    const result = studio();
    for (const layer of ["drums", "bass"]) toggle(result, layer);
    act(() => void EDIT.melody(result.current));
    change(result, METAL);
    act(() => result.current.resetRows());
    expect(loop(result)).toEqual(loop(studio(METAL)));
  });
});

describe("grid = playback = MIDI, with held layers", () => {
  it("each layer held in turn, and all of them", () => {
    for (const layers of [["drums"], ["chords"], ["bass"], ["drums", "chords", "bass"]]) {
      const result = studio();
      for (const layer of layers) toggle(result, layer);
      change(result, NEO);
      for (const theme of ["A", "B"]) {
        const doc = result.current.documentFor(theme);
        const window = doc.lengthMeasures * 16;
        const events = Array.from({ length: window }, (_, step) => stepEvents(doc, step).map((e) => ({ step, role: e.role, midi: e.midi })));
        const played = (roles) => events.flat().filter((e) => roles.includes(e.role));
        const written = (bytes) => {
          const midi = new Midi(bytes);
          const perStep = 60 / 120 / 4;
          return midi.tracks.flatMap((t) => t.notes.map((n) => [Math.round(n.time / perStep), n.midi])).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        };
        const flat = (list) => list.flatMap((e) => [].concat(e.midi).map((m) => [e.step, m])).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        // The grid's cells are the steps that play.
        for (const role of ["kick", "snare", "hat", "chordHits", "bass"]) {
          const cells = doc.tracks.filter((t) => t.role === role).reduce((n, t) => n + t.steps.slice(0, window).filter(Boolean).length, 0);
          expect(events.flat().filter((e) => e.role === role || (role === "chordHits" && e.role === "chord")).length).toBe(cells);
        }
        expect(written(exportTimelineBass(doc, 120))).toEqual(flat(played(["bass"])));
        expect(written(exportTimelineDrums(doc, 120)).map(([s]) => s)).toEqual(played(Object.keys(DRUM_GM_KEY)).map((e) => e.step));
        const chordSteps = [...new Set(events.flat().filter((e) => ["chordHits", "chord"].includes(e.role)).map((e) => e.step))];
        expect([...new Set(written(exportTimelineChords(doc, 120)).map(([s]) => s))]).toEqual(chordSteps);
      }
    }
  });
});
