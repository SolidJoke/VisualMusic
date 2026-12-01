// @ts-check
/**
 * bassline.js — « Basse électro » (VMU-244b): the six families of techno and
 * psytrance basslines, as a pure, seeded generator. Design: VMU-243 § 1-2 and
 * its addendum (§ 8). Ideas only, written from scratch; nothing here plays or
 * draws (no React, no Tone, no clock, no Math.random). Its only randomness is
 * the Studio's seed, so the same (settings, seed) gives the same cells: what
 * is seen = what is heard = what is exported.
 *
 * THE FAMILIES (16 steps a measure; the kick is on 0, 4, 8, 12)
 *
 *   offbeat  F1 Contretemps  2 6 10 14, the root, the octave now and then;
 *   rolling  F2 Roulante     « KBBB »: 1-2-3, 5-6-7, 9-10-11, 13-14-15, the
 *                            first B of each beat a ghost;
 *   gallop   F3 Galopante    « KBB »: 1-2, 5-6, 9-10, 13-14 (in 16ths: the
 *                            triplet needs a ternary grid, design § 1);
 *   pulsed   F4 Pulsée       the 16 sixteenths (8 at half density) on the root,
 *                            the note changes only at the phrase's end;
 *   acid     F5 Acid         16 steps with rests, a minor-pentatonic or
 *                            phrygian scale, octave jumps, accents and slides;
 *   minimal  F6 Minimale     1 to 4 syncopated notes a measure, the root and
 *                            one colour note.
 *
 * ONE SET OF SETTINGS for all of them (`BasslineSettings`): the family, the
 * pitch reference (pedal on the KEY — the default, `ref: "key"` — or following
 * the chords), the length (1, 2 or 4 measures), the register, and four rates
 * in percent: accents, slides, density, variation. `clearKick` empties the
 * kick's steps (0, 4, 8, 12), `ghostFirst` makes the first B of a rolling or
 * galloping group quiet, `scale` is the acid's.
 *
 * HOW A RATE BECOMES CELLS. Never by flipping a coin per step (a 16-step bar
 * would then miss its target by chance): each step draws its numbers once, the
 * notes are RANKED by them, and the rate says how many of the bar's notes are
 * taken — round(rate × notes), so the same seed at a higher rate only adds
 * (monotone), and a rate is always within one step of its target.
 *
 * THE PITCH is written as interval LABELS ("R", "5", "b7", "8va"…), never as
 * note names: dispatch.js plays a named note as it is and would not transpose
 * it with the key. In pedal mode the labels are taken above the KEY's tonic
 * (`pitchRef: "key"`, VMU-244a), in follow mode above each chord's root — then
 * the minor third is left out of the pools (a chord may be major).
 *
 * A SLIDE is written only where it holds: the next step has a note, and of a
 * different pitch (the TD-3 does not glide between equal pitches, design
 * § 8.2; and playback ties a slide only into the very next step). The line
 * carries `leadingTone: false` (no forced leading tone on a chord's last step)
 * and `velocityProfile: "td3"` (normal 88 / accent 127 / ghost 38).
 *
 * @module core/bassline
 */
import { MAX_STEPS, STEPS_PER_MEASURE, trackFromPattern } from "./timeline";
import { createRng } from "./random";

/** The families, in the order the chips show them. */
/** @type {ReadonlyArray<"offbeat"|"rolling"|"gallop"|"pulsed"|"acid"|"minimal">} */
export const BASSLINE_FAMILIES = Object.freeze(["offbeat", "rolling", "gallop", "pulsed", "acid", "minimal"]);

/** The kick's steps of a four-on-the-floor measure. */
export const KICK_STEPS = Object.freeze([0, 4, 8, 12]);

/** The lengths a line may have, in measures (a Math & Rythmes cycle of 16, 32 or 64 steps). */
/** @type {ReadonlyArray<1|2|4>} */
export const BASSLINE_BARS = Object.freeze(/** @type {(1|2|4)[]} */ ([1, 2, 4]));

/** The registers: 1 = an octave under the styles' own bass (VMU-176), 2 = the styles' octave. */
export const BASSLINE_OCTAVES = Object.freeze([1, 2]);

/** The acid's scales. */
/** @type {ReadonlyArray<"pentatonic"|"phrygian">} */
export const ACID_SCALES = Object.freeze(/** @type {("pentatonic"|"phrygian")[]} */ (["pentatonic", "phrygian"]));

