// @ts-check
/**
 * melody.js — VMU-225: « Proposer », a melody for the « Mélodie » row
 * (core/melodyRow.js), as a pure, seeded generator. Design:
 * reports/design-math-melodie-2026-12-06 § 3-4 (direction 3). Ideas only
 * (max leap, leap penalty, chord-tone weighting, contour), written from
 * scratch; nothing here plays or draws (no React, no Tone, no clock, no
 * Math.random). Its only randomness is its own seed, so the same (document,
 * settings, circle) gives the same cells: what is seen = what is heard =
 * what is exported.
 *
 * WHERE THE NOTES FALL (`rhythm`), over the loop's window:
 *   circle   Math & Rythmes' current circle (k hits on n steps, rotated),
 *            repeated every n steps — E(5,16) when no circle is known;
 *   kick     with the kick: the steps the document's kick plays;
 *   offKick  between the kicks: the step halfway between two kick hits
 *            (2, 6, 10, 14 on a four-on-the-floor);
 *   free     its own: per measure, `density` notes (3 · 5 · 8), drawn with
 *            the beats first (step 0, then 8, 4 / 12, the eighths, the
 *            sixteenths).
 *   Without a kick, « kick » falls back on the beats and « offKick » on the
 *   off-beat eighths.
 *
 * WHICH NOTES. One note at a time, left to right, each drawn among the
 * candidates of the chord that covers its step: the degrees 1..7 of that
 * chord in every octave of the line (audio/degreePitch.js lineDegreeMidi)
 * that fall in the range. Each candidate is weighted by:
 *   - « Notes de l'accord » (`chordTones`): a chord tone (the chord's own
 *     1 · 3 · 5 · 7) against the other degrees, more on a strong step (a beat,
 *     or the first note under a chord). « surtout » allows ONLY chord tones
 *     there;
 *   - « Sauts » (`leaps`): a hard maximum interval from the previous note
 *     (5 · 7 · 12 semitones) and a penalty that grows with the interval;
 *   - the contour: after a leap (more than 4 semitones), a step back (1 or 2
 *     semitones the other way) is strongly preferred, going on the same way
 *     is discouraged; a repeated note is mildly discouraged;
 *   - the last note of the loop leans on the chord's root.
 *   When no candidate holds (a chord with a wide gap and a tight maximum),
 *   the nearest candidate is taken.
 *
 * THE RANGE (« Étendue »: one octave · one and a half · two) is a window of
 * 12 · 18 · 24 semitones around the key's tonic (anchored F#4..F5, centred a
 * fifth-ish above it). The cells are written in the LINE form `deg:N@o`
 * (degreePitch.js): a degree of the cell's chord and an octave of the line.
 * The plain `deg:N` spans one octave above each chord's root, jumping at C;
 * the line form reaches two octaves and moves with the key as a whole, so a
 * change of key (the transpose generator, downstream) transposes the line
 * exactly. core/timeline.js is untouched: it carries a pitch as a string.
 *
 * @module core/melody
 */
import { chordAt, loopSteps, STEPS_PER_MEASURE, trackFromPattern } from "./timeline";
import { resolveChordSemitones } from "./theory";
import { createRng } from "./random";
import { generateEuclideanRhythm } from "./compositionEngine";
import { MELODY_ROW_ID, MELODY_ROW_NAME } from "./melodyRow";
import { degreeSemitones, lineAnchorMidi, lineDegreeMidi, lineDegreePitch, LINE_OCTAVES } from "../audio/degreePitch";

/** « Sauts », in the order the panel shows them. */
/** @type {ReadonlyArray<"small"|"medium"|"large">} */
export const MELODY_LEAPS = Object.freeze(/** @type {("small"|"medium"|"large")[]} */ (["small", "medium", "large"]));
/** « Notes de l'accord ». */
/** @type {ReadonlyArray<"mostly"|"often"|"sometimes">} */
export const MELODY_CHORD_TONES = Object.freeze(/** @type {("mostly"|"often"|"sometimes")[]} */ (["mostly", "often", "sometimes"]));
/** « Étendue ». */
/** @type {ReadonlyArray<"one"|"oneHalf"|"two">} */
export const MELODY_RANGES = Object.freeze(/** @type {("one"|"oneHalf"|"two")[]} */ (["one", "oneHalf", "two"]));
/** « Rythme ». */
/** @type {ReadonlyArray<"circle"|"kick"|"offKick"|"free">} */
export const MELODY_RHYTHMS = Object.freeze(/** @type {("circle"|"kick"|"offKick"|"free")[]} */ (["circle", "kick", "offKick", "free"]));
/** « Densité » of the free rhythm. */
/** @type {ReadonlyArray<"few"|"some"|"many">} */
export const MELODY_DENSITIES = Object.freeze(/** @type {("few"|"some"|"many")[]} */ (["few", "some", "many"]));

