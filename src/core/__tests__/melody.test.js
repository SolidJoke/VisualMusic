// VMU-225 — core/melody.js, the melody proposal: deterministic per seed, the
// chord tones on the strong steps (« surtout »), the maximum leap per « Sauts »,
// the range per « Étendue », each rhythm source, a key change.
import { describe, it, expect } from "vitest";
import {
  applyMelody,
  DEFAULT_CIRCLE,
  emptyMelody,
  LEAP_RULES,
  materializeMelody,
  MELODY_CHORD_TONES,
  MELODY_LEAPS,
  MELODY_RANGES,
  melodyNotes,
  melodyPattern,
  melodyRhythm,
  melodyWindow,
  RANGE_SEMITONES,
} from "../melody";
import { buildStudioTimeline, chordAt } from "../timeline";
import { MELODY_ROW_ID, withMelodyRow } from "../melodyRow";
import { transposeTimeline } from "../keyChoice";
import { resolveChordSemitones } from "../theory";
import { stepEvents } from "../../audio/dispatch";
import { parseLineDegreePitch } from "../../audio/degreePitch";

/** Brick 0: Pop, C major, C · G · Am · F, one chord a measure, 4 measures. */
const doc = () => withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: "A" }));
const on = (change = {}) => ({ ...emptyMelody(7), on: true, ...change });
const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 1);
const pcOf = (midi) => ((midi % 12) + 12) % 12;

describe("VMU-225 melody: the fixture", () => {
  it("is C · G · Am · F in C major, 4 measures", () => {
    const d = doc();
    expect(d.key.rootValue).toBe(0);
    expect([0, 16, 32, 48].map((s) => [chordAt(d, s).chord.rootPc, chordAt(d, s).chord.type])).toEqual([
      [0, "chord_major"],
      [7, "chord_major"],
      [9, "chord_minor"],
      [5, "chord_major"],
    ]);
    expect(d.lengthMeasures).toBe(4);
  });
});

describe("VMU-225 melody: deterministic per seed", () => {
  it("the same settings give the same line; another seed another one", () => {
    const a = melodyPattern(doc(), on({ seed: 1 }));
    expect(melodyPattern(doc(), on({ seed: 1 }))).toEqual(a);
    const others = SEEDS.slice(0, 10).map((seed) => JSON.stringify(melodyPattern(doc(), on({ seed, rhythm: "free" })).pitchSteps));
    expect(new Set(others).size).toBeGreaterThan(5);
  });

  it("writes only line degrees, one window long", () => {
    const pattern = melodyPattern(doc(), on());
    expect(pattern.cycleLength).toBe(64);
    expect(pattern.activeSteps.length).toBeGreaterThan(0);
    for (const step of pattern.activeSteps) expect(parseLineDegreePitch(pattern.pitchSteps[step])).not.toBeNull();
  });
});

describe("VMU-225 melody: « Notes de l'accord »", () => {
  it("« surtout »: every strong-step note is a tone of its chord (C · G · Am · F)", () => {
    const d = doc();
    for (const rhythm of ["circle", "kick", "offKick", "free"]) {
      for (const leaps of MELODY_LEAPS) {
        for (const seed of SEEDS) {
          for (const note of melodyNotes(d, on({ seed, rhythm, leaps, chordTones: "mostly", density: "many" }), DEFAULT_CIRCLE)) {
            if (note.step % 4 !== 0 && !note.strong) continue;
            const { chord } = chordAt(d, note.step);
            const tones = resolveChordSemitones(chord.type).semitones.map((s) => (chord.rootPc + s) % 12);
            expect(tones).toContain(pcOf(note.midi));
          }
        }
      }
    }
  });

  it("the more « souvent » / « parfois », the fewer chord tones", () => {
    const share = (chordTones) => {
      const notes = SEEDS.flatMap((seed) => melodyNotes(doc(), on({ seed, chordTones, rhythm: "free", density: "many" })));
      return notes.filter((n) => n.chordTone).length / notes.length;
    };
    const [mostly, often, sometimes] = MELODY_CHORD_TONES.map(share);
    expect(mostly).toBeGreaterThan(often);
    expect(often).toBeGreaterThan(sometimes);
  });
});

