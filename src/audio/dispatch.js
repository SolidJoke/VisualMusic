// @ts-check
/**
 * dispatch.js — what plays on one step of the Studio loop, decided once
 * (T1: VMU-137, entry of VMU-116), read off the timeline document (T3).
 *
 * The decision used to be written three times: in useSequencer's `repeat`
 * callback (what is heard), in MidiExporter.js (what is downloaded — which
 * recomputed each measure's chord on its own, VMU-137), and in the audio
 * harness's `default-progression` scenario (what is measured). Three copies
 * of one rule is how VMU-125 and VMU-128 happened. Now all three call
 * `stepEvents` and only *translate* its answer: into Tone calls, into MIDI
 * notes, into the harness's offline render.
 *
 * T3: what it reads is the timeline document (core/timeline.js) — absolute
 * cells over up to 8 measures, chords laid end to end — instead of
 * one-measure patterns and a progression taken modulo its length. The
 * chord of a step is `chordAt`'s; the pitches go through noteEngine. At 4
 * measures, on a document a style filled, the events are the ones the pre-T3
 * dispatch produced, event for event (ExportGolden.test.js,
 * PlaybackGolden.test.jsx, `npm run audio:check`).
 *
 * `stepEvents` describes the step **as playback plays it**. Where a consumer
 * deliberately does something else — the export's drum lengths, its chord
 * velocity, the tracks it leaves out — that difference lives in that
 * consumer's translation, named there, not in here. Those differences are
 * pre-existing and kept as they were by T1 and T3; aligning them is a later
 * decision, not a refactor.
 *
 * Pure: no Tone, no React, no clock, no randomness — the same document and
 * step always give equal events, and the document is never mutated.
 * Dispatch.test.js checks that nothing it imports, transitively, imports Tone.
 *
 * @module audio/dispatch
 */
import { getBassNote, getLeadingTone } from "../core/theory";
import { realizeNote } from "../core/noteEngine";
import { chordPitches } from "../core/chainedChords";
import { arpeggioIndex } from "../core/arpeggio";
import { chordAt, DRUM_ROLES, loopSteps, MELODIC_ROLES, STEPS_PER_MEASURE } from "../core/timeline";
import { noteNameToMidi } from "./measure/signalMetrics";
import { eventGroove } from "../core/groove";
import { degreeMidi, lineDegreeMidi, parseDegreePitch, parseLineDegreePitch } from "./degreePitch";

/** 16 sixteenth-note steps per measure. The loop's length is the document's (core/timeline.js `loopSteps`). */
export { STEPS_PER_MEASURE };

/**
 * GM percussion key of each drum category (channel 10). A key, not a pitch:
 * the Studio's drum synths are unpitched, except the kick, which the
 * playback translation always plays as "C1".
 */
export const DRUM_GM_KEY = { kick: 36, snare: 38, hat: 42 };

/**
 * How long each drum category rings in playback, in steps: kick "8n", snare
 * "16n", hat "32n" (useSequencer.js, unchanged since before T1). A cell's
 * own `len`, when it has one, wins.
 */
export const DRUM_DURATION_STEPS = { kick: 2, snare: 1, hat: 0.5 };

/** A melodic note without a `len` lasts one step; a chord hit without one, a quarter note. */
const MELODIC_DURATION_STEPS = 1;
const CHORD_DURATION_STEPS = 4;

/**
 * Which note of the chord an arpeggiated hit plays (core/arpeggio.js
 * arpeggioIndex): the pattern, the hits since the chord's first step, the seed.
 *
 * @typedef {{ pattern: string, position: number, seed: number }} ArpeggioHit
 */

