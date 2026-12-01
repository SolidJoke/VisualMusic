// @ts-check
/**
 * generate/registry.js — the Studio's generators, IN THE ORDER THEY APPLY
 * (VMU-234). The order is part of what plays:
 *
 *   1. progression  the edited chords, laid in the style's tonic;
 *   2. bassline     VMU-244b: the generated bass row (core/bassline.js);
 *   3. chance       thins the hits (never the chords);
 *   4. vary         VMU-222: unrolls the loop and varies its later cycles;
 *   5. transpose    moves the chords and the key to the chosen tonic;
 *   6. groove       rides on the finished document.
 *
 * Why bassline sits there. AFTER the progression: a line that follows the
 * chords reads the edited ones. BEFORE the chance and Varier: both then treat
 * the generated row as any track (thinning it, varying it) — the reason vary
 * gives below, for the same position.
 *
 * Why vary sits there. AFTER the chance: the chance defines the loop as the
 * user sees it (a thinned hit is gone), and the variation is derived from that
 * finished loop; before it, the chance would draw again on each copy and the
 * two randomnesses would fight over the same cells. BEFORE the transpose:
 * Figer writes the cells in the style's own tonic (what the overrides are), so
 * the key must still be downstream of what is frozen — and the key moves
 * chords, which vary never reads. BEFORE the groove: the groove's swing and
 * humanisation are laid on the cells that finally play, each cycle with its
 * own timing, and a cell added by vary must be swung like any other.
 *
 * A new generator is added HERE, at its place, and nowhere else:
 * hooks/useStudioMode.js reads this list for the played document, the marks,
 * "has edits", "hear the original", the change of style and the history.
 * src/core/generate/__tests__/registry.extension.test.js holds that promise.
 *
 * What is NOT a generator: the four Math & Rythmes overrides (customDrums,
 * customRhythm, customProgression, suggestedBassTrack — the copy's drift,
 * VMU-211, among them). They are cells the user placed, read by
 * core/timeline.js buildStudioTimeline to build the SOURCE document the chain
 * starts from — what a frozen generator will turn into (contract.js §
 * FREEZING). Nor is core/compositionEngine.js: it maps a pattern to a pattern
 * (GCD, Euclid, rotation, phasing, isorhythm) for the panels that compose
 * those overrides; it never sees a document. It stays a library the
 * generators may call.
 *
 * @module core/generate/registry
 */
import { basslineGenerator, chanceGenerator, grooveGenerator, progressionGenerator, transposeGenerator, varyGenerator } from "./generators";

/** @type {ReadonlyArray<import("./contract").Generator>} */
export const GENERATORS = Object.freeze([progressionGenerator, basslineGenerator, chanceGenerator, varyGenerator, transposeGenerator, grooveGenerator]);
