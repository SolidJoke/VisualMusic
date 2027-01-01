// @ts-check
/**
 * heldLayers.js — VMU-229: the locks. At a change of style a locked layer stays
 * as it is; the others come from the new style.
 *
 * A held layer is held by its SOURCE STYLE, not by a copy of its cells: its
 * rows are filled from that style by the same functions as before
 * (core/timeline.js), with the same overrides and the same generator settings.
 * So it plays the same steps, accents and degrees in A and in B, its rows keep
 * their ids (what mutes, chances and Varier are keyed by), and an edit made
 * after the change lands on what is heard.
 *
 * What follows which layer:
 *   key.rootValue    the style on screen: every held layer moves to its tonic;
 *   key.scaleKey     the chords: their degrees are read in their own scale;
 *   key.leadingTone  the bass: whether its last step leads into the next chord;
 *   base             each layer's source (the export's empty chord row reads it).
 *
 * A proposed melody is drawn on the chords, the scale and the kick: under
 * another style it would be another line. The change writes it down, one line
 * per variation (`heldLines`).
 *
 * The state functions map the Studio's snapshot (hooks/useStudioMode.js) to the
 * next one, so each is one step of the history. Pure: no React, no Tone.
 *
 * @module core/heldLayers
 */
import { BRICKS } from "./bricks";
import { buildStudioTimeline, studioSelection } from "./timeline";
import { withMelodyRow } from "./melodyRow";
import { transposeTimeline } from "./keyChoice";
import { loopLengthForCycle, maxCycleLength } from "./loopWindow";
import { LAYERS, layerOfRow } from "./layers";
import { initialArrangement, isArrangementActive, sectionChords } from "./sections";
import { isMelodyActive } from "./melody";
import { isBasslineActive } from "./bassline";
import { isVaryActive } from "./vary";
import { freezeGenerator, settingsForNewStyle } from "./generate/studio";

/**
 * @typedef {import("./layers").Layer} Layer
 * @typedef {Partial<Record<Layer, number>>} Held layer -> index of the style it
 *   comes from; only the layers that come from another style than the one on screen
 * @typedef {Partial<Record<Layer, boolean>>} Locks the user's own choices; no key: none made
 * @typedef {import("./timeline").StudioOverrides & { customMelody?: any }} Overrides
 */

/**
 * The Studio's snapshot (what the history and a kept version hold).
 *
 * @typedef {Object} StudioState
 * @property {number} brickIndex
 * @property {string} theme
 * @property {any} customDrums
 * @property {any} customRhythm
 * @property {any} customProgression
 * @property {any} suggestedBassTrack
 * @property {any} customMelody a pattern, or the lines of a held proposal ({ lines })
 * @property {Object<string, any>} generators
 * @property {import("./sections").Arrangement} arrangement
 * @property {any} circle
 * @property {Locks} locks
 * @property {Held} held
 */

/** Nothing held, no choice made (constants: stable identities for memos). */
export const NO_HELD = Object.freeze(/** @type {Held} */ ({}));
export const NO_LOCKS = Object.freeze(/** @type {Locks} */ ({}));

// ─── the document ────────────────────────────────────────────────────

/** The style each layer comes from. @param {number} brickIndex @param {Held} held @returns {Record<Layer, number>} */
export function layerSources(brickIndex, held) {
  const own = Number(brickIndex);
  return { drums: held.drums ?? own, chords: held.chords ?? own, bass: held.bass ?? own, melody: held.melody ?? own };
}

/** @param {number} brickIndex @param {Held} held whether a row or a chord comes from another style */
function isComposed(brickIndex, held) {
  const { drums, chords, bass } = layerSources(brickIndex, held);
  return [drums, chords, bass].some((source) => source !== Number(brickIndex));
}

