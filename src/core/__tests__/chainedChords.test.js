// VMU-274 — « Enchaînés » (core/chainedChords.js): the path itself, what it
// totals over the styles, and that playback, piano and export read it.
import { describe, it, expect, vi } from "vitest";
import { Midi } from "@tonejs/midi";

vi.mock("../timeline", async (original) => {
  const actual = await original();
  return { ...actual, chordsInWindow: vi.fn(actual.chordsInWindow) };
});

import { BRICKS } from "../bricks";
import { buildHeldDocument } from "../heldLayers";
import { transposeTimeline } from "../keyChoice";
import { chordsInWindow, loopSteps } from "../timeline";
import { chainedPath, chordPitches, chordSemitones, voicingDistance } from "../chainedChords";
import { realizeChord } from "../noteEngine";
import { resolveChordAt, stepEvents } from "../../audio/dispatch";
import { exportTimelineChords } from "../../audio/MidiExporter";
import { playedDocument, initialGeneratorSettings } from "../generate/studio";

const STYLES = BRICKS.map((brick, index) => ({ index, name: brick.name.fr }));
const loopOf = (brickIndex, theme) => buildHeldDocument({ brickIndex, theme });
const chained = (doc) => ({ ...doc, chainedChords: true });
const voicings = (doc, octave = 0) => chordsInWindow(doc).map(({ index }) => chordPitches(doc, index, octave));
const travel = (list) => (list.length < 2 ? 0 : list.reduce((total, v, i) => total + voicingDistance(v, list[(i + 1) % list.length]), 0));
const sizes = (doc) => new Set(chordsInWindow(doc).map(({ chord }) => chordSemitones(chord.type).length));
const C = { rootPc: 0, type: "chord_major" };

describe("VMU-274: the path over the styles (totals: the first 27, the ones VMU-274 measured)", () => {
  it.each([
    ["A", 1283, 356],
    ["B", 1436, 354],
  ])("variation %s: %i semitones today, %i chained, no style worse", (theme, before, after) => {
    let today = 0;
    let now = 0;
    for (const { index, name } of STYLES) {
      const doc = loopOf(index, theme);
      const off = travel(voicings(doc));
      const on = travel(voicings(chained(doc)));
      expect(on, name).toBeLessThanOrEqual(off);
      if (index >= 27) continue;
      today += off;
      now += on;
    }
    expect([today, now]).toEqual([before, after]);
  });

  it("4 loops of the first 54 mix chords of 3 and 4 notes (UK Garage B too), and none of them travels more", () => {
    const mixed = [];
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        const doc = loopOf(index, theme);
        if (sizes(doc).size < 2) continue;
        mixed.push(index < 27 ? name : `${name} ${theme}`);
        expect(travel(voicings(chained(doc))), name).toBeLessThanOrEqual(travel(voicings(doc)));
      }
    }
    expect(mixed.filter((name) => !name.startsWith("UK Garage"))).toHaveLength(4);
    expect(mixed.filter((name) => name.startsWith("UK Garage"))).toEqual(["UK Garage B"]);
  });

  it("« Pop Moderne » in C: C-E-G, then B-D-G, C-E-A, C-F-A", () => {
    expect(voicings(chained(loopOf(0, "A")))).toEqual([
      [60, 64, 67],
      [59, 62, 67],
      [60, 64, 69],
      [60, 65, 69],
    ]);
  });

  it("the first chord is in root position", () => {
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        const doc = loopOf(index, theme);
        expect(voicings(chained(doc))[0], name).toEqual(voicings(doc)[0]);
      }
    }
  });

  it("in the 12 keys every note moves by the same amount", () => {
    let cases = 0;
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        const doc = chained(loopOf(index, theme));
        const home = voicings(doc);
        for (let k = -6; k <= 5; k++) {
          const moved = voicings(transposeTimeline(doc, k));
          const shift = moved[0][0] - home[0][0];
          expect(((shift - k) % 12 + 12) % 12, `${name} ${k}`).toBe(0);
          expect(moved, `${name} ${k}`).toEqual(home.map((v) => v.map((p) => p + shift)));
          cases++;
        }
      }
    }
    expect(cases).toBe(32 * 2 * 12);
  });

  it("« Octave des accords » shifts every note by 12", () => {
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        const doc = chained(loopOf(index, theme));
        expect(voicings(doc, 1), name).toEqual(voicings(doc).map((v) => v.map((p) => p + 12)));
      }
    }
  });
});

describe("VMU-274: golden, button on", () => {
  // The chord notes of every style, one line a loop: a change of the path or
  // of its tie-break shows here as the notes that moved.
  it("the notes of every style, A and B", async () => {
    const lines = [];
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        lines.push(`${index} ${theme} ${name}: ${voicings(chained(loopOf(index, theme))).map((v) => v.join(".")).join("  ")}`);
      }
    }
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("./chained-voicings.golden.txt");
  });
});

