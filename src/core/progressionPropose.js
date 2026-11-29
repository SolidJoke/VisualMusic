// @ts-check
/**
 * progressionPropose.js — help with the chords (VMU-127, lot 2; features F10
 * and F11 of the design study of 2026-11-11).
 *
 *   proposeProgression  a whole progression, drawn from a seed (F10);
 *   chordVariants       the relative and the mediant of a chord (F10);
 *   strengthenCadence   a stronger way back to the start (F11), and
 *   cadenceKinds        the kinds that apply to a progression.
 *
 * Every function here is pure: it reads the key and the edited list of lot 1
 * (progressionEdit.js, `{ nns, durationSteps }`) and returns a new list — or,
 * for strengthenCadence, the VERY SAME list when the kind does not apply, the
 * identity rule of progressionEdit.js. No React, no Tone, no clock, no
 * Math.random: the only randomness is the seed handed in (core/random.js).
 *
 * WHY FUNCTIONS, NOT GENERATORS (generate/contract.js). A generator is a
 * transformation that keeps running: its output exists only while its
 * settings do, and the chain re-applies it on every change of the document.
 * A proposal is the opposite: one gesture whose result the user then owns and
 * edits chord by chord. So its result is written as an edit of the existing
 * "progression" generator (useStudioMode editChords), which gives the undo
 * history, "hear the original", the export and the probes for free, and
 * re-drawing the Studio's seed (the chance, VMU-221) never re-draws the
 * chords under the user's feet.
 *
 * THE KEY. A key is `{ rootValue, scaleKey }` (timeline.js TimelineKey).
 * Chords are worked out in semitones above the tonic, then written back as a
 * degree ("6-", "b7", "57") that theory.js generateChordsFromNNS reads back as
 * the same root and type — a chord no degree names is never proposed.
 * "In the key" means: the three notes of the triad belong to the key's
 * 7-note scale. A key of another size (pentatonic, blues, whole tone) is read
 * through its parent scale: the major scale when it holds a major third, the
 * natural minor otherwise.
 *
 * THE WEIGHTS (F10) are written for this module from one rule — a root that
 * moves by a fourth or a fifth is the strongest move, by a third fairly
 * strong, by a second medium, by a tritone very weak — and are proposals to
 * be tuned by ear (design study, "Questions"), not measured values.
 *
 * @module core/progressionPropose
 */
import { CHORDS, generateChordsFromNNS, getScaleNotes, resolveNnsToChordType } from "./theory";
import { createRng } from "./random";
import { STEPS_PER_MEASURE } from "./timeline";

const HALF = STEPS_PER_MEASURE / 2;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const NATURAL_MINOR = [0, 2, 3, 5, 7, 8, 10];

/** @param {number} n */
const mod12 = (n) => ((n % 12) + 12) % 12;

/** The mark after the degree, by chord type (the Studio's own spelling). */
const MARK = {
  chord_major: "",
  chord_minor: "-",
  chord_dim: "°",
  chord_aug: "+",
  chord_7: "7",
  chord_m7: "m7",
  chord_m7b5: "m7b5",
};

/** Triad quality by its third and fifth above the root. */
const TRIAD_BY_INTERVALS = { "4,7": "chord_major", "3,7": "chord_minor", "3,6": "chord_dim", "4,8": "chord_aug" };

const MAJOR_FAMILY = ["chord_major", "chord_7", "chord_maj7", "chord_9", "chord_add9"];
const MINOR_FAMILY = ["chord_minor", "chord_m7", "chord_m9"];

/**
 * A chord worked out against the tonic.
 *
 * @typedef {Object} KeyChord
 * @property {number} interval the root, in semitones above the tonic (0-11)
 * @property {string} type a CHORDS key
 * @property {string} nns its degree, as the Studio writes it
 * @property {boolean} borrowed whether it is outside the key
 */

/** @param {import("./timeline").TimelineKey} key @returns {number[]} the scale, in semitones above the tonic */
function scaleIntervals(key) {
  return getScaleNotes(key.rootValue, key.scaleKey).map((/** @type {any} */ note) => mod12(note.value - key.rootValue));
}

/**
 * The key's 7-note scale (see "THE KEY" above).
 *
 * @param {import("./timeline").TimelineKey} key
 * @returns {number[]}
 */
export function parentScale(key) {
  const own = scaleIntervals(key);
  if (own.length === 7) return own;
  return own.includes(4) ? MAJOR : NATURAL_MINOR;
}

/** @param {import("./timeline").TimelineKey} key whether the tonic triad is major */
export function isMajorKey(key) {
  return parentScale(key).includes(4) && parentScale(key)[2] === 4;
}