/**
 * The Studio's document: what core/timeline.js fills for the style and its
 * overrides, each held layer filled from its own style, plus the « Mélodie »
 * row (VMU-258). With nothing held: exactly the style's document.
 *
 * @param {{ brickIndex: number, theme: string, overrides?: Overrides, held?: Held, lengthMeasures?: number }} options
 * @returns {import("./timeline").TimelineDoc}
 */
export function buildHeldDocument({ held = NO_HELD, ...options }) {
  const melody = options.overrides?.customMelody ?? null;
  const own = buildStudioTimeline(options);
  if (!isComposed(options.brickIndex, held)) return withMelodyRow(own, melody);

  const docs = new Map([[Number(options.brickIndex), own]]);
  const docOf = (/** @type {number} */ index) => {
    if (!docs.has(index)) docs.set(index, buildStudioTimeline({ ...options, brickIndex: index }));
    return /** @type {import("./timeline").TimelineDoc} */ (docs.get(index));
  };
  const sources = layerSources(options.brickIndex, held);
  const drums = docOf(sources.drums);
  const bass = docOf(sources.bass);
  const ownKey = /** @type {import("./timeline").TimelineKey} */ (own.key);
  const chordsOwnKey = docOf(sources.chords);
  const chords = transposeTimeline(chordsOwnKey, ownKey.rootValue - /** @type {any} */ (chordsOwnKey.key).rootValue);

  const rows = (/** @type {(doc: any) => import("./timeline").TimelineTrack[]} */ tracksOf) => [
    ...tracksOf(drums).filter((track) => layerOfRow(track.id) === "drums"),
    ...tracksOf(chords).filter((track) => layerOfRow(track.id) === "chords"),
    ...tracksOf(bass).filter((track) => layerOfRow(track.id) === "bass"),
  ];
  return withMelodyRow(
    {
      ...own,
      key: {
        rootValue: ownKey.rootValue,
        scaleKey: /** @type {any} */ (chords.key).scaleKey,
        ...(bass.key?.leadingTone === false ? { leadingTone: /** @type {false} */ (false) } : {}),
      },
      chords: chords.chords,
      tracks: rows((doc) => doc.tracks),
      base: { chords: chords.base.chords, tracks: rows((doc) => doc.base.tracks) },
    },
    melody,
  );
}

/**
 * What the panels show and edit (timeline.js `studioSelection`), each layer
 * from its source.
 *
 * @param {number} brickIndex
 * @param {string} theme
 * @param {Overrides} overrides
 * @param {Held} held
 * @returns {import("./timeline").StudioSelection}
 */
export function heldSelection(brickIndex, theme, overrides, held) {
  const sources = layerSources(brickIndex, held);
  const of = (/** @type {number} */ index) => studioSelection(BRICKS.at(index), theme, overrides);
  if (!isComposed(brickIndex, held)) return of(Number(brickIndex));
  const chords = of(sources.chords);
  return { drums: of(sources.drums).drums, melody: of(sources.bass).melody, progression: chords.progression, rhythm: chords.rhythm };
}

/** Whether B plays something else than A: one of the sources has a variation, or the held melody has two lines. */
export function heldHasVariationB(/** @type {number} */ brickIndex, /** @type {Held} */ held, /** @type {any} */ customMelody = null) {
  const sources = layerSources(brickIndex, held);
  return Boolean(
    BRICKS.at(sources.drums)?.drumTracksVariation ||
      BRICKS.at(sources.bass)?.melodyTracksVariation ||
      BRICKS.at(sources.chords)?.nnsProgressionVariation ||
      (customMelody?.lines && JSON.stringify(customMelody.lines.A) !== JSON.stringify(customMelody.lines.B)),
  );
}

// ─── the held melody's lines ─────────────────────────────────────────

/** @param {string} theme @returns {"A"|"B"} */
const variationOf = (theme) => (theme === "B" ? "B" : "A");

