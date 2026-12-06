// @ts-check
/**
 * degreePitch.js — VMU-257: a cell's `pitch` written as a degree of its chord.
 *
 * "A melody that spins" (Math & Rythmes) used to write note names ("C3"),
 * played as written whatever the chord. It now writes `deg:N` (N = 1..8): the
 * note is the Nth degree above the root of the chord that covers the cell, so
 * the line follows the progression and the key. The existing interval labels
 * ("R", "3", "b3", "8va"…) keep their fixed meaning (core/theory.js
 * PITCH_MAP); the prefix is what tells the two apart ("3" is a major third
 * above the root, "deg:3" is *this chord's* third).
 *
 * Which semitone a degree is, above the chord's root (decided here, VMU-257):
 *   1 -> 0, 8 -> 12 (the octave).
 *   3, 5, 7 (and 2, 4, 6) -> the chord's own note of that degree when it has
 *   one: the third is 4 on C, 3 on Am; the fifth 7 (6 on a diminished chord,
 *   8 on an augmented one); the seventh 11 on a maj7, 10 on a 7 / m7 / m7b5,
 *   9 on a dim7.
 *   Otherwise (a triad has no seventh, a sus chord no third) -> the diatonic
 *   note of the document's key at that degree above the chord's root: the
 *   major interval when the key has it, else the minor one. So the seventh of
 *   a plain C is B in C major, the seventh of G is F (G7) and of Am is G; the
 *   seventh of Bdim is A. With no key: the minor seventh (10), the major
 *   interval for the other degrees.
 *
 * Pure: no Tone, no React.
 */

import { SCALES, resolveChordSemitones } from "../core/theory";
import { realizeNote } from "../core/noteEngine";

/** The prefix of a degree pitch. */
export const DEGREE_PREFIX = "deg:";

/** The degrees the isorhythm offers: 1 to 7 of the chord, plus the octave. */
export const DEGREES = [1, 2, 3, 4, 5, 6, 7, 8];

/** Candidate semitones above the root, in order of preference, per degree. */
const CANDIDATES = {
  2: [2, 1],
  3: [4, 3],
  4: [5, 6],
  5: [7, 6, 8],
  6: [9, 8],
  7: [11, 10, 9],
};

/** The pitch string for degree `n`. */
export function degreePitch(n) {
  return `${DEGREE_PREFIX}${n}`;
}

/**
 * @param {string|undefined} pitch
 * @returns {number|null} the degree (1..8), or null when `pitch` is not one.
 */
export function parseDegreePitch(pitch) {
  if (typeof pitch !== "string" || !pitch.startsWith(DEGREE_PREFIX)) return null;
  const n = Number(pitch.slice(DEGREE_PREFIX.length));
  return Number.isInteger(n) && n >= 1 && n <= 8 ? n : null;
}

/** Pitch classes (0-11) of the key's scale, or null without a (known) key. */
function keyPitchClasses(key) {
  const scale = key ? SCALES[key.scaleKey] : null;
  if (!scale) return null;
  const pcs = new Set();
  let pc = ((key.rootValue % 12) + 12) % 12;
  pcs.add(pc);
  for (const interval of scale.intervals) {
    pc = (pc + interval) % 12;
    pcs.add(pc);
  }
  return pcs;
}

/**
 * The semitones above the chord's root that degree `n` is.
 *
 * @param {string} chordType a dictionary type ("chord_minor", …)
 * @param {number} chordRootPc 0-11
 * @param {number} n degree, 1..8
 * @param {{ rootValue: number, scaleKey: string }|null} [key]
 * @returns {number}
 */
export function degreeSemitones(chordType, chordRootPc, n, key = null) {
  if (n <= 1) return 0;
  if (n >= 8) return 12;
  const candidates = CANDIDATES[n];
  const chordTones = (resolveChordSemitones(chordType)?.semitones || [0, 4, 7]).map((s) => s % 12);
  const own = candidates.find((s) => chordTones.includes(s));
  if (own !== undefined) return own;
  const pcs = keyPitchClasses(key);
  if (pcs) {
    const diatonic = candidates.find((s) => pcs.has((chordRootPc + s) % 12));
    if (diatonic !== undefined) return diatonic;
  }
  return n === 7 ? 10 : candidates[0];
}

/**
 * MIDI of degree `n` of `chord`, in `octave` (C4 = 60).
 *
 * @param {{ type: string, rootPc: number }} chord
 * @param {number} n
 * @param {number} octave
 * @param {{ rootValue: number, scaleKey: string }|null} [key]
 * @returns {number}
 */
export function degreeMidi(chord, n, octave, key = null) {
  return realizeNote(chord.rootPc % 12, octave) + degreeSemitones(chord.type, chord.rootPc % 12, n, key);
}

/** What a row cell shows for a pitch: the degree number, or the label as is. */
export function pitchDisplayLabel(pitch) {
  const n = parseDegreePitch(pitch);
  return n === null ? pitch : String(n);
}