/**
 * The degree that names `interval` with `type` in the key, read back by
 * generateChordsFromNNS as that very chord; null when none does.
 *
 * @param {import("./timeline").TimelineKey} key
 * @param {number} interval
 * @param {string} type
 * @returns {string|null}
 */
export function degreeLabel(key, interval, type) {
  const mark = MARK[/** @type {keyof MARK} */ (type)];
  if (mark === undefined) return null;
  const own = scaleIntervals(key);
  const labels = [];
  const index = own.indexOf(mod12(interval));
  if (index >= 0 && index < 7) labels.push(`${index + 1}`);
  // The mode's own degree first, then flats, then sharps: a borrowed chord
  // reads ♭VII / ♭VI, as a beginner learns it, never ♯VI / ♯V.
  for (let d = 0; d < 7; d++) if (mod12(MAJOR[d] - 1) === mod12(interval)) labels.push(`b${d + 1}`);
  for (let d = 0; d < 7; d++) if (mod12(MAJOR[d] + 1) === mod12(interval)) labels.push(`#${d + 1}`);
  for (const degree of labels) {
    const nns = `${degree}${mark}`;
    const decoded = decodeChord(key, nns);
    if (decoded && decoded.interval === mod12(interval) && decoded.type === type) return nns;
  }
  return null;
}

/**
 * A degree, read in the key: its root above the tonic and its type.
 *
 * @param {import("./timeline").TimelineKey} key
 * @param {string} nns
 * @returns {{ interval: number, type: string }|null}
 */
export function decodeChord(key, nns) {
  if (typeof nns !== "string" || nns === "") return null;
  const [chord] = generateChordsFromNNS(key.rootValue, key.scaleKey, [nns]);
  if (!chord?.rootNote) return null;
  return { interval: mod12(chord.rootNote.value - key.rootValue), type: resolveNnsToChordType(nns) };
}

/** @param {number} interval @param {string} type @returns {number[]} the notes, above the tonic */
export function chordNotes(interval, type) {
  const semitones = CHORDS[/** @type {keyof CHORDS} */ (type)]?.semitones ?? [0, 4, 7];
  return semitones.map((/** @type {number} */ s) => mod12(interval + s));
}

/** @param {import("./timeline").TimelineKey} key @param {number} interval @param {string} type */
export function isInKey(key, interval, type) {
  const scale = parentScale(key);
  return chordNotes(interval, type).every((note) => scale.includes(note));
}

/**
 * F11's guard: every note of the chord is in the key's own scale, or one
 * semitone away from one of its notes.
 *
 * @param {import("./timeline").TimelineKey} key
 * @param {number} interval
 * @param {string} type
 */
export function withinSemitoneOfScale(key, interval, type) {
  const scale = scaleIntervals(key);
  return chordNotes(interval, type).every((note) => scale.some((s) => Math.min(mod12(note - s), mod12(s - note)) <= 1));
}

/**
 * The triads of the key (degree by degree of its 7-note scale), plus, with
 * `borrow`, the major and minor triads of the parallel key (major ↔ natural
 * minor) that are not already there — ♭III, iv, ♭VI, ♭VII in a major key;
 * IV, V in a minor one. The augmented triad is left out; a chord no degree
 * names is left out.
 *
 * @param {import("./timeline").TimelineKey} key
 * @param {{ borrow?: boolean }} [options]
 * @returns {KeyChord[]}
 */
export function keyChords(key, { borrow = false } = {}) {
  /** @type {KeyChord[]} */
  const out = [];
  /** @param {number[]} scale @param {boolean} borrowed */
  const add = (scale, borrowed) => {
    scale.forEach((root, i) => {
      const third = mod12(scale[(i + 2) % 7] - root);
      const fifth = mod12(scale[(i + 4) % 7] - root);
      const type = TRIAD_BY_INTERVALS[/** @type {"4,7"} */ (`${third},${fifth}`)];
      if (!type || type === "chord_aug") return;
      if (borrowed && (type === "chord_dim" || root === 0)) return;
      if (out.some((c) => c.interval === root && c.type === type)) return;
      const nns = degreeLabel(key, root, type);
      if (nns) out.push({ interval: root, type, nns, borrowed });
    });
  };
  const parent = parentScale(key);
  add(parent, false);
  if (borrow) add(isMajorKey(key) ? NATURAL_MINOR : MAJOR, true);
  return out;
}

/**
 * How strongly a root moves to another (F10's rule).
 *
 * @param {number} from @param {number} to
 */
