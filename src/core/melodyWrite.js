// @ts-check
/**
 * melodyWrite.js — VMU-130 (step C): writing the « Mélodie » row by hand, one
 * note per cell.
 *
 * A click on a cell of the row opens the notes that can go there, under the
 * chord that covers it (Gabriel's decision of 2026-09-15: one note per cell;
 * study of 2026-12-06 § 3 point 1). Each is a degree of that chord, 1 to 7,
 * placed by degreePitch.js's rule (`degreeSemitones`, the rule the isorhythm
 * and the proposal already play by):
 *
 *   - « chord »   the degree is a note of the chord (its own third, fifth, …);
 *   - « key »     otherwise, a note of the document's key (a passing note);
 *   - « outside » neither — only on a chord borrowed from outside the key,
 *                 when no candidate of that degree is in the key.
 *
 * So on C · G · Am · F in C major the seven degrees are the seven notes of the
 * key, the chord's three filled, the four others dotted; on a chord outside
 * the key (D in C major) its own notes are still « chord » (F♯ included), and
 * the other degrees fall on the key's notes where they can.
 *
 * The cell stores the degree only, in the line form of the proposal
 * (`deg:N@o`, degreePitch.js): never a note name, so a change of chord or key
 * moves the written note with it.
 *
 * The row's own cells are `customMelody` (core/melodyRow.js), the override
 * Math & Rythmes and « Figer » already write. A hand edit turns whatever feeds
 * the row into a pattern one window long (`rowPattern`, marked `written`) and
 * changes that one cell (`writeCell`); useStudioMode applies it in one batch,
 * one undo step.
 *
 * Pure: no React, no Tone.
 */

import { chordAt, loopSteps } from "./timeline";
import { NOTES, resolveChordSemitones } from "./theory";
import { MELODY_ROW_NAME } from "./melodyRow";
import {
  LINE_OCTAVES,
  degreeSemitones,
  keyPitchClasses,
  lineDegreeMidi,
  lineDegreePitch,
  parseDegreePitch,
  parseLineDegreePitch,
} from "../audio/degreePitch";

/** The degrees a hand-written cell may hold (the line form's N). */
export const WRITE_DEGREES = Object.freeze([1, 2, 3, 4, 5, 6, 7]);

/** The octaves of the line a hand-written cell may hold (the line form's o). */
export const WRITE_OCTAVES = LINE_OCTAVES;

/**
 * @typedef {"chord"|"key"|"outside"} NoteKind
 *
 * @typedef {Object} NoteChoice
 * @property {number} degree 1..7, of the cell's chord
 * @property {number} semitones above the chord's root (degreePitch.js degreeSemitones)
 * @property {number} pc pitch class, 0-11
 * @property {NoteKind} kind
 *
 * @typedef {Object} CellChoices
 * @property {import("./timeline").TimelineChord} chord the chord covering the cell
 * @property {number} startStep where that chord starts
 * @property {NoteChoice[]} notes the chord's notes first, then the key's, then the others; each in degree order
 */

const KIND_ORDER = { chord: 0, key: 1, outside: 2 };

/**
 * The notes that can go on `step`: the seven degrees of the chord covering it,
 * each once (a degree landing on a pitch class an earlier one has — a dim7's
 * sixth and seventh — is left out). Null when no chord covers the step.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {number} step
 * @returns {CellChoices|null}
 */
export function cellChoices(doc, step) {
  const span = chordAt(doc, step);
  if (!span) return null;
  const { chord } = span;
  const rootPc = ((chord.rootPc % 12) + 12) % 12;
  const tones = (resolveChordSemitones(chord.type)?.semitones || [0, 4, 7]).map((s) => ((s % 12) + 12) % 12);
  const scale = keyPitchClasses(doc.key);
  /** @type {NoteChoice[]} */
  const notes = [];
  for (const degree of WRITE_DEGREES) {
    const semitones = degreeSemitones(chord.type, rootPc, degree, doc.key);
    const pc = (rootPc + semitones) % 12;
    if (notes.some((note) => note.pc === pc)) continue;
    /** @type {NoteKind} */
    const kind = tones.includes(semitones % 12) ? "chord" : scale && scale.has(pc) ? "key" : "outside";
    notes.push({ degree, semitones, pc, kind });
  }
  notes.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.degree - b.degree);
  return { chord, startStep: span.startStep, notes };
}

/**
 * A note's name in the page's notation ("Si" / "B").
 *
 * @param {number} pc 0-11
 * @param {"eu"|"us"|string} notation
 */
export function noteName(pc, notation) {
  const note = NOTES.find((n) => n.value === ((pc % 12) + 12) % 12);
  return note ? (notation === "us" ? note.us : note.eu) : "";
}

/**
 * What a cell holds, read as a degree and an octave of the line: the line
 * form as written; a plain `deg:N` (the isorhythm's) as degree N in octave 0
 * (`deg:8`, the octave, as degree 1 an octave up). Null for an empty cell or a
 * pitch that is not a degree.
 *
 * @param {import("./timeline").TimelineCell|null|undefined} cell
 * @returns {{ degree: number, octave: number }|null}
 */
