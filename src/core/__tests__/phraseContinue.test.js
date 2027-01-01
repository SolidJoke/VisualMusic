// @ts-check
// VMU-284 — « Continuer ma phrase » (core/phraseContinue.js): the two worked
// examples note by note, the four ways, the rhythm, the last note of the loop,
// the reported cells and the reasons; and every style, A and B, each way, one
// and two measure phrases: same rhythm, exact or reported cells, exported
// notes = played notes = written cells.
import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { buildStudioTimeline, setChords, setLength } from "../timeline";
import { MELODY_ROW_ID, melodyRowTrack, withMelodyRow } from "../melodyRow";
import { rowPattern, writtenMidi, noteName, cellDegree } from "../melodyWrite";
import { CONTINUE_WAYS, continuePhrase, continuationCount, defaultWays } from "../phraseContinue";
import { melodyPattern, emptyMelody } from "../melody";
import { keyPitchClasses } from "../../audio/degreePitch";
import { stepEvents } from "../../audio/dispatch";
import { exportTimelineMelody } from "../../audio/MidiExporter";
import { BRICKS } from "../bricks";

const C_MAJOR = { rootValue: 0, scaleKey: "scale_major" };
const D_MAJOR = { rootValue: 2, scaleKey: "scale_major" };
const bar = (rootPc, type = "chord_major") => ({ rootPc, type, durationSteps: 16 });
const C_G_AM_F = [bar(0), bar(7), bar(9, "chord_minor"), bar(5)];
const STEPS = [0, 3, 6, 9, 12];

function docOf(chords = C_G_AM_F, key = C_MAJOR) {
  const doc = withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: "A" }));
  return { ...setChords(doc, chords), key };
}
/** A row holding `pitches` (`deg:N@o` strings) on `steps`. */
function rowOf(pitches, steps = STEPS, extra = {}) {
  return melodyRowTrack({
    name: "Melody",
    activeSteps: steps,
    pitchSteps: Object.fromEntries(steps.map((step, i) => [step, pitches[i]])),
    cycleLength: 64,
    written: true,
    ...extra,
  });
}
const withRow = (doc, row) => ({ ...doc, tracks: doc.tracks.map((t) => (t.id === MELODY_ROW_ID ? row : t)) });
const midiAt = (doc, step) => stepEvents(doc, step).find((e) => e.instrument === "melody")?.midi[0];
const docWith = (doc, pattern) => withRow(doc, melodyRowTrack(pattern));
const names = (doc, steps) => steps.map((s) => noteName(midiAt(doc, s) % 12, "eu"));
const barSteps = (b) => STEPS.map((s) => b * 16 + s);
/** Mi Ré Mi Sol Mi, on C. */
const MI_RE = ["deg:3@0", "deg:2@0", "deg:3@0", "deg:5@0", "deg:3@0"];