/**
 * @typedef {"offbeat"|"rolling"|"gallop"|"pulsed"|"acid"|"minimal"} BasslineFamily
 *
 * @typedef {Object} BasslineSettings
 * @property {BasslineFamily|null} family null = no generated line (the style's own)
 * @property {boolean} pedal true: the pitch is above the KEY's tonic (the same line under every chord); false: above each chord's root
 * @property {1|2|4} bars the line's length, in measures
 * @property {1|2} octave the register (this one outlives the line: see isBasslineActive)
 * @property {number} accents 0..100, the share of the bar's notes that are accented
 * @property {number} slides 0..100, the share that slide into the next note
 * @property {number} density 0..100, the share of the family's steps that play (the acid's rests are the rest)
 * @property {number} variation 0..100, how often a note leaves the root (octave jumps for the acid)
 * @property {boolean} clearKick no note on 0, 4, 8, 12
 * @property {boolean} ghostFirst the first B of a rolling / galloping group is a ghost
 * @property {"pentatonic"|"phrygian"} scale the acid's scale
 */

/** What each family starts with when it is chosen (the rates are its habit, not a rule). */
const FAMILY_DEFAULTS = Object.freeze({
  offbeat: { accents: 0, slides: 0, density: 100, variation: 0 },
  rolling: { accents: 15, slides: 0, density: 100, variation: 20 },
  gallop: { accents: 15, slides: 0, density: 100, variation: 20 },
  pulsed: { accents: 10, slides: 0, density: 100, variation: 15 },
  acid: { accents: 30, slides: 25, density: 75, variation: 25 },
  minimal: { accents: 0, slides: 0, density: 50, variation: 30 },
});

/** @returns {BasslineSettings} no line: the style's own bass plays */
export function emptyBassline() {
  return {
    family: null,
    pedal: true,
    bars: 1,
    octave: 2,
    accents: 0,
    slides: 0,
    density: 100,
    variation: 0,
    clearKick: false,
    ghostFirst: true,
    scale: "pentatonic",
  };
}

/**
 * The settings with a family chosen: its habitual rates replace the current
 * ones; the length, the register, the reference and the toggles stay.
 *
 * @param {BasslineSettings} settings
 * @param {BasslineFamily|null} family
 * @returns {BasslineSettings}
 */
export function withFamily(settings, family) {
  if (family === null) return settings.family === null ? settings : { ...settings, family: null };
  if (settings.family === family) return settings;
  return { ...settings, ...FAMILY_DEFAULTS[family], family };
}

/** @param {unknown} value @returns {number} an integer in 0..100 */
export function clampRate(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
}

/**
 * Whether the settings change the document: a line is chosen, or the register
 * is the low one (the register is kept when a line is frozen into cells — the
 * cells cannot hold an octave — so it counts on its own).
 *
 * @param {BasslineSettings|null|undefined} settings
 */
export function isBasslineActive(settings) {
  return Boolean(settings) && (settings?.family != null || settings?.octave === 1);
}

// ─── the families ────────────────────────────────────────────────────

/** The steps each family may play in a measure, before the density and the kick. */
const RHYTHMS = Object.freeze({
  offbeat: [2, 6, 10, 14],
  rolling: [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15],
  gallop: [1, 2, 5, 6, 9, 10, 13, 14],
  pulsed: Array.from({ length: STEPS_PER_MEASURE }, (_, step) => step),
  acid: Array.from({ length: STEPS_PER_MEASURE }, (_, step) => step),
  minimal: [10, 3, 11, 6, 14, 7], // in the order they are taken: the syncopation first
});

/** The first B of a group: rolling steps 1, 5, 9, 13; galloping the same. */
const GROUP_FIRST = Object.freeze([1, 5, 9, 13]);

/** How many notes the minimal family plays at the given density (1 to 4). */
function minimalNotes(density) {
  return Math.max(1, Math.round((density / 100) * 4));
}

/**
 * The pitch labels a family writes (a closed list: the test of "every pitch is
 * in the scale"). In follow mode the minor third is left out.
 *
 * @param {BasslineSettings} settings
 * @returns {string[]}
 */
export function familyScale(settings) {
  const { family, pedal } = settings;
  /** @type {string[]} */
  let labels;
  switch (family) {
    case "offbeat":
      labels = ["R", "8va"];
      break;
    case "rolling":
    case "gallop":
      labels = ["R", "8va", "5", "b7"];
      break;
    case "pulsed":
      labels = ["R", "b7", "5", "8va"];
      break;
    case "acid":
      labels = settings.scale === "phrygian" ? ["R", "b2", "b3", "4", "5", "b6", "b7", "8va"] : ["R", "b3", "4", "5", "b7", "8va"];
      break;
    case "minimal":
      labels = ["R", "b7", "5"];
      break;
    default:
      return [];
  }
  return pedal ? labels : labels.filter((label) => label !== "b3");
}

