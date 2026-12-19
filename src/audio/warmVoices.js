// @ts-check
/**
 * warmVoices.js — VMU-266: the lazy voices the loop is about to need, built
 * at Play instead of inside the first step's callback.
 *
 * melodyVoice.js and drumVoices.js build their synths on the first note that
 * needs them, so a style without them never pays. That first note is in the
 * very callback that schedules step 0 of a Play (9 to 11 ms with the melody,
 * VMU-263 audit § 1.2), and step 0 is the one whose margin the Play's own
 * render already eats. Play knows the document it is about to loop: it builds
 * what that document uses, once, before the transport starts. A document with
 * no melody notes and no extra drum row builds nothing, as before.
 *
 * @module audio/warmVoices
 */
import { warmMelodyVoice } from "./melodyVoice";
import { warmExtraDrums } from "./drumVoices";
import { extraDrumVoice } from "./trackMapping";
import { DRUM_ROLES } from "../core/timeline";

/**
 * @param {import("../core/timeline").TimelineDoc | null | undefined} doc
 * @returns {{ melody: boolean, extraDrums: boolean }} which lazy voices the document's rows will ask for
 */
export function lazyVoicesUsedBy(doc) {
  let melody = false;
  let extraDrums = false;
  for (const track of doc?.tracks ?? []) {
    const filled = track.steps.some(Boolean);
    if (!filled) continue;
    if (track.role === "melody") melody = true;
    if (DRUM_ROLES.includes(track.role) && extraDrumVoice(track.name)) extraDrums = true;
  }
  return { melody, extraDrums };
}

/**
 * Builds the lazy voices that the documents will use.
 *
 * @param {Array<import("../core/timeline").TimelineDoc | null | undefined>} docs the document of the loop, or the document of every segment of the chain
 */
export function warmVoicesFor(docs) {
  let melody = false;
  let extraDrums = false;
  for (const doc of docs) {
    const used = lazyVoicesUsedBy(doc);
    melody = melody || used.melody;
    extraDrums = extraDrums || used.extraDrums;
  }
  // Best effort: warming is an optimisation, and a voice that cannot be
  // built must never keep Play from starting (the first note would meet the
  // same failure inside its own callback, as it did before).
  try {
    if (melody) warmMelodyVoice();
    if (extraDrums) warmExtraDrums();
  } catch {
    /* nothing to warm */
  }
}