/** The key of a held melody's line: the section's own if it has one, else the variation's. */
function lineKey(/** @type {any} */ customMelody, /** @type {string} */ theme, /** @type {string} */ section) {
  const own = `${section}:${variationOf(theme)}`;
  return own in customMelody.lines ? own : variationOf(theme);
}

/**
 * The pattern the « Mélodie » row plays: `customMelody` itself, or the line a
 * held proposal had there.
 *
 * @param {any} customMelody
 * @param {string} theme
 * @param {string} section
 */
export function melodyLine(customMelody, theme, section) {
  return customMelody?.lines ? customMelody.lines[lineKey(customMelody, theme, section)] ?? null : customMelody ?? null;
}

/** `customMelody` with the line that plays there replaced: the other lines stay. */
export function withMelodyLine(/** @type {any} */ customMelody, /** @type {string} */ theme, /** @type {string} */ section, /** @type {any} */ pattern) {
  if (!customMelody?.lines) return pattern;
  return { lines: { ...customMelody.lines, [lineKey(customMelody, theme, section)]: pattern } };
}

/** `customMelody` with section `to` playing the lines of `from` (a section just added or copied). */
export function withSectionLines(/** @type {any} */ customMelody, /** @type {string} */ from, /** @type {string} */ to) {
  if (!customMelody?.lines) return customMelody;
  const lines = { ...customMelody.lines };
  for (const theme of ["A", "B"]) lines[`${to}:${theme}`] = melodyLine(customMelody, theme, from);
  return { lines };
}

/** The overrides a variation of a section plays: the melody's own line there. */
export function overridesAt(/** @type {Overrides} */ overrides, /** @type {string} */ theme, /** @type {string} */ section) {
  return overrides.customMelody?.lines ? { ...overrides, customMelody: melodyLine(overrides.customMelody, theme, section) } : overrides;
}

/**
 * The chain's source document for a variation of a section, and the longest
 * cycle its window was made for.
 *
 * @param {{ brickIndex: number, held: Held, overrides: Overrides }} loop
 * @param {string} theme
 * @param {string} section
 */
export function sourceAt({ brickIndex, held, overrides }, theme, section) {
  const own = overridesAt(overrides, theme, section);
  const cycleSteps = maxCycleLength(own);
  const { lengthMeasures } = loopLengthForCycle(cycleSteps);
  return { doc: buildHeldDocument({ brickIndex, theme, overrides: own, held, lengthMeasures }), cycleSteps };
}

/** @param {StudioState} state @returns {Overrides} */
function overridesOf({ customDrums, customRhythm, customProgression, suggestedBassTrack, customMelody }) {
  return { customDrums, customRhythm, customProgression, suggestedBassTrack, customMelody };
}

/**
 * The lines a melody proposal plays, written down: one per variation, and per
 * section when several are kept (each has its own chords).
 *
 * @param {StudioState} state
 * @param {boolean} everySection
 */
function heldLines(state, everySection) {
  const { arrangement, generators } = state;
  const loop = { brickIndex: state.brickIndex, held: state.held, overrides: overridesOf(state) };
  const styleRoot = BRICKS.at(state.brickIndex).rootValue;
  const line = (/** @type {string} */ section, /** @type {string} */ theme) => {
    const { doc, cycleSteps } = sourceAt(loop, theme, section);
    const settings = { ...generators, progression: sectionChords(arrangement, generators.progression, section) };
    const frozen = freezeGenerator(doc, settings, "melody", { theme, styleRoot, cycleSteps, circle: state.circle });
    return /** @type {any} */ (frozen?.overrides)?.customMelody ?? null;
  };
  /** @type {Record<string, any>} */
  const lines = { A: line(arrangement.active, "A"), B: line(arrangement.active, "B") };
  if (everySection && arrangement.sections.length > 1) {
    for (const { id } of arrangement.sections) for (const theme of ["A", "B"]) lines[`${id}:${theme}`] = line(id, theme);
  }
  return { lines };
}

// ─── the locks ───────────────────────────────────────────────────────

