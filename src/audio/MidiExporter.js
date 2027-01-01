import { Midi } from "@tonejs/midi";
import { stepEvents } from "./dispatch";
import { STEPS_PER_MEASURE, TIMELINE_LENGTHS, loopSteps, timelineFromSelection } from "../core/timeline";
import { offsetSeconds } from "../core/groove";
import { drumGmKey } from "./trackMapping";
import { SCALES } from "../core/theory";
import { MELODY_ROW_NAME } from "../core/melodyRow";

// T1 (VMU-137): what each file holds comes from stepEvents (dispatch.js), the
// same function the playback loop plays. This module used to recompute each
// measure's chord itself (generateChordsFromNNS + resolveNnsToChordType +
// resolveChordSemitones), a second copy of the rule playback's
// resolveMeasureChord already held. It now only translates events into MIDI
// notes.
//
// T3: the events are those of a timeline document (core/timeline.js), over
// its window — 4 measures today, 8 once the timeline screen offers it. The
// `exportTimeline*` functions take the document the Studio plays; the three
// pre-T3 functions below them keep their signatures (ExportGolden.test.js
// calls them, frozen) and export the document the Studio would build from
// their arguments, through the same path.
//
// Where the files differ from what playback plays, it is here, named below.
// Every one of them predates T1 and is kept as it was (ExportGolden.test.js
// proves no byte moved); whether to align them is a decision for later.

/** EXPORT-1: every drum hit is written one step long (playback: kick 8n, snare 16n, hat 32n). */
const EXPORT_DRUM_DURATION_STEPS = 1;

/**
 * VMU-244: a slid note ends this much after the next note starts (a quarter of
 * a step: playStep.js holds it a 64th note past). Dispatch only marks a slide
 * when the next note has another pitch, so no same-pitch note is ever tied.
 * A slide on the clip's last step is cut at the clip's end (finishFile).
 */
const SLIDE_OVERLAP_STEPS = 0.25;

/** The length an event is written with: its own, plus the slide's overlap. */
function eventDurationSteps(event) {
  return event.durationSteps + (event.slide ? SLIDE_OVERLAP_STEPS : 0);
}

/** EXPORT-2: chord notes are written at velocity 0.8 (playback: Tone's default, 1). */
const EXPORT_CHORD_VELOCITY = 0.8;

/**
 * EXPORT-3: only bass rows — melodic tracks whose name contains "bass"
 * (trackMapping.js's classifyMelodicTrack, stored as the row's role) — are
 * written to the bass file (playback plays every melodic track on the bass
 * synth).
 * EXPORT-4: a tonic-fallback note — no measure chord applies — is not written
 * (playback plays it).
 * @param {import("./dispatch").StepEvent} event
 */
function isExportedBassNote(event) {
  return event.role === "bass" && !event.tonicFallback;
}

/**
 * EXPORT-5: a chord row with no hit at all is written as the style's own
 * chord row (the document's base), where playback, reading the same empty
 * row, plays no chord. Before T3 this was the chord rhythm: an empty one fell
 * back to `brick.chordRhythm || [0]`, which is what the style's own row is.
 * @param {import("../core/timeline").TimelineDoc} doc
 */
function withExportedChordRow(doc) {
  // VMU-250: a muted chord row is silent, not empty: the style's row is not
  // brought back in its place.
  // VMU-224: neither is an arpeggiated row the density emptied.
  if (doc.tracks.some((track) => track.role === "chordHits" && (track.muted || /** @type {any} */ (track).arpeggiated))) return doc;
  const hasHit = doc.tracks.some((track) => track.role === "chordHits" && track.steps.some(Boolean));
  const styleRow = doc.base.tracks.find((track) => track.role === "chordHits");
  if (hasHit || !styleRow) return doc;
  return { ...doc, tracks: doc.tracks.map((track) => (track.role === "chordHits" ? styleRow : track)) };
}

// 1 step (16th note) duration in seconds
function getStepDuration(bpm) {
  return 15 / bpm;
}

function getStepTime(step, bpm) {
  return step * getStepDuration(bpm);
}