/** The acid's note pool: the root counts triple (a 303 line leans on its tonic). */
function acidPool(settings) {
  const scale = familyScale(settings).filter((label) => label !== "8va");
  return [...scale, "R", "R"];
}

/**
 * One measure of one family: the steps that play and what each one is.
 *
 * Draws, per (measure, step), a fixed number of values whatever the settings,
 * so a rate only adds (monotone) and nothing else moves.
 *
 * @param {BasslineSettings} settings
 * @param {number} bar the measure's index in the line (0-based)
 * @param {number} seed
 * @returns {{ step: number, label: string, ghost: boolean }[]}
 */
function measureNotes(settings, bar, seed) {
  const family = /** @type {BasslineFamily} */ (settings.family);
  const density = clampRate(settings.density);
  const variation = clampRate(settings.variation) / 100;
  const rng = createRng(seed).fork(`bassline:${family}:${bar}`);
  /** @type {Object<number, { rank: number, pick: number, jump: number, extra: number }>} */
  const draw = {};
  for (let step = 0; step < STEPS_PER_MEASURE; step++) draw[step] = { rank: rng.next(), pick: rng.next(), jump: rng.next(), extra: rng.next() };

  const candidates = RHYTHMS[family].filter((step) => !(settings.clearKick && KICK_STEPS.includes(step)));
  /** @type {number[]} */
  let kept;
  if (family === "minimal") {
    kept = candidates.slice(0, minimalNotes(density));
  } else {
    const count = Math.round((density / 100) * candidates.length);
    // The pulsed line thins the off-sixteenths first (8ths at half density);
    // every other family thins at random.
    const priority = (/** @type {number} */ step) => (family === "pulsed" ? (step % 2) + draw[step].rank * 0.99 : draw[step].rank);
    kept = [...candidates].sort((a, b) => priority(a) - priority(b)).slice(0, count);
  }
  kept.sort((a, b) => a - b);

  const lastBar = bar === settings.bars - 1;
  const pool = familyScale(settings);
  const color = pool.filter((label) => label !== "R" && label !== "8va");
  const acid = family === "acid" ? acidPool(settings) : [];
  return kept.map((step, index) => {
    const d = draw[step];
    let label = "R";
    switch (family) {
      case "offbeat":
        // The octave on every second note — as often as the variation says.
        if (index % 2 === 1 && d.jump < variation) label = "8va";
        break;
      case "rolling":
      case "gallop":
        if (d.jump < variation) label = d.pick < 0.5 ? "8va" : color[Math.floor(d.extra * color.length)];
        break;
      case "pulsed":
        // The note changes at the phrase's end only: the last beat of the last measure.
        if (lastBar && step >= 12 && d.jump < variation) label = color[Math.floor(d.extra * color.length)];
        break;
      case "acid":
        label = d.jump < variation * 0.5 ? "8va" : acid[Math.floor(d.pick * acid.length)];
        break;
      case "minimal":
        if (index > 0 && d.jump < variation) label = color[Math.floor(d.extra * color.length)];
        break;
    }
    const ghost = (family === "rolling" || family === "gallop") && settings.ghostFirst && GROUP_FIRST.includes(step);
    return { step, label, ghost };
  });
}

/**
 * The first `count` items of `ranked`, as a set.
 *
 * @param {number[]} ranked
 * @param {number} count
 */
function take(ranked, count) {
  return new Set(ranked.slice(0, Math.max(0, count)));
}

/**
 * The line as a pattern (the shape of a bricks.json bass track, as
 * core/timeline.js trackFromPattern reads it, with the VMU-244a fields).
 *
 * @param {BasslineSettings} settings a settings with a family
 * @param {number} seed the Studio's seed
 * @returns {{ name: "Bass", activeSteps: number[], lowVelocitySteps: number[], accentSteps: number[], slideSteps: number[],
 *   pitchSteps: Object<number, string>, cycleLength: number, pitchRef?: "key", leadingTone: false, velocityProfile: "td3" }}
 */
