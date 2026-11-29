// @ts-check
/**
 * sections.js — sections A to D, chained with repeats (VMU-220).
 *
 * A SECTION is a progression: the edited chords of the Studio (VMU-127,
 * progressionEdit.js), one list per variation (`CustomChords`), or null for
 * the style's own progression. Nothing else: the drums, the bass and the
 * other tracks are the Studio's, shared by every section, and so are the
 * chance, Varier, the key and the groove. The chords are what a beginner
 * hears change from one section to the next; per-section tracks are a later
 * lot.
 *
 * The CHAIN is the order the sections play in, each entry with a repeat count
 * (1-4): « A ×2 · B ×1 · A ×1 · C ×2 ».
 *
 * ONE section is edited at a time: the ACTIVE one. Its chords are not kept
 * here but where they always were, in the progression generator's settings
 * (generate/generators.js), so the chord row, Proposer, Variante and the
 * export of a single loop keep working on them unchanged. The arrangement
 * holds the OTHER sections' chords; the active section's slot is null. Making
 * another section active swaps the two (`selectSection`): the caller sets the
 * arrangement and the progression in one batch — one step of the history.
 *
 * Every operation returns new values, or the very same arrangement when it is
 * refused (an unknown section, a fifth one, the last one removed, a repeat
 * count out of 1-4): a caller compares identities to know whether anything
 * changed. No React, no Tone, no clock: the only randomness (a new section's
 * proposed chords) is the caller's, passed in.
 *
 * THE 128-STEP DOCUMENT IS NOT STRETCHED. Each section is its own document
 * (core/timeline.js, at most 8 measures); the chain is expanded at play and
 * export time into successive windows (`expandChain`), each played over its
 * own `loopSteps`. A chain may therefore last far longer than 128 steps
 * without timeline.js knowing.
 *
 * @module core/sections
 */
import { loopSteps } from "./timeline";

/** The four sections' names, in the order they are created. */
export const SECTION_IDS = /** @type {const} */ (["A", "B", "C", "D"]);
/** At most four sections. */
export const MAX_SECTIONS = SECTION_IDS.length;
/** A chain entry repeats its section 1 to 4 times. */
export const MAX_REPEATS = 4;
/** At most eight entries in the chain (2 rows of chips on a phone). */
export const MAX_CHAIN = 8;

/**
 * @typedef {import("./progressionEdit").CustomChords|null} SectionChords
 * @typedef {{ id: string, chords: SectionChords }} Section
 * @typedef {{ section: string, repeats: number }} ChainEntry
 * @typedef {{ sections: Section[], chain: ChainEntry[], active: string }} Arrangement
 */

/** One section, A, played once: the Studio as it was before VMU-220. @returns {Arrangement} */
export function initialArrangement() {
  return { sections: [{ id: "A", chords: null }], chain: [{ section: "A", repeats: 1 }], active: "A" };
}

/**
 * Whether the arrangement changes anything: more than one section, or a chain
 * other than « A ×1 ». A trivial one plays exactly the Studio's one loop.
 *
 * @param {Arrangement|null|undefined} arrangement
 */
export function isArrangementActive(arrangement) {
  if (!arrangement) return false;
  return arrangement.sections.length > 1 || arrangement.chain.length > 1 || arrangement.chain[0]?.repeats !== 1;
}

/** @param {Arrangement} arrangement @param {string} id */
function hasSection(arrangement, id) {
  return arrangement.sections.some((section) => section.id === id);
}

/**
 * The chords of section `id`: the progression's settings for the active one,
 * its stored chords for the others.
 *
 * @param {Arrangement} arrangement
 * @param {SectionChords} progression the progression generator's settings
 * @param {string} id
 * @returns {SectionChords}
 */
export function sectionChords(arrangement, progression, id) {
  if (id === arrangement.active) return progression;
  return arrangement.sections.find((section) => section.id === id)?.chords ?? null;
}

/**
 * The arrangement with the active section's chords stored in its slot — every
 * section's chords in one place (the swap's first half).
 *
 * @param {Arrangement} arrangement
 * @param {SectionChords} progression
 * @returns {Section[]}
 */
function storeActive(arrangement, progression) {
  return arrangement.sections.map((section) => (section.id === arrangement.active ? { ...section, chords: progression } : section));
}