/**
 * VMU-223: where a hit is written — its step's time plus the swing and the
 * humanisation the event carries (core/groove.js offsetSeconds, the very
 * function playback adds to its Tone time). A file cannot start before 0.
 * @param {number} step
 * @param {import("./dispatch").StepEvent} event
 * @param {number} bpm
 */
function getEventTime(step, event, bpm) {
  return Math.max(0, getStepTime(step, bpm) + offsetSeconds(event, bpm));
}

/**
 * EXPORT-7 (VMU-228): a file written with `header` says what the loop is, not
 * only its notes — the 4/4 measure, the key signature of the tonic the app
 * shows (major or minor), and its exact length: the clip track's end-of-track
 * is written at the window's last tick (finishFile, below, says why that takes
 * a patch of the bytes). A note that would sound past the window (a long chord
 * or bass note on the last steps) is cut at the window's end, in every track:
 * only its duration changes, so the clip is exactly the loop long.
 * `header: false` is the file as it was before VMU-228: ExportGolden.test.js freezes it, and
 * ExportHeaderEquivalence.test.js proves the notes of a file with the header
 * are those of one without, for every golden case, the cut tails excepted.
 */
const TIME_SIGNATURE = [4, 4];

/** Names of @tonejs/midi's key signatures by the pitch class of a MAJOR key. */
const MAJOR_KEY_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
/** The sharps (negative: flats) of each of those keys — the byte a key signature carries. */
const MAJOR_KEY_SHARPS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

/**
 * The key signature to write for a document's key — the tonic as the app shows
 * it, and its mode's quality. The app names a tonic and a mode; a MIDI file
 * knows only major and minor, so a mode with a minor third (Dorian, Phrygian,
 * Aeolian, Locrian) is written as the minor key on its tonic, the others
 * (Ionian, Lydian, Mixolydian) as the major key on its tonic. The tonic is
 * always the app's; the accidentals are those of that major or minor key, not
 * of the mode's own scale.
 *
 * @param {{ rootValue: number, scaleKey?: string }|null|undefined} key
 * @returns {{ key: string, scale: "major"|"minor" }|null} in @tonejs/midi's
 *   terms (`key` is the major key of the same signature: A minor is "C", "minor")
 */
export function midiKeySignature(key) {
  if (!key || !Number.isInteger(key.rootValue)) return null;
  const tonic = ((key.rootValue % 12) + 12) % 12;
  const intervals = key.scaleKey ? SCALES[key.scaleKey]?.intervals : null;
  const minor = Array.isArray(intervals) && intervals[0] + intervals[1] === 3;
  return minor
    ? { key: MAJOR_KEY_NAMES[(tonic + 3) % 12], scale: "minor" }
    : { key: MAJOR_KEY_NAMES[tonic], scale: "major" };
}

/** The length an export writes: `measures` if given, else the document's window. */
function exportMeasures(doc, measures) {
  const value = measures ?? doc.lengthMeasures;
  if (!TIMELINE_LENGTHS.includes(value)) throw new Error(`export length is one of ${TIMELINE_LENGTHS.join(", ")} measures`);
  return value;
}

/**
 * The windows an export writes, end to end: `{ doc, startStep, steps }`.
 * Without a chain, the one document over `measures` measures; with one
 * (VMU-220, core/sections.js expandChain), every window of the chain, each
 * over its own document — the windows the playback loop walks.
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {number} measures
 * @param {import("../core/sections").ChainPlan|null|undefined} chain
 * @returns {Array<{ doc: import("../core/timeline").TimelineDoc, startStep: number, steps: number }>}
 */
function exportWindows(doc, measures, chain) {
  if (chain && chain.segments.length > 0) return chain.segments.map(({ doc: own, startStep, steps }) => ({ doc: own, startStep, steps }));
  return [{ doc, startStep: 0, steps: measures * STEPS_PER_MEASURE }];
}

/**
 * The events of `voice` on every step of the windows, in step order. A window
 * longer than its document's loop plays the loop again, as playback does; a
 * shorter one is its first measures. `prepare` adapts each window's document
 * (the chord file's EXPORT-5).
 */
