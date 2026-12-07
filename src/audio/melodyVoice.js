// @ts-check
/**
 * melodyVoice.js — VMU-258: the sound of the Studio's « Mélodie » row.
 *
 * Every melodic row used to play on the bass synth. A melody row (role
 * "melody", core/melodyRow.js) now sounds on a voice of its own: one
 * `Tone.Synth` (monophonic — one note per cell), built from
 * InstrumentPresets.js MELODY_PRESET, on its own mixer channel
 * (`AudioEngine.instrumentVols.melody`, a fader of the mixer like the others).
 * The genre presets never touch it, so the line keeps one timbre whatever the
 * style.
 *
 * Built once, on the first note that needs it (a loop with an empty melody
 * row never builds it), then reused — the way drumVoices.js builds the extra
 * drums. `AudioEngine` is read through its namespace at that moment, not at
 * import, so a test that mocks AudioEngine without a melody channel never
 * meets it unless a melody note plays.
 *
 * @module audio/melodyVoice
 */
import * as Tone from "tone";
import * as Engine from "./AudioEngine";
import { MELODY_PRESET } from "./InstrumentPresets";

/** @type {any} */
let synth = null;

function build() {
  return new Tone.Synth({
    oscillator: { type: /** @type {any} */ (MELODY_PRESET.oscillator) },
    envelope: { ...MELODY_PRESET.envelope },
    volume: MELODY_PRESET.volume,
  }).connect(Engine.instrumentVols.melody);
}

/**
 * Plays one melody note.
 *
 * @param {string} note Tone note name ("C5")
 * @param {string} duration Tone duration ("16n", or "16n + 64n" for a slide)
 * @param {number} time
 * @param {number} velocity
 */
export function playMelodyNote(note, duration, time, velocity) {
  if (!synth) synth = build();
  synth.triggerAttackRelease(note, duration, time, velocity);
}

/** Releases the note that may still sound (Stop). Nothing to do before the first note. */
export function releaseMelody() {
  if (synth) synth.triggerRelease();
}
