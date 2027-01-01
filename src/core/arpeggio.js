// @ts-check
/**
 * arpeggio.js — VMU-224: the chords of the loop played one note at a time, in a
 * named pattern. Ideas only, written from scratch. (audio/arpeggio.js is
 * something else: the rising arpeggio of a clicked chord.)
 *
 * A generator (core/generate/generators.js `arpeggioGenerator`) marks the
 * played document and fills the chord row at the chosen speed; dispatch.js then
 * plays ONE note of the chord on each hit, chosen by `arpeggioIndex`. The
 * notes themselves are the ones the loop gives the chord (chainedChords.js
 * `chordPitches`), so « Enchaînés » and « Octave des accords » apply.
 *
 * Which note. It depends only on the hit's distance from the chord's first
 * step, in hits of the chosen speed — never on how many hits sounded before it:
 * a hit removed (density, Varier) does not shift the notes after it. The
 * pattern restarts at each chord. Over n notes, counted from the lowest:
 *
 *   up       0 … n-1
 *   down     n-1 … 0
 *   upDown   0 … n-1 … 1 (the ends once)
 *   broken   0 … n-1, 1, 2: « lowest, then low, middle, high, low, middle »
 *            with 4 notes; 0 1 2 1 2 with 3. Under 3 notes: up.
 *   random   one shuffle of the n notes after another, from the Studio's seed:
 *            every note sounds once per round, never twice in a row. The same
 *            shape on every chord of the same size.
 *
 * FIGER. Varier can vary the chord row and the chance can thin it; Figer must
 * keep those hits. They are kept here, in the settings (`frozen`), not in the
 * chord rhythm: turning the arpeggio off still gives back the loop's own
 * chord rhythm (silence, on a style that has none).
 *
 * Pure: no Tone, no React, no clock, no Math.random.
 *
 * @module core/arpeggio
 */
import { createRng } from "./random";
import { MAX_STEPS, STEPS_PER_MEASURE } from "./timeline";

/** The patterns, in the order the control shows them. */
export const ARPEGGIO_PATTERNS = Object.freeze(["up", "down", "upDown", "broken", "random"]);

/** The speeds: eighths and sixteenths. */
export const ARPEGGIO_SPEEDS = Object.freeze([8, 16]);

/**
 * @typedef {Object} ArpeggioSettings
 * @property {boolean} on
 * @property {string} pattern one of ARPEGGIO_PATTERNS
 * @property {number} speed one of ARPEGGIO_SPEEDS
 * @property {{ cells: boolean[], measures: number }|null} frozen the hits Figer
 *   kept, one per absolute step, and the window they were frozen in
 */

/** @returns {ArpeggioSettings} */
export function emptyArpeggio() {
  return { on: false, pattern: "up", speed: 8, frozen: null };
}

/** Steps between two notes. @param {number} speed */
export function arpeggioStride(speed) {
  return speed === 16 ? 1 : 2;
}

/**
 * The settings after a change from the control. The SAME object when nothing
 * changes. Another speed, or off, drops the frozen hits.
 *
 * @param {ArpeggioSettings} settings
 * @param {Partial<ArpeggioSettings>} change
 * @returns {ArpeggioSettings}
 */
export function withArpeggio(settings, change) {
  const next = { ...settings, ...change };
  if (next.on === settings.on && next.pattern === settings.pattern && next.speed === settings.speed) return settings;
  if (!next.on || next.speed !== settings.speed) next.frozen = null;
  return next;
}

/** @type {Map<string, number[]>} a round's shuffle, by seed, size and round */
const rounds = new Map();

/** One shuffle of 0 … count-1, which does not start on the note the round before ended on. */
function randomRound(seed, count, round) {
  const key = `${seed}:${count}:${round}`;
  let order = rounds.get(key);
  if (order) return order;
  const draw = (/** @type {number} */ r) =>
    createRng(seed)
      .fork(`arpeggio:${count}:${r}`)
      .shuffle(Array.from({ length: count }, (_, i) => i));
  order = draw(round);
  // With 3 notes or more, swapping the first two leaves the last one in place:
  // the round before ends where its own draw ends.
  if (round > 0 && count > 2 && order[0] === draw(round - 1)[count - 1]) [order[0], order[1]] = [order[1], order[0]];
  if (rounds.size > 512) rounds.clear();
  rounds.set(key, order);
  return order;
}

/**
 * Which note of a chord (0 = the lowest) the hit at `position` plays.
 *
 * @param {string} pattern
 * @param {number} position hits of the speed since the chord's first step
 * @param {number} count how many notes the chord has
 * @param {number} [seed] the Studio's seed, for "random"
 * @returns {number}
 */
export function arpeggioIndex(pattern, position, count, seed = 0) {
  if (count <= 1) return 0;
  if (pattern === "down") return count - 1 - (position % count);
  if (pattern === "upDown") {
    const period = 2 * count - 2;
    const at = position % period;
    return at < count ? at : period - at;
  }
  if (pattern === "broken" && count >= 3) {
    const at = position % (count + 2);
    return at < count ? at : at - count + 1;
  }
  if (pattern === "random") return randomRound(seed, count, Math.floor(position / count))[position % count];
  return position % count;
}

/** Whether a hit falls on step `step` when nothing was frozen. */
const onGrid = (/** @type {number} */ step, /** @type {number} */ stride) => step % stride === 0;

/**
 * The document with its chords arpeggiated: `doc.arpeggio` says which note
 * (dispatch.js), and the chord row holds one hit per note, marked
 * `arpeggiated` (its steps between two notes) for the chance, Varier, the grid
 * and the export. The very same document when off.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {ArpeggioSettings} settings
 * @param {number} seed
 * @returns {import("./timeline").TimelineDoc}
 */
export function applyArpeggio(doc, settings, seed) {
  if (!settings?.on) return doc;
  const stride = arpeggioStride(settings.speed);
  const { frozen } = settings;
  const tracks = doc.tracks.map((track) => {
    if (track.role !== "chordHits") return track;
    const steps = Array.from({ length: MAX_STEPS }, (_, step) =>
      (frozen ? frozen.cells[step] : onGrid(step, stride)) ? /** @type {import("./timeline").TimelineCell} */ ({ vel: "normal", len: stride }) : null,
    );
    return { ...track, steps, arpeggiated: stride };
  });
  return {
    ...doc,
    ...(frozen ? { lengthMeasures: Math.max(doc.lengthMeasures, frozen.measures) } : null),
    tracks,
    .../** @type {object} */ ({ arpeggio: { pattern: settings.pattern, stride, seed } }),
  };
}

/**
 * The settings once a later generator froze the loop: the hits of the frozen
 * output are kept when they are not the plain grid.
 *
 * @param {ArpeggioSettings} settings
 * @param {import("./timeline").TimelineDoc} output the frozen generator's output
 * @returns {ArpeggioSettings}
 */
export function arpeggioAfterFreeze(settings, output) {
  if (!settings?.on) return settings;
  const row = output.tracks.find((track) => track.role === "chordHits");
  if (!row) return settings;
  const stride = arpeggioStride(settings.speed);
  const cells = Array.from({ length: MAX_STEPS }, (_, step) => Boolean(row.steps[step]));
  const windowSteps = output.lengthMeasures * STEPS_PER_MEASURE;
  if (cells.every((hit, step) => step >= windowSteps || hit === onGrid(step, stride))) return settings;
  return { ...settings, frozen: { cells, measures: output.lengthMeasures } };
}
