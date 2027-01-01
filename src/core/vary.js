// @ts-check
/**
 * vary.js — « Une boucle qui varie » (VMU-222): Varier, Décaler, Doubler and
 * Figer, the loop tools of the Studio. Ideas only, written from scratch.
 *
 * VARIER (a generator, core/generate/generators.js varyGenerator). The loop
 * is a window of W steps (4 measures). To let it change from one pass to the
 * next WITHOUT touching playback, the export or the grid, the played document
 * is UNROLLED: its window becomes as many copies of the loop as the document
 * holds (8 measures = 2 cycles for a 4-measure loop). Cycle 0 is the loop as
 * it is; every later cycle is a copy of it with a few cells changed. The loop
 * you hear, see and export is then the whole of them: "ce qu'on voit = ce
 * qu'on entend". A loop that already fills the 8 measures has no room for a
 * second cycle: the one pass is then the varied one (cycle 1, in place).
 *
 * The draw. For each (seed, track, cycle) one stream of W numbers u in [0, 1)
 * is drawn (random.js fork), one per step of the window, whatever the amount.
 * A step is TOUCHED when
 *
 *     u < amount × VARY_SHARE          (amount: 0 to 1; VARY_SHARE = 1/4)
 *
 * so 100 % touches one step in four, and raising the amount only adds steps
 * (the touched set is monotone), 0 % touches none. A touched step flips: a hit
 * is removed, an empty step gets a quiet (ghost) hit. Musically sane: the
 * beats (steps 0, 4, 8, 12 of each measure) of the kick and the snare, and the
 * first step of each measure of the bass, never change — the loop stays
 * recognisable; the hats may change anywhere. Only the drum lanes and the
 * bass named "Bass" vary (the chord row is the progression's, a melody is not
 * flipped at random).
 *
 * FIGER (materialize). The varied loop becomes real cells: for every track
 * whose output differs from the source, the override (customDrums /
 * suggestedBassTrack / customRhythm, the shapes core/timeline.js reads) that
 * reproduces its cells; Varier is then set to 0 %. Velocity convention (the
 * one the Math & Rythmes overrides already have): a drum override carries the
 * hits, and the style's own ghost steps stay where the style put them — a
 * varied hit added as a ghost sounds as a normal hit once frozen, outside the
 * style's own ghost positions. The bass override carries its ghosts and
 * pitches in full.
 *
 * DÉCALER / DOUBLER (edit actions, `tracksPatch`). They map a track's pattern
 * to another and write it as the same overrides, so the cells are real and
 * editable at once. A pattern's unit is its smallest period P among 16, 32,
 * 64, 128 steps (a style's pattern: one measure). Décaler rotates the pattern
 * inside P by n steps (positive: later, wrapping round); n then −n is the
 * identity. Doubler repeats the first half of the pattern over its second
 * half (steps P/2..P-1 become a copy of 0..P/2-1) — the simpler of "double the
 * half" and "double the density", and it does something visible on a
 * one-measure style pattern (beats 1-2 over 3-4 of the measure), where "the
 * first half of the window over the second" would change nothing. Doubler is
 * idempotent.
 *
 * Nothing here plays or draws: no React, no Tone, no clock, no Math.random.
 * timeline.js is read, never changed.
 *
 * @module core/vary
 */
import { DRUM_ROLES, MAX_STEPS, STEPS_PER_MEASURE, TIMELINE_LENGTHS, chordAt, loopSteps } from "./timeline";
import { createRng } from "./random";

/** The amount Varier starts at when it is switched on, in percent (low). */
export const VARY_DEFAULT = 20;

/** The share of a track's steps one pass touches at 100 %. */
export const VARY_SHARE = 0.25;

/** The periods a pattern may have, in steps (a measure is 16). */
const PERIODS = [16, 32, 64, 128];

/**
 * @typedef {Object} VarySettings
 * @property {number} amount 0..100 (0 = off)
 * @property {string|null} track a track id, or null for every lane that varies
 */

/** @returns {VarySettings} */
export function emptyVary() {
  return { amount: 0, track: null };
}

/**
 * @param {unknown} value
 * @returns {number} an integer in 0..100
 */
