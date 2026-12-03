// VMU-124 — « Quels accords vont avec cette note ? »
//
// Pure engine (no React, no Tone): every (root, chord type) of the dictionary
// (CHORDS, src/core/theory.js — read only) whose notes contain a given pitch
// class, with the ROLE the note plays in that chord. The role is computed from
// the semitones the dictionary gives the chord, never guessed from its name.
// Display names are not made here: the caller uses chordNamesOf / NOTES.
import { CHORDS, CHORD_CATEGORIES } from "./theory";

/**
 * Role vocabulary, by interval above the chord's root (semitones as CHORDS
 * defines them; 14 is the ninth, one octave and a tone up).
 *
 *   0 root · 3 third (minor) · 4 third (major) · 2 suspended second ·
 *   5 suspended fourth · 6 fifth (diminished) · 7 fifth (perfect) ·
 *   8 fifth (augmented) · 9 sixth, or seventh (diminished) when the chord
 *   also holds a diminished fifth (dim7) · 10 seventh (minor) ·
 *   11 seventh (major) · 14 ninth
 *
 * The role KEYS (stable, translated by the UI): root, thirdMinor, thirdMajor,
 * fifthDim, fifthPerfect, fifthAug, seventhDim, seventhMinor, seventhMajor,
 * sixth, ninth, sus2, sus4, plus eleventh / thirteenth if the dictionary ever
 * grows to 17 / 21 semitones.
 */
export const ROLE_GROUPS = ["root", "third", "fifth", "seventh", "other"];

const ROLE_GROUP_OF = {
  root: "root",
  thirdMinor: "third",
  thirdMajor: "third",
  fifthDim: "fifth",
  fifthPerfect: "fifth",
  fifthAug: "fifth",
  seventhDim: "seventh",
  seventhMinor: "seventh",
  seventhMajor: "seventh",
  sixth: "other",
  ninth: "other",
  eleventh: "other",
  thirteenth: "other",
  sus2: "other",
  sus4: "other",
};

/** The role of the chord tone at `semitone` above the root, in the chord `semitones`. */
export function roleOfInterval(semitone, semitones = []) {
  if (semitone === 0) return "root";
  if (semitone >= 12) {
    const compound = semitone - 12;
    if (compound === 2) return "ninth";
    if (compound === 5) return "eleventh";
    if (compound === 9) return "thirteenth";
    return roleOfInterval(compound, semitones);
  }
  switch (semitone) {
    case 2: return "sus2";
    case 3: return "thirdMinor";
    case 4: return "thirdMajor";
    case 5: return "sus4";
    case 6: return "fifthDim";
    case 7: return "fifthPerfect";
    case 8: return "fifthAug";
    case 9: return semitones.includes(6) ? "seventhDim" : "sixth";
    case 10: return "seventhMinor";
    case 11: return "seventhMajor";
    default: return null;
  }
}

/** Triads and sevenths: what the band shows before « Tous les accords ». */
export const DEFAULT_CHORD_CATEGORIES = ["triads", "seventh"];

const categoryOrder = (category) => CHORD_CATEGORIES[category]?.order ?? 99;
const groupOrder = (group) => ROLE_GROUPS.indexOf(group);

/**
 * Every dictionary chord that contains `pitchClass`.
 *
 * @param {number} pitchClass 0-11 (C = 0); 16 is read as 4 — E and Fb are one pitch class
 * @param {{ types?: string[], categories?: string[] }} [options]
 *        types: restrict to these CHORDS keys; categories: to these CHORD_CATEGORIES keys
 * @returns {{ root: number, type: string, role: string, roleGroup: string,
 *            interval: number, category: string }[]}
 *          Grouped by role (root, third, fifth, seventh, others); inside a
 *          group the triads, then the sevenths, then the rest (CHORD_CATEGORIES
 *          order), then the dictionary's order, then the root.
 */
export function chordsContainingNote(pitchClass, { types, categories } = {}) {
  const pc = ((Math.trunc(Number(pitchClass)) % 12) + 12) % 12;
  if (!Number.isFinite(pc)) return [];
  const out = [];
  let dictIndex = 0;
  for (const chord of Object.values(CHORDS)) {
    dictIndex += 1;
    if (types && !types.includes(chord.key)) continue;
    if (categories && !categories.includes(chord.category)) continue;
    for (let root = 0; root < 12; root += 1) {
      const interval = chord.semitones.find((s) => (root + s) % 12 === pc);
      if (interval === undefined) continue;
      const role = roleOfInterval(interval, chord.semitones);
      if (!role) continue;
      out.push({
        root,
        type: chord.key,
        role,
        roleGroup: ROLE_GROUP_OF[role],
        interval,
        category: chord.category,
        _order: dictIndex,
      });
    }
  }
  out.sort(
    (a, b) =>
      groupOrder(a.roleGroup) - groupOrder(b.roleGroup) ||
      categoryOrder(a.category) - categoryOrder(b.category) ||
      a._order - b._order ||
      a.root - b.root
  );
  return out.map((c) => {
    const { _order: ORDER, ...rest } = c;
    return rest;
  });
}
