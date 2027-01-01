// VMU-224 — the arpeggio (core/arpeggio.js): the patterns, the generator over
// every style, its place in the registry, Figer, the chord layer and the files.
import { describe, it, expect, vi } from "vitest";
import { Midi } from "@tonejs/midi";

// A counter on the seeded generator: the draws must not be redone at each step.
vi.mock("../random", async (original) => {
  const actual = await original();
  return { ...actual, createRng: vi.fn(actual.createRng) };
});

import { BRICKS } from "../bricks";
import { createRng } from "../random";
import { buildHeldDocument, changeStyle, isLayerModified, NO_HELD, NO_LOCKS, toggleLock } from "../heldLayers";
import { chordsInWindow, loopSteps } from "../timeline";
import { chordPitches } from "../chainedChords";
import { initialArrangement } from "../sections";
import { ARPEGGIO_PATTERNS, ARPEGGIO_SPEEDS, arpeggioIndex, arpeggioStride, emptyArpeggio, withArpeggio } from "../arpeggio";
import { freezeGenerator, initialGeneratorSettings, playedDocument, withArpeggioSettings } from "../generate/studio";
import { GENERATORS } from "../generate/registry";
import { stepEvents } from "../../audio/dispatch";
import { exportTimelineChords } from "../../audio/MidiExporter";
import { playStepEvents } from "../../audio/playStep";

const STYLES = BRICKS.map((brick, index) => ({ index, name: brick.name.fr }));
const ACID = BRICKS.findIndex((brick) => brick.name.en === "Acid House");

const source = (brickIndex = 0, theme = "A") => buildHeldDocument({ brickIndex, theme });
const where = (brickIndex = 0, theme = "A") => ({ theme, styleRoot: BRICKS[brickIndex].rootValue, cycleSteps: 0 });
const on = (pattern = "up", speed = 8, extra = {}) => ({ ...initialGeneratorSettings(), arpeggio: { ...emptyArpeggio(), on: true, pattern, speed }, ...extra });
const play = (brickIndex, settings, theme = "A", options) => playedDocument(source(brickIndex, theme), settings, where(brickIndex, theme), options).doc;

/** The chord events of one pass of the loop: [step, event]. */
const chordHits = (doc) => {
  const out = [];
  for (let step = 0; step < loopSteps(doc); step++) {
    for (const event of stepEvents(doc, step)) if (event.voice === "chords") out.push([step, event]);
  }
  return out;
};
const notesOf = (doc) => chordHits(doc).map(([step, event]) => [step, ...event.midi]);

describe("VMU-224: the patterns", () => {
  const first = (pattern, count, length) => Array.from({ length }, (_, k) => arpeggioIndex(pattern, k, count, 5));

  it("up, down, up and down (the ends once), broken", () => {
    expect(first("up", 3, 7)).toEqual([0, 1, 2, 0, 1, 2, 0]);
    expect(first("down", 3, 6)).toEqual([2, 1, 0, 2, 1, 0]);
    expect(first("upDown", 3, 9)).toEqual([0, 1, 2, 1, 0, 1, 2, 1, 0]);
    expect(first("upDown", 4, 8)).toEqual([0, 1, 2, 3, 2, 1, 0, 1]);
    expect(first("broken", 4, 7)).toEqual([0, 1, 2, 3, 1, 2, 0]);
    expect(first("broken", 3, 6)).toEqual([0, 1, 2, 1, 2, 0]);
    expect(first("broken", 2, 4)).toEqual([0, 1, 0, 1]);
  });

  it("random: every note once per round, never twice in a row", () => {
    for (const count of [3, 4, 5]) {
      for (let seed = 1; seed <= 200; seed++) {
        const notes = Array.from({ length: count * 6 }, (_, k) => arpeggioIndex("random", k, count, seed));
        for (let round = 0; round < 6; round++) expect(new Set(notes.slice(round * count, (round + 1) * count)).size).toBe(count);
        expect(notes.every((n, i) => i === 0 || n !== notes[i - 1]), `${count} ${seed}`).toBe(true);
      }
    }
  });

  it("random: same seed twice, same notes; another seed, other notes", () => {
    const loop = (seed) => notesOf(play(0, on("random", 16, { chance: { seed, chances: {}, density: {} } })));
    expect(loop(11)).toEqual(loop(11));
    expect(loop(12)).not.toEqual(loop(11));
  });

  it("the shuffles are not redrawn at each step", () => {
    const doc = play(0, on("random", 16, { chance: { seed: 987654, chances: {}, density: {} } }));
    createRng.mockClear();
    notesOf(doc);
    const draws = createRng.mock.calls.length;
    expect(chordHits(doc)).toHaveLength(64);
    // 64 hits of 3 notes and 16 a chord: 6 rounds, each drawn with the one before it.
    expect(draws).toBeLessThanOrEqual(12);
    createRng.mockClear();
    notesOf(doc);
    expect(createRng).not.toHaveBeenCalled();
  });
});

