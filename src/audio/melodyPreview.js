// @ts-check
/**
 * melodyPreview.js — VMU-130 (step C): how a « Mélodie » cell written by hand
 * is heard.
 *
 * A choice in the note picker sounds at once — the note alone, on the melody
 * voice — and then, while the loop is stopped, its measure once (useSequencer
 * previewMeasure), played from what the loop plays with the new note in it.
 * « ▶ Écouter la mesure » plays the measure alone. Silent when the row is
 * muted in the section (M / S); otherwise through the page's one unlock path
 * (`ensureAudioReady`, on the user's own gesture), before any sound.
 *
 * No React, no Tone: the players are handed in.
 */

import { setCell, STEPS_PER_MEASURE } from "../core/timeline";
import { MELODY_ROW_ID } from "../core/melodyRow";
import { writtenMidi } from "../core/melodyWrite";

/** How long the note alone rings before its measure starts, in seconds. */
export const NOTE_THEN_MEASURE_DELAY = 0.45;

/**
 * @param {Object} options
 * @param {import("../core/timeline").TimelineDoc} options.doc what the loop plays (its muted rows already silent)
 * @param {number} options.step the cell
 * @param {string|null|undefined} options.pitch the note just written (`deg:N@o`); null: the cell emptied; undefined: the measure alone
 * @param {boolean} options.muted the « Mélodie » row is muted in the section
 * @param {number} [options.octaveOffset] the Studio's chord octave setting
 * @param {() => Promise<void>} options.ensureAudioReady
 * @param {(midi: number) => void} options.playNote
 * @param {(doc: import("../core/timeline").TimelineDoc, firstStep: number, options: { delay: number }) => boolean} options.playMeasure
 * @returns {Promise<"muted"|"heard">}
 */
export async function hearWrittenCell({ doc, step, pitch, muted, octaveOffset = 0, ensureAudioReady, playNote, playMeasure }) {
  if (muted) return "muted";
  await ensureAudioReady();
  const played = pitch === undefined ? doc : setCell(doc, MELODY_ROW_ID, step, pitch ? { vel: "normal", pitch } : null);
  const midi = pitch ? writtenMidi(played, step, pitch, octaveOffset) : null;
  if (midi !== null) playNote(midi);
  playMeasure(played, Math.floor(step / STEPS_PER_MEASURE) * STEPS_PER_MEASURE, { delay: midi !== null ? NOTE_THEN_MEASURE_DELAY : 0 });
  return "heard";
}