function loopEvents(windows, voice, options, prepare = (d) => d) {
  const all = [];
  windows.forEach(({ doc: own, startStep, steps }) => {
    const doc = prepare(own);
    const window = loopSteps(doc);
    for (let local = 0; local < steps; local++) {
      stepEvents(doc, local % window, options).forEach((event) => {
        if (event.voice === voice) all.push({ step: startStep + local, event });
      });
    }
  });
  return all;
}

/**
 * The length a file has, in measures: the chain's whole length when there is
 * one (VMU-220: the sum of its sections × their repeats), else
 * `exportMeasures`'s.
 */
function fileMeasures(doc, measures, chain) {
  if (chain && chain.segments.length > 0) return chain.totalSteps / STEPS_PER_MEASURE;
  return exportMeasures(doc, measures);
}

/** A file at `bpm` with one empty track named `name`, and that track. */
function newFile(bpm, name) {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  const track = midi.addTrack();
  track.name = name;
  return { midi, track };
}

/** A MIDI variable-length quantity. */
function variableLength(value) {
  const bytes = [value & 0x7f];
  for (let rest = value >>> 7; rest > 0; rest >>>= 7) bytes.unshift((rest & 0x7f) | 0x80);
  return bytes;
}

/** The SMF's track chunks as { start (of the 8-byte chunk header), length (of its data) }. */
function trackChunks(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = [];
  for (let at = 8 + view.getUint32(4); at < bytes.length; at += 8 + chunks.at(-1).length) {
    chunks.push({ start: at, length: view.getUint32(at + 4) });
  }
  return chunks;
}

/**
 * The bytes of a file (one tempo track, then one track per part) with the
 * EXPORT-7 header: the 4/4 measure (written by
 * @tonejs/midi), then two events the library cannot write correctly, put in
 * the bytes it produced:
 *   - the key signature, in the tempo track at tick 0 (the library's own writer
 *     is wrong — it writes `keyIndex + 7` where its reader takes
 *     `keySignatureKeys[key + 7]`, so a C major would be written as 14 sharps);
 *   - the end of every clip track, delayed to the window's last tick (the
 *     library always ends a track right after its last event).
 * Both are read back, in the tests, with the same library.
 */
function finishFile(midi, doc, measures, header) {
  if (!header) return midi.toArray();
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [...TIME_SIGNATURE] });
  midi.header.update();
  const endTick = measures * TIME_SIGNATURE[0] * midi.header.ppq;
  // The clip ends where the window ends: a note that would sound past it (a chord
  // held beyond the last measure) is cut there, in every track. Only its duration
  // changes; a note that ends in the clip is not touched.
  // A note that STARTS at or after the end (a swing or humanisation offset on the
  // last step) is dropped: it would sit outside the clip, and every track of one
  // export must end on the same tick (VMU-252).
  midi.tracks.forEach((track) => {
    for (let i = track.notes.length - 1; i >= 0; i--) if (track.notes[i].ticks >= endTick) track.notes.splice(i, 1);
    track.notes.forEach((note) => {
      if (note.ticks + note.durationTicks > endTick) note.durationTicks = Math.max(0, endTick - note.ticks);
    });
  });
  const bytes = midi.toArray();
  const [tempoChunk, ...clipChunks] = trackChunks(bytes);

  const signature = midiKeySignature(doc.key);
  const sharps = signature ? MAJOR_KEY_SHARPS[MAJOR_KEY_NAMES.indexOf(signature.key)] : 0;
  const keyEvent = signature ? [0x00, 0xff, 0x59, 0x02, sharps & 0xff, signature.scale === "minor" ? 1 : 0] : [];

  /** A chunk of the output: the 8-byte header of `chunk` with its new length, then `data`. */
  const chunkBytes = (chunk, data) => {
    const out = new Uint8Array(8 + data.length);
    out.set(bytes.subarray(chunk.start, chunk.start + 4));
    new DataView(out.buffer).setUint32(4, data.length);
    out.set(data, 8);
    return out;
  };
  const dataOf = (chunk) => bytes.subarray(chunk.start + 8, chunk.start + 8 + chunk.length);

  const parts = [bytes.subarray(0, tempoChunk.start), chunkBytes(tempoChunk, [...keyEvent, ...dataOf(tempoChunk)])];
  const endOfTrack = [0x00, 0xff, 0x2f, 0x00];
  clipChunks.forEach((chunk, index) => {
    const data = dataOf(chunk);
    if (!endOfTrack.every((byte, i) => data[data.length - 4 + i] === byte)) throw new Error("export: unexpected end of track");
    const lastTick = midi.tracks[index].notes.reduce((last, note) => Math.max(last, note.ticks + note.durationTicks), 0);
    const delay = variableLength(Math.max(0, endTick - lastTick));
    parts.push(chunkBytes(chunk, [...data.subarray(0, data.length - 4), ...delay, 0xff, 0x2f, 0x00]));
  });
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  parts.reduce((at, part) => (result.set(part, at), at + part.length), 0);
  return result;
}