/**
 * One thing that sounds on a step.
 *
 * @typedef {Object} StepEvent
 * @property {"drums"|"chords"|"melody"} voice the Studio layer it belongs to
 * @property {"kick"|"snare"|"hat"|"piano"|"bass"|"melody"} instrument the
 *   Studio voice that plays it. VMU-258: a melody row's degree cell
 *   (`deg:N`, the « Mélodie » row of core/melodyRow.js) plays on the melody
 *   voice (audio/melodyVoice.js), its own mixer channel; every other melodic
 *   cell plays on the bass synth, as playback always has.
 * @property {import("../core/timeline").TrackRole} role the role of the row
 *   it comes from, as the document stores it.
 * @property {number[]} midi MIDI numbers, C4 = 60. Chords: every note, as
 *   resolveChordAt places them — or, arpeggiated (VMU-224), the one note of the hit. Melody: one note. Drums: the GM key (DRUM_GM_KEY), not a pitch.
 * @property {number} durationSteps how long it sounds, in 16th-note steps, as
 *   playback plays it (0.5 = a 32nd note).
 * @property {number} velocity 0..1, as playback plays it. Chords are 1: the
 *   piano is triggered without a velocity, and 1 is Tone's default
 *   (node_modules/tone/build/esm/instrument/Sampler.js, Monophonic.js).
 * @property {boolean} [accent] VMU-245: a melodic note the cell marks as an accent
 *   (present only then; the velocity is 1 before any groove).
 * @property {ArpeggioHit} [arpeggio] VMU-224, chords only: the hit is one note of
 *   the arpeggio; for a consumer that has its own notes (the guitar's grip).
 * @property {string} track name of the row it comes from ("Chords" for the
 *   chord row).
 * @property {number} [offsetSteps] VMU-223, present only when the document has
 *   a groove (core/groove.js): how many 16th-note steps after the step's own
 *   moment it sounds — the swing. `velocity` then already holds the humanised
 *   force.
 * @property {number} [jitterMs] VMU-223, with `offsetSteps`: the humanisation's
 *   error of time, in milliseconds (core/groove.js offsetSeconds adds both).
 * @property {number} [velocityScale] VMU-223, with `offsetSteps`: the factor the
 *   force was multiplied by (1 = unchanged). A consumer that writes its own
 *   base force (the export's chords) multiplies it by this.
 * @property {true} [slide] VMU-244, melody only: the note is tied to the next
 *   one (legato). Present only when the next step of the row sounds a
 *   different pitch — a slide onto the same pitch is two notes (design § 8.2).
 *   Playback holds the note a little past the next step's start (playStep.js),
 *   the export writes it so (MidiExporter.js SLIDE_OVERLAP_STEPS); no portamento.
 * @property {boolean} [tonicFallback] melody only: true when the note is the
 *   sequencer's tonic because no chord applies — a melody row's cell that is
 *   not a degree, or the document has no chord at all (no progression, no
 *   style).
 */

/**
 * What a step is played with that is not the document's: Studio settings.
 *
 * @typedef {Object} PlayOptions
 * @property {number} [octaveOffset] Studio "Octave Base" setting, 0 = C4
 * @property {number} [rootValue] the sequencer's root (0-11), used only by
 *   the tonic fallback
 */

/**
 * The chord covering `step` (`chordAt`) and the MIDI notes the chord row
 * plays it at, in the octave the Studio octave offset selects
 * (core/chainedChords.js `chordPitches`): root position, computed by
 * noteEngine's realizeChord (VMU-140) — the same numbers the pre-T3
 * `resolveMeasureChord` gave (the goldens prove it) —, or, for a document
 * with « Enchaînés » (VMU-274), the chord's place on the loop's path. The chord
 * published to the instruments during playback carries these, so a consumer
 * that only wants to *display* the chord never re-derives them.
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {number} step absolute step on the timeline
 * @param {number} [octaveOffset] Studio "Octave Base" setting
 * @returns {{ index: number, chord: import("../core/timeline").TimelineChord, startStep: number, endStep: number, absolutePitches: number[] } | null}
 *   null when no chord covers the step.
 */
export function resolveChordAt(doc, step, octaveOffset = 0) {
  const span = chordAt(doc, step);
  if (!span) return null;
  // MIDI (C4 = 60), the convention every display uses.
  return { ...span, absolutePitches: chordPitches(doc, span.index, octaveOffset) };
}

/**
 * Whether the document's chords ever change. A document whose chords are all
 * one chord — a one-chord progression, repeated — has nothing for the bass to
 * lead into (before T3: `progression.length > 1`).
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 */
function chordsChange(doc) {
  const [first] = doc.chords;
  return doc.chords.some((chord) => chord.rootPc !== first.rootPc || chord.type !== first.type);
}

/**
 * VMU-248: whether a bass row leads into the next chord on the last step of
 * a chord. Off when the style turns it off (`key.leadingTone: false`, set by
 * `timelineFromSelection` from `bricks.json`), or when the row does
 * (`track.leadingTone: false`, which generated lines carry — VMU-244).
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {import("../core/timeline").TimelineTrack} track
 * @returns {boolean}
 */
