// @ts-check
/**
 * drumVoices.js — the extra synthesized drum voices (VMU-230).
 *
 * The Studio has three drum synths (AudioEngine.js: kick, snare, hat). A row
 * named "Rim", "Clap", "Crash", "Ride", "Open Hat" or "Tom" used to sound as
 * one of them while the MIDI export wrote the right GM key. These voices make
 * playback say what the row is called. Which voice a name asks for is decided
 * by trackMapping.js (`extraDrumVoice`), the table the export reads too.
 *
 * Built once, on the first hit that needs them (a style without these rows
 * never pays for them), then reused. They share the three existing mixer
 * faders: rim and clap on the snare's, open hat / crash / ride on the hat's,
 * toms on the kick's, so the mixer has nothing new to learn.
 *
 * @module audio/drumVoices
 */
import * as Tone from "tone";
import * as Engine from "./AudioEngine";

/** @type {Record<string, (duration: number, time: number, velocity: number) => void> | null} */
let voices = null;

/** @param {number} freq @param {any} destination */
function tom(freq, destination) {
  const synth = new Tone.MembraneSynth({
    pitchDecay: 0.06,
    octaves: 2,
    envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.05 },
    volume: -4,
  }).connect(destination);
  return (/** @type {number} */ _d, /** @type {number} */ time, /** @type {number} */ velocity) =>
    synth.triggerAttackRelease(freq, 0.3, time, velocity);
}

/** @param {number} frequency @param {number} q @param {string} type @param {number} decay @param {number} volume @param {any} destination */
function noise(frequency, q, type, decay, volume, destination) {
  const filter = new Tone.Filter({ frequency, type: /** @type {any} */ (type), Q: q }).connect(destination);
  return new Tone.NoiseSynth({
    volume,
    noise: { type: "white" },
    envelope: { attack: 0.001, decay, sustain: 0, release: 0.02 },
  }).connect(filter);
}

function build() {
  const { instrumentVols } = Engine;

  // Rim: a short wooden click — a high membrane tick over a band of noise.
  const rimBody = new Tone.MembraneSynth({
    pitchDecay: 0.008,
    octaves: 2,
    envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.01 },
    volume: -8,
  }).connect(instrumentVols.snare);
  const rimClick = noise(3200, 1.2, "bandpass", 0.025, -10, instrumentVols.snare);

  // Clap: three quick noise bursts, then a short tail, around 1.5 kHz.
  const clapBurst = noise(1500, 1, "bandpass", 0.02, -6, instrumentVols.snare);
  const clapTail = noise(1400, 0.9, "bandpass", 0.16, -8, instrumentVols.snare);

  const openHat = noise(7000, 0.7, "highpass", 0.3, -14, instrumentVols.hat);
  const crash = noise(4500, 0.7, "highpass", 1.4, -16, instrumentVols.hat);
  const ride = new Tone.MetalSynth({
    harmonicity: 5.1,
    modulationIndex: 24,
    resonance: 6500,
    octaves: 1.3,
    envelope: { attack: 0.001, decay: 0.5, release: 0.25 },
    volume: -26,
  }).connect(instrumentVols.hat);

  return {
    rim: (/** @type {number} */ _d, /** @type {number} */ time, /** @type {number} */ velocity) => {
      rimBody.triggerAttackRelease(480, 0.05, time, velocity);
      rimClick.triggerAttackRelease(0.025, time, velocity);
    },
    clap: (/** @type {number} */ _d, /** @type {number} */ time, /** @type {number} */ velocity) => {
      clapBurst.triggerAttackRelease(0.02, time, velocity);
      clapBurst.triggerAttackRelease(0.02, time + 0.011, velocity);
      clapBurst.triggerAttackRelease(0.02, time + 0.023, velocity);
      clapTail.triggerAttackRelease(0.16, time + 0.034, velocity);
    },
    openHat: (/** @type {number} */ _d, /** @type {number} */ time, /** @type {number} */ velocity) =>
      openHat.triggerAttackRelease(0.3, time, velocity),
    crash: (/** @type {number} */ _d, /** @type {number} */ time, /** @type {number} */ velocity) =>
      crash.triggerAttackRelease(1.4, time, velocity),
    ride: (/** @type {number} */ _d, /** @type {number} */ time, /** @type {number} */ velocity) =>
      ride.triggerAttackRelease(320, 0.5, time, velocity),
    tomLow: tom(90, instrumentVols.kick),
    tomMid: tom(140, instrumentVols.kick),
    tomHigh: tom(210, instrumentVols.kick),
  };
}

/**
 * Builds the extra voices ahead of the first hit (VMU-266), for the same
 * reason as melodyVoice.js `warmMelodyVoice`: the construction otherwise runs
 * inside the callback that schedules step 0. Returns false when they cannot
 * be built (no audio engine); `playExtraDrum` then reports it as it always did.
 *
 * @returns {boolean}
 */
export function warmExtraDrums() {
  try {
    voices = voices || build();
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays one hit of an extra voice. Returns false when the voice cannot be
 * built (no audio engine, as in a test that stubs it): the caller then plays
 * the row on its coarse synth, as before VMU-230. The voice rings by its own
 * envelope, whatever the row's duration says (a crash is not a 32nd note).
 *
 * @param {string} voice a value of trackMapping.js EXTRA_DRUM_VOICE
 * @param {number} duration the step's duration, unused: kept so a voice and a synth share a call shape
 * @param {number} time
 * @param {number} velocity
 * @returns {boolean}
 */
export function playExtraDrum(voice, duration, time, velocity) {
  try {
    voices = voices || build();
  } catch {
    return false;
  }
  const play = voices[voice];
  if (!play) return false;
  play(duration, time, velocity);
  return true;
}