/**
 * Whether the user changed the layer. A mute is a way of listening, not a
 * change; Varier on every track is a setting of the loop, not of a layer.
 *
 * @param {StudioState} state
 * @param {Layer} layer
 * @returns {boolean}
 */
export function isLayerModified(state, layer) {
  const { generators, arrangement } = state;
  const { chance, vary } = generators;
  const onRows = [...Object.keys(chance?.chances ?? {}), ...Object.keys(chance?.density ?? {}), ...(vary && isVaryActive(vary) && vary.track ? [vary.track] : [])];
  if (onRows.some((id) => layerOfRow(id) === layer)) return true;
  switch (layer) {
    case "drums":
      return Object.keys(state.customDrums ?? {}).length > 0;
    case "chords":
      return Boolean(state.customProgression || state.customRhythm || generators.progression?.A || generators.progression?.B || generators.arpeggio?.on || isArrangementActive(arrangement));
    case "bass":
      return Boolean(state.suggestedBassTrack) || isBasslineActive(generators.bassline);
    default:
      return Boolean(state.customMelody) || isMelodyActive(generators.melody);
  }
}

/** Rule 2: the user's choice; without one, a modified layer is locked. A layer from another style always is. */
export function isLayerLocked(/** @type {StudioState} */ state, /** @type {Layer} */ layer) {
  return state.held[layer] !== undefined || (state.locks[layer] ?? isLayerModified(state, layer));
}

/** The modified layers a change of style would lose (rule 8). @param {StudioState} state @returns {Layer[]} */
export function layersToLose(state) {
  return LAYERS.filter((layer) => isLayerModified(state, layer) && !isLayerLocked(state, layer));
}

/**
 * The record without a layer; the very same one when it has none.
 *
 * @template T
 * @param {Partial<Record<Layer, T>>} record
 * @param {Layer} layer
 * @returns {Partial<Record<Layer, T>>}
 */
export function withoutLayer(record, layer) {
  if (record[layer] === undefined) return record;
  const { [layer]: _gone, ...rest } = record;
  return /** @type {any} */ (rest);
}

/** The masks of every section, only the rows of the layers `keeps` accepts. */
function keepMutes(/** @type {import("./sections").Arrangement} */ arrangement, /** @type {(layer: Layer|null) => boolean} */ keeps) {
  const kept = (/** @type {string[]} */ muted) => muted.filter((id) => keeps(layerOfRow(id)));
  if (arrangement.sections.every(({ muted }) => !muted || kept(muted).length === muted.length)) return arrangement;
  return {
    ...arrangement,
    sections: arrangement.sections.map((section) => {
      const { muted, ...rest } = section;
      const left = kept(muted ?? []);
      return left.length > 0 ? { ...rest, muted: left } : rest;
    }),
  };
}

/** One section A, played once, with the mask the active one had. @param {import("./sections").Arrangement} arrangement */
function oneSection(arrangement) {
  if (!isArrangementActive(arrangement)) return arrangement;
  const start = initialArrangement();
  const muted = arrangement.sections.find((section) => section.id === arrangement.active)?.muted;
  return muted ? { ...start, sections: [{ ...start.sections[0], muted }] } : start;
}

/** The overrides that belong to a layer, all emptied. @type {Record<Layer, Partial<StudioState>>} */
const EMPTIED = {
  drums: { customDrums: null },
  chords: { customProgression: null, customRhythm: null },
  bass: { suggestedBassTrack: null },
  melody: { customMelody: null },
};

/**
 * The state after a change of style: every locked layer stays, the others come
 * from the new style, the settings of a replaced row go with it.
 *
 * @param {StudioState} state
 * @param {number} brickIndex
 * @returns {StudioState}
 */