export function motionWeight(from, to) {
  const step = Math.min(mod12(to - from), mod12(from - to));
  if (step === 5) return 6; // a fourth or a fifth
  if (step === 3 || step === 4) return 4; // a third
  if (step === 1 || step === 2) return 2; // a second
  if (step === 6) return 0.2; // the tritone
  return 0; // the same root
}

/**
 * How much the LAST chord is favoured: V and IV, and — only with borrowing —
 * ♭VII and ♭VI.
 *
 * @param {KeyChord} chord @param {boolean} borrow
 */
function arrivalBoost(chord, borrow) {
  if (chord.interval === 7) return 4;
  if (chord.interval === 5) return 3;
  if (borrow && chord.interval === 10) return 2.5;
  if (borrow && chord.interval === 8) return 2;
  return 1;
}

/** @param {KeyChord} a @param {KeyChord} b */
const sameChord = (a, b) => a.interval === b.interval && a.type === b.type;

/**
 * A progression for the key, drawn from `seed` (F10, "Proposer"). It starts
 * on the tonic, never plays the same chord twice in a row and — unless
 * `endOnTonic` — does not end on the tonic, so that the loop's return to the
 * start is the arrival. One chord a measure; a 1-measure length holds two
 * half-measure chords (a lone tonic could not lead anywhere); see below for
 * `endOnTonic` on short lengths.
 *
 * @param {Object} options
 * @param {import("./timeline").TimelineKey} options.key
 * @param {number} options.length measures: 1, 2, 4 or 8
 * @param {number|string} options.seed
 * @param {boolean} [options.endOnTonic]
 * @param {boolean} [options.borrow] chords of the parallel key allowed (off by default)
 * @returns {import("./progressionEdit").EditedChord[]}
 */
export function proposeProgression({ key, length, seed, endOnTonic = false, borrow = false }) {
  const pool = keyChords(key, { borrow });
  const tonic = pool.find((c) => c.interval === 0 && !c.borrowed) ?? pool[0];
  // Two chords cannot start AND end on the tonic without repeating it: a
  // 2-measure loop ending home is four half measures; a 1-measure one cannot
  // end home at all (endOnTonic is ignored there).
  const home = endOnTonic && length > 1;
  const halves = length <= 1 || (home && length === 2);
  const count = halves ? length * 2 : length;
  const durationSteps = halves ? HALF : STEPS_PER_MEASURE;
  const rng = createRng(`propose:${seed}`);
  const chosen = [tonic];
  for (let i = 1; i < count; i++) {
    const prev = chosen[i - 1];
    const last = i === count - 1;
    if (last && home) {
      chosen.push(tonic);
      break;
    }
    const candidates = pool.filter((c) => {
      if (sameChord(c, prev)) return false;
      if (last && c.interval === 0) return false; // the arrival is the loop's return
      if (home && i === count - 2 && c.interval === 0) return false; // the tonic follows
      return true;
    });
    const weights = candidates.map(
      (c) =>
        Math.max(motionWeight(prev.interval, c.interval), 0.5) *
        (c.type === "chord_dim" ? 0.3 : 1) *
        (c.borrowed ? 0.6 : 1) *
        (last ? arrivalBoost(c, borrow) : 1),
    );
    const total = weights.reduce((sum, w) => sum + w, 0);
    let r = rng.next() * total;
    let pick = candidates[candidates.length - 1];
    for (let k = 0; k < candidates.length; k++) {
      r -= weights[k];
      if (r < 0) {
        pick = candidates[k];
        break;
      }
    }
    chosen.push(pick);
  }
  return chosen.map((c) => ({ nns: c.nns, durationSteps }));
}

/**
 * A variant of a chord (F10, "Variante de cet accord"): its relative and its
 * mediant, at most two. A major chord on r gives the minor chords on r + 9
 * (relative) and r + 4 (mediant); a minor chord on r the major chords on
 * r + 3 (relative) and r + 8 (mediant). Each shares two notes with the
 * chord. Only chords of the key, unless `borrow`. Other types (diminished,
 * suspended…) have none.
 *
 * @param {string} nns the chord, as a degree of the key
 * @param {import("./timeline").TimelineKey} key
 * @param {{ borrow?: boolean }} [options]
 * @returns {{ nns: string, kind: "relative"|"mediant", interval: number, type: string }[]}
 */