/**
 * One clip track to write: its name, its MIDI channel (0-based) and its notes.
 * @typedef {{ name: string, channel: number, notes: Array<{ midi: number, time: number, duration: number, velocity: number }> }} ClipTrack
 */

/** Channel 10 is standard for drums in GM (0-indexed = 9). */
const DRUM_CHANNEL = 9;

/**
 * A file of one tempo track and `tracks`, in that order.
 * @param {ClipTrack[]} tracks
 */
function writeFile(tracks, doc, bpm, measures, header) {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  tracks.forEach(({ name, channel, notes }) => {
    const track = midi.addTrack();
    track.name = name;
    track.channel = channel;
    notes.forEach((note) => track.addNote(note));
  });
  return finishFile(midi, doc, measures, header);
}

/**
 * EXPORT-6 (VMU-217): the GM percussion key of a drum row, read from the row's
 * **name**. VMU-230: the table lives in trackMapping.js (DRUM_CLASSES) and
 * playback reads the same one to pick its voice, so what is heard and what is
 * written cannot name a row differently.
 *
 * First match wins, so the specific names come before the general ones. A
 * name this table does not know keeps `fallback`, the key of the voice
 * playback plays it with (dispatch.js DRUM_GM_KEY) — the pre-VMU-217 export.
 * Names present in bricks.json today: Kick, Snare, Hat, Rim, Clap, Crash. The rest
 * are kept for the styles to come, on the usual GM drum-kit keys.
 *
 * @param {string} trackName the drum row's name ("Kick", "Rim", "Crash", ...)
 * @param {number} fallback GM key to keep for a name the table does not know
 * @returns {number} GM percussion key (channel 10)
 */
export function drumExportKey(trackName, fallback) {
  return drumGmKey(trackName, fallback);
}

/** What each file is called in a file name, by interface language. */
const PART_LABELS = {
  fr: { drums: "Batterie", chords: "Accords", bass: "Basse", melody: "Mélodie", loop: "Boucle" },
  en: { drums: "Drums", chords: "Chords", bass: "Bass", melody: "Melody", loop: "Loop" },
  pt: { drums: "Bateria", chords: "Acordes", bass: "Baixo", melody: "Melodia", loop: "Loop" },
  zh: { drums: "鼓", chords: "和弦", bass: "贝斯", melody: "旋律", loop: "循环" },
};

/** Note names of the 12 pitch classes: Do-Ré-Mi for fr/pt, letters for en/zh (the app's NOTES). */
const KEY_NAMES = {
  eu: ["Do", "Do#", "Ré", "Ré#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"],
  us: ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"],
};

/**
 * The tonic's name in the interface language (Do-Ré-Mi for fr/pt, letters for
 * en/zh), "" for a document without a key.
 * @param {{ rootValue: number }|null|undefined} key
 * @param {string} [lang]
 */
export function tonicName(key, lang = "fr") {
  const names = lang === "fr" || lang === "pt" ? KEY_NAMES.eu : KEY_NAMES.us;
  return key && Number.isInteger(key.rootValue) ? names[((key.rootValue % 12) + 12) % 12] : "";
}