export function cellDegree(cell) {
  if (!cell) return null;
  const line = parseLineDegreePitch(cell.pitch);
  if (line) return line;
  const n = parseDegreePitch(cell.pitch);
  if (n === null) return null;
  return n === 8 ? { degree: 1, octave: 1 } : { degree: n, octave: 0 };
}

/**
 * The pitch a choice writes: always the line form, `deg:N@o`.
 *
 * @param {number} degree 1..7
 * @param {number} octave -2..2
 */
export function writtenPitch(degree, octave) {
  return lineDegreePitch(degree, octave);
}

/**
 * MIDI of a written note on `step` of `doc` (degreePitch.js lineDegreeMidi,
 * the note dispatch.js plays); null when no chord covers the step.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {number} step
 * @param {string} pitch `deg:N@o`
 * @param {number} [octaveOffset] the Studio's chord octave setting
 * @returns {number|null}
 */
export function writtenMidi(doc, step, pitch, octaveOffset = 0) {
  const line = parseLineDegreePitch(pitch);
  const span = chordAt(doc, step);
  if (!line || !span) return null;
  return lineDegreeMidi(span.chord, line.degree, line.octave, doc.key, octaveOffset);
}

/**
 * The row's cells over the loop's window as a pattern (the shape
 * `customMelody` has), one window long — the row as it stands, frozen. Every
 * cell keeps its pitch and its force.
 *
 * @param {import("./timeline").TimelineTrack} track the « Mélodie » row
 * @param {number} window steps, the document's `loopSteps`
 */
export function rowPattern(track, window) {
  /** @type {number[]} */
  const activeSteps = [];
  /** @type {Object<number, string>} */
  const pitchSteps = {};
  /** @type {number[]} */
  const lowVelocitySteps = [];
  /** @type {number[]} */
  const accentSteps = [];
  /** @type {number[]} */
  const slideSteps = [];
  for (let step = 0; step < window; step++) {
    const cell = track.steps[step];
    if (!cell) continue;
    activeSteps.push(step);
    if (cell.pitch) pitchSteps[step] = cell.pitch;
    if (cell.vel === "ghost") lowVelocitySteps.push(step);
    if (cell.vel === "accent") accentSteps.push(step);
    if (cell.slide) slideSteps.push(step);
  }
  return {
    name: MELODY_ROW_NAME,
    activeSteps,
    pitchSteps,
    ...(lowVelocitySteps.length ? { lowVelocitySteps } : {}),
    ...(accentSteps.length ? { accentSteps } : {}),
    ...(slideSteps.length ? { slideSteps } : {}),
    cycleLength: window,
    // Hand-written: the row's own cells, no longer the line of a proposal or of Math & Rythmes.
    written: true,
  };
}

/** @param {number[]|undefined} list @param {number} step */
const without = (list, step) => (list ? list.filter((s) => s !== step) : list);

/**
 * The pattern with ONE cell changed: `pitch` on `step` (one note per cell —
 * it replaces what was there, keeping its force), or the cell emptied when
 * `pitch` is null (« Silence »). The very same object when nothing changes.
 *
 * @param {ReturnType<typeof rowPattern>} pattern
 * @param {number} step 0 .. cycleLength - 1
 * @param {string|null} pitch
 */
export function writeCell(pattern, step, pitch) {
  const active = pattern.activeSteps.includes(step);
  if (pitch === null) {
    if (!active) return pattern;
    const pitchSteps = { ...pattern.pitchSteps };
    delete pitchSteps[step];
    /** @type {any} */
    const next = { ...pattern, activeSteps: pattern.activeSteps.filter((s) => s !== step), pitchSteps };
    for (const key of ["lowVelocitySteps", "accentSteps", "slideSteps"]) {
      if (next[key]) next[key] = without(next[key], step);
    }
    return next;
  }
  if (active && pattern.pitchSteps[step] === pitch) return pattern;
  return {
    ...pattern,
    activeSteps: active ? pattern.activeSteps : [...pattern.activeSteps, step].sort((a, b) => a - b),
    pitchSteps: { ...pattern.pitchSteps, [step]: pitch },
  };
}

/**
 * The row's next pattern after writing `pitch` on `step`: the row as it
 * stands (`track`, whatever fed it) frozen over the window, then that cell
 * changed. Null when the step is outside the window or nothing changes.
 *
 * @param {import("./timeline").TimelineDoc} doc for its window
 * @param {import("./timeline").TimelineTrack} track the « Mélodie » row as it stands
 * @param {number} step
 * @param {string|null} pitch
 */
export function writtenRow(doc, track, step, pitch) {
  const window = loopSteps(doc);
  if (!(Number.isInteger(step) && step >= 0 && step < window)) return null;
  const before = rowPattern(track, window);
  const after = writeCell(before, step, pitch);
  return after === before ? null : after;
}

/** @param {any} pattern `customMelody` @returns {boolean} the row is hand-written */
export function isWrittenRow(pattern) {
  return Boolean(pattern && pattern.written);
}