/**
 * The sections with `id`'s slot emptied (its chords go to the progression).
 * @param {Section[]} sections @param {string} id
 */
function emptySlot(sections, id) {
  return sections.map((section) => (section.id === id ? { ...section, chords: null } : section));
}

/**
 * Makes section `id` the one edited. The chords of the section that was
 * active go to its slot; those of `id` become the progression.
 *
 * @param {Arrangement} arrangement
 * @param {SectionChords} progression
 * @param {string} id
 * @returns {{ arrangement: Arrangement, progression: SectionChords }}
 */
export function selectSection(arrangement, progression, id) {
  if (id === arrangement.active || !hasSection(arrangement, id)) return { arrangement, progression };
  const stored = storeActive(arrangement, progression);
  const next = stored.find((section) => section.id === id)?.chords ?? null;
  return { arrangement: { ...arrangement, sections: emptySlot(stored, id), active: id }, progression: next };
}

/**
 * A new section, with `chords` (a proposal, or a copy of the active one),
 * made the one edited and added at the end of the chain, once. Its name is
 * the first letter left (a removed B is the next one added). Refused past
 * four sections.
 *
 * @param {Arrangement} arrangement
 * @param {SectionChords} progression
 * @param {SectionChords} chords the new section's chords
 * @returns {{ arrangement: Arrangement, progression: SectionChords }}
 */
export function addSection(arrangement, progression, chords) {
  const id = SECTION_IDS.find((name) => !hasSection(arrangement, name));
  if (!id || arrangement.sections.length >= MAX_SECTIONS) return { arrangement, progression };
  const stored = storeActive(arrangement, progression);
  const sections = [...stored, { id, chords: null }].sort((a, b) => SECTION_IDS.indexOf(/** @type {any} */ (a.id)) - SECTION_IDS.indexOf(/** @type {any} */ (b.id)));
  const chain = arrangement.chain.length < MAX_CHAIN ? [...arrangement.chain, { section: id, repeats: 1 }] : arrangement.chain;
  return { arrangement: { sections, chain, active: id }, progression: chords };
}

/**
 * Section `id` removed, with its entries of the chain. Refused for the last
 * section. If it was the one edited, the first section left becomes it; a
 * chain left empty plays that first section once.
 *
 * @param {Arrangement} arrangement
 * @param {SectionChords} progression
 * @param {string} id
 * @returns {{ arrangement: Arrangement, progression: SectionChords }}
 */
export function removeSection(arrangement, progression, id) {
  if (!hasSection(arrangement, id) || arrangement.sections.length <= 1) return { arrangement, progression };
  const stored = storeActive(arrangement, progression).filter((section) => section.id !== id);
  const active = id === arrangement.active ? stored[0].id : arrangement.active;
  const nextProgression = stored.find((section) => section.id === active)?.chords ?? null;
  const kept = arrangement.chain.filter((entry) => entry.section !== id);
  const chain = kept.length > 0 ? kept : [{ section: stored[0].id, repeats: 1 }];
  return { arrangement: { sections: emptySlot(stored, active), chain, active }, progression: nextProgression };
}

/**
 * The chain with section `id` played once more at its end. Refused past
 * eight entries or for an unknown section.
 *
 * @param {Arrangement} arrangement
 * @param {string} id
 * @returns {Arrangement}
 */
export function addChainEntry(arrangement, id) {
  if (!hasSection(arrangement, id) || arrangement.chain.length >= MAX_CHAIN) return arrangement;
  return { ...arrangement, chain: [...arrangement.chain, { section: id, repeats: 1 }] };
}

/** @param {Arrangement} arrangement @param {number} index */
function isEntry(arrangement, index) {
  return Number.isInteger(index) && index >= 0 && index < arrangement.chain.length;
}

/**
 * The chain without entry `index`. Refused for the last entry: a chain plays
 * at least one section.
 *
 * @param {Arrangement} arrangement
 * @param {number} index
 * @returns {Arrangement}
 */
export function removeChainEntry(arrangement, index) {
  if (!isEntry(arrangement, index) || arrangement.chain.length <= 1) return arrangement;
  return { ...arrangement, chain: arrangement.chain.filter((_, i) => i !== index) };
}