/** One piece of a file name: no character Windows forbids, spaces as "-". Accents stay. */
function fileNamePart(text) {
  return String(text ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/\.+$/, "");
}

/**
 * VMU-217: the name of an exported file — `VMU_<style>_<key>_<bpm>bpm_<A|B>_<part>.mid`,
 * e.g. `VMU_Bossa-Nova_Sol_130bpm_A_Batterie.mid` — so the three files of a
 * style, and its two variations, never collide in a DAW's drop zone.
 * Style, key and part are in the interface language.
 *
 * @param {Object} file
 * @param {string} [file.styleName] the style's name in the interface language
 * @param {{ rootValue: number }|null} [file.key] the document's key (tonic only)
 * @param {"fr"|"en"|"pt"|"zh"|string} [file.lang]
 * @param {number} file.bpm
 * @param {"A"|"B"|string} [file.variation] the displayed variation
 * @param {"drums"|"chords"|"bass"|"melody"|"loop"} file.part "loop" (VMU-132):
 *   the one file that holds every chosen track.
 * @param {string} [file.row] VMU-252: one row of the part ("Kick", "Snare"...),
 *   written after the part: `..._Batterie-Kick.mid`. Absent: the whole part.
 * @returns {string}
 */
export function midiFileName({ styleName, key, lang = "fr", bpm, variation = "A", part, row }) {
  const labels = PART_LABELS[lang] || PART_LABELS.fr;
  const tonic = tonicName(key, lang);
  const parts = [
    "VMU",
    fileNamePart(styleName) || "Studio",
    fileNamePart(tonic),
    `${Math.round(bpm)}bpm`,
    variation === "B" ? "B" : "A",
    // VMU-259: the Studio's « Mélodie » row is the part itself; its data name
    // ("Melody") is not written after the translated label.
    fileNamePart([labels[part] || part, row === MELODY_ROW_NAME ? "" : fileNamePart(row)].filter(Boolean).join("-")),
  ].filter(Boolean);
  return `${parts.join("_")}.mid`;
}

// Each part is two halves: WHICH NOTES it holds (the `*Notes` functions, the
// only place EXPORT-1 to EXPORT-5 live), and the file they are put in — one per
// part (`exportTimeline*`) or one for every part (VMU-132, exportMidiFiles).

/** @returns {ClipTrack["notes"]} */
function drumNotes(doc, bpm, length, chain, rows) {
  const notes = [];
  // The event's GM key is the voice playback plays the row with (dispatch.js
  // DRUM_GM_KEY, VMU-128); the row's name refines it (EXPORT-6, above).
  loopEvents(exportWindows(doc, length, chain), "drums", undefined).forEach(({ step, event }) => {
    if (rows && !rows.includes(event.track)) return; // VMU-252: only the chosen rows
    notes.push({
      midi: drumExportKey(event.track, event.midi[0]),
      time: getEventTime(step, event, bpm),
      duration: EXPORT_DRUM_DURATION_STEPS * getStepDuration(bpm),
      velocity: event.velocity,
    });
  });
  return notes;
}

/** The notes of melodic events, one per event, written as long as they are played. */
function melodicNotes(events, bpm) {
  return events.map(({ step, event }) => ({
    midi: event.midi[0],
    time: getEventTime(step, event, bpm),
    duration: eventDurationSteps(event) * getStepDuration(bpm),
    velocity: event.velocity,
  }));
}

/** @returns {ClipTrack["notes"]} */
function chordNotes(doc, bpm, length, chain, octaveOffset) {
  const notes = [];
  loopEvents(exportWindows(doc, length, chain), "chords", { octaveOffset }, withExportedChordRow).forEach(({ step, event }) => {
    event.midi.forEach((note) => {
      notes.push({
        midi: note,
        time: getEventTime(step, event, bpm),
        duration: event.durationSteps * getStepDuration(bpm),
        // VMU-223: a humanised chord keeps the export's own base force, moved
        // by the same factor as the force playback plays it at.
        velocity: Math.min(1, EXPORT_CHORD_VELOCITY * (event.velocityScale ?? 1)),
      });
    });
  });
  return notes;
}

