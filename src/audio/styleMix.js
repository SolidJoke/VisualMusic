import styleSounds from "../data/styleSounds.json";
import { DEFAULT_MIXER_LEVELS } from "./InstrumentPresets";

/**
 * VMU-172 — the Studio mixer levels of a style's balance: the default of each
 * channel plus the style's offset (0 to -6 dB, so never above the default).
 *
 * @param {string|undefined} styleName the style's English name, the key of styleSounds.json
 * @returns {Record<string, number>|null} null for a style with no balance
 */
export function styleBalanceLevels(styleName) {
  const entry = styleName ? styleSounds[styleName] : undefined;
  if (!entry) return null;
  return Object.fromEntries(
    Object.entries(DEFAULT_MIXER_LEVELS.studio).map(([channel, db]) => [channel, db + entry.offsets[channel]]),
  );
}