describe("VMU-284 the worked example: Mi Ré Mi Sol Mi over C · G · Am · F", () => {
  const doc = docOf();
  const row = rowOf(MI_RE);
  const run = (ways) => {
    const result = continuePhrase(doc, row, { phraseBars: 1, ways });
    return { result, out: docWith(doc, result.pattern) };
  };

  it("opens as Suit l'accord, Pareille, Plus large after the phrase", () => {
    expect(defaultWays(3)).toEqual(["follow", "same", "wider"]);
    expect(defaultWays(7)).toEqual(["follow", "same", "wider", "follow", "same", "wider", "follow"]);
    expect(defaultWays(1)).toEqual(["follow"]);
    expect(run(undefined).result.ways).toEqual(["follow", "same", "wider"]);
  });

  it("« Plus large » gives Mi Do Mi Si Mi", () => {
    const { result, out } = run(["wider", "wider", "wider"]);
    expect(names(out, barSteps(1))).toEqual(["Mi", "Do", "Mi", "Si", "Mi"]);
    expect(barSteps(1).map((s) => midiAt(out, s) - midiAt(out, 0))).toEqual([0, -4, 0, 7, 0]);
    expect(names(out, barSteps(2))).toEqual(["Mi", "Do", "Mi", "Si", "Mi"]);
    expect(result.approximate).toEqual([]);
  });

  it("« Retournée » gives Mi Fa Mi Do Mi", () => {
    const { out } = run(["reversed", "reversed", "reversed"]);
    expect(names(out, barSteps(1))).toEqual(["Mi", "Fa", "Mi", "Do", "Mi"]);
    expect(names(out, barSteps(2))).toEqual(["Mi", "Fa", "Mi", "Do", "Mi"]);
  });

  it("« Pareille » gives the phrase back, the loop's last note apart", () => {
    const { out } = run(["same", "same", "same"]);
    expect(barSteps(1).map((s) => midiAt(out, s))).toEqual(barSteps(0).map((s) => midiAt(out, s)));
    expect(barSteps(2).map((s) => midiAt(out, s))).toEqual(barSteps(0).map((s) => midiAt(out, s)));
    expect(barSteps(3).slice(0, 4).map((s) => midiAt(out, s))).toEqual(barSteps(0).slice(0, 4).map((s) => midiAt(out, s)));
    // The last Mi lands on F's nearest note.
    expect(noteName(midiAt(out, 60) % 12, "eu")).toBe("Fa");
  });

  it("« Suit l'accord » keeps the cells 3 2 3 5 3 under each chord", () => {
    const { result } = run(["follow", "follow", "follow"]);
    const degreesOf = (b) => barSteps(b).map((s) => cellDegree(melodyRowTrack(result.pattern).steps[s]).degree);
    expect(degreesOf(1)).toEqual([3, 2, 3, 5, 3]);
    expect(degreesOf(2)).toEqual([3, 2, 3, 5, 3]);
    expect(degreesOf(3).slice(0, 4)).toEqual([3, 2, 3, 5]);
  });

  it("only the loop's last note leans on its chord", () => {
    const { out } = run(["wider", "wider", "wider"]);
    // Bar 2 (G) ends on Mi, not a note of G: only the loop's end moves.
    expect(noteName(midiAt(out, 28) % 12, "eu")).toBe("Mi");
    expect(["Fa", "La", "Do"]).toContain(noteName(midiAt(out, 60) % 12, "eu"));
  });

  it("changing one measure's way changes that measure only", () => {
    const base = run(["follow", "follow", "wider"]).result.pattern.pitchSteps;
    for (const [index, way] of /** @type {[number, string][]} */ ([[0, "reversed"], [1, "same"], [2, "reversed"]])) {
      const ways = /** @type {any[]} */ (["follow", "follow", "wider"]);
      ways[index] = way;
      const changed = run(ways).result.pattern.pitchSteps;
      for (let b = 0; b < 4; b++) {
        const same = barSteps(b).every((s) => changed[s] === base[s]);
        expect(same, `way ${index}, bar ${b}`).toBe(b !== index + 1);
      }
    }
  });
});

describe("VMU-284 the worked example in D: Ré Do# Ré Mi Fa# Si, stretched", () => {
  const steps = [0, 2, 4, 6, 8, 10];
  const phrase = ["deg:1@0", "deg:7@-1", "deg:1@0", "deg:2@0", "deg:3@0", "deg:6@-1"];
  const doc = docOf([bar(2), bar(11, "chord_minor"), bar(7), bar(4, "chord_minor")], D_MAJOR);

  it("the phrase reads Ré Do# Ré Mi Fa# Si; « Plus large » gives Ré Si Ré Fa# La Sol", () => {
    const row = rowOf(phrase, steps);
    expect(names(withRow(doc, row), steps)).toEqual(["Ré", "Do#", "Ré", "Mi", "Fa#", "Si"]);
    const result = continuePhrase(doc, row, { phraseBars: 1, ways: ["wider", "wider", "wider"] });
    const out = docWith(doc, result.pattern);
    for (const b of [1, 2, 3]) {
      expect(names(out, steps.map((s) => b * 16 + s))).toEqual(["Ré", "Si", "Ré", "Fa#", "La", "Sol"]);
    }
    expect(result.approximate).toEqual([]);
  });
});