/**
 * @typedef {Object} MelodySettings
 * @property {boolean} on whether the proposal writes the row
 * @property {number} seed its own seed (« Une autre version » draws a new one)
 * @property {"small"|"medium"|"large"} leaps
 * @property {"mostly"|"often"|"sometimes"} chordTones
 * @property {"one"|"oneHalf"|"two"} range
 * @property {"circle"|"kick"|"offKick"|"free"} rhythm
 * @property {"few"|"some"|"many"} density the free rhythm's notes per measure
 *
 * @typedef {{ activeSteps: number[], cycleLength: number }} MelodyCircle
 *   Math & Rythmes' circle: its hits on one turn, and the turn's length
 */

/** The maximum interval (semitones) and the penalty's scale (larger = gentler). */
export const LEAP_RULES = Object.freeze({
  small: { max: 5, scale: 2 },
  medium: { max: 7, scale: 4 },
  large: { max: 12, scale: 8 },
});

/** Weight of a chord tone and of another degree, on a strong and on a weak step. */
const CHORD_TONE_WEIGHTS = Object.freeze({
  mostly: { strong: { tone: 1, other: 0 }, weak: { tone: 3, other: 1 } },
  often: { strong: { tone: 5, other: 1 }, weak: { tone: 2, other: 1 } },
  sometimes: { strong: { tone: 2, other: 1 }, weak: { tone: 1, other: 1 } },
});

/** The window's size in semitones. */
export const RANGE_SEMITONES = Object.freeze({ one: 12, oneHalf: 18, two: 24 });

/** The free rhythm's notes per measure. */
const DENSITY_NOTES = Object.freeze({ few: 3, some: 5, many: 8 });

/** A leap: an interval wider than a major third. */
const LEAP = 4;

/** The circle Math & Rythmes opens on (5 hits on 16 steps), when none is known. */
export const DEFAULT_CIRCLE = Object.freeze({ activeSteps: Object.freeze(generateEuclideanRhythm(16, 5, 0).indices), cycleLength: 16 });

/**
 * No proposal: the row is what Math & Rythmes sent, or empty.
 *
 * @param {number} [seed]
 * @returns {MelodySettings}
 */
export function emptyMelody(seed = 0) {
  return { on: false, seed: seed >>> 0, leaps: "small", chordTones: "mostly", range: "one", rhythm: "circle", density: "some" };
}

/** @param {MelodySettings|null|undefined} settings */
export function isMelodyActive(settings) {
  return Boolean(settings?.on);
}

// ─── the rhythm ──────────────────────────────────────────────────────

/** The first track of a role in the document. */
function trackOf(doc, role) {
  return doc.tracks.find((track) => track.role === role) ?? null;
}

/** How strong a step of the measure is, for the free rhythm (higher = taken first). */
function stepStrength(inMeasure) {
  if (inMeasure === 0) return 5;
  if (inMeasure === 8) return 4;
  if (inMeasure % 4 === 0) return 3;
  if (inMeasure % 2 === 0) return 2;
  return 1;
}

/**
 * The steps the line plays, in the loop's window, ascending.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {MelodySettings} settings
 * @param {MelodyCircle|null|undefined} circle
 * @returns {number[]}
 */
