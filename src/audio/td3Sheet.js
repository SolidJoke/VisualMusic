// @ts-check
/**
 * td3Sheet.js — VMU-245: the bass line the Studio plays, written as the
 * step-by-step sheet one keys into a Behringer TD-3 by hand (no SysEx, no Web
 * MIDI). A pure converter: no React, no Tone, no clock.
 *
 * Its input is the list of PLAYED bass events (audio/MidiExporter.js
 * bassNoteEvents: the very list the MIDI export writes), never the cells'
 * labels, which are relative to the key or to each chord. What is seen = heard
 * = exported = keyed in.
 *
 * What the TD-3 does (Quick Start Guide, V 4.0; design VMU-243 § 4.1): a
 * pattern has up to 16 steps; one programs it in two passes — PITCH (one note
 * per NOTE, on a 13-key keyboard, with an octave down / up, plus ACCENT and
 * SLIDE per note), then TIME (each step is NOTE, TIE or REST). Reading to
 * confirm on the machine: rests and ties consume no note on the pitch line.
 *
 * @module audio/td3Sheet
 */

/**
 * ASSUMPTION, to be confirmed by Gabriel's hardware probe: the MIDI octave
 * (C4 = 60, so the app's register 2 starts at MIDI 36) that is the TD-3
 * keyboard's unshifted octave. The octave arrow of a note is its octave minus
 * this one. Not documented by Behringer.
 */
export const TD3_BASE_OCTAVE = 2;

/**
 * ASSUMPTION (design VMU-243 § 4.1, reading of QSG p.56-58, not verified): the
 * octave shift reaches one octave below and one above the keyboard's.
 */
export const TD3_OCTAVE_RANGE = 1;

/** Steps in a TD-3 pattern (QSG p.56: up to 16, 16 by default). */
export const TD3_STEPS_PER_PATTERN = 16;

const KEY_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/**
 * @typedef {Object} Td3Note one note of the PITCH pass, in the order they are keyed
 * @property {string} key the keyboard key, "C".."B" (sharps as "C#")
 * @property {number} octave octave shift from the keyboard's: -1 down, 0 none, 1 up
 *   (the real shift when out of range, with `outOfRange` set: never folded)
 * @property {boolean} accent
 * @property {boolean} slide
 * @property {number} step 1-based step of the pattern the note starts on
 * @property {number} midi the played MIDI pitch, C4 = 60
 * @property {boolean} outOfRange the shift is beyond ± TD3_OCTAVE_RANGE
 *
 * @typedef {Object} Td3Warning
 * @property {"range"|"boundary"} kind range: the note is outside base ± 1 octave;
 *   boundary: the note lasts past the pattern's end and is cut there
 * @property {number} pattern 1-based
 * @property {number} step 1-based
 * @property {number} [midi]
 * @property {number} [octave] the real octave shift (range)
 *
 * @typedef {Object} Td3Pattern
 * @property {number} length steps of the pattern (≤ stepsPerPattern)
 * @property {Td3Note[]} notes the PITCH line
 * @property {Array<"note"|"tie"|"rest">} time the TIME line, one per step
 * @property {Td3Warning[]} warnings
 */

/**
 * @param {Array<{ step: number, event: any }>} events the played bass notes
 *   (`{ step, event }`, event: `midi[0]`, `durationSteps`, `accent`, `slide`)
 * @param {Object} [options]
 * @param {number} [options.stepsPerPattern] 16
 * @param {number} [options.baseOctave] TD3_BASE_OCTAVE
 * @param {number} [options.totalSteps] the window's length in steps (the
 *   events' last end rounded up to a pattern when absent)
 * @returns {Td3Pattern[]}
 */
export function toTd3Patterns(events, { stepsPerPattern = TD3_STEPS_PER_PATTERN, baseOctave = TD3_BASE_OCTAVE, totalSteps } = {}) {
  const notes = events
    .map(({ step, event }) => ({
      step,
      midi: Math.round(event.midi[0]),
      steps: Math.max(1, Math.ceil(event.durationSteps ?? 1)),
      accent: Boolean(event.accent),
      slide: Boolean(event.slide),
    }))
    .sort((a, b) => a.step - b.step);
  const last = notes.reduce((end, n) => Math.max(end, n.step + n.steps), 0);
  const total = totalSteps ?? Math.ceil(last / stepsPerPattern) * stepsPerPattern;
  const count = Math.ceil(total / stepsPerPattern);

  return Array.from({ length: count }, (_, p) => {
    const from = p * stepsPerPattern;
    const length = Math.min(stepsPerPattern, total - from);
    /** @type {Array<"note"|"tie"|"rest">} */
    const time = Array.from({ length }, () => "rest");
    /** @type {Td3Note[]} */
    const line = [];
    /** @type {Td3Warning[]} */
    const warnings = [];
    const mine = notes.filter((n) => n.step >= from && n.step < from + length);
    mine.forEach((n, i) => {
      const local = n.step - from;
      if (time[local] !== "rest") return; // two notes on one step: the first one stays
      const nextStart = i + 1 < mine.length ? mine[i + 1].step - from : length;
      const room = Math.min(nextStart, length) - local;
      if (n.steps > length - local) warnings.push({ kind: "boundary", pattern: p + 1, step: local + 1, midi: n.midi });
      const held = Math.max(1, Math.min(n.steps, room));
      time[local] = "note";
      for (let k = 1; k < held; k++) time[local + k] = "tie";
      const octave = Math.floor(n.midi / 12) - 1 - baseOctave;
      const outOfRange = Math.abs(octave) > TD3_OCTAVE_RANGE;
      if (outOfRange) warnings.push({ kind: "range", pattern: p + 1, step: local + 1, midi: n.midi, octave });
      line.push({ key: KEY_NAMES[((n.midi % 12) + 12) % 12], octave, accent: n.accent, slide: n.slide, step: local + 1, midi: n.midi, outOfRange });
    });
    return { length, notes: line, time, warnings };
  });
}