describe("VMU-224: over the styles", () => {
  it("off, the chain gives the very same document", () => {
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        const doc = source(index, theme);
        expect(playedDocument(doc, initialGeneratorSettings(), where(index, theme)).doc, name).toBe(doc);
      }
    }
  });

  it("on: every note is one of its chord, one at a time, exported = played", async () => {
    let cases = 0;
    let notes = 0;
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        for (const pattern of ARPEGGIO_PATTERNS) {
          for (const speed of ARPEGGIO_SPEEDS) {
            const label = `${name} ${theme} ${pattern} ${speed}`;
            const doc = play(index, on(pattern, speed), theme);
            const stride = arpeggioStride(speed);
            const hits = chordHits(doc);
            expect(hits.length, label).toBe(loopSteps(doc) / stride);
            const spans = chordsInWindow(doc);
            for (const span of spans) {
              const chord = chordPitches(doc, span.index);
              const own = hits.filter(([step]) => step >= span.startStep && step < span.endStep);
              for (const [, event] of own) {
                expect(event.midi, label).toHaveLength(1);
                expect(chord, label).toContain(event.midi[0]);
              }
              // The pattern covers the chord's notes, and starts over with it.
              expect(new Set(own.map(([, e]) => e.midi[0])).size, label).toBe(chord.length);
              expect(own[0][1].arpeggio.position, label).toBe(0);
            }
            // Lit = played: the notes the step publishes are the events'.
            const synths = { playDictionaryNote: () => {}, bassSynth: { triggerAttackRelease: () => {} } };
            const lit = hits.map(([, event]) => playStepEvents(synths, [event], 0).map((n) => n.absoluteValue));
            expect(lit, label).toEqual(hits.map(([, event]) => event.midi));
            if (index % 8 === 0) {
              const midi = new Midi(await exportTimelineChords(doc, 120, { header: false }).arrayBuffer?.() ?? exportTimelineChords(doc, 120, { header: false }));
              const written = midi.tracks[0].notes.map((n) => n.midi);
              expect(written, label).toEqual(hits.map(([, e]) => e.midi[0]));
            }
            cases++;
            notes += hits.length;
          }
        }
      }
    }
    console.log(`VMU-224 on: ${cases} cases, ${notes} notes`);
    expect(cases).toBe(BRICKS.length * 2 * ARPEGGIO_PATTERNS.length * ARPEGGIO_SPEEDS.length);
  }, 60000);

  it("« Enchaînés » and « Octave des accords » apply to the notes", () => {
    const plain = play(0, on("up", 8));
    const chained = play(0, on("up", 8, { chained: true }));
    expect(notesOf(chained)).not.toEqual(notesOf(plain));
    for (const span of chordsInWindow(chained)) {
      const chord = chordPitches(chained, span.index);
      for (const [step, note] of notesOf(chained)) if (step >= span.startStep && step < span.endStep) expect(chord).toContain(note);
    }
    const low = stepEvents(plain, 0).find((e) => e.voice === "chords").midi[0];
    expect(stepEvents(plain, 0, { octaveOffset: 1 }).find((e) => e.voice === "chords").midi).toEqual([low + 12]);
  });

  it("the guitar plays one note of its grip at a time, the same pattern", () => {
    const doc = play(0, on("down", 8));
    const played = [];
    const synths = { playDictionaryNote: (instrument, notes) => played.push([instrument, notes]) };
    const grip = [{ absoluteValue: 55 }, { absoluteValue: 48 }, { absoluteValue: 52 }];
    for (const step of [0, 2, 4]) playStepEvents(synths, stepEvents(doc, step).filter((e) => e.voice === "chords"), 0, { chordInstrument: "guitar", guitarNotes: grip });
    expect(played.map(([, notes]) => notes)).toEqual([["G3"], ["E3"], ["C3"]]);
  });

  it("Acid House has no chord rhythm: on, it plays; off, silence again", () => {
    expect(chordHits(play(ACID, initialGeneratorSettings()))).toEqual([]);
    const settings = on("up", 8);
    expect(chordHits(play(ACID, settings)).length).toBeGreaterThan(0);
    const off = withArpeggioSettings(settings, { on: false });
    expect(chordHits(play(ACID, off))).toEqual([]);
  });
});

