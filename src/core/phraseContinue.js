// @ts-check
/**
 * phraseContinue.js — VMU-284: « Continuer ma phrase ». The user's phrase (the
 * first one or two measures of the « Mélodie » row) is carried over the rest of
 * the loop, block by block, in one of four ways:
 *
 *   - « same »      the same HEARD notes, whatever the chord;
 *   - « follow »    the same cells (degree, octave) under the new chord, the
 *                   block moved by an octave when that brings its first note
 *                   closer to the phrase's last one;
 *   - « wider »     the steps of the key's scale from the phrase's first note,
 *                   doubled; a note farther than an octave from it is brought
 *                   back within one;
 *   - « reversed »  the same steps, the other way.
 *
 * The rhythm (hits, force, slides) is the phrase's. Only the LAST note of the
 * loop leans on its chord: the nearest note of that chord. A note with no exact
 * cell under its chord takes the nearest cell and is reported (`approximate`).
 *
 * The follow octave is measured against the phrase's last note, not the block
 * before: so changing one block's way changes that block only.
 *
 * The cells written are the row's own (`deg:N@o`, core/melodyWrite.js), one
 * pattern one window long. Pure: no React, no Tone, no clock, no randomness.
 *
 * @module core/phraseContinue
 */
import { chordAt, loopSteps, STEPS_PER_MEASURE } from "./timeline";
import { MELODY_ROW_NAME } from "./melodyRow";
import { cellChoices, cellDegree, rowPattern, writtenMidi, writtenPitch, WRITE_OCTAVES } from "./melodyWrite";
import { keyPitchClasses } from "../audio/degreePitch";
import { stepEvents } from "../audio/dispatch";

/** The four ways, in the order the panel shows them. */
export const CONTINUE_WAYS = Object.freeze(/** @type {const} */ (["same", "follow", "wider", "reversed"]));

/** The lengths a phrase may have, in measures. */
export const PHRASE_BARS = Object.freeze([1, 2]);

/** The order the blocks after the phrase open with. */
const OPENING = Object.freeze(/** @type {const} */ (["follow", "same", "wider"]));

/** @typedef {"same"|"follow"|"wider"|"reversed"} Way */

/**
 * @typedef {Object} PhraseNote
 * @property {number} step
 * @property {number} midi what the step plays, at chord octave setting 0
 * @property {import("./timeline").TimelineCell} cell
 *
 * @typedef {Object} Continuation
 * @property {ReturnType<typeof rowPattern>|null} pattern the row once continued; null with a `reason`
 * @property {"tooShort"|"empty"|"outOfScale"|null} reason why nothing can be continued
 * @property {number} blocks how many blocks follow the phrase
 * @property {Way[]} ways the way of each block
 * @property {number[]} approximate steps whose note has no exact cell: the nearest one is written
 * @property {boolean} replaces the row already has other notes after the phrase
 * @property {boolean} written the row already reads as the continuation
 * @property {{ step: number, midi: number }[]} notes what each step would play (the phrase alone with a `reason`)
 */

/** How many blocks of `phraseBars` measures follow the phrase in the loop. */
export function continuationCount(/** @type {number} */ window, /** @type {number} */ phraseBars) {
  return Math.max(0, Math.floor(window / (phraseBars * STEPS_PER_MEASURE)) - 1);
}

/** The way each block opens with. @returns {Way[]} */
export function defaultWays(/** @type {number} */ count) {
  return Array.from({ length: count }, (_, i) => OPENING[i % OPENING.length]);
}

/**
 * The note a cell of the row plays on `step`: what dispatch.js plays.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {import("./timeline").TimelineTrack} track
 * @param {number} step
 */
function heardMidi(doc, track, step) {
  const events = stepEvents({ ...doc, tracks: [track] }, step, { rootValue: doc.key?.rootValue ?? 0 });
  const event = events.find((e) => e.voice === "melody");
  return event ? event.midi[0] : null;
}

/** Every cell a step offers: its pitch, what it sounds, and whether it is a note of the chord. */
function cellsAt(/** @type {import("./timeline").TimelineDoc} */ doc, /** @type {number} */ step) {
  const choices = cellChoices(doc, step);
  if (!choices) return [];
  return choices.notes.flatMap((note) =>
    WRITE_OCTAVES.map((octave) => {
      const pitch = writtenPitch(note.degree, octave);
      return { pitch, midi: /** @type {number} */ (writtenMidi(doc, step, pitch)), chord: note.kind === "chord" };
    }),
  );
}

