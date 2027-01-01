// @ts-check
/**
 * playStep.js — the playback translation of `stepEvents` (T1): one step's
 * events turned into calls on the Studio's synths.
 *
 * Shared by the two things that play a step — useSequencer's `repeat` loop
 * and the audio harness's `default-progression` scenario — so what the
 * harness measures is what the app plays by construction, not by a copy kept
 * in step by hand. The synths are passed in rather than imported: the
 * harness must use the AudioEngine instance it built on its offline context,
 * and this module stays free of Tone.
 *
 * The calls, their order and their arguments are exactly those the loop made
 * before T1 (PlaybackGolden.test.jsx, `npm run audio:check`).
 *
 * @module audio/playStep
 */
import { midiToNoteName } from "../core/theory";
import { extraDrumVoice } from "./trackMapping";
import { arpeggioIndex } from "../core/arpeggio";

/**
 * The AudioEngine exports a step is played on.
 *
 * @typedef {Object} StepSynths
 * @property {any} kickSynth
 * @property {any} snareSynth
 * @property {any} hatSynth
 * @property {any} bassSynth
 * @property {Function} playDictionaryNote
 * @property {(note: string, duration: string, time: number, velocity: number) => void} [playMelody]
 *   VMU-258: plays a melody row's note on the melody voice (melodyVoice.js),
 *   its own mixer channel. Absent in the audio harness, which renders no
 *   melody row (no style has one): a melody note then sounds on the bass
 *   synth, as every melodic row did before.
 * @property {(voice: string, duration: number, time: number, velocity: number) => boolean} [extraDrum]
 *   VMU-230: plays a rim, clap, open hat, crash, ride or tom on its own voice
 *   (drumVoices.js); false = not available, the row plays on its coarse synth.
 *   Absent in the audio harness, which measures the three base synths.
 */

/**
 * Tone note value of a duration in 16th-note steps. Only the durations
 * `stepEvents` produces today; anything else is a new musical decision and
 * throws rather than guessing a rounding.
 */
const NOTE_VALUE_OF_STEPS = { 0.5: "32n", 1: "16n", 2: "8n", 4: "4n" };

/**
 * VMU-244: how far past the next step's start a slid note is held — a quarter
 * of a step, a 64th note. Legato by overlap, no portamento (design § 8.3). The
 * export writes the same quarter step (MidiExporter.js SLIDE_OVERLAP_STEPS).
 */
const SLIDE_OVERLAP = "64n";

/** @param {number} steps */
export function toneDuration(steps) {
  const value = NOTE_VALUE_OF_STEPS[steps];
  if (!value) throw new Error(`playStep: no Tone note value for ${steps} steps`);
  return value;
}

/**
 * A note the step sounded, as the loop publishes it: the pitch and the
 * instrument whose neck/keyboard may show it. `nearShape` asks a neck to place
 * it near the chord shape it draws (VMU-200); a note without it lights every
 * place of its pitch, as before.
 *
 * @typedef {Object} PlayedNote
 * @property {number} absoluteValue MIDI note, C4 = 60
 * @property {"piano"|"bass"|"guitar"|"melody"} instrument the synth that played
 *   it (VMU-258: "melody", the « Mélodie » row's voice; VMU-264: the piano and
 *   the necks mark it with their own class)
 * @property {boolean} [nearShape] place this pitch near the drawn shape
 */

/**
 * VMU-224: the one note of the guitar's grip an arpeggiated hit plays, the same
 * pattern over the grip's notes from the lowest; the whole grip otherwise.
 *
 * @param {Array<{ absoluteValue: number }>} grip
 * @param {import("./dispatch").ArpeggioHit} [hit]
 */
function arpeggiated(grip, hit) {
  if (!hit || grip.length === 0) return grip;
  const notes = [...grip].sort((a, b) => a.absoluteValue - b.absoluteValue);
  return [notes[arpeggioIndex(hit.pattern, hit.position, notes.length, hit.seed)]];
}