describe("VMU-224: its place in the chain", () => {
  const ids = GENERATORS.map((g) => g.id);

  it("comes before the chance and Varier, after the bass line", () => {
    expect(ids.indexOf("arpeggio")).toBe(ids.indexOf("bassline") + 1);
    expect(ids.indexOf("arpeggio")).toBe(ids.indexOf("chance") - 1);
  });

  it("the density thins it, and the notes left keep their place", () => {
    const full = notesOf(play(0, on("upDown", 16)));
    const thinned = notesOf(play(0, on("upDown", 16, { chance: { seed: 3, chances: {}, density: { chords: 50 } } })));
    expect(thinned.length).toBeGreaterThan(0);
    expect(thinned.length).toBeLessThan(full.length);
    const byStep = new Map(full.map(([step, note]) => [step, note]));
    for (const [step, note] of thinned) expect(note).toBe(byStep.get(step));
  });

  it("a cell's chance applies too; off, the chord row is never thinned", () => {
    const chance = { seed: 3, chances: {}, density: { chords: 0 } };
    expect(notesOf(play(0, on("up", 8, { chance })))).toEqual([]);
    const off = { ...initialGeneratorSettings(), chance };
    expect(notesOf(play(0, off))).toEqual(notesOf(play(0, initialGeneratorSettings())));
  });

  it("the density at 0 exports no chord note, not the style's chords", async () => {
    const doc = play(0, on("up", 8, { chance: { seed: 3, chances: {}, density: { chords: 0 } } }));
    const blob = exportTimelineChords(doc, 120, { header: false });
    const midi = new Midi(blob.arrayBuffer ? await blob.arrayBuffer() : blob);
    expect(midi.tracks.flatMap((t) => t.notes)).toEqual([]);
  });

  it("Varier changes its later cycle, and keeps each measure's first note", () => {
    const varied = play(0, on("up", 16, { vary: { amount: 100, track: "chords" } }));
    expect(varied.lengthMeasures).toBe(8);
    const notes = notesOf(varied);
    expect(notes.length).toBeLessThan(128);
    const first = notesOf(play(0, on("up", 16)));
    expect(notes.filter(([step]) => step < 64)).toEqual(first);
    for (let step = 64; step < 128; step += 16) expect(notes.some(([s]) => s === step)).toBe(true);
  });

  it.each([
    ["chords only", "chords", 100],
    ["every row", null, 60],
    ["the kick only", "drum-0", 80],
  ])("Figer (%s): the hits before and after are the same, and off gives the style's rhythm back", (_, track, amount) => {
    for (const brickIndex of [0, ACID]) {
      for (const speed of ARPEGGIO_SPEEDS) {
        const settings = on("upDown", speed, { vary: { amount, track }, chance: { seed: 4, chances: {}, density: { chords: 70 } } });
        const before = play(brickIndex, settings);
        const frozen = freezeGenerator(source(brickIndex), settings, "vary", where(brickIndex));
        expect(frozen.overrides.customRhythm).toBeUndefined();
        const doc = buildHeldDocument({ brickIndex, theme: "A", overrides: frozen.overrides, lengthMeasures: 8 });
        const after = playedDocument(doc, frozen.settings, where(brickIndex)).doc;
        expect(after.lengthMeasures).toBe(before.lengthMeasures);
        expect(notesOf(after)).toEqual(notesOf(before));
        const off = playedDocument(doc, withArpeggioSettings(frozen.settings, { on: false }), where(brickIndex)).doc;
        const row = (d) => d.tracks.find((t) => t.id === "chords").steps;
        expect(row(off)).toEqual(row(source(brickIndex)));
      }
    }
  });

  it("another pattern keeps the frozen hits; another speed, or off, drops them", () => {
    const kept = { on: true, pattern: "up", speed: 8, frozen: { cells: [true], measures: 8 } };
    expect(withArpeggio(kept, { pattern: "down" }).frozen).toBe(kept.frozen);
    expect(withArpeggio(kept, { speed: 16 }).frozen).toBeNull();
    expect(withArpeggio(kept, { on: false }).frozen).toBeNull();
    expect(withArpeggio(kept, { on: true })).toBe(kept);
  });

  it("turned off, what was set on its notes goes with it", () => {
    const settings = on("up", 8, { chance: { seed: 1, chances: { chords: { 0: 50 } }, density: { chords: 50, "drum-0": 50 } }, vary: { amount: 40, track: "chords" } });
    const off = withArpeggioSettings(settings, { on: false });
    expect(off.chance).toEqual({ seed: 1, chances: {}, density: { "drum-0": 50 } });
    expect(off.vary).toEqual({ amount: 0, track: null });
  });

  it("« hear the original » leaves it out", () => {
    const doc = source(0);
    expect(playedDocument(doc, on("up", 8), where(0), { hearOriginal: true }).doc).toBe(doc);
  });
});

describe("VMU-224: a change of style follows the chord layer", () => {
  const state = (locks = NO_LOCKS) => ({
    brickIndex: 0,
    theme: "A",
    customDrums: null,
    customRhythm: null,
    customProgression: null,
    suggestedBassTrack: null,
    customMelody: null,
    generators: on("down", 16),
    arrangement: initialArrangement(),
    circle: null,
    locks,
    held: NO_HELD,
  });

  it("the chords held (an arpeggio is a change of that layer): it stays", () => {
    expect(isLayerModified(state(), "chords")).toBe(true);
    const next = changeStyle(state(), 3);
    expect(next.held.chords).toBe(0);
    expect(next.generators.arpeggio).toMatchObject({ on: true, pattern: "down", speed: 16 });
  });

  it("the chords unlocked: it goes, the pattern and the speed stay chosen", () => {
    const next = changeStyle(toggleLock(state(), "chords"), 3);
    expect(next.held.chords).toBeUndefined();
    expect(next.generators.arpeggio).toEqual({ on: false, pattern: "down", speed: 16, frozen: null });
  });
});
