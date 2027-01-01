// @ts-check
/**
 * generate/generators.js — the Studio's generators, each one a thin
 * adapter over the module that already holds its rules (VMU-234). The rules
 * themselves do not move: progressionEdit.js, chance.js, keyChoice.js and
 * groove.js stay the place to read them. The contract is generate/contract.js.
 *
 * @module core/generate/generators
 */
import { defineGenerator } from "./contract";
import { applyEditedChords } from "../progressionEdit";
import { applyChance, emptyChance, isNeutral } from "../chance";
import { effectiveRoot, transposeTimeline } from "../keyChoice";
import { grooveOf, HUMANIZE_DEFAULT, SWING_DEFAULT } from "../groove";
import { newSeed } from "../random";
import { applyBassline, basslineAfterFreeze, emptyBassline, isBasslineActive, materializeBassline } from "../bassline";
import { applyVary, emptyVary, isVaryActive, materializeVary } from "../vary";
import { layerOfRow } from "../layers";
import { applyMelody, emptyMelody, isMelodyActive, materializeMelody } from "../melody";
import { applyArpeggio, arpeggioAfterFreeze, emptyArpeggio } from "../arpeggio";

/** The variation a theme plays: "B", or "A" for anything else. */
export function variationOf(theme) {
  return theme === "B" ? "B" : "A";
}

/**
 * VMU-127 — the progression edited chord by chord, one list per variation
 * (`CustomChords | null`). The list of the variation that plays is laid over
 * the window it sets, in the STYLE's tonic (the key comes later).
 */
export const progressionGenerator = defineGenerator({
  id: "progression",
  kind: "edit",
  reads: ["theme", "cycleSteps"],
  initial: () => null,
  isActive: (customChords) => Boolean(customChords && (customChords.A || customChords.B)),
  // The edits were made on the old style's chords: they go with them, or stay
  // with them when the chords are held (VMU-229).
  forNewStyle: (customChords, kept) => (kept?.includes("chords") ? customChords : null),
  apply: (doc, customChords, { theme, cycleSteps }) => {
    const edited = customChords?.[variationOf(theme)] ?? null;
    return { doc: edited ? applyEditedChords(doc, edited, cycleSteps) : doc };
  },
});

/**
 * VMU-225 — « Proposer »: a generated melody (core/melody.js) replaces the
 * « Mélodie » row. An "edit" ("hear the original" skips it). AFTER the
 * progression: the line follows the edited chords. BEFORE the bassline: a
 * Figer runs every upstream generator's `afterFreeze`, and the bass's turns
 * its line off — freezing the melody must leave the bass alone. Before the
 * chance and Varier like the bass: both treat the row as any row. It reads
 * Math & Rythmes' circle (`context.circle`) for its « du cercle » rhythm, and
 * its own seed (« Une autre version » changes the melody only). Figer writes
 * it as `customMelody`, the row's own cells.
 */
export const melodyGenerator = defineGenerator({
  id: "melody",
  kind: "edit",
  reads: ["circle"],
  initial: () => emptyMelody(newSeed()),
  isActive: (melody) => isMelodyActive(melody),
  // The line is drawn on the chords of whatever style plays. At a change of
  // style in the Studio it is off (VMU-229): held, it has been written down
  // (core/heldLayers.js); not held, the new style has none.
  forNewStyle: (melody, kept) => (kept && isMelodyActive(melody) ? { ...melody, on: false } : melody),
  apply: (doc, melody, { circle }) => applyMelody(doc, melody, circle),
  materialize: (doc, melody, context) => materializeMelody(doc, melody, context),
});

/**
 * VMU-244b — « Basse électro »: a generated bassline (core/bassline.js, six
 * families) replaces the style's bass row. An "edit" ("hear the original"
 * skips it), applied after the progression (the chords it may follow are the
 * edited ones) and before the chance and Varier, so both treat the line as any
 * row. Figer writes it as the bass override.
 */
export const basslineGenerator = defineGenerator({
  id: "bassline",
  kind: "edit",
  reads: ["seed"],
  initial: () => emptyBassline(),
  isActive: (bassline) => isBasslineActive(bassline),
  // The line is the same in any style: pedal on the key, in its scale. It goes
  // only when the bass is not held (VMU-229).
  forNewStyle: (bassline, kept) => (kept && !kept.includes("bass") && isBasslineActive(bassline) ? { ...bassline, family: null, octave: 2 } : bassline),
  apply: (doc, bassline, { seed }) => applyBassline(doc, bassline, seed),
  materialize: (doc, bassline, context) => materializeBassline(doc, bassline, context),
  // A later Figer (Varier's) holds the line in its cells: the line is spent.
  afterFreeze: (bassline) => basslineAfterFreeze(bassline),
});

/**
 * VMU-224 — the arpeggio (core/arpeggio.js): the chord row played one note at
 * a time. An "edit" ("hear the original" leaves it out). It follows the chord
 * layer (VMU-229). BEFORE the chance and Varier, which then treat the
 * arpeggiated chord row like a row of hits; Figer keeps those hits in its
 * settings (`afterFreeze`).
 */