describe("VMU-225 melody: « Sauts »", () => {
  it.each(MELODY_LEAPS)("%s: no interval wider than its maximum", (leaps) => {
    for (const range of MELODY_RANGES) {
      for (const seed of SEEDS) {
        const notes = melodyNotes(doc(), on({ seed, leaps, range, rhythm: "free", density: "many", chordTones: "often" }));
        for (let i = 1; i < notes.length; i++) expect(Math.abs(notes[i].midi - notes[i - 1].midi)).toBeLessThanOrEqual(LEAP_RULES[leaps].max);
      }
    }
  });

  it("after a leap, a step back is the rule more often than not (contour)", () => {
    let leapsSeen = 0;
    let back = 0;
    for (const seed of SEEDS) {
      const notes = melodyNotes(doc(), on({ seed, leaps: "large", chordTones: "often", rhythm: "free", density: "many", range: "two" }));
      for (let i = 2; i < notes.length; i++) {
        const before = notes[i - 1].midi - notes[i - 2].midi;
        const after = notes[i].midi - notes[i - 1].midi;
        if (Math.abs(before) <= 4) continue;
        leapsSeen++;
        if (Math.sign(after) === -Math.sign(before)) back++;
      }
    }
    expect(leapsSeen).toBeGreaterThan(20);
    expect(back / leapsSeen).toBeGreaterThan(0.7);
  });

  it("« petits pas » moves less than « grands sauts » on average", () => {
    const mean = (leaps) => {
      const steps = SEEDS.flatMap((seed) => {
        const n = melodyNotes(doc(), on({ seed, leaps, range: "two", rhythm: "free", density: "many" }));
        return n.slice(1).map((note, i) => Math.abs(note.midi - n[i].midi));
      });
      return steps.reduce((a, b) => a + b, 0) / steps.length;
    };
    expect(mean("small")).toBeLessThan(mean("large"));
  });
});

describe("VMU-225 melody: « Étendue »", () => {
  it.each(MELODY_RANGES)("%s: every note in the window, and the window has its size", (range) => {
    const { low, high } = melodyWindow(0, range);
    expect(high - low).toBe(RANGE_SEMITONES[range]);
    let lowest = Infinity;
    let highest = -Infinity;
    for (const seed of SEEDS) {
      for (const note of melodyNotes(doc(), on({ seed, range, leaps: "large", rhythm: "free", density: "many", chordTones: "sometimes" }))) {
        expect(note.midi).toBeGreaterThanOrEqual(low);
        expect(note.midi).toBeLessThanOrEqual(high);
        lowest = Math.min(lowest, note.midi);
        highest = Math.max(highest, note.midi);
      }
    }
    // The line uses its room: at least three quarters of the window.
    expect(highest - lowest).toBeGreaterThanOrEqual(RANGE_SEMITONES[range] * 0.75);
  });

  it("the notes playback plays are the notes the generator chose", () => {
    const d = doc();
    const settings = on({ seed: 3, range: "two", leaps: "large" });
    const { doc: played } = applyMelody(d, settings, DEFAULT_CIRCLE);
    for (const note of melodyNotes(d, settings, DEFAULT_CIRCLE)) {
      const event = stepEvents(played, note.step).find((e) => e.instrument === "melody");
      expect(event.midi[0]).toBe(note.midi);
    }
  });
});