export function basslinePattern(settings, seed) {
  const bars = settings.bars;
  const length = bars * STEPS_PER_MEASURE;
  const accentShare = clampRate(settings.accents) / 100;
  const slideShare = clampRate(settings.slides) / 100;

  // The notes of every measure first: a slide looks at the next measure's first step.
  const measures = Array.from({ length: bars }, (_, bar) => measureNotes(settings, bar, seed));
  /** @type {Map<number, string>} absolute step in the cycle -> label */
  const labelAt = new Map();
  measures.forEach((notes, bar) => notes.forEach((note) => labelAt.set(bar * STEPS_PER_MEASURE + note.step, note.label)));

  const rng = createRng(seed).fork(`bassline:${settings.family}:marks`);
  /** @type {number[]} */ const activeSteps = [];
  /** @type {number[]} */ const lowVelocitySteps = [];
  /** @type {number[]} */ const accentSteps = [];
  /** @type {number[]} */ const slideSteps = [];
  /** @type {Object<number, string>} */ const pitchSteps = {};

  measures.forEach((notes, bar) => {
    const base = bar * STEPS_PER_MEASURE;
    // One draw per step of the measure, for the accent and for the slide, whatever the rates.
    const accentU = Array.from({ length: STEPS_PER_MEASURE }, () => rng.next());
    const slideU = Array.from({ length: STEPS_PER_MEASURE }, () => rng.next());
    const count = notes.length;

    const accentable = notes.filter((note) => !note.ghost).sort((a, b) => accentU[a.step] - accentU[b.step]);
    const accented = take(accentable.map((note) => note.step), Math.round(accentShare * count));

    // A slide holds only into the very next step, when it has a note of another pitch.
    const slideable = notes
      .filter((note) => {
        const next = labelAt.get((base + note.step + 1) % length);
        return next !== undefined && next !== note.label;
      })
      .sort((a, b) => slideU[a.step] - slideU[b.step]);
    const slid = take(slideable.map((note) => note.step), Math.round(slideShare * count));

    for (const note of notes) {
      const step = base + note.step;
      activeSteps.push(step);
      pitchSteps[step] = note.label;
      if (note.ghost) lowVelocitySteps.push(step);
      if (accented.has(note.step)) accentSteps.push(step);
      if (slid.has(note.step)) slideSteps.push(step);
    }
  });

  return {
    name: "Bass",
    activeSteps,
    lowVelocitySteps,
    accentSteps,
    slideSteps,
    pitchSteps,
    cycleLength: length,
    ...(settings.pedal ? { pitchRef: /** @type {"key"} */ ("key") } : {}),
    leadingTone: false,
    velocityProfile: "td3",
  };
}

// ─── the generator's two functions ───────────────────────────────────

/** The row the line replaces: the style's bass, named "Bass". */
function bassTrackOf(doc) {
  return doc.tracks.find((track) => track.role === "bass" && track.name === "Bass") ?? null;
}

/**
 * The document with its bass row replaced by the line (and/or lowered to the
 * low register). The very same object when nothing changes.
 *
 * @param {import("./timeline").TimelineDoc} doc
 * @param {BasslineSettings|null|undefined} settings
 * @param {number} seed the Studio's seed
 * @returns {{ doc: import("./timeline").TimelineDoc }}
 */
export function applyBassline(doc, settings, seed) {
  if (!doc || !isBasslineActive(settings)) return { doc };
  const s = /** @type {BasslineSettings} */ (settings);
  const track = bassTrackOf(doc);
  if (!track) return { doc };
  /** @type {any} */
  let next = track;
  if (s.family !== null) {
    next = trackFromPattern(basslinePattern(s, seed), { id: track.id, role: "bass", provenance: "edit" });
    if (next.steps.length !== MAX_STEPS) return { doc };
  }
  // The register: dispatch.js reads `octave` on the row. Cells cannot hold it,
  // which is why the register is kept when the line is frozen.
  if (s.octave === 1) next = { ...next, octave: 1 };
  return { doc: { ...doc, tracks: doc.tracks.map((t) => (t === track ? next : t)) } };
}

/**
 * Figer: the line as the override that reproduces it (`suggestedBassTrack`),
 * and the settings once it is in the cells: no family — the register and the
 * choices stay.
 *
 * @param {import("./timeline").TimelineDoc} doc the stage's input
 * @param {BasslineSettings} settings
 * @param {{ seed: number }} context
 * @returns {{ overrides: { suggestedBassTrack: any }, settings: BasslineSettings }}
 */
export function materializeBassline(doc, settings, context) {
  if (settings.family === null) return { overrides: /** @type {any} */ ({}), settings };
  return {
    overrides: { suggestedBassTrack: basslinePattern(settings, context.seed) },
    settings: { ...settings, family: null },
  };
}

/**
 * What a frozen LATER stage leaves of the line: the loop is in its cells now,
 * so the line is off (the register stays).
 *
 * @param {BasslineSettings} settings
 */
export function basslineAfterFreeze(settings) {
  return settings.family === null ? settings : { ...settings, family: null };
}