export const arpeggioGenerator = defineGenerator({
  id: "arpeggio",
  kind: "edit",
  reads: ["seed"],
  initial: () => emptyArpeggio(),
  isActive: (arpeggio) => arpeggio.on === true,
  forNewStyle: (arpeggio, kept) => (kept?.includes("chords") || !arpeggio.on ? arpeggio : { ...arpeggio, on: false, frozen: null }),
  apply: (doc, arpeggio, { seed }) => ({ doc: applyArpeggio(doc, arpeggio, seed) }),
  afterFreeze: (arpeggio, output) => arpeggioAfterFreeze(arpeggio, output),
});

/**
 * VMU-221 — a chance per cell, a density per track, and the Studio's seed
 * (`ChanceSettings`). Applied after the progression, before the key; the
 * removed hits are the grid's marks.
 */
export const chanceGenerator = defineGenerator({
  id: "chance",
  kind: "edit",
  reads: [],
  initial: () => emptyChance(newSeed()),
  isActive: (chance) => !isNeutral(chance),
  // The chances and densities are keyed by the style's tracks: they stay with
  // the rows that are held (VMU-229), the others go. The seed stays (the
  // version stays the version).
  forNewStyle: (chance, kept) => {
    if (isNeutral(chance)) return chance;
    const ofKept = (/** @type {Object<string, any>} */ byRow) =>
      Object.fromEntries(Object.entries(byRow).filter(([id]) => kept?.includes(/** @type {any} */ (layerOfRow(id)))));
    return { ...emptyChance(chance.seed), chances: ofKept(chance.chances), density: ofKept(chance.density) };
  },
  // VMU-222: once a later generator froze the loop, the thinning is in the
  // cells it froze: the chances and densities are reset, the seed stays.
  afterFreeze: (chance) => (isNeutral(chance) ? chance : emptyChance(chance.seed)),
  apply: (doc, chance) => applyChance(doc, chance),
});

/**
 * VMU-222 — Varier: from one cycle of the loop to the next, a few cells change
 * (`{ amount, track }`, core/vary.js). An "edit" (it changes which notes play,
 * like the chance: "hear the original" leaves it out and it counts in "has
 * edits"), with a `materialize` — Figer. Applied after the chance, before the
 * key; the changed cells are the grid's `modified` marks.
 */
export const varyGenerator = defineGenerator({
  id: "vary",
  kind: "edit",
  reads: ["seed"],
  initial: () => emptyVary(),
  isActive: (vary) => isVaryActive(vary),
  // The track is one of the old style's: it stays with a held layer (VMU-229),
  // else it goes and the amount stays — for every track, so not when a held
  // layer that did not vary would start to: Varier is then off.
  forNewStyle: (vary, kept) => {
    if (vary.track === null || kept?.includes(/** @type {any} */ (layerOfRow(vary.track)))) return vary;
    const held = kept?.includes("drums") || kept?.includes("bass");
    return { ...vary, track: null, amount: held ? 0 : vary.amount };
  },
  apply: (doc, vary, { seed }) => applyVary(doc, vary, seed),
  materialize: (doc, vary, context) => materializeVary(doc, vary, context),
});

/**
 * VMU-219 — the key: the user's tonic (0-11), or null to follow the style's
 * own. Kept across a change of style.
 */
export const transposeGenerator = defineGenerator({
  id: "transpose",
  kind: "play",
  reads: ["styleRoot"],
  initial: () => null,
  isActive: (keyChoice) => keyChoice !== null && keyChoice !== undefined,
  apply: (doc, keyChoice, { styleRoot }) => ({
    doc: transposeTimeline(doc, effectiveRoot(styleRoot, keyChoice) - styleRoot),
  }),
});

/**
 * VMU-223 — the swing and the humanisation (`{ swing, humanize }`), laid on
 * the document last so that playback, the grid and the export read one
 * placement. No groove at 50 % and 0 %: the document is then untouched.
 */
export const grooveGenerator = defineGenerator({
  id: "groove",
  kind: "play",
  reads: ["seed"],
  initial: () => ({ swing: SWING_DEFAULT, humanize: HUMANIZE_DEFAULT }),
  isActive: ({ swing, humanize }) => grooveOf(swing, humanize, 0) !== null,
  apply: (doc, { swing, humanize }, { seed }) => {
    const groove = grooveOf(swing, humanize, seed);
    return { doc: groove ? { ...doc, groove } : doc };
  },
});

/**
 * VMU-274 — « Enchaînés »: the loop's chords placed so that their notes move
 * as little as possible (core/chainedChords.js). A "play" setting like the
 * groove: in the history and a kept version, kept by a change of style and by
 * "hear the original", no edit. Off in a new visit, and a document then
 * carries nothing of it. It only marks the document: the path is computed by
 * whoever reads a chord's notes.
 */
export const chainedGenerator = defineGenerator({
  id: "chained",
  kind: "play",
  reads: [],
  initial: () => false,
  isActive: (on) => on === true,
  apply: (doc, on) => ({ doc: on ? { ...doc, chainedChords: true } : doc }),
});