export function clampAmount(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
}

/**
 * @param {VarySettings} settings
 * @returns {boolean}
 */
export function isVaryActive(settings) {
  return clampAmount(settings.amount) > 0;
}

/**
 * Whether Varier may change this track (and Figer can write it back).
 *
 * @param {import("./timeline").TimelineTrack} track
 */
export function isVaryTrack(track) {
  return DRUM_ROLES.includes(track.role) || (track.role === "bass" && track.name === "Bass") || arpeggioStrideOf(track) > 0;
}

/** VMU-224: steps between two notes of an arpeggiated chord row, 0 for any other row. */
function arpeggioStrideOf(track) {
  return (track.role === "chordHits" && /** @type {any} */ (track).arpeggiated) || 0;
}

/** The tracks the tools act on for a scope (a track id, or null = every one that varies). */
export function scopeTracks(doc, scope) {
  return doc.tracks.filter((track) => isVaryTrack(track) && (scope == null || scope === track.id));
}

/** Whether the track keeps its beat: kick/snare beats, the bass's measure start. */
function isProtected(track, step) {
  if (track.role === "kick" || track.role === "snare") return step % 4 === 0;
  if (track.role === "bass" || track.role === "chordHits") return step % STEPS_PER_MEASURE === 0;
  return false;
}

/**
 * How many copies of the loop the played document holds (1 = no room to
 * unroll: the loop fills the document, or its chords do not repeat).
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @returns {number}
 */
export function varyCycles(doc) {
  const window = loopSteps(doc);
  const cycles = Math.floor(MAX_STEPS / window);
  if (cycles < 2 || !TIMELINE_LENGTHS.includes((cycles * window) / STEPS_PER_MEASURE)) return 1;
  // The chords of the later copies must be the window's: the harmony of a
  // cycle is the loop's, not the style's continuation of it.
  for (let step = 0; step < window; step += STEPS_PER_MEASURE / 2) {
    const first = chordAt(doc, step);
    const second = chordAt(doc, step + window);
    if (!first !== !second) return 1;
    if (first && second) {
      const same =
        first.chord.rootPc === second.chord.rootPc &&
        first.chord.type === second.chord.type &&
        first.startStep - step === second.startStep - (step + window) &&
        first.endStep - first.startStep === second.endStep - second.startStep;
      if (!same) return 1;
    }
  }
  return cycles;
}

/**
 * One cycle of one track: the window's cells with the touched steps flipped.
 *
 * @param {import("./timeline").TimelineTrack} track
 * @param {number} window
 * @param {number} cycle
 * @param {number} seed
 * @param {number} amount 0..100
 * @returns {{ cells: (import("./timeline").TimelineCell|null)[], changed: number[] }} `changed`: steps of the window
 */
export function varyCycle(track, window, cycle, seed, amount) {
  const rng = createRng(seed).fork(`vary:${track.id}:${cycle}`);
  const share = (clampAmount(amount) / 100) * VARY_SHARE;
  /** @type {number[]} */
  const changed = [];
  /** @type {(import("./timeline").TimelineCell|null)[]} */
  const cells = Array.from({ length: window }, (_, step) => {
    const cell = track.steps[step] ?? null;
    const u = rng.next(); // drawn at every step: the stream does not depend on the amount
    if (!(u < share) || isProtected(track, step)) return cell ? { ...cell } : null;
    changed.push(step);
    const len = arpeggioStrideOf(track);
    return cell ? null : /** @type {import("./timeline").TimelineCell} */ (len ? { vel: "ghost", len } : { vel: "ghost" });
  });
  return { cells, changed };
}

/**
 * The document with its loop unrolled and varied.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {VarySettings} settings
 * @param {number} seed the Studio's seed
 * @returns {{ doc: import("./timeline").TimelineDoc, modified?: Object<string, number[]> }}
 *   `doc` is the very same object when Varier is at 0 %; `modified` maps a track id to the absolute steps changed.
 */
