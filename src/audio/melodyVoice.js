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
 * Builds the voice ahead of the first note (VMU-266). The first note used to
 * pay for the construction inside the transport callback, which is also the
 * callback that schedules step 0 of a Play: building it there cost 9 to 11 ms
 * of the first step's margin. Called at Play, before the transport starts,
 * when the loop has a melody row with notes. Returns false when the voice
 * cannot be built (no audio engine, as in a test that stubs it): the first
 * note then meets the same failure it always would.
 *
 * @returns {boolean}
 */
export function warmMelodyVoice() {
  try {
    if (!synth) synth = build();
    return true;
  } catch {
    return false;
  }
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