/** The cell nearest to `midi`: a note of the chord first, then the lower one. */
function nearest(/** @type {ReturnType<typeof cellsAt>} */ cells, /** @type {number} */ midi) {
  return cells.reduce((best, cell) => {
    const d = Math.abs(cell.midi - midi) - Math.abs(best.midi - midi);
    if (d !== 0) return d < 0 ? cell : best;
    if (cell.chord !== best.chord) return cell.chord ? cell : best;
    return cell.midi < best.midi ? cell : best;
  });
}

/** The key's scale as a ladder: `index` of a MIDI note in it (null outside), and back. */
function ladder(/** @type {import("./timeline").TimelineDoc} */ doc) {
  const pcs = keyPitchClasses(doc.key);
  if (!pcs || !doc.key) return null;
  const tonic = ((doc.key.rootValue % 12) + 12) % 12;
  const offsets = [...pcs].map((pc) => (pc - tonic + 12) % 12).sort((a, b) => a - b);
  const size = offsets.length;
  return {
    has: (/** @type {number} */ midi) => offsets.includes((((midi - tonic) % 12) + 12) % 12),
    index(/** @type {number} */ midi) {
      const from = midi - tonic;
      return Math.floor(from / 12) * size + offsets.indexOf(((from % 12) + 12) % 12);
    },
    midi(/** @type {number} */ index) {
      const at = ((index % size) + size) % size;
      return tonic + Math.floor(index / size) * 12 + offsets[at];
    },
  };
}

/** The phrase: the row's notes in its first `phraseBars` measures. */
function phraseNotes(doc, track, phraseBars) {
  /** @type {PhraseNote[]} */
  const notes = [];
  for (let step = 0; step < phraseBars * STEPS_PER_MEASURE; step++) {
    const cell = track.steps[step];
    if (!cell) continue;
    const midi = heardMidi(doc, track, step);
    if (midi !== null) notes.push({ step, midi, cell });
  }
  return notes;
}

/** The line code (degree, octave) that plays a phrase note under its own chord. */
function codeOf(doc, note) {
  if (note.cell.pitch && writtenMidi(doc, note.step, note.cell.pitch) !== null) {
    return { ...cellDegree(note.cell), approximate: false };
  }
  const cells = cellsAt(doc, note.step);
  if (!cells.length) return null;
  const cell = nearest(cells, note.midi);
  return { ...cellDegree({ vel: "normal", pitch: cell.pitch }), approximate: cell.midi !== note.midi };
}

/** The octave (-1, 0, +1) that brings a followed block's first note closest to `previous`. */
function followShift(doc, step, codes, previous) {
  const first = codes[0];
  const midi = writtenMidi(doc, step, writtenPitch(first.degree, first.octave));
  if (midi === null) return 0;
  let best = 0;
  for (const shift of [-1, 1]) {
    if (!codes.every((code) => WRITE_OCTAVES.includes(code.octave + shift))) continue;
    if (Math.abs(midi + 12 * shift - previous) < Math.abs(midi + 12 * best - previous)) best = shift;
  }
  return best;
}

/**
 * The phrase carried over the loop.
 *
 * @param {import("./timeline").TimelineDoc} doc the document that plays (its chords, key and window)
 * @param {import("./timeline").TimelineTrack} track the « Mélodie » row as it stands
 * @param {{ phraseBars: number, ways?: ReadonlyArray<Way|undefined> }} options
 * @returns {Continuation}
 */