describe("VMU-274: the path is exact", () => {
  /** Every inversion of a chord within the reach, written apart from the module. */
  const inversions = (chord, anchor) => {
    const pcs = chordSemitones(chord.type).map((s) => (chord.rootPc + s) % 12);
    const out = [];
    pcs.forEach((_, k) => {
      for (let low = anchor - 7; low <= anchor + 16; low++) {
        if (low % 12 !== pcs[k]) continue;
        const v = [low];
        for (let i = 1; i < pcs.length; i++) {
          let p = v[i - 1] + 1;
          while (p % 12 !== pcs[(k + i) % pcs.length]) p++;
          v.push(p);
        }
        if (v.at(-1) <= anchor + 16) out.push(v);
      }
    });
    return out;
  };

  it("costs what trying every path costs, on 300 drawn loops", () => {
    let seed = 1;
    const draw = (n) => (seed = (seed * 48271) % 2147483647) % n;
    const types = ["chord_major", "chord_minor", "chord_dim", "chord_major7", "chord_dom7"];
    for (let trial = 0; trial < 300; trial++) {
      const chords = Array.from({ length: 4 }, () => ({ rootPc: draw(12), type: types[draw(types.length)] }));
      const first = realizeChord(chords[0].rootPc, chordSemitones(chords[0].type), 4);
      let cheapest = Infinity;
      for (const b of inversions(chords[1], first[0])) {
        for (const c of inversions(chords[2], first[0])) {
          for (const d of inversions(chords[3], first[0])) cheapest = Math.min(cheapest, travel([first, b, c, d]));
        }
      }
      expect(travel(chainedPath(chords)), JSON.stringify(chords)).toBe(cheapest);
    }
  });

  it("an empty loop, one chord, and a chord too wide for the reach", () => {
    expect(chainedPath([])).toEqual([]);
    expect(chainedPath([C])).toEqual([[60, 64, 67]]);
    const [, wide] = chainedPath([C, { rootPc: 11, type: "chord_9" }]);
    expect(wide).toHaveLength(5);
    expect(new Set(wide.map((p) => p % 12))).toEqual(new Set([11, 3, 6, 9, 1]));
  });

  it("the path is computed once, not at each step", () => {
    const doc = chained(loopOf(1, "A"));
    chordsInWindow.mockClear();
    for (let pass = 0; pass < 3; pass++) {
      for (let step = 0; step < loopSteps(doc); step++) stepEvents(doc, step, { octaveOffset: pass });
    }
    expect(chordsInWindow).toHaveBeenCalledTimes(1);
  });
});

describe("VMU-274: off", () => {
  const settings = initialGeneratorSettings();
  const where = { theme: "A", styleRoot: 0, cycleSteps: 0 };

  it("is the setting of a new visit, and the document carries nothing of it", () => {
    expect(settings.chained).toBe(false);
    const source = loopOf(0, "A");
    expect("chainedChords" in playedDocument(source, settings, where).doc).toBe(false);
    expect(playedDocument(source, { ...settings, chained: true }, where).doc.chainedChords).toBe(true);
  });

  it("plays every chord in root position", () => {
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        const doc = loopOf(index, theme);
        for (const span of chordsInWindow(doc)) {
          expect(resolveChordAt(doc, span.startStep).absolutePitches, name).toEqual(
            realizeChord(span.chord.rootPc, chordSemitones(span.chord.type), 4),
          );
        }
      }
    }
  });
});

describe("VMU-274: piano, sound and export give the same notes", () => {
  it("over the 32 styles, A and B, at two octaves", () => {
    let cases = 0;
    for (const theme of ["A", "B"]) {
      for (const { index, name } of STYLES) {
        const doc = chained(loopOf(index, theme));
        for (const octaveOffset of [0, 1]) {
          const file = new Midi(exportTimelineChords(doc, 120, { octaveOffset }));
          const stepTicks = file.header.ppq / 4;
          const written = new Map();
          for (const note of file.tracks[0].notes) {
            const step = Math.round(note.ticks / stepTicks);
            written.set(step, [...(written.get(step) ?? []), note.midi].sort((a, b) => a - b));
          }
          const expected = voicings(doc, octaveOffset);
          for (const span of chordsInWindow(doc)) {
            const piano = resolveChordAt(doc, span.startStep, octaveOffset).absolutePitches;
            expect(piano, name).toEqual(expected[span.index]);
            for (let step = span.startStep; step < Math.min(span.endStep, loopSteps(doc)); step++) {
              for (const event of stepEvents(doc, step, { octaveOffset })) {
                if (event.voice !== "chords") continue;
                expect(event.midi, `${name} step ${step}`).toEqual(piano);
                expect(written.get(step), `${name} step ${step}`).toEqual(piano);
                cases++;
              }
            }
          }
        }
      }
    }
    expect(cases).toBeGreaterThan(500);
    console.log(`VMU-274: ${cases} chord hits compared (piano = sound = export)`);
  });
});