/** VMU-252: only the melodic rows that are not the bass line, and of those the chosen ones. */
function melodyNotes(doc, bpm, length, chain, rows) {
  const events = loopEvents(exportWindows(doc, length, chain), "melody", undefined).filter(
    ({ event }) => event.role === "melody" && (!rows || rows.includes(event.track)),
  );
  return melodicNotes(events, bpm);
}

/**
 * The drum file of a timeline document: every drum row (or only `rows`, by
 * name - VMU-252), over its window. Each row keeps its own GM key, so a file
 * with a single row is that row of the combined file, note for note.
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {number} bpm
 */
export function exportTimelineDrums(doc, bpm, { measures, header = true, chain = null, rows = null } = {}) {
  const length = fileMeasures(doc, measures, chain);
  const track = { name: "Drums", channel: DRUM_CHANNEL, notes: drumNotes(doc, bpm, length, chain, rows) };
  return writeFile([track], doc, bpm, length, header);
}

/**
 * VMU-245: the bass notes the bass file writes, as the events playback plays
 * (`{ step, event }`, step order, over the file's window): the one source the
 * MIDI file and the TD-3 sheet (audio/td3Sheet.js) both read.
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {{ measures?: number, chain?: import("../core/sections").ChainPlan|null }} [options]
 * @returns {Array<{ step: number, event: import("./dispatch").StepEvent }>}
 */
export function bassNoteEvents(doc, { measures, chain = null } = {}) {
  const length = fileMeasures(doc, measures, chain);
  return loopEvents(exportWindows(doc, length, chain), "melody", undefined).filter(({ event }) => isExportedBassNote(event));
}

/**
 * The bass file of a timeline document: its bass rows, over its window.
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {number} bpm
 */
export function exportTimelineBass(doc, bpm, { measures, header = true, chain = null } = {}) {
  const length = fileMeasures(doc, measures, chain);
  const track = { name: "Bass", channel: 0, notes: melodicNotes(bassNoteEvents(doc, { measures, chain }), bpm) };
  return writeFile([track], doc, bpm, length, header);
}

/**
 * The chord file of a timeline document: its chords where the chord row
 * strikes them, over its window.
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {number} bpm
 * @param {{ octaveOffset?: number }} [options] the Studio "Octave Base" setting
 */
export function exportTimelineChords(doc, bpm, { octaveOffset = 0, measures, header = true, chain = null } = {}) {
  const length = fileMeasures(doc, measures, chain);
  const track = { name: "Chords", channel: 0, notes: chordNotes(doc, bpm, length, chain, octaveOffset) };
  return writeFile([track], doc, bpm, length, header);
}

/**
 * VMU-252: the melodic rows that are not the bass line (role "melody"). The
 * bass file leaves them out (EXPORT-3); each one is a file of its own, with the
 * notes playback plays it with (the tonic: those events are tonic fallbacks).
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {number} bpm
 * @param {{ rows?: string[]|null }} [options] row names; null = every melody row
 */
export function exportTimelineMelody(doc, bpm, { measures, header = true, chain = null, rows = null } = {}) {
  const length = fileMeasures(doc, measures, chain);
  const track = { name: "Melody", channel: 0, notes: melodyNotes(doc, bpm, length, chain, rows) };
  return writeFile([track], doc, bpm, length, header);
}

/**
 * VMU-132: the channels of the tracks that are not drums in the one-file
 * layout: one each, so a player that merges the tracks never ends one track's
 * note with another's. Past fifteen tracks they are used again, from the first.
 */
const PITCHED_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];

/** The GM key of the voice playback plays a row of each coarse role with (dispatch.js DRUM_GM_KEY). */
const DRUM_FALLBACK_KEY = { kick: 36, snare: 38, hat: 42 };

/**
 * VMU-252: the rows of a document an export can write one by one - its drum
 * rows (with the GM key each is written on) and its melody rows, in row order,
 * one entry per name. VMU-258: a melody row with no cell is left out.
 * @param {import("../core/timeline").TimelineDoc} doc
 * @returns {{ drums: Array<{ name: string, key: number }>, melody: Array<{ name: string }> }}
 */