export function continuePhrase(doc, track, { phraseBars, ways = [] }) {
  const window = loopSteps(doc);
  const blocks = continuationCount(window, phraseBars);
  const opening = defaultWays(blocks).map((way, i) => ways[i] ?? way);
  const refused = (/** @type {Continuation["reason"]} */ reason) => ({
    notes: phraseNotes(doc, track, phraseBars).map(({ step, midi }) => ({ step, midi })),
    pattern: null,
    reason,
    blocks,
    ways: opening,
    approximate: [],
    replaces: false,
    written: false,
  });
  if (blocks === 0) return refused("tooShort");
  const phrase = phraseNotes(doc, track, phraseBars);
  if (!phrase.length) return refused("empty");
  const scale = ladder(doc);
  if (!scale || !phrase.every((note) => scale.has(note.midi))) return refused("outOfScale");

  const size = phraseBars * STEPS_PER_MEASURE;
  const codes = phrase.map((note) => codeOf(doc, note));
  const first = scale.index(phrase[0].midi);
  const previous = phrase[phrase.length - 1].midi;

  /** @type {{ step: number, source: PhraseNote, pitch: string, approximate: boolean, target: number|null }[]} */
  const added = [];
  opening.forEach((way, block) => {
    const start = (block + 1) * size;
    const steps = phrase.map((note) => start + note.step);
    const shift =
      way === "follow" && codes.every(Boolean) ? followShift(doc, steps[0], /** @type {any} */ (codes), previous) : 0;
    phrase.forEach((source, i) => {
      const step = steps[i];
      const cells = cellsAt(doc, step);
      const code = codes[i];
      if (!cells.length || (way === "follow" && !code)) {
        // No chord over the step: nothing to place the note under, the phrase's cell as it is.
        added.push({ step, source, pitch: /** @type {string} */ (source.cell.pitch), approximate: true, target: null });
        return;
      }
      if (way === "follow") {
        const pitch = writtenPitch(/** @type {any} */ (code).degree, /** @type {any} */ (code).octave + shift);
        added.push({ step, source, pitch, approximate: /** @type {any} */ (code).approximate, target: writtenMidi(doc, step, pitch) });
        return;
      }
      let target = source.midi;
      if (way !== "same") {
        const steps = scale.index(source.midi) - first;
        target = scale.midi(first + (way === "wider" ? 2 : -1) * steps);
        if (way === "wider") {
          while (target - phrase[0].midi > 12) target -= 12;
          while (phrase[0].midi - target > 12) target += 12;
        }
      }
      const cell = nearest(cells, target);
      added.push({ step, source, pitch: cell.pitch, approximate: cell.midi !== target, target });
    });
  });

  // The loop's last note, and it alone, on the nearest note of its chord.
  const last = added.reduce((a, b) => (b.step > a.step ? b : a));
  const tones = cellsAt(doc, last.step).filter((cell) => cell.chord);
  if (tones.length && last.target !== null) {
    const heard = /** @type {number} */ (writtenMidi(doc, last.step, last.pitch));
    const landing = nearest(tones, last.target);
    if (!tones.some((cell) => cell.midi === heard)) {
      last.pitch = landing.pitch;
      last.approximate = false;
    }
  }

  const before = rowPattern(track, window);
  const kept = before.activeSteps.filter((step) => step < size);
  /** @type {Object<number, string>} */
  const pitchSteps = {};
  for (const step of kept) if (before.pitchSteps[step]) pitchSteps[step] = before.pitchSteps[step];
  const forced = (/** @type {number[]|undefined} */ list, /** @type {string} */ vel) => [
    ...(list ?? []).filter((step) => step < size),
    ...added.filter((note) => note.source.cell.vel === vel).map((note) => note.step),
  ];
  const lowVelocitySteps = forced(before.lowVelocitySteps, "ghost");
  const accentSteps = forced(before.accentSteps, "accent");
  const slideSteps = [
    ...(before.slideSteps ?? []).filter((step) => step < size),
    ...added.filter((note) => note.source.cell.slide).map((note) => note.step),
  ];
  for (const note of added) pitchSteps[note.step] = note.pitch;
  const pattern = {
    name: MELODY_ROW_NAME,
    activeSteps: [...kept, ...added.map((note) => note.step)].sort((a, b) => a - b),
    pitchSteps,
    ...(lowVelocitySteps.length ? { lowVelocitySteps } : {}),
    ...(accentSteps.length ? { accentSteps } : {}),
    ...(slideSteps.length ? { slideSteps } : {}),
    cycleLength: window,
    written: true,
  };

  const cellKey = (/** @type {any} */ cell) => (cell ? `${cell.vel} ${cell.pitch} ${Boolean(cell.slide)}` : "");
  const after = new Map(added.map((note) => [note.step, cellKey({ ...note.source.cell, pitch: note.pitch })]));
  let replaces = false;
  let written = true;
  for (let step = size; step < window; step++) {
    const now = cellKey(track.steps[step]);
    const next = after.get(step) ?? "";
    if (now !== next) {
      written = false;
      if (now) replaces = true;
    }
  }

  const notes = [
    ...phrase.map(({ step, midi }) => ({ step, midi })),
    ...added.map((note) => ({ step: note.step, midi: writtenMidi(doc, note.step, note.pitch) })),
  ].filter((note) => note.midi !== null);

  return {
    notes: /** @type {{ step: number, midi: number }[]} */ (notes),
    pattern,
    reason: null,
    blocks,
    ways: opening,
    approximate: added.filter((note) => note.approximate).map((note) => note.step),
    replaces,
    written,
  };
}

/** The chord over each measure's first step, and any change inside it. */
export function measureChords(/** @type {import("./timeline").TimelineDoc} */ doc, /** @type {number} */ bar) {
  /** @type {import("./timeline").TimelineChord[]} */
  const chords = [];
  let lastIndex = -1;
  for (let step = bar * STEPS_PER_MEASURE; step < (bar + 1) * STEPS_PER_MEASURE; step++) {
    const span = chordAt(doc, step);
    if (span && span.index !== lastIndex) {
      chords.push(span.chord);
      lastIndex = span.index;
    }
  }
  return chords;
}