export function applyVary(doc, settings, seed) {
  const amount = clampAmount(settings.amount);
  if (!doc || amount <= 0) return { doc };

  const window = loopSteps(doc);
  const cycles = varyCycles(doc);
  const unrolled = cycles > 1;
  /** @type {Object<string, number[]>} */
  const modified = {};
  const measuresPerWindow = window / STEPS_PER_MEASURE;

  const tracks = doc.tracks.map((track) => {
    const varies = isVaryTrack(track) && (settings.track == null || settings.track === track.id);
    if (!unrolled && !varies) return track;
    const steps = [...track.steps];
    const provenance = [...track.provenance];
    // Cycle 0 is the loop as it is; each later one starts as a copy of it.
    if (unrolled) {
      for (let cycle = 1; cycle < cycles; cycle++) {
        for (let step = 0; step < window; step++) {
          const cell = track.steps[step] ?? null;
          steps[cycle * window + step] = cell ? { ...cell } : null;
        }
        for (let m = 0; m < measuresPerWindow; m++) provenance[cycle * measuresPerWindow + m] = track.provenance[m];
      }
    }
    if (varies) {
      const lost = [];
      for (let cycle = 1; cycle < cycles || (!unrolled && cycle === 1); cycle++) {
        const base = unrolled ? cycle * window : 0;
        const { cells, changed } = varyCycle(track, window, cycle, seed, amount);
        cells.forEach((cell, step) => {
          steps[base + step] = cell;
        });
        changed.forEach((step) => lost.push(base + step));
        if (!unrolled) break;
      }
      if (lost.length) modified[track.id] = lost;
    }
    return { ...track, steps, provenance };
  });

  const lengthMeasures = unrolled ? (cycles * window) / STEPS_PER_MEASURE : doc.lengthMeasures;
  const next = { ...doc, lengthMeasures, tracks };
  return Object.keys(modified).length ? { doc: next, modified } : { doc: next };
}

// ─── patterns ────────────────────────────────────────────────────────

/** Whether two cells sound the same (presence, force, pitch, length). */
function sameCell(a, b) {
  if (!a || !b) return !a && !b;
  return a.vel === b.vel && (a.pitch ?? null) === (b.pitch ?? null) && (a.len ?? null) === (b.len ?? null) && Boolean(a.slide) === Boolean(b.slide) && (a.ref ?? null) === (b.ref ?? null);
}

/** @param {(import("./timeline").TimelineCell|null)[]} cells @param {boolean} withVelocity */
function samePeriod(cells, period, length, withVelocity) {
  for (let step = period; step < length; step++) {
    const a = cells[step] ?? null;
    const b = cells[step - period] ?? null;
    if (withVelocity ? !sameCell(a, b) : !a !== !b) return false;
  }
  return true;
}

/**
 * The smallest period (16, 32, 64 or 128 steps) a track repeats at over `length` steps.
 *
 * @param {(import("./timeline").TimelineCell|null)[]} cells
 * @param {number} length
 * @param {boolean} withVelocity whether force and pitch count (the bass), or the hits alone (a drum)
 * @returns {number}
 */
export function loopPeriod(cells, length, withVelocity) {
  return PERIODS.find((period) => period >= length || samePeriod(cells, period, length, withVelocity)) ?? MAX_STEPS;
}

/**
 * A pattern in one of the shapes the overrides use.
 *
 * @typedef {Object} Pattern
 * @property {number[]} activeSteps
 * @property {number[]} lowVelocitySteps
 * @property {Object<number, string>} pitchSteps
 * @property {number} period
 * @property {number[]} [accentSteps] VMU-244b: only when a generated line has accents
 * @property {number[]} [slideSteps] VMU-244b: only when it has slides
 * @property {"key"} [pitchRef] VMU-244b: the line's pitches are above the key
 */

/** @returns {Pattern} the first `period` cells as a pattern */
function patternOf(cells, period) {
  /** @type {Pattern} */
  const pattern = { activeSteps: [], lowVelocitySteps: [], pitchSteps: {}, period };
  for (let step = 0; step < period; step++) {
    const cell = cells[step];
    if (!cell) continue;
    pattern.activeSteps.push(step);
    if (cell.vel === "ghost") pattern.lowVelocitySteps.push(step);
    if (cell.vel === "accent") (pattern.accentSteps ??= []).push(step);
    if (cell.slide) (pattern.slideSteps ??= []).push(step);
    if (cell.ref === "key") pattern.pitchRef = "key";
    if (cell.pitch) pattern.pitchSteps[step] = cell.pitch;
  }
  return pattern;
}