export function exportRows(doc) {
  const drums = [];
  const melody = [];
  doc.tracks.forEach((track) => {
    if (track.role === "kick" || track.role === "snare" || track.role === "hat") {
      if (!drums.some((row) => row.name === track.name)) drums.push({ name: track.name, key: drumExportKey(track.name, DRUM_FALLBACK_KEY[track.role]) });
    } else if (track.role === "melody" && (track.steps.some(Boolean) || track.muted) && !melody.some((row) => row.name === track.name)) {
      // VMU-258: an empty melody row (the Studio's « Mélodie » row before
      // anything is sent to it) has nothing to write and is not offered.
      // VMU-259: a muted row (withMutedTracks empties its cells) stays listed,
      // like the drum rows: its file is silent, and another section of a chain
      // may still play it.
      melody.push({ name: track.name });
    }
  });
  return { drums, melody };
}

/**
 * The order a style's parts are written and listed in.
 * @type {Array<"drums"|"chords"|"bass">}
 */
export const PART_ORDER = ["drums", "chords", "bass"];

/**
 * VMU-228: the files one gesture exports — one per variation and per part, A
 * then B, in the order drums, chords, bass — each from the document that
 * variation plays (the caller builds it by the very path playback uses), at
 * `measures` measures (the document's window when absent), with the header of
 * EXPORT-7.
 *
 * @param {Object} request
 * @param {Array<{ variation: "A"|"B", doc: import("../core/timeline").TimelineDoc, chain?: import("../core/sections").ChainPlan|null }>} request.documents
 *   VMU-220: with a `chain`, the file holds the whole chain (and `measures` is
 *   not read): every section, every repeat, end to end.
 * @param {Array<"drums"|"chords"|"bass"|"melody">} request.parts
 * @param {"combined"|"tracks"} [request.drumMode] VMU-252: "combined" (one drum
 *   file, each row on its GM key - the default, today's file) or "tracks" (one
 *   file per drum row, each on its own GM key)
 * @param {string[]|null} [request.drumRows] the drum rows (by name) to write; null = all
 * @param {string[]|null} [request.melodyRows] the melody rows (by name), one file each; null = all
 * @param {"files"|"single"} [request.layout] VMU-132: "files" (one file per
 *   track - the default) or "single" (per variation, one file holding those
 *   same tracks, in the same order; `part` is then "loop")
 * @param {number} request.bpm
 * @param {number} [request.measures]
 * @param {number} [request.octaveOffset]
 * @param {string} [request.styleName] the style's name in the interface language
 * @param {string} [request.lang]
 * @returns {Array<{ name: string, variation: "A"|"B", part: string, data: Uint8Array }>}
 */