export function changeStyle(state, brickIndex) {
  const next = Number(brickIndex);
  if (next === state.brickIndex) return state;
  const kept = LAYERS.filter((layer) => isLayerLocked(state, layer));
  /** @type {StudioState} */
  let result = { ...state, brickIndex: next };

  /** @type {Held} */
  const held = {};
  for (const layer of LAYERS) {
    if (!kept.includes(layer)) {
      result = { ...result, ...EMPTIED[layer] };
      continue;
    }
    // No style has a melody of its own: an empty row comes from nowhere.
    if (layer === "melody" && !isLayerModified(state, layer)) continue;
    const source = state.held[layer] ?? state.brickIndex;
    if (source !== next) held[layer] = source;
  }
  if (kept.includes("melody") && isMelodyActive(state.generators.melody)) {
    result.customMelody = heldLines(state, kept.includes("chords"));
  } else if (!kept.includes("chords") && state.customMelody?.lines && kept.includes("melody")) {
    // The sections go with the chords: the active one's lines stay.
    const { active } = state.arrangement;
    result.customMelody = { lines: { A: melodyLine(state.customMelody, "A", active), B: melodyLine(state.customMelody, "B", active) } };
  }
  const arrangement = kept.includes("chords") ? state.arrangement : oneSection(state.arrangement);
  return {
    ...result,
    held,
    locks: Object.fromEntries(kept.map((layer) => [layer, true])),
    generators: settingsForNewStyle(state.generators, undefined, kept),
    arrangement: keepMutes(arrangement, (layer) => layer === null || kept.includes(layer)),
  };
}

/**
 * The layer given back to the style on screen: its source, its edits and the
 * settings of its rows go.
 *
 * @param {StudioState} state
 * @param {Layer} layer
 * @returns {StudioState}
 */
export function releaseLayer(state, layer) {
  if (state.held[layer] === undefined) return state;
  const others = LAYERS.filter((l) => l !== layer);
  const arrangement = layer === "chords" ? oneSection(state.arrangement) : state.arrangement;
  return {
    ...state,
    ...EMPTIED[layer],
    held: withoutLayer(state.held, layer),
    locks: withoutLayer(state.locks, layer),
    generators: releasedSettings(state.generators, layer, others),
    arrangement: keepMutes(arrangement, (l) => l !== layer),
  };
}

/** The generators' settings without those of `layer`; a live melody proposal stays unless the melody goes. */
function releasedSettings(/** @type {Object<string, any>} */ generators, /** @type {Layer} */ layer, /** @type {Layer[]} */ others) {
  const next = settingsForNewStyle(generators, undefined, others);
  return layer === "melody" ? next : { ...next, melody: generators.melody };
}

/**
 * A click on a layer's switch. Unlocking a layer that came from another style
 * brings the current style's back; unlocking one edited here only says "not
 * kept at the next change".
 *
 * @param {StudioState} state
 * @param {Layer} layer
 * @returns {StudioState}
 */
export function toggleLock(state, layer) {
  if (state.held[layer] !== undefined) return releaseLayer(state, layer);
  const locked = !isLayerLocked(state, layer);
  // The choice that is already the rule's is no choice.
  const locks = locked === isLayerModified(state, layer) ? withoutLayer(state.locks, layer) : { ...state.locks, [layer]: locked };
  return { ...state, locks };
}

/**
 * A change of mode: the edits go, as they always did (the five overrides, the
 * edited chords, the sections), and the held layers with them.
 *
 * @param {StudioState} state
 * @returns {StudioState}
 */
export function clearEdits(state) {
  let next = state;
  for (const layer of LAYERS) next = releaseLayer(next, layer);
  return {
    ...next,
    ...EMPTIED.drums,
    ...EMPTIED.chords,
    ...EMPTIED.bass,
    ...EMPTIED.melody,
    // « Basse électro » is no override: a change of mode never took it.
    generators: { ...next.generators, progression: null, bassline: state.generators.bassline },
    arrangement: isArrangementActive(next.arrangement) ? initialArrangement() : next.arrangement,
  };
}