describe("VMU-225 melody: the rhythm sources", () => {
  const steps = (rhythm, circle = null, change = {}) => melodyRhythm(doc(), on({ rhythm, ...change }), circle);
  const kickOf = (d) => d.tracks.find((t) => t.role === "kick").steps.slice(0, 64).flatMap((c, i) => (c ? [i] : []));

  it("« du cercle »: the circle's hits, repeated every turn", () => {
    const circle = { activeSteps: [0, 3, 6], cycleLength: 8 };
    expect(steps("circle", circle)).toEqual(Array.from({ length: 8 }, (_, t) => [0, 3, 6].map((s) => s + 8 * t)).flat());
    // No circle known: Math & Rythmes' opening one, E(5,16).
    expect(steps("circle").slice(0, 5)).toEqual([...DEFAULT_CIRCLE.activeSteps]);
  });

  it("« avec la grosse caisse »: the kick's steps", () => {
    expect(steps("kick")).toEqual(kickOf(doc()));
  });

  it("« entre les grosses caisses »: halfway between the kick's hits", () => {
    const kick = kickOf(doc());
    const between = steps("offKick");
    expect(between.length).toBeGreaterThan(0);
    for (const step of between) expect(kick).not.toContain(step);
    // On a four-on-the-floor kick: the off-beat eighths.
    const four = { ...doc() };
    four.tracks = four.tracks.map((t) => (t.role === "kick" ? { ...t, steps: t.steps.map((_, i) => (i % 4 === 0 ? { vel: "normal" } : null)) } : t));
    expect(melodyRhythm(four, on({ rhythm: "offKick" }), null)).toEqual(Array.from({ length: 16 }, (_, i) => i * 4 + 2));
  });

  it("« libre »: 3 · 5 · 8 notes a measure, a denser setting only adds", () => {
    const few = steps("free", null, { density: "few" });
    const some = steps("free", null, { density: "some" });
    const many = steps("free", null, { density: "many" });
    expect([few.length, some.length, many.length]).toEqual([12, 20, 32]);
    for (const s of few) expect(some).toContain(s);
    for (const s of some) expect(many).toContain(s);
  });
});

describe("VMU-225 melody: a key change transposes the line", () => {
  it.each([2, 5, 7, 11])("+%i semitones: every note moves by the same interval", (by) => {
    const d = doc();
    const settings = on({ seed: 5, range: "two", leaps: "large" });
    const { doc: played } = applyMelody(d, settings, DEFAULT_CIRCLE);
    const moved = transposeTimeline(played, by);
    const notesOf = (x) => melodyNotes(d, settings, DEFAULT_CIRCLE).map((n) => stepEvents(x, n.step).find((e) => e.instrument === "melody").midi[0]);
    const before = notesOf(played);
    const after = notesOf(moved);
    const shift = after[0] - before[0];
    expect(pcOf(shift)).toBe(by);
    after.forEach((midi, i) => expect(midi - before[i]).toBe(shift));
  });
});

describe("VMU-225 melody: apply and Figer", () => {
  it("off, or without a row or a key: the very same document", () => {
    const d = doc();
    expect(applyMelody(d, emptyMelody(1), null).doc).toBe(d);
    const noRow = buildStudioTimeline({ brickIndex: 0, theme: "A" });
    expect(applyMelody(noRow, on(), null).doc).toBe(noRow);
  });

  it("replaces the « Mélodie » row only", () => {
    const d = doc();
    const { doc: out } = applyMelody(d, on(), null);
    out.tracks.forEach((track, i) => {
      if (track.id === MELODY_ROW_ID) expect(track.steps.some(Boolean)).toBe(true);
      else expect(track).toBe(d.tracks[i]);
    });
  });

  it("Figer gives the row's cells and switches the proposal off", () => {
    const d = doc();
    const settings = on({ seed: 9 });
    const frozen = materializeMelody(d, settings, { circle: DEFAULT_CIRCLE });
    expect(frozen.settings.on).toBe(false);
    expect(frozen.overrides.customMelody).toEqual(melodyPattern(d, settings, DEFAULT_CIRCLE));
    const rebuilt = withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: "A" }), frozen.overrides.customMelody);
    const row = (x) => x.tracks.find((t) => t.id === MELODY_ROW_ID).steps;
    expect(row(rebuilt)).toEqual(row(applyMelody(d, settings, DEFAULT_CIRCLE).doc));
  });
});