export function melodyRhythm(doc, settings, circle) {
  const window = loopSteps(doc);
  /** @type {number[]} */
  let steps = [];
  switch (settings.rhythm) {
    case "circle": {
      const turn = circle && circle.cycleLength > 0 ? circle : DEFAULT_CIRCLE;
      const hits = new Set(turn.activeSteps);
      for (let step = 0; step < window; step++) if (hits.has(step % turn.cycleLength)) steps.push(step);
      break;
    }
    case "kick":
    case "offKick": {
      const kick = trackOf(doc, "kick");
      const hits = kick ? kick.steps.slice(0, window).flatMap((cell, step) => (cell ? [step] : [])) : [];
      if (hits.length === 0) {
        // No kick: the beats, or the off-beat eighths.
        const offset = settings.rhythm === "kick" ? 0 : 2;
        for (let step = offset; step < window; step += 4) steps.push(step);
        break;
      }
      if (settings.rhythm === "kick") {
        steps = hits;
        break;
      }
      // Halfway between each hit and the next (around the loop).
      const between = new Set();
      hits.forEach((hit, i) => {
        const next = i + 1 < hits.length ? hits[i + 1] : hits[0] + window;
        if (next - hit < 2) return; // two adjacent hits: nothing between them
        between.add((hit + Math.floor((next - hit) / 2)) % window);
      });
      steps = [...between];
      break;
    }
    case "free": {
      const count = DENSITY_NOTES[settings.density] ?? DENSITY_NOTES.some;
      const rng = createRng(settings.seed).fork("melody:rhythm");
      for (let bar = 0; bar * STEPS_PER_MEASURE < window; bar++) {
        // One draw per step whatever the density: a denser setting only adds notes.
        const keyed = Array.from({ length: STEPS_PER_MEASURE }, (_, inMeasure) => ({
          step: bar * STEPS_PER_MEASURE + inMeasure,
          // Weighted order without replacement: u^(1/w), the largest first.
          key: Math.pow(rng.next() || Number.MIN_VALUE, 1 / Math.pow(stepStrength(inMeasure), 2)),
        }));
        keyed.sort((a, b) => b.key - a.key);
        keyed.slice(0, count).forEach(({ step }) => steps.push(step));
      }
      break;
    }
    default:
      break;
  }
  return [...new Set(steps)].filter((step) => step < window).sort((a, b) => a - b);
}

// ─── the pitches ─────────────────────────────────────────────────────

/**
 * The window of the line, in MIDI (before the chord octave setting).
 *
 * @param {number} keyRootPc
 * @param {MelodySettings["range"]} range
 * @returns {{ low: number, high: number }}
 */
export function melodyWindow(keyRootPc, range) {
  const size = RANGE_SEMITONES[range] ?? RANGE_SEMITONES.one;
  const centre = lineAnchorMidi(keyRootPc) + 6;
  const low = centre - size / 2;
  return { low, high: low + size };
}

/**
 * @typedef {Object} MelodyNote
 * @property {number} step absolute step in the window
 * @property {string} pitch `deg:N@o`
 * @property {number} degree N
 * @property {number} octave o
 * @property {number} midi the note at chord octave setting 0
 * @property {boolean} chordTone
 * @property {boolean} strong
 */

/**
 * The line, note by note.
 *
 * @param {import("./timeline").TimelineDoc} doc the stage's input (its chords are the edited ones)
 * @param {MelodySettings} settings
 * @param {MelodyCircle|null} [circle]
 * @returns {MelodyNote[]}
 */
