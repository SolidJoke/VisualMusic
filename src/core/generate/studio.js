// @ts-check
/**
 * generate/studio.js — the Studio's side of the chain (VMU-234): its settings
 * object, the one "has edits" rule, the change of style, and the played
 * document. hooks/useStudioMode.js holds the state and calls these; it never
 * names a generator for any of them.
 *
 * The SETTINGS object maps each generator id to its settings:
 *
 *   { progression: CustomChords|null, melody: MelodySettings (VMU-225), chance: ChanceSettings,
 *     transpose: number|null, groove: { swing, humanize } }
 *
 * It is ONE state, so the history captures it in one piece and a gesture
 * (a slider drag) is one step whatever generator it moves.
 *
 * @module core/generate/studio
 */
import { createStageCache, runGenerators } from "./contract";
import { GENERATORS } from "./registry";
import { withArpeggio } from "../arpeggio";

export { createStageCache };

/**
 * @param {ReadonlyArray<import("./contract").Generator>} [registry]
 * @returns {Object<string, any>}
 */
export function initialGeneratorSettings(registry = GENERATORS) {
  return Object.fromEntries(registry.map((generator) => [generator.id, generator.initial()]));
}

/**
 * One generator's settings moved by `update`; the SAME object when they do
 * not change (a refused gesture is no step).
 *
 * @param {Object<string, any>} settings
 * @param {string} id
 * @param {(own: any) => any} update
 * @returns {Object<string, any>}
 */
export function updateGeneratorSettings(settings, id, update) {
  const next = update(settings[id]);
  return Object.is(next, settings[id]) ? settings : { ...settings, [id]: next };
}

/**
 * VMU-224: the settings after a change of the arpeggio. Turned off, what was set
 * on its notes goes: the chord row's chances and density, and Varier when it
 * was on that row alone.
 *
 * @param {Object<string, any>} settings
 * @param {Partial<import("../arpeggio").ArpeggioSettings>} change
 * @returns {Object<string, any>}
 */
export function withArpeggioSettings(settings, change) {
  const next = updateGeneratorSettings(settings, "arpeggio", (own) => withArpeggio(own, change));
  if (next === settings || next.arpeggio.on) return next;
  const { chance, vary } = next;
  const without = (/** @type {Object<string, any>} */ byRow) => Object.fromEntries(Object.entries(byRow).filter(([id]) => id !== "chords"));
  const cleared =
    chance.chances.chords || chance.density.chords !== undefined
      ? { ...chance, chances: without(chance.chances), density: without(chance.density) }
      : chance;
  return { ...next, chance: cleared, vary: vary.track === "chords" ? { ...vary, track: null, amount: 0 } : vary };
}

/**
 * What a change of style leaves: each generator's `forNewStyle`, the others
 * kept. The SAME object when nothing changes.
 *
 * @param {Object<string, any>} settings
 * @param {ReadonlyArray<import("./contract").Generator>} [registry]
 * @param {import("../layers").Layer[]} [kept] VMU-229: the layers that stay
 * @returns {Object<string, any>}
 */
export function settingsForNewStyle(settings, registry = GENERATORS, kept) {
  let next = settings;
  for (const generator of registry) {
    if (!generator.forNewStyle) continue;
    const { forNewStyle } = generator;
    next = updateGeneratorSettings(next, generator.id, (own) => forNewStyle(own, kept));
  }
  return next;
}

/**
 * Whether any of the Math & Rythmes overrides is set (VMU-258: five, with
 * the « Mélodie » row's pattern).
 *
 * @param {{ customDrums?: any, customRhythm?: any, customProgression?: any, suggestedBassTrack?: any, customMelody?: any }} overrides
 */
export function hasStyleOverrides(overrides) {
  // VMU-258: a pattern sent to the « Mélodie » row is an edit too.
  return Boolean(overrides.customDrums || overrides.customRhythm || overrides.customProgression || overrides.suggestedBassTrack || overrides.customMelody);
}