/**
 * Plays one step's events at `time`. Drums: the kick synth is pitched and
 * always plays C1; snare and hat are noise, unpitched. The chord goes through
 * `playDictionaryNote`, which takes no velocity — the piano sounds at Tone's
 * default, the `velocity: 1` the event already states. A melody row's degree
 * plays on the melody voice (VMU-258), every other melodic note on the bass
 * synth. Durations are the event's, as Tone note values.
 *
 * @param {StepSynths} synths
 * @param {import("./dispatch").StepEvent[]} events
 * @param {number} time Tone time of the step
 * @param {Object} [options]
 * @param {"piano"|"guitar"} [options.chordInstrument] which synth the chord
 *   sounds on. Defaults to "piano" — the pre-VMU-209 voice, which the MIDI
 *   export and the audio harness still play by leaving `options` off.
 * @param {Array<{ absoluteValue: number }>} [options.guitarNotes] the guitar
 *   grip to play when `chordInstrument` is "guitar" — the cells
 *   core/guitarGrip.js computes for the step's chord, one per sounding string.
 * @param {(event: import("./dispatch").StepEvent) => number} [options.offsetSeconds]
 *   VMU-223: how many seconds after `time` an event sounds (core/groove.js
 *   offsetSeconds: swing + humanisation). Absent = every event at `time`, as
 *   before. A chord is one event: its notes share the one moment.
 * @returns {PlayedNote[]} the MIDI notes sounded, chord notes then melodic
 *   notes (drums excluded), each tagged with the instrument that played it —
 *   what the loop lights on screen. `scheduledPitches` in the audio harness
 *   maps them back to numbers.
 */
export function playStepEvents(synths, events, time, options = {}) {
  const chordInstrument = options.chordInstrument || "piano";
  /** @type {PlayedNote[]} */
  const notes = [];
  events.forEach((event) => {
    const duration = toneDuration(event.durationSteps);
    // VMU-223: the event's own moment. Without the option, `time` itself.
    const at = options.offsetSeconds ? time + options.offsetSeconds(event) : time;
    // VMU-223: a humanised chord is played at its force; an event the groove
    // did not touch (velocityScale absent) keeps the call it always made.
    const chordForce = event.velocityScale === undefined ? [] : [event.velocity];
    if (event.voice === "drums") {
      // VMU-230: the row's name picks the voice, by the table the export reads.
      const extra = synths.extraDrum && extraDrumVoice(event.track);
      if (extra && synths.extraDrum(extra, event.durationSteps, at, event.velocity)) return;
      if (event.instrument === "kick") synths.kickSynth.triggerAttackRelease("C1", duration, at, event.velocity);
      else if (event.instrument === "snare") synths.snareSynth.triggerAttackRelease(duration, at, event.velocity);
      else synths.hatSynth.triggerAttackRelease(duration, at, event.velocity);
    } else if (event.voice === "chords") {
      if (chordInstrument === "guitar") {
        // VMU-209 — the guitar plays exactly the grip drawn for the step's
        // chord (core/guitarGrip.js), not the theoretical chord fold: the
        // notes are the neck's own cells, so what the neck lights is what the
        // guitar sounds.
        const grip = arpeggiated(options.guitarNotes || [], event.arpeggio);
        const notesToPlay = grip.map((c) => midiToNoteName(c.absoluteValue));
        synths.playDictionaryNote("guitar", notesToPlay, duration, at, ...chordForce);
        notes.push(...grip.map((c) => /** @type {PlayedNote} */ ({ absoluteValue: c.absoluteValue, instrument: "guitar", nearShape: true })));
      } else {
        const notesToPlay = event.midi.map((p) => midiToNoteName(p));
        synths.playDictionaryNote("piano", notesToPlay, duration, at, ...chordForce);
        notes.push(...event.midi.map((p) => /** @type {PlayedNote} */ ({ absoluteValue: p, instrument: "piano" })));
      }
    } else {
      // VMU-244: a slid note is held past the start of the next one.
      const held = event.slide ? `${duration} + ${SLIDE_OVERLAP}` : duration;
      if (event.instrument === "melody" && synths.playMelody) {
        // VMU-258: the « Mélodie » row, on its own voice.
        synths.playMelody(midiToNoteName(event.midi[0]), held, at, event.velocity);
        notes.push({ absoluteValue: event.midi[0], instrument: "melody" });
      } else {
        synths.bassSynth.triggerAttackRelease(midiToNoteName(event.midi[0]), held, at, event.velocity);
        notes.push({ absoluteValue: event.midi[0], instrument: "bass", nearShape: true });
      }
    }
  });
  return notes;
}
