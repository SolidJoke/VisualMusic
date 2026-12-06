// VMU-155 — the ONE rule for what a pastille / a key reads.
//
// Three modes, one global setting, the same everywhere (Dictionary and Studio,
// guitar, bass and piano):
//   names   — the note name, in the chosen notation (EU Do Ré Mi / US C D E);
//             never a degree.
//   degrees — the degree relative to the chord's or scale's root (1, b3, 3, 5,
//             b7…), never a name.
//   fingers — the finger number where the chord has one; the note NAME where
//             it has none (used to be a degree for a chord tone).
//
// Pure, no import of theory.js / timeline.js. The degree SPELLING is the app's
// own (harmonyEngine.getChordIntervalLabel: "b3", "#5", "b7"…).
import { getChordIntervalLabel } from "./harmonyEngine";

export const LABEL_MODE_NAMES = "names";
export const LABEL_MODE_DEGREES = "degrees";
export const LABEL_MODE_FINGERS = "fingers";

/** Scale degrees by semitone distance from the root (a scale has no "9th"). */
const SCALE_DEGREES = ["1", "b2", "2", "b3", "3", "4", "b5", "5", "b6", "6", "b7", "7"];

/** The label mode the two global settings stand for. Degrees wins over fingers. */
export function labelModeOf({ showDegrees, showFingerNumbers }) {
  if (showDegrees) return LABEL_MODE_DEGREES;
  if (showFingerNumbers) return LABEL_MODE_FINGERS;
  return LABEL_MODE_NAMES;
}

/**
 * The degree of a note relative to the root.
 * @param {{ semitone: number, isScale?: boolean, order?: string|number|null }} p
 *   semitone — distance from the root in semitones (any integer, taken mod 12);
 *   isScale  — a scale: the degree comes from the interval alone (the engine's
 *              `order` of a scale note is its position in the scale, 1..n,
 *              which is not its degree — pentatonic's 4th note is a 5, not a 4);
 *   order    — a chord tone's own degree, when the engine named one.
 */
export function degreeLabel({ semitone, isScale = false, order = null }) {
  const s = ((semitone % 12) + 12) % 12;
  if (isScale) return SCALE_DEGREES[s];
  if (order !== null && order !== undefined && order !== "") return String(order);
  return String(getChordIntervalLabel(-1, s));
}

/**
 * The text of one pastille / key.
 * @param {{ mode: string, notation: "eu"|"us", noteInfo: object, degree: string|null, finger?: string|number|null }} p
 */
export function resolveNoteLabel({ mode, notation, noteInfo, degree, finger = null }) {
  const name = noteInfo[notation];
  if (mode === LABEL_MODE_DEGREES) return degree ?? name;
  if (mode === LABEL_MODE_FINGERS && finger !== null && finger !== undefined) return finger;
  return name;
}