/** The pattern as the cells it fills over `length` steps. */
function cellsOf(pattern, length) {
  return Array.from({ length }, (_, step) => {
    const at = step % pattern.period;
    if (!pattern.activeSteps.includes(at)) return null;
    /** @type {import("./timeline").TimelineCell} */
    const cell = { vel: pattern.accentSteps?.includes(at) ? "accent" : pattern.lowVelocitySteps.includes(at) ? "ghost" : "normal" };
    if (pattern.pitchSteps[at]) cell.pitch = pattern.pitchSteps[at];
    if (pattern.slideSteps?.includes(at)) cell.slide = true;
    if (pattern.pitchRef === "key") cell.ref = "key";
    return cell;
  });
}

/**
 * Décaler: the pattern rotated inside its period by `n` steps (positive =
 * later, wrapping round).
 *
 * @param {Pattern} pattern
 * @param {number} n
 * @returns {Pattern}
 */
export function rotatePattern(pattern, n) {
  const { period } = pattern;
  const shift = ((Math.trunc(n) % period) + period) % period;
  if (shift === 0) return pattern;
  /** @type {Pattern} */
  const next = { activeSteps: [], lowVelocitySteps: [], pitchSteps: {}, period };
  const move = (step) => (step + shift) % period;
  next.activeSteps = pattern.activeSteps.map(move).sort((a, b) => a - b);
  next.lowVelocitySteps = pattern.lowVelocitySteps.map(move).sort((a, b) => a - b);
  for (const [step, pitch] of Object.entries(pattern.pitchSteps)) next.pitchSteps[move(Number(step))] = pitch;
  if (pattern.accentSteps) next.accentSteps = pattern.accentSteps.map(move).sort((a, b) => a - b);
  if (pattern.slideSteps) next.slideSteps = pattern.slideSteps.map(move).sort((a, b) => a - b);
  if (pattern.pitchRef) next.pitchRef = pattern.pitchRef;
  return next;
}

/**
 * Doubler: the first half of the pattern repeated over its second half.
 *
 * @param {Pattern} pattern
 * @returns {Pattern}
 */
export function doublePattern(pattern) {
  const half = pattern.period / 2;
  const first = (steps) => steps.filter((step) => step < half);
  const both = (steps) => [...first(steps), ...first(steps).map((step) => step + half)];
  /** @type {Pattern} */
  const next = { activeSteps: both(pattern.activeSteps), lowVelocitySteps: both(pattern.lowVelocitySteps), pitchSteps: {}, period: pattern.period };
  for (const [step, pitch] of Object.entries(pattern.pitchSteps)) {
    if (Number(step) < half) {
      next.pitchSteps[Number(step)] = pitch;
      next.pitchSteps[Number(step) + half] = pitch;
    }
  }
  if (pattern.accentSteps) next.accentSteps = both(pattern.accentSteps);
  if (pattern.slideSteps) next.slideSteps = both(pattern.slideSteps);
  if (pattern.pitchRef) next.pitchRef = pattern.pitchRef;
  return next;
}

/**
 * @typedef {Object} OverridePatch the Studio's overrides a pattern becomes
 * @property {Object<string, any>} [customDrums] track name -> pattern
 * @property {any} [suggestedBassTrack]
 * @property {any} [customRhythm]
 */

/**
 * Writes `cells`' pattern into the override that holds the track.
 *
 * @param {import("./timeline").TimelineTrack} track
 * @param {Pattern} pattern
 * @returns {OverridePatch|null} null for a track no override can hold
 */
