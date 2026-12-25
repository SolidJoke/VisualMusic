// @ts-check
/**
 * layers.js — VMU-229: the four layers of a loop, the unit a lock holds
 * (core/heldLayers.js), and which layer a row of the document belongs to.
 *
 * « Accords » is the progression, its edits, its sections and the chord rhythm.
 *
 * @module core/layers
 */
import { MELODY_ROW_ID } from "./melodyRow";

/** @typedef {"drums"|"chords"|"bass"|"melody"} Layer */

/** @type {ReadonlyArray<Layer>} in the order the switches show them */
export const LAYERS = Object.freeze(/** @type {Layer[]} */ (["drums", "chords", "bass", "melody"]));

/**
 * The layer of a row, by its id (timeline.js names them `drum-<i>`, `chords`,
 * `melody-<i>`; the « Mélodie » row has its own). Every melodic row a style
 * writes is its bass.
 *
 * @param {string|null|undefined} rowId
 * @returns {Layer|null}
 */
export function layerOfRow(rowId) {
  if (typeof rowId !== "string") return null;
  if (rowId === MELODY_ROW_ID) return "melody";
  if (rowId === "chords") return "chords";
  if (rowId.startsWith("drum-")) return "drums";
  if (rowId.startsWith("melody-")) return "bass";
  return null;
}