export function melodyNotes(doc, settings, circle = null) {
  if (!doc?.key) return [];
  const key = doc.key;
  const { low, high } = melodyWindow(key.rootValue, settings.range);
  const leap = LEAP_RULES[settings.leaps] ?? LEAP_RULES.small;
  const weights = CHORD_TONE_WEIGHTS[settings.chordTones] ?? CHORD_TONE_WEIGHTS.mostly;
  const rng = createRng(settings.seed).fork("melody:pitch");
  const steps = melodyRhythm(doc, settings, circle).filter((step) => chordAt(doc, step));

  /** @type {MelodyNote[]} */
  const notes = [];
  let previous = Math.round((low + high) / 2);
  let lastInterval = 0;
  let lastChordIndex = -1;
  steps.forEach((step, i) => {
    const u = rng.next(); // one draw per note, whatever the settings
    const span = /** @type {NonNullable<ReturnType<typeof chordAt>>} */ (chordAt(doc, step));
    const { chord } = span;
    const rootPc = ((chord.rootPc % 12) + 12) % 12;
    const tones = new Set((resolveChordSemitones(chord.type)?.semitones || [0, 4, 7]).map((s) => s % 12));
    const strong = step % 4 === 0 || span.index !== lastChordIndex;
    const last = i === steps.length - 1;

    /** @type {{ degree: number, octave: number, midi: number, chordTone: boolean }[]} */
    const candidates = [];
    const seen = new Set();
    for (let degree = 1; degree <= 7; degree++) {
      const chordTone = tones.has(degreeSemitones(chord.type, rootPc, degree, key));
      for (const octave of LINE_OCTAVES) {
        const midi = lineDegreeMidi(chord, degree, octave, key);
        if (midi < low || midi > high || seen.has(midi)) continue;
        seen.add(midi);
        candidates.push({ degree, octave, midi, chordTone });
      }
    }
    candidates.sort((a, b) => a.midi - b.midi);
    if (candidates.length === 0) return;

    const { tone, other } = strong ? weights.strong : weights.weak;
    const weighed = candidates.map((c) => {
      const interval = c.midi - previous;
      const size = Math.abs(interval);
      let w = c.chordTone ? tone : other;
      if (notes.length > 0) {
        if (size > leap.max) w = 0;
        w *= Math.exp(-size / leap.scale);
        if (size === 0) w *= 0.4;
        if (Math.abs(lastInterval) > LEAP && size > 0) {
          const back = Math.sign(interval) !== Math.sign(lastInterval);
          w *= back ? (size <= 2 ? 6 : 1.5) : 0.2;
        }
      }
      if (last && c.degree === 1) w *= 3;
      return { c, w };
    });
    const total = weighed.reduce((sum, { w }) => sum + w, 0);
    let chosen;
    if (total > 0) {
      let target = u * total;
      chosen = weighed.find(({ w }) => (target -= w) < 0)?.c ?? weighed.filter(({ w }) => w > 0).at(-1)?.c;
    }
    if (!chosen) {
      // Nothing holds: the nearest chord tone if the step asks for one, else the nearest note.
      const pool = strong && other === 0 ? candidates.filter((c) => c.chordTone) : candidates;
      chosen = (pool.length ? pool : candidates).reduce((best, c) => (Math.abs(c.midi - previous) < Math.abs(best.midi - previous) ? c : best));
    }
    notes.push({ step, pitch: lineDegreePitch(chosen.degree, chosen.octave), degree: chosen.degree, octave: chosen.octave, midi: chosen.midi, chordTone: chosen.chordTone, strong });
    lastInterval = notes.length > 1 ? chosen.midi - previous : 0;
    previous = chosen.midi;
    lastChordIndex = span.index;
  });
  return notes;
}

/**
 * The line as a pattern (the shape `customMelody` has, core/melodyRow.js),
 * one window long.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {MelodySettings} settings
 * @param {MelodyCircle|null} [circle]
 * @returns {{ name: string, activeSteps: number[], pitchSteps: Object<number, string>, cycleLength: number }}
 */
export function melodyPattern(doc, settings, circle = null) {
  const notes = melodyNotes(doc, settings, circle);
  return {
    name: MELODY_ROW_NAME,
    activeSteps: notes.map((note) => note.step),
    pitchSteps: Object.fromEntries(notes.map((note) => [note.step, note.pitch])),
    cycleLength: loopSteps(doc),
  };
}

// ─── the generator's two functions ───────────────────────────────────

/**
 * The document with its « Mélodie » row replaced by the proposal. The very
 * same object when the proposal is off or the document has no row or no key.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {MelodySettings|null|undefined} settings
 * @param {MelodyCircle|null|undefined} circle
 * @returns {{ doc: import("./timeline").TimelineDoc }}
 */
export function applyMelody(doc, settings, circle) {
  if (!doc || !isMelodyActive(settings) || !doc.key) return { doc };
  const row = doc.tracks.find((track) => track.id === MELODY_ROW_ID);
  if (!row) return { doc };
  const pattern = melodyPattern(doc, /** @type {MelodySettings} */ (settings), circle ?? null);
  const next = trackFromPattern(pattern, { id: MELODY_ROW_ID, role: "melody", provenance: "edit" });
  return { doc: { ...doc, tracks: doc.tracks.map((track) => (track === row ? next : track)) } };
}

/**
 * Figer: the line as the « Mélodie » row's own cells (`customMelody`, the
 * override Math & Rythmes writes too), and the proposal switched off.
 *
 * @param {import("./timeline").TimelineDoc} doc the stage's input
 * @param {MelodySettings} settings
 * @param {{ circle?: MelodyCircle|null }} context
 * @returns {{ overrides: { customMelody?: any }, settings: MelodySettings }}
 */
export function materializeMelody(doc, settings, context) {
  if (!isMelodyActive(settings) || !doc?.key) return { overrides: {}, settings };
  return { overrides: { customMelody: melodyPattern(doc, settings, context.circle ?? null) }, settings: { ...settings, on: false } };
}