export function leadsIntoNextChord(doc, track) {
  return doc.key?.leadingTone !== false && /** @type {{ leadingTone?: boolean }} */ (track).leadingTone !== false;
}

/** Matches a note name with its octave: A-G, an optional "#" or "b", octave digits. */
const NOTE_NAME_RE = /^[A-G](?:#|b)?\d+$/;

/**
 * A `pitch` that names a note with its octave — a letter A-G, an optional
 * "#" or "b", an octave digit, e.g. "C3", "F#2", "Bb3" — is the note itself,
 * not an interval. Math & Rythmes's isorhythm writes the melody's note names
 * in `pitch`; the styles' bass lines (bricks.json) write interval labels
 * ("R", "5", "8va", "b2", "b3"…). The check is deliberately stricter than
 * noteNameToMidi's own parse: "b2" starts with a lowercase b, so it is an
 * interval label (a flat second), never the note name B2.
 *
 * @param {string|undefined} pitch
 * @returns {number|null} MIDI (C4 = 60), or null when `pitch` is not a note name.
 */
function noteNameToMidiOrNull(pitch) {
  if (!pitch || !NOTE_NAME_RE.test(String(pitch).trim())) return null;
  return noteNameToMidi(String(pitch).trim());
}

/**
 * The note of a bass row's cell on a step a chord covers: a `pitch` that
 * names a note with its octave plays exactly that note (kept for a document
 * that still carries one: the isorhythm now writes degrees, VMU-257), even on
 * the chord's last step; a degree pitch ("deg:3", degreePitch.js) is that
 * degree of the cell's own chord; otherwise the leading tone into the
 * chord that follows in the document (the first one after the last) on the
 * chord's last step, when the chords ever change; otherwise the cell's
 * interval (`pitch`, the root by default) above the chord's root. VMU-244: a
 * cell with `ref: "key"` takes that interval above the document's key (its
 * tonic) instead — it follows a key change — still after the leading tone,
 * which a generated line turns off (`track.leadingTone: false`).
 *
 * "The chord that follows in the document" is what the pre-T3 loop led into
 * as well — the next degree of the progression, even on the loop's last
 * measure, where a 3-chord progression over 4 measures restarts on its first
 * chord while the bass leads into its second.
 *
 * @returns {number} MIDI
 */
function bassNote(doc, track, cell, step, span, octave) {
  // VMU-257: a degree of the chord that covers the cell ("deg:3": that chord's
  // own third) — always played, never replaced by the leading tone.
  const degree = parseDegreePitch(cell.pitch);
  if (degree !== null) return degreeMidi(span.chord, degree, octave, doc.key);
  const named = noteNameToMidiOrNull(cell.pitch);
  if (named !== null) return named;
  if (step === span.endStep - 1 && leadsIntoNextChord(doc, track) && chordsChange(doc)) {
    const next = doc.chords[span.index + 1] || doc.chords[0];
    return getLeadingTone(next.rootPc, octave).midi;
  }
  const root = cell.ref === "key" && doc.key ? doc.key.rootValue : span.chord.rootPc;
  return getBassNote(root, cell.pitch || "R", octave).midi;
}

/**
 * VMU-244: the force of a melodic cell, by the row's profile. No profile — every
 * style — keeps 0.9 / 0.4 (an accent, if a style ever wrote one, is 1); "td3"
 * (generated lines) is normal 0.69 ≈ MIDI 88, accent 1 = 127, ghost 0.3 ≈ 38.
 *
 * @param {import("../core/timeline").TimelineTrack} track
 * @param {import("../core/timeline").TimelineCell} cell
 */
function melodicVelocity(track, cell) {
  const td3 = track.velocityProfile === "td3";
  if (cell.vel === "accent") return 1;
  if (cell.vel === "ghost") return td3 ? 0.3 : 0.4;
  return td3 ? 0.69 : 0.9;
}

/**
 * VMU-244b: the octave a bass row plays in: 2, the styles' own, or 1 when the
 * generated line (core/bassline.js) asks for the low register (VMU-176).
 *
 * @param {import("../core/timeline").TimelineTrack} track
 * @returns {number}
 */
function bassOctave(track) {
  return /** @type {{ octave?: number }} */ (track).octave === 1 ? 1 : 2;
}

/**
 * VMU-258: the octave a melody row's degrees are played in, before the
 * Studio's chord octave setting: 5, one above the chords (resolveChordAt
 * voices them from octave 4 + the setting). Degree 1 is then the chord's
 * root an octave up, above every note of the chord's voicing (root position,
 * whose top is at most 11 semitones over the root), and the line follows the
 * chords when their octave setting moves them.
 */
export const MELODY_OCTAVE = 5;

/**
 * The note a melodic row's cell plays, and whether it is the tonic fallback.
 *
 * - A bass row on a step a chord covers: `bassNote` (degrees, named notes,
 *   leading tone, intervals). Without a chord, the sequencer's tonic in the
 *   bass octave (a document with no chord at all; a document with chords
 *   plays no bass there — the caller checks it).
 * - VMU-258: a melody row's degree cell (`deg:N`) on a step a chord covers:
 *   that degree of the cell's chord (degreePitch.js), in MELODY_OCTAVE + the
 *   chord octave setting. Never the leading tone.
 * - VMU-225: a line degree (`deg:N@o`, core/melody.js) on a step a chord
 *   covers: degreePitch.js lineDegreeMidi, + the chord octave setting.
 * - Any other melody cell: the sequencer's tonic in octave 4, as melody rows
 *   have always played.
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {import("../core/timeline").TimelineTrack} track
 * @param {import("../core/timeline").TimelineCell} cell
 * @param {number} step
 * @param {ReturnType<typeof resolveChordAt>} span
 * @param {PlayOptions} options
 * @returns {{ note: number, tonicFallback: boolean, degree: boolean }} `degree`:
 *   the note is a melody row's degree (it sounds on the melody voice).
 */
function melodicNote(doc, track, cell, step, span, options) {
  if (track.role === "bass") {
    const octave = bassOctave(track);
    if (span) return { note: bassNote(doc, track, cell, step, span, octave), tonicFallback: false, degree: false };
    return { note: realizeNote(Number(options.rootValue) % 12, octave), tonicFallback: true, degree: false };
  }
  // VMU-225: a line degree (`deg:N@o`, the generated melody) — degree N of the
  // cell's chord in octave o of the line, anchored on the key's tonic.
  const line = parseLineDegreePitch(cell.pitch);
  if (line && span) {
    return { note: lineDegreeMidi(span.chord, line.degree, line.octave, doc.key, options.octaveOffset), tonicFallback: false, degree: true };
  }
  const degree = parseDegreePitch(cell.pitch);
  if (degree !== null && span) {
    return { note: degreeMidi(span.chord, degree, MELODY_OCTAVE + (options.octaveOffset || 0), doc.key), tonicFallback: false, degree: true };
  }
  return { note: realizeNote(Number(options.rootValue) % 12, 4), tonicFallback: true, degree: false };
}

/**
 * VMU-244: whether the slide of a melodic cell holds — the next note of the row
 * (after this one's length, around the loop) exists and is not the same pitch.
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {import("../core/timeline").TimelineTrack} track
 * @param {number} step
 * @param {number} note MIDI of this note
 * @param {PlayOptions} options
 */
function slidesInto(doc, track, step, note, options) {
  const cell = track.steps[step];
  const next = (step + Math.max(1, Math.ceil(cell?.len ?? MELODIC_DURATION_STEPS))) % loopSteps(doc);
  const nextCell = track.steps[next];
  if (!nextCell) return false;
  const isBass = track.role === "bass";
  const span = resolveChordAt(doc, next, options.octaveOffset);
  if (isBass && !span && doc.chords.length > 0) return false;
  const { note: nextNote } = melodicNote(doc, track, nextCell, next, span, options);
  return !Object.is(nextNote, note);
}

/**
 * VMU-223: the groove (core/groove.js) of a document, when it has one. The
 * Studio attaches it to the document it plays and exports, so playback, the
 * grid and the export read one placement. A document without one — every
 * golden — gives the events exactly as before.
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 * @returns {import("../core/groove").Groove | null}
 */
export function grooveOfDoc(doc) {
  return /** @type {{ groove?: import("../core/groove").Groove | null }} */ (doc).groove ?? null;
}

/**
 * The event with its place in time and its force from the groove, or the very
 * same event when the document has none.
 *
 * @param {import("../core/groove").Groove | null} groove
 * @param {import("../core/timeline").TimelineTrack} track the row it comes from
 * @param {number} step
 * @param {StepEvent} event
 * @returns {StepEvent}
 */
function withGroove(groove, track, step, event) {
  if (!groove) return event;
  const hit = eventGroove(groove, { trackId: track.id, step, velocity: event.velocity, role: track.role });
  return {
    ...event,
    velocity: hit.velocity,
    offsetSteps: hit.offsetSteps,
    jitterMs: hit.jitterMs,
    velocityScale: hit.velocityScale,
  };
}

/**
 * VMU-224: the arpeggio's hit on `step` of a chord, null when the document is
 * not arpeggiated. The distance counts from the chord's first step, so a hit
 * removed before it changes nothing.
 *
 * @returns {ArpeggioHit | null}
 */
function arpeggioHit(doc, step, span) {
  const arpeggio = /** @type {{ arpeggio?: { pattern: string, stride: number, seed: number } }} */ (doc).arpeggio;
  if (!arpeggio) return null;
  return { pattern: arpeggio.pattern, position: Math.floor((step - span.startStep) / arpeggio.stride), seed: arpeggio.seed };
}

/**
 * Everything that sounds on `step`, in the order playback triggers it: drum
 * rows (document order), then the chord, then melodic rows (document order).
 *
 * A step no chord covers plays neither the chord nor the bass (T3 brief,
 * decision 4). The one exception is a document with no chord at all, whose
 * bass rows keep playing the sequencer's tonic, as they always have without
 * a progression (PlaybackGolden.test.jsx, "empty-progression").
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {number} step absolute step on the timeline, 0..loopSteps(doc)-1
 * @param {PlayOptions} [options]
 * @returns {StepEvent[]}
 */
export function stepEvents(doc, step, options = {}) {
  const { octaveOffset } = options;
  const span = resolveChordAt(doc, step, octaveOffset);
  const cellOf = (track) => track.steps[step] || null;
  const groove = grooveOfDoc(doc);
  /** @type {StepEvent[]} */
  const events = [];

  doc.tracks.forEach((track) => {
    const cell = cellOf(track);
    if (!cell || !DRUM_ROLES.includes(track.role)) return;
    const drum = /** @type {"kick"|"snare"|"hat"} */ (track.role);
    events.push(withGroove(groove, track, step, {
      voice: "drums",
      instrument: drum,
      role: drum,
      midi: [DRUM_GM_KEY[drum]],
      durationSteps: cell.len ?? DRUM_DURATION_STEPS[drum],
      velocity: cell.vel === "ghost" ? 0.3 : 0.8,
      track: track.name,
    }));
  });

  if (span) {
    doc.tracks.forEach((track) => {
      const cell = cellOf(track);
      if (!cell || track.role !== "chordHits") return;
      const hit = arpeggioHit(doc, step, span);
      events.push(withGroove(groove, track, step, {
        voice: "chords",
        instrument: "piano",
        role: track.role,
        midi: hit
          ? [span.absolutePitches[arpeggioIndex(hit.pattern, hit.position, span.absolutePitches.length, hit.seed)]]
          : [...span.absolutePitches],
        ...(hit ? { arpeggio: hit } : {}),
        durationSteps: cell.len ?? CHORD_DURATION_STEPS,
        velocity: 1,
        track: track.name,
      }));
    });
  }

  doc.tracks.forEach((track) => {
    const cell = cellOf(track);
    if (!cell || !MELODIC_ROLES.includes(track.role)) return;
    const isBass = track.role === "bass";
    if (isBass && !span && doc.chords.length > 0) return; // decision 4: no chord, no bass
    const { note, tonicFallback, degree } = melodicNote(doc, track, cell, step, span, options);
    events.push(withGroove(groove, track, step, {
      voice: "melody",
      // VMU-258: a melody row's degree sounds on its own voice and channel;
      // any other melodic cell keeps the bass synth it always played on.
      instrument: degree ? "melody" : "bass",
      role: track.role,
      midi: [note],
      durationSteps: cell.len ?? MELODIC_DURATION_STEPS,
      velocity: melodicVelocity(track, cell),
      track: track.name,
      tonicFallback,
      ...(cell.slide && slidesInto(doc, track, step, note, options) ? { slide: true } : {}),
      // VMU-245: the TD-3 sheet reads the accent from the event, not from the
      // velocity (a groove changes that).
      ...(cell.vel === "accent" ? { accent: true } : {}),
    }));
  });

  return events;
}
