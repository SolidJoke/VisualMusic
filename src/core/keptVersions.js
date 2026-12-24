// @ts-check
/**
 * VMU-229 — « Garder cette version »: the versions put aside during a visit,
 * as a pure value. It does not know what a version is made of: a `state` is
 * any plain data, compared by value (core/history.js sameState).
 *
 *   - the same state is kept once;
 *   - at most MAX_KEPT versions, and none is ever dropped to make room;
 *   - a number is given once: removing a version frees no number.
 *
 * @module core/keptVersions
 */
import { sameState } from "./history";

export const MAX_KEPT = 8;

/**
 * @typedef {{ number: number, state: any }} KeptVersion
 * @typedef {{ versions: KeptVersion[], lastNumber: number }} Kept
 */

/** @returns {Kept} */
export function emptyKept() {
  return { versions: [], lastNumber: 0 };
}

/** The version equal to `state`, or null. @param {Kept} kept @param {any} state @returns {KeptVersion|null} */
export function findKept(kept, state) {
  return kept.versions.find((version) => sameState(version.state, state)) ?? null;
}

/** @param {Kept} kept */
export function isKeptFull(kept) {
  return kept.versions.length >= MAX_KEPT;
}

/**
 * `state` kept under the next number. The very same value when it is already
 * kept, or when there is no room.
 *
 * @param {Kept} kept
 * @param {any} state
 * @returns {Kept}
 */
export function keepVersion(kept, state) {
  if (findKept(kept, state) || isKeptFull(kept)) return kept;
  const number = kept.lastNumber + 1;
  return { versions: [...kept.versions, { number, state }], lastNumber: number };
}

/** Without version `number`; the very same value when there is none. @param {Kept} kept @param {number} number @returns {Kept} */
export function removeKept(kept, number) {
  const versions = kept.versions.filter((version) => version.number !== number);
  return versions.length === kept.versions.length ? kept : { ...kept, versions };
}