describe("VMU-284 the rhythm, the 2-measure phrase, the reports and the reasons", () => {
  const doc = docOf();

  it("each continued measure has the phrase's rhythm, force and slides; old notes go", () => {
    const row = rowOf(MI_RE, STEPS, { accentSteps: [0], lowVelocitySteps: [3], slideSteps: [9] });
    const busy = melodyRowTrack({
      ...rowPattern(row, 64),
      activeSteps: [...STEPS, 17, 33, 50],
      pitchSteps: { ...rowPattern(row, 64).pitchSteps, 17: "deg:1@0", 33: "deg:1@0", 50: "deg:1@0" },
    });
    const result = continuePhrase(doc, busy, { phraseBars: 1 });
    expect(result.replaces).toBe(true);
    const steps = melodyRowTrack(result.pattern).steps.slice(0, 64);
    expect(steps.flatMap((c, i) => (c ? [i] : []))).toEqual([0, 1, 2, 3].flatMap(barSteps));
    for (const b of [1, 2, 3]) {
      expect(steps[b * 16].vel).toBe("accent");
      expect(steps[b * 16 + 3].vel).toBe("ghost");
      expect(steps[b * 16 + 9].slide).toBe(true);
    }
  });

  it("a 2-measure phrase continues by blocks of 2", () => {
    const row = rowOf([...MI_RE, "deg:1@0"], [...STEPS, 20]);
    const result = continuePhrase(doc, row, { phraseBars: 2 });
    expect(result.blocks).toBe(1);
    expect(result.ways).toEqual(["follow"]);
    expect(result.pattern.activeSteps).toEqual([...STEPS, 20, ...STEPS.map((s) => s + 32), 52]);
    expect(continuationCount(128, 2)).toBe(3);
    expect(continuationCount(128, 1)).toBe(7);
  });

  it("a note with no exact cell takes the nearest and is reported", () => {
    // Fa under D major: the chord has F#, no F natural.
    const borrowed = docOf([bar(0), bar(2), bar(0), bar(0)]);
    const row = rowOf(["deg:4@0"], [0]);
    const result = continuePhrase(borrowed, row, { phraseBars: 1, ways: ["same", "same", "same"] });
    expect(result.approximate).toEqual([16]);
    expect(names(docWith(borrowed, result.pattern), [16])[0]).toMatch(/Mi|Fa#/);
  });

  it("says when nothing can be continued: empty, too short, outside the scale", () => {
    const empty = continuePhrase(doc, melodyRowTrack(), { phraseBars: 1 });
    expect(empty).toMatchObject({ reason: "empty", pattern: null });
    expect(continuePhrase(setLength(doc, 1), rowOf(MI_RE), { phraseBars: 1 }).reason).toBe("tooShort");
    expect(continuePhrase(setLength(doc, 2), rowOf(MI_RE), { phraseBars: 2 }).reason).toBe("tooShort");
    // F# on D major in C: outside the key's scale.
    const borrowed = docOf([bar(2), bar(0), bar(0), bar(0)]);
    expect(continuePhrase(borrowed, rowOf(["deg:3@0"], [0]), { phraseBars: 1 }).reason).toBe("outOfScale");
  });

  it("knows when the row already reads as the continuation", () => {
    const result = continuePhrase(doc, rowOf(MI_RE), { phraseBars: 1 });
    expect(result).toMatchObject({ written: false, replaces: false });
    const again = continuePhrase(doc, melodyRowTrack(result.pattern), { phraseBars: 1 });
    expect(again).toMatchObject({ written: true, replaces: false });
  });

  it("a plain « deg:N » phrase (Math & Rythmes) is read as it sounds", () => {
    const row = melodyRowTrack({ name: "Melody", activeSteps: [0, 4, 8], pitchSteps: { 0: "deg:1", 4: "deg:3", 8: "deg:5" }, cycleLength: 16 });
    const result = continuePhrase(doc, row, { phraseBars: 1, ways: ["same", "same", "same"] });
    const out = docWith(doc, result.pattern);
    expect([16, 20].map((s) => midiAt(out, s))).toEqual([0, 4].map((s) => midiAt(withRow(doc, row), s)));
  });
});

describe("VMU-284 every style, A and B, four ways, 1 and 2 measure phrases", () => {
  it("same rhythm, exact or reported cells, exported = played = written", () => {
    let cases = 0;
    let refused = 0;
    let reported = 0;
    let notes = 0;
    let reportedNotes = 0;
    for (let brickIndex = 0; brickIndex < BRICKS.length; brickIndex++) {
      for (const theme of ["A", "B"]) {
        const base = withMelodyRow(buildStudioTimeline({ brickIndex, theme }));
        const proposal = melodyPattern(base, { ...emptyMelody(brickIndex + 7), on: true });
        const source = withRow(base, melodyRowTrack(proposal));
        const row = source.tracks.find((t) => t.id === MELODY_ROW_ID);
        for (const phraseBars of [1, 2]) {
          for (const way of CONTINUE_WAYS) {
            cases++;
            const blocks = continuationCount(64, phraseBars);
            const result = continuePhrase(source, row, { phraseBars, ways: Array(blocks).fill(way) });
            if (!result.pattern) {
              expect(result.reason).toBe("outOfScale");
              refused++;
              continue;
            }
            const out = docWith(source, result.pattern);
            const cells = out.tracks.find((t) => t.id === MELODY_ROW_ID).steps.slice(0, 64);
            const size = phraseBars * 16;
            // Same rhythm, block after block.
            const rhythm = row.steps.slice(0, size).map((c) => (c ? c.vel : null));
            for (let start = 0; start < 64; start += size) {
              expect(cells.slice(start, start + size).map((c) => (c ? c.vel : null))).toEqual(rhythm);
            }
            // The cells are the ladder's own: each plays what it says.
            const written = [];
            cells.forEach((cell, step) => {
              if (!cell) return;
              const heard = midiAt(out, step);
              expect(heard).toBe(writtenMidi(out, step, cell.pitch));
              written.push([step, heard]);
              if (step >= size) notes++;
            });
            // Exact or reported: « Pareille » keeps the phrase's heard notes
            // (the loop's last note apart), « Plus large » / « Retournée » the
            // key's scale.
            const last = written[written.length - 1][0];
            if (way === "same") {
              for (const [step, midi] of written) {
                if (step < size || step === last || result.approximate.includes(step)) continue;
                expect(midi, `${brickIndex} ${theme} step ${step}`).toBe(midiAt(source, step % size));
              }
            } else if (way !== "follow") {
              const scale = keyPitchClasses(out.key);
              for (const [step, midi] of written) {
                if (step < size || result.approximate.includes(step)) continue;
                expect(scale.has(midi % 12) || step === last).toBe(true);
              }
            }
            if (result.approximate.length) reported++;
            reportedNotes += result.approximate.length;
            // Exported = played.
            const midi = new Midi(exportTimelineMelody(out, 120));
            const ticks = midi.header.ppq / 4;
            expect(midi.tracks[0].notes.map((n) => [Math.round(n.ticks / ticks), n.midi])).toEqual(written);
          }
        }
      }
    }
    console.log(
      `VMU-284: ${BRICKS.length} styles, ${cases} cases, ${refused} refused (phrase outside the scale), ${reported} with a reported cell; ${notes} continued notes, ${reportedNotes} reported.`,
    );
    expect(cases).toBe(BRICKS.length * 2 * 2 * 4);
    expect(refused).toBeLessThan(cases / 2);
  });
});