export function exportMidiFiles({ documents, parts, bpm, measures, octaveOffset = 0, styleName, lang, drumMode = "combined", drumRows = null, melodyRows = null, layout = "files" }) {
  const writers = {
    drums: (doc, chain, rows) => exportTimelineDrums(doc, bpm, { measures, header: true, chain, rows }),
    chords: (doc, chain) => exportTimelineChords(doc, bpm, { octaveOffset, measures, header: true, chain }),
    bass: (doc, chain) => exportTimelineBass(doc, bpm, { measures, header: true, chain }),
    melody: (doc, chain, rows) => exportTimelineMelody(doc, bpm, { measures, header: true, chain, rows }),
  };
  // The same notes, as tracks of the one file. Their names are ASCII: a MIDI
  // file's text is not safe beyond it.
  const trackNotes = {
    drums: (doc, chain, rows, length) => drumNotes(doc, bpm, length, chain, rows),
    chords: (doc, chain, rows, length) => chordNotes(doc, bpm, length, chain, octaveOffset),
    bass: (doc, chain) => melodicNotes(bassNoteEvents(doc, { measures, chain }), bpm),
    melody: (doc, chain, rows, length) => melodyNotes(doc, bpm, length, chain, rows),
  };
  const trackName = (part, row) => {
    if (part === "drums") return row ? `Drums ${row}` : "Drums";
    if (part === "melody") return row === MELODY_ROW_NAME ? "Melody" : row;
    return part === "chords" ? "Chords" : "Bass";
  };
  const files = [];
  documents.forEach(({ variation, doc, chain = null }) => {
    /** @type {Array<{ part: string, row: string|null, rows: string[]|null }>} */
    const chosenTracks = [];
    const add = (part, row, rows) => chosenTracks.push({ part, row, rows });
    const available = exportRows(doc);
    const chosen = (list, wanted) => list.filter((row) => !wanted || wanted.includes(row.name)).map((row) => row.name);
    [...PART_ORDER, "melody"]
      .filter((part) => parts.includes(part))
      .forEach((part) => {
        if (part === "drums") {
          const rows = chosen(available.drums, drumRows);
          if (drumMode === "tracks") rows.forEach((row) => add("drums", row, [row]));
          else if (!drumRows) add("drums", null, null);
          else if (rows.length > 0) add("drums", null, rows);
        } else if (part === "melody") {
          chosen(available.melody, melodyRows).forEach((row) => add("melody", row, [row]));
        } else {
          add(part, null, null);
        }
      });

    const fileName = (part, row) => midiFileName({ styleName, key: doc.key, lang, bpm, variation, part, row });
    if (layout !== "single") {
      chosenTracks.forEach(({ part, row, rows }) =>
        files.push({
          name: fileName(part, row),
          variation,
          part,
          ...(row ? { row } : {}),
          data: writers[part](doc, chain, rows),
        }),
      );
    } else if (chosenTracks.length > 0) {
      const length = fileMeasures(doc, measures, chain);
      let pitched = 0;
      const tracks = chosenTracks.map(({ part, row, rows }) => ({
        name: trackName(part, row),
        channel: part === "drums" ? DRUM_CHANNEL : PITCHED_CHANNELS[pitched++ % PITCHED_CHANNELS.length],
        notes: trackNotes[part](doc, chain, rows, length),
      }));
      files.push({ name: fileName("loop"), variation, part: "loop", data: writeFile(tracks, doc, bpm, length, true) });
    }
  });
  return files;
}

// ─── Pre-T3 signatures ───────────────────────────────────────────────
// A style's selection in, the document the Studio builds from it
// (timelineFromSelection, 4 measures) exported through the functions above.

// `options` (VMU-228): `{ header: false }` writes the file as it was before the
// header (ExportGolden.test.js freezes both).

export function exportDrums(drumTracks, bpm, _genreName, options) {
  return exportTimelineDrums(timelineFromSelection({ drums: drumTracks }), bpm, options);
}

export function exportBass(melodyTracks, brick, progression, bpm, options) {
  if (!melodyTracks || !brick || !progression) return newFile(bpm, "Bass").midi.toArray();
  return exportTimelineBass(timelineFromSelection({ brick, melody: melodyTracks, progression }), bpm, options);
}

export function exportChords(brick, progression, rhythm, octaveOffset, bpm, _genreName, options) {
  if (!progression || progression.length === 0 || !brick) return newFile(bpm, "Chords").midi.toArray();

  // VMU-125: callers should pass the rhythm actually played (customRhythm ||
  // activeBrick.chordRhythm || [0], computed in useStudioMode.js). Falling
  // back to brick.chordRhythm here only covers callers that predate that
  // parameter; it ignores any per-session override, which is the bug.
  // An empty rhythm is EXPORT-5's case: the document's base is the style's
  // own chord row, which the export writes instead.
  const styleRhythm = brick.chordRhythm || [0];
  const style = timelineFromSelection({ brick, progression, rhythm: styleRhythm });
  const played = timelineFromSelection({ brick, progression, rhythm: rhythm || styleRhythm }, { base: style.base });
  return exportTimelineChords(played, bpm, { ...options, octaveOffset });
}

export function triggerMidiDownload(midiArrayBuffer, filename) {
  const blob = new Blob([midiArrayBuffer], { type: "audio/midi" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