function overrideFor(track, pattern) {
  const cycle = pattern.period === STEPS_PER_MEASURE ? {} : { cycleLength: pattern.period };
  if (DRUM_ROLES.includes(track.role)) {
    const value = pattern.period === STEPS_PER_MEASURE ? pattern.activeSteps : { activeSteps: pattern.activeSteps, cycleLength: pattern.period };
    return { customDrums: { [track.name]: value } };
  }
  if (track.role === "chordHits") {
    return { customRhythm: pattern.period === STEPS_PER_MEASURE ? pattern.activeSteps : { activeSteps: pattern.activeSteps, cycleLength: pattern.period } };
  }
  if (track.role === "bass" && track.name === "Bass") {
    return {
      suggestedBassTrack: {
        name: "Bass",
        activeSteps: pattern.activeSteps,
        lowVelocitySteps: pattern.lowVelocitySteps,
        pitchSteps: pattern.pitchSteps,
        // VMU-244b: a generated line keeps what it is in the cells it becomes.
        ...(pattern.accentSteps ? { accentSteps: pattern.accentSteps } : null),
        ...(pattern.slideSteps ? { slideSteps: pattern.slideSteps } : null),
        ...(pattern.pitchRef ? { pitchRef: pattern.pitchRef } : null),
        ...(track.leadingTone === false ? { leadingTone: false } : null),
        ...(track.velocityProfile === "td3" ? { velocityProfile: "td3" } : null),
        ...cycle,
      },
    };
  }
  return null;
}

/** @param {OverridePatch} into @param {OverridePatch|null} patch */
function mergePatch(into, patch) {
  if (!patch) return into;
  return {
    ...into,
    ...(patch.customDrums ? { customDrums: { ...(into.customDrums || {}), ...patch.customDrums } } : null),
    ...(patch.suggestedBassTrack ? { suggestedBassTrack: patch.suggestedBassTrack } : null),
    ...(patch.customRhythm ? { customRhythm: patch.customRhythm } : null),
  };
}

/**
 * Décaler / Doubler on a scope of the source document: each track's pattern
 * mapped, written as overrides. Empty when nothing would change.
 *
 * @param {import("./timeline").TimelineDoc} source the style with its overrides
 * @param {string|null} scope a track id, or null for every track that varies
 * @param {(pattern: Pattern) => Pattern} transform
 * @returns {OverridePatch}
 */
export function tracksPatch(source, scope, transform) {
  const window = loopSteps(source);
  /** @type {OverridePatch} */
  let patch = {};
  for (const track of scopeTracks(source, scope)) {
    const withVelocity = track.role === "bass";
    const period = loopPeriod(track.steps, window, withVelocity);
    const before = patternOf(track.steps, period);
    const after = transform(before);
    if (after === before) continue;
    const cells = cellsOf(after, window);
    if (cells.every((cell, step) => (withVelocity ? sameCell(cell, track.steps[step] ?? null) : !cell === !track.steps[step]))) continue;
    patch = mergePatch(patch, overrideFor(track, after));
  }
  return patch;
}

/**
 * Figer: the overrides that reproduce Varier's output, and Varier's neutral
 * settings (generate/contract.js materialize).
 *
 * `context.source` is the chain's source document: a track is written when its
 * output differs from the SOURCE's, so the thinning of an upstream chance (in
 * `doc`, not in the source) is baked in with the variation.
 *
 * @param {import("./timeline").TimelineDoc} doc the stage's input
 * @param {VarySettings} settings
 * @param {{ seed: number, source?: import("./timeline").TimelineDoc }} context
 * @returns {{ overrides: OverridePatch, settings: VarySettings }}
 */
export function materializeVary(doc, settings, context) {
  const { doc: output } = applyVary(doc, settings, context.seed);
  const source = context.source ?? doc;
  /** @type {OverridePatch} */
  let patch = {};
  output.tracks.forEach((track, index) => {
    // VMU-224: an arpeggiated row's hits are kept by the arpeggio (its
    // `afterFreeze`), not written as the chord rhythm.
    if (arpeggioStrideOf(track)) return;
    const before = source.tracks[index];
    const same = before && track.steps.every((cell, step) => sameCell(cell, before.steps[step] ?? null));
    if (same) return;
    const withVelocity = track.role === "bass" || track.role === "chordHits";
    const period = loopPeriod(track.steps, MAX_STEPS, withVelocity);
    patch = mergePatch(patch, overrideFor(track, patternOf(track.steps, period)));
  });
  return { overrides: patch, settings: { ...settings, amount: 0 } };
}
