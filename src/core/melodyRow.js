// @ts-check
/**
 * melodyRow.js — VMU-258: the Studio's « Mélodie » row.
 *
 * Every Studio document gets one melody row, under the bass, whether or not
 * its style has a melody pattern (none in bricks.json has one today: every
 * style's melodic tracks are "Bass"). The row is added HERE, where the Studio
 * assembles its document (hooks/useStudioMode.js), on top of what
 * core/timeline.js builds — the way the Math & Rythmes overrides are applied
 * on top of a style — so timeline.js is untouched: its "melody" role already
 * exists (`MELODIC_ROLES`), and `trackFromPattern` fills the row.
 *
 * Empty by default: a row of null cells adds no event (dispatch.js plays a
 * cell, never an empty one), so every style plays, renders and exports what
 * it did. Filled by `customMelody`, the pattern Math & Rythmes sends to it
 * (« Une mélodie qui tourne » writes `deg:N` pitches, audio/degreePitch.js).
 *
 * A style that one day carries its own non-bass melodic pattern keeps it as a
 * row of its own (`melody-<i>`); this row is added beside it, never in place
 * of it, so that style's playback does not change.
 *
 * Pure: no React, no Tone.
 */

import { trackFromPattern } from "./timeline";

/** The row's id in the document: stable, distinct from the style's `melody-<i>`. */
export const MELODY_ROW_ID = "melody-row";

/** The row's name — data, like the styles' "Bass" or "Kick"; the page shows a translated label. */
export const MELODY_ROW_NAME = "Melody";

/** The empty pattern the row holds when nothing was sent to it. */
const EMPTY_PATTERN = Object.freeze({ name: MELODY_ROW_NAME, activeSteps: [] });

/**
 * The melody row a pattern fills (bricks.json's shape, plus `cycleLength`
 * when Math & Rythmes sends a whole circle). No pattern: the empty row.
 *
 * @param {any} [pattern]
 * @returns {import("./timeline").TimelineTrack}
 */
export function melodyRowTrack(pattern = null) {
  const filled = Boolean(pattern && pattern.activeSteps?.length);
  return trackFromPattern(
    { ...(pattern || EMPTY_PATTERN), name: MELODY_ROW_NAME },
    { id: MELODY_ROW_ID, role: "melody", provenance: filled ? "math" : "style" },
  );
}

/**
 * The document with its melody row: appended after every other row (so under
 * the bass), and to the document's `base` as the empty row (the style's own
 * fill has no melody). A document that already has the row is returned as is.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {any} [pattern] `customMelody`, or null for the empty row
 * @returns {import("./timeline").TimelineDoc}
 */
export function withMelodyRow(doc, pattern = null) {
  if (doc.tracks.some((track) => track.id === MELODY_ROW_ID)) return doc;
  return {
    ...doc,
    tracks: [...doc.tracks, melodyRowTrack(pattern)],
    base: { ...doc.base, tracks: [...doc.base.tracks, melodyRowTrack(null)] },
  };
}