/**
 * THE "has edits" rule: an override, or an active "edit" generator. "Play"
 * generators (the key, the groove) are no edit. "Hear the original" is
 * offered on it, and leaves out exactly what it counts.
 *
 * @param {Parameters<typeof hasStyleOverrides>[0]} overrides
 * @param {Object<string, any>} settings
 * @param {ReadonlyArray<import("./contract").Generator>} [registry]
 * @returns {boolean}
 */
export function hasModifications(overrides, settings, registry = GENERATORS) {
  return hasStyleOverrides(overrides) || registry.some((g) => g.kind === "edit" && g.isActive(settings[g.id]));
}

/**
 * FIGER (VMU-222): freezes what a generator plays into real cells. Runs the
 * chain up to (not including) the generator, hands that document to its
 * `materialize`, and returns the override patch plus the next settings — the
 * generator's neutral ones, and each upstream generator's `afterFreeze` (the
 * chance's thinning is in the frozen cells now). The caller applies both in
 * ONE batch: one step of the history. Null when the generator cannot be frozen.
 *
 * @param {import("../timeline").TimelineDoc} source the style with its overrides
 * @param {Object<string, any>} settings
 * @param {string} id the generator to freeze
 * @param {{ theme: string, styleRoot: number, cycleSteps: number, circle?: any }} where
 * @param {ReadonlyArray<import("./contract").Generator>} [registry]
 * @returns {{ overrides: any, settings: Object<string, any> } | null}
 */
export function freezeGenerator(source, settings, id, { theme, styleRoot, cycleSteps, circle = null }, registry = GENERATORS) {
  const index = registry.findIndex((generator) => generator.id === id);
  const generator = registry[index];
  if (!generator?.materialize) return null;
  const upstream = registry.slice(0, index);
  const context = { theme, styleRoot, cycleSteps, seed: studioSeed(settings), circle };
  const { doc: input } = runGenerators(source, settings, context, { registry: upstream });
  const frozen = generator.materialize(input, settings[id], { ...context, source });
  // What was frozen, as it played: an upstream generator may keep part of it.
  const { doc: output } = runGenerators(source, settings, context, { registry: registry.slice(0, index + 1) });
  let next = updateGeneratorSettings(settings, id, () => frozen.settings);
  for (const earlier of upstream) {
    const { afterFreeze } = earlier;
    if (afterFreeze) next = updateGeneratorSettings(next, earlier.id, (own) => afterFreeze(own, output));
  }
  return { overrides: frozen.overrides, settings: next };
}

/**
 * The Studio's seed. It lives in the chance's settings (VMU-221, where it was
 * born; the grid shows it there) and the humanisation draws from it too.
 *
 * @param {Object<string, any>} settings
 * @returns {number}
 */
export function studioSeed(settings) {
  return settings.chance?.seed ?? 0;
}

/**
 * The document that plays, is drawn and is exported, with the marks the grid
 * shows. `source` is the style with its overrides — or, to hear the original,
 * the style alone, and `hearOriginal` then leaves the "edit" generators out.
 *
 * @param {import("../timeline").TimelineDoc} source
 * @param {Object<string, any>} settings
 * @param {{ theme: string, styleRoot: number, cycleSteps: number, circle?: any }} where
 *   `circle` (VMU-225): Math & Rythmes' current circle, null when unknown
 * @param {{ hearOriginal?: boolean, cache?: import("./contract").StageCache, registry?: ReadonlyArray<import("./contract").Generator> }} [options]
 */
export function playedDocument(source, settings, { theme, styleRoot, cycleSteps, circle = null }, { hearOriginal = false, cache, registry = GENERATORS } = {}) {
  const context = { theme, styleRoot, cycleSteps, seed: studioSeed(settings), circle };
  return runGenerators(source, settings, context, { registry, skipEdits: hearOriginal, cache });
}
