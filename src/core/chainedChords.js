// @ts-check
/**
 * chainedChords.js — « Enchaînés » (VMU-274): the chords of a loop placed so
 * that their notes move as little as possible. Same notes, another order.
 *
 * The path:
 *   - the first chord is in root position, where the loop plays it today;
 *   - every other chord takes one inversion, and the path chosen is the
 *     cheapest over the CLOSED loop: the step back to the first chord counts.
 *     Exact (dynamic programming over every candidate), not chord by chord;
 *   - a chord's candidates are its inversions that lie between 7 semitones
 *     under and 16 above the first chord's lowest note.
 *
 * The distance between two voicings pairs their notes from the lowest up and
 * adds the semitones each pair moves. Between a chord of 3 notes and one of 4,
 * only the 3 lowest of each are paired: the top note of the fourth does not
 * count (it is set anyway by the inversion the three lower ones choose). This
 * is the distance the announced totals over the 27 styles are measured with.
 *
 * Ties go to the first candidate in the order "which note of the chord is at
 * the bottom (root, third, …), then lowest first", which only depends on the
 * intervals: transposing the loop moves every note by the same amount.
 *
 * Pure: no Tone, no React, no clock, no randomness.
 *
 * @module core/chainedChords
 */
import { realizeChord } from "./noteEngine";
import { resolveChordSemitones } from "./theory";
import { chordsInWindow, loopSteps } from "./timeline";

/** The octave the path is computed in; « Octave des accords » shifts it whole. */
const BASE_OCTAVE = 4;
const REACH_DOWN = 7;
const REACH_UP = 16;

/** @param {string} type a chord type of the document */
export function chordSemitones(type) {
  return resolveChordSemitones(type)?.semitones || [0, 4, 7];
}

/**
 * The semitones two voicings are apart, note by note from the lowest.
 *
 * @param {number[]} a ascending MIDI pitches
 * @param {number[]} b ascending MIDI pitches
 */
export function voicingDistance(a, b) {
  let total = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) total += Math.abs(a[i] - b[i]);
  return total;
}

/**
 * The voicings of a chord near `anchor`, in the order ties are settled in.
 *
 * @param {{ rootPc: number, type: string }} chord
 * @param {number} anchor the lowest note of the loop's first chord
 * @returns {number[][]}
 */
function candidates(chord, anchor) {
  const pcs = chordSemitones(chord.type).map((s) => (chord.rootPc + s) % 12);
  const voicingsUpTo = (/** @type {number} */ lowest, /** @type {number} */ highest) => {
    const out = [];
    for (let k = 0; k < pcs.length; k++) {
      for (let low = anchor - REACH_DOWN; low <= lowest; low++) {
        if (low % 12 !== pcs[k]) continue;
        const voicing = [low];
        for (let i = 1; i < pcs.length; i++) {
          let pitch = voicing[i - 1] + 1;
          while (pitch % 12 !== pcs[(k + i) % pcs.length]) pitch++;
          voicing.push(pitch);
        }
        if (voicing[voicing.length - 1] <= highest) out.push(voicing);
      }
    }
    return out;
  };
  const near = voicingsUpTo(anchor + REACH_UP, anchor + REACH_UP);
  // A chord too wide to fit the reach: each of its inversions, one octave of lows.
  return near.length > 0 ? near : voicingsUpTo(anchor - REACH_DOWN + 11, Infinity);
}

/**
 * The voicing of every chord of a closed loop.
 *
 * @param {ReadonlyArray<{ rootPc: number, type: string }>} chords in loop order
 * @returns {number[][]} MIDI pitches (C4 = 60), ascending, one list per chord
 */
export function chainedPath(chords) {
  if (chords.length === 0) return [];
  const first = realizeChord(chords[0].rootPc, chordSemitones(chords[0].type), BASE_OCTAVE);
  if (chords.length === 1) return [first];
  const options = [[first], ...chords.slice(1).map((chord) => candidates(chord, first[0]))];

  // toEnd[i][a]: the cheapest way from option a of chord i round to the first.
  /** @type {number[][]} */
  const toEnd = new Array(chords.length);
  toEnd[chords.length - 1] = options[chords.length - 1].map((v) => voicingDistance(v, first));
  for (let i = chords.length - 2; i >= 1; i--) {
    toEnd[i] = options[i].map((v) => Math.min(...options[i + 1].map((next, b) => voicingDistance(v, next) + toEnd[i + 1][b])));
  }

  const path = [first];
  for (let i = 1; i < chords.length; i++) {
    let best = 0;
    let cost = Infinity;
    options[i].forEach((v, a) => {
      const total = voicingDistance(path[i - 1], v) + toEnd[i][a];
      if (total < cost) {
        cost = total;
        best = a;
      }
    });
    path.push(options[i][best]);
  }
  return path;
}

/** @type {WeakMap<object, Map<number, number[][]>>} by the chords list, then the window's length */
const paths = new WeakMap();

/**
 * The path of the loop a document plays, computed once: playback asks on
 * every step.
 *
 * @param {import("./timeline").TimelineDoc} doc
 */
function loopPath(doc) {
  let byWindow = paths.get(doc.chords);
  if (!byWindow) paths.set(doc.chords, (byWindow = new Map()));
  const steps = loopSteps(doc);
  let path = byWindow.get(steps);
  if (!path) byWindow.set(steps, (path = chainedPath(chordsInWindow(doc).map((span) => span.chord))));
  return path;
}

/**
 * The notes the chord at `index` of a document's loop plays: its place on the
 * path when the document is chained, root position otherwise (and for a chord
 * past the loop's end).
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {number} index the chord's place in `doc.chords`
 * @param {number} [octaveOffset] Studio "Octave des accords"
 * @returns {number[]} MIDI pitches, a new array
 */
export function chordPitches(doc, index, octaveOffset = 0) {
  const offset = octaveOffset || 0;
  const chained = /** @type {{ chainedChords?: boolean }} */ (doc).chainedChords ? loopPath(doc)[index] : null;
  if (chained) return chained.map((pitch) => pitch + 12 * offset);
  const chord = doc.chords[index];
  return realizeChord(chord.rootPc, chordSemitones(chord.type), BASE_OCTAVE + offset);
}