export function chordVariants(nns, key, { borrow = false } = {}) {
  const source = decodeChord(key, nns);
  if (!source) return [];
  const major = MAJOR_FAMILY.includes(source.type);
  const minor = MINOR_FAMILY.includes(source.type);
  if (!major && !minor) return [];
  const type = major ? "chord_minor" : "chord_major";
  /** @type {[ "relative"|"mediant", number ][]} */
  const moves = major ? [["relative", 9], ["mediant", 4]] : [["relative", 3], ["mediant", 8]];
  return moves
    .map(([kind, by]) => {
      const interval = mod12(source.interval + by);
      if (!borrow && !isInKey(key, interval, type)) return null;
      const label = degreeLabel(key, interval, type);
      return label ? { nns: label, kind, interval, type } : null;
    })
    .filter((v) => v !== null);
}

/** The kinds of F11, in the order the page shows them. */
export const CADENCE_KINDS = /** @type {const} */ (["dominant", "turnaround", "secondary", "minorFour"]);

/** @typedef {typeof CADENCE_KINDS[number]} CadenceKind */

/**
 * The new chord, written in the key, if F11's guard lets it in.
 *
 * @param {import("./timeline").TimelineKey} key @param {number} interval @param {string} type
 */
function guarded(key, interval, type) {
  if (!withinSemitoneOfScale(key, interval, type)) return null;
  return degreeLabel(key, interval, type);
}

/**
 * The progression with a stronger arrival (F11, "Renforcer l'arrivée"). The
 * arrival is the loop's return to its first chord, so each kind works on the
 * LAST chord:
 *
 *   dominant    the last chord becomes the major chord on the fifth (V) —
 *               in a minor key, the chord whose third leads up to the tonic;
 *   turnaround  the last measure becomes ii7 | V7, two half measures
 *               (ii is m7♭5 in a minor key);
 *   secondary   the chord before the last is cut in two: its second half
 *               becomes the dominant seventh of the last chord;
 *   minorFour   in a major key, the last chord becomes the minor iv (a
 *               borrowed colour).
 *
 * The guard: every note of a new chord is in the key's scale or one semitone
 * from it. The total duration never changes. Applying the same kind twice is
 * applying it once. The SAME list comes back when the kind does not apply.
 *
 * @param {import("./progressionEdit").EditedChord[]} chords
 * @param {import("./timeline").TimelineKey} key
 * @param {CadenceKind} kind
 * @returns {import("./progressionEdit").EditedChord[]}
 */
export function strengthenCadence(chords, key, kind) {
  if (!Array.isArray(chords) || chords.length < 2 || !key) return chords;
  const lastIndex = chords.length - 1;
  const last = chords[lastIndex];
  const target = decodeChord(key, last.nns);
  if (!target) return chords;
  const head = chords.slice(0, lastIndex);
  const major = isMajorKey(key);

  if (kind === "dominant") {
    if (target.interval === 7 && MAJOR_FAMILY.includes(target.type)) return chords;
    const nns = guarded(key, 7, "chord_major");
    return nns ? [...head, { nns, durationSteps: last.durationSteps }] : chords;
  }
  if (kind === "turnaround") {
    if (last.durationSteps !== STEPS_PER_MEASURE) return chords;
    const two = guarded(key, 2, major ? "chord_m7" : "chord_m7b5");
    const five = guarded(key, 7, "chord_7");
    if (!two || !five) return chords;
    return [...head, { nns: two, durationSteps: HALF }, { nns: five, durationSteps: HALF }];
  }
  if (kind === "secondary") {
    const before = chords[lastIndex - 1];
    if (target.interval === 0 || before.durationSteps !== STEPS_PER_MEASURE) return chords;
    if (!MAJOR_FAMILY.includes(target.type) && !MINOR_FAMILY.includes(target.type)) return chords;
    const nns = guarded(key, target.interval + 7, "chord_7");
    if (!nns) return chords;
    const prior = decodeChord(key, before.nns);
    if (prior && prior.interval === mod12(target.interval + 7) && prior.type === "chord_7") return chords;
    return [...chords.slice(0, lastIndex - 1), { nns: before.nns, durationSteps: HALF }, { nns, durationSteps: HALF }, last];
  }
  if (kind === "minorFour") {
    if (!major || (target.interval === 5 && MINOR_FAMILY.includes(target.type))) return chords;
    const nns = guarded(key, 5, "chord_minor");
    return nns ? [...head, { nns, durationSteps: last.durationSteps }] : chords;
  }
  return chords;
}

/**
 * The kinds of F11 that change this progression, in CADENCE_KINDS's order
 * (what the page shows as chips).
 *
 * @param {import("./progressionEdit").EditedChord[]} chords
 * @param {import("./timeline").TimelineKey} key
 * @returns {CadenceKind[]}
 */
export function cadenceKinds(chords, key) {
  return CADENCE_KINDS.filter((kind) => strengthenCadence(chords, key, kind) !== chords);
}