/**
 * Entry `index` moved by `delta` places (-1: earlier, +1: later). Refused at
 * either end.
 *
 * @param {Arrangement} arrangement
 * @param {number} index
 * @param {number} delta
 * @returns {Arrangement}
 */
export function moveChainEntry(arrangement, index, delta) {
  const to = index + delta;
  if (!isEntry(arrangement, index) || !isEntry(arrangement, to) || delta === 0) return arrangement;
  const chain = [...arrangement.chain];
  const [entry] = chain.splice(index, 1);
  chain.splice(to, 0, entry);
  return { ...arrangement, chain };
}

/**
 * Entry `index` repeated `repeats` times (1-4).
 *
 * @param {Arrangement} arrangement
 * @param {number} index
 * @param {number} repeats
 * @returns {Arrangement}
 */
export function setRepeats(arrangement, index, repeats) {
  if (!isEntry(arrangement, index) || !Number.isInteger(repeats) || repeats < 1 || repeats > MAX_REPEATS) return arrangement;
  if (arrangement.chain[index].repeats === repeats) return arrangement;
  return { ...arrangement, chain: arrangement.chain.map((entry, i) => (i === index ? { ...entry, repeats } : entry)) };
}

/**
 * One tap on an entry's count: ×1 → ×2 → ×3 → ×4 → ×1.
 *
 * @param {Arrangement} arrangement
 * @param {number} index
 * @returns {Arrangement}
 */
export function cycleRepeats(arrangement, index) {
  if (!isEntry(arrangement, index)) return arrangement;
  return setRepeats(arrangement, index, (arrangement.chain[index].repeats % MAX_REPEATS) + 1);
}

/**
 * One window of the expanded chain: a section's document, played once.
 *
 * @typedef {Object} ChainSegment
 * @property {number} index its place among the segments
 * @property {number} entry its entry of the chain
 * @property {string} section the section it plays
 * @property {number} repetition 1-based: which of the entry's repeats
 * @property {number} repeats the entry's repeat count
 * @property {import("./timeline").TimelineDoc} doc what it plays
 * @property {number} startStep where it starts in the chain
 * @property {number} steps how long it lasts: its document's window
 */

/**
 * @typedef {{ segments: ChainSegment[], totalSteps: number }} ChainPlan
 */

/**
 * The chain expanded into the windows it plays, in order: each entry's
 * section, as many times as it repeats, end to end. `docFor(id)` hands a
 * section's document (asked once per section); each window lasts that
 * document's own `loopSteps`, so sections of different lengths chain.
 *
 * @param {Arrangement} arrangement
 * @param {(id: string) => import("./timeline").TimelineDoc} docFor
 * @returns {ChainPlan}
 */
export function expandChain(arrangement, docFor) {
  /** @type {Map<string, import("./timeline").TimelineDoc>} */
  const docs = new Map();
  const doc = (/** @type {string} */ id) => {
    if (!docs.has(id)) docs.set(id, docFor(id));
    return /** @type {import("./timeline").TimelineDoc} */ (docs.get(id));
  };
  /** @type {ChainSegment[]} */
  const segments = [];
  let at = 0;
  arrangement.chain.forEach((entry, entryIndex) => {
    for (let repetition = 1; repetition <= entry.repeats; repetition++) {
      const sectionDoc = doc(entry.section);
      const steps = loopSteps(sectionDoc);
      segments.push({ index: segments.length, entry: entryIndex, section: entry.section, repetition, repeats: entry.repeats, doc: sectionDoc, startStep: at, steps });
      at += steps;
    }
  });
  return { segments, totalSteps: at };
}

/**
 * The window that plays at `step` of the chain (wrapped at its end), and the
 * step inside that window's document.
 *
 * @param {ChainPlan} plan
 * @param {number} step
 * @returns {{ segment: ChainSegment, localStep: number } | null}
 */
export function segmentAt(plan, step) {
  if (!plan || plan.totalSteps <= 0 || !Number.isInteger(step) || step < 0) return null;
  const at = step % plan.totalSteps;
  for (const segment of plan.segments) {
    if (at < segment.startStep + segment.steps) return { segment, localStep: at - segment.startStep };
  }
  return null;
}
