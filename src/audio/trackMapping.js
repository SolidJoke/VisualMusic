// Shared between playback (useSequencer.js) and MIDI export (MidiExporter.js).
// Both must resolve a track's instrument identically, or the exported file
// drifts from what the sequencer plays. That drift is exactly what VMU-128
// (drums) and VMU-125 (chords) were: two copies of the same rule that had
// quietly diverged. Putting the rule here once, imported by both sides, makes
// that divergence impossible instead of merely reminding someone not to
// introduce it again.
//
// T3: the rules below are applied once, when a style fills the timeline
// document (core/timeline.js), and their answer is stored as the track's
// `role`; nothing re-derives a role from a name afterwards. The chord rhythm
// rule that lived here too (`shouldPlayChordStep`) became the chord row of
// that document: it is applied once, by core/timeline.js's `chordHitCells`.

/**
 * Classifies a drum track by name into the GM percussion role it plays as.
 * Mirrors the naming convention every style in bricks.json follows: a track
 * literally named "Kick" is the kick, "Snare"/"Clap"/"Rim" are the snare
 * group, and anything else (Hat, Crash, Perc, ...) falls back to hi-hat —
 * this is what useSequencer's playback loop has always done; MidiExporter
 * used to default the "anything else" case to kick instead (VMU-128).
 * @param {string} trackName
 * @returns {"kick" | "snare" | "hat"}
 */
export function classifyDrumTrack(trackName) {
  const name = (trackName || "").toLowerCase();
  if (name.includes("kick")) return "kick";
  if (name.includes("snare") || name.includes("clap") || name.includes("rim")) return "snare";
  return "hat";
}

/**
 * Classifies a melodic track by name: a track whose name contains "bass" is
 * the bass line, which follows the chord of the moment; any other melodic
 * track is a melody, which playback plays as the tonic. Before T3 this was
 * written twice — in dispatch.js (which note a track plays) and in
 * MidiExporter.js (which tracks the bass file keeps, EXPORT-3) — as the same
 * `name.toLowerCase().includes("bass")`; both now read the role it gives.
 * @param {string} trackName
 * @returns {"bass" | "melody"}
 */
export function classifyMelodicTrack(trackName) {
  return (trackName || "").toLowerCase().includes("bass") ? "bass" : "melody";
}

/**
 * VMU-230 — the one table that names what a drum row IS, read by playback
 * (playStep.js: which voice sounds) and by the MIDI export (MidiExporter.js
 * drumExportKey: which GM key is written). Before it, the export had this
 * table and playback sorted every row into kick / snare / hi-hat, so a "Rim",
 * a "Clap" or a "Crash" was exported right and heard wrong. First match
 * wins, so the specific names come before the general ones.
 *
 * `[pattern, class, GM percussion key (channel 10)]`. A name no pattern knows
 * has no class: playback keeps the coarse voice (`classifyDrumTrack`), the
 * export keeps the key of that voice.
 */
const DRUM_CLASSES = [
  [/\b(kick|bass ?drum)\b/, "kick", 36],
  [/\b(rim|rimshot|side ?stick)\b/, "rim", 37],
  [/\bsnare\b/, "snare", 38],
  [/\bclaps?\b/, "clap", 39],
  [/\b(open|ouvert|aberto)\b.*\bhi-?hat\b|\bhi-?hat\b.*\bopen\b|\bopen\b.*\bhat\b|\bhat\b.*\bopen\b/, "openHat", 46],
  [/\bpedal\b/, "pedalHat", 44],
  [/\b(hi-?hat|hat|charleston)\b/, "hat", 42],
  [/\b(floor|low)\b.*\btom\b|\btom\b.*\b(floor|low)\b/, "tomLow", 41],
  [/\b(high|hi)\b.*\btom\b|\btom\b.*\b(high|hi)\b/, "tomHigh", 48],
  [/\btom(-?tom)?s?\b/, "tomMid", 45],
  [/\bcrash\b/, "crash", 49],
  [/\bride\b/, "ride", 51],
  [/\bsplash\b/, "splash", 55],
  [/\bcowbell\b/, "cowbell", 56],
  [/\btambourine\b/, "tambourine", 54],
  [/\bshaker\b/, "shaker", 70],
];

/**
 * @typedef {"kick"|"rim"|"snare"|"clap"|"openHat"|"pedalHat"|"hat"|"tomLow"|"tomHigh"|"tomMid"|"crash"|"ride"|"splash"|"cowbell"|"tambourine"|"shaker"} DrumClass
 */

function drumHit(trackName) {
  const name = String(trackName || "").toLowerCase();
  return DRUM_CLASSES.find(([pattern]) => pattern.test(name));
}

/**
 * The fine class of a drum row by name, or null when the name is unknown.
 * @param {string} trackName
 * @returns {DrumClass | null}
 */
export function drumClass(trackName) {
  const hit = drumHit(trackName);
  return hit ? /** @type {DrumClass} */ (hit[1]) : null;
}

/**
 * The GM percussion key of a drum row, `fallback` for an unknown name.
 * @param {string} trackName
 * @param {number} fallback
 * @returns {number}
 */
export function drumGmKey(trackName, fallback) {
  const hit = drumHit(trackName);
  return hit ? /** @type {number} */ (hit[2]) : fallback;
}

/**
 * The extra synthesized voice playback plays a class with, for the classes
 * the three Studio drum synths (kick, snare, hat) do not cover. Absent = the
 * class sounds on its coarse synth, as before (pedal hat, cowbell, tambourine
 * and shaker have no voice of their own yet; no style uses them).
 * @type {Partial<Record<DrumClass, string>>}
 */
export const EXTRA_DRUM_VOICE = {
  rim: "rim",
  clap: "clap",
  openHat: "openHat",
  crash: "crash",
  splash: "crash",
  ride: "ride",
  tomLow: "tomLow",
  tomMid: "tomMid",
  tomHigh: "tomHigh",
};

/**
 * The extra voice a drum row's name asks for, or null when the coarse synth
 * (kick / snare / hat) plays it.
 * @param {string} trackName
 * @returns {string | null}
 */
export function extraDrumVoice(trackName) {
  const cls = drumClass(trackName);
  return (cls && EXTRA_DRUM_VOICE[cls]) || null;
}
