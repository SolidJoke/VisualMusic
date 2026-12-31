// VMU-229 — the locks, over every ordered pair of styles, in A and in B: one
// layer locked, the style changed, and
//   - the locked layer plays the old style's rows (steps, accents, degrees), its
//     chords the same degrees and types, moved to the new tonic;
//   - every other row is the new style's.
// The expected rows are read from core/timeline.js, never from heldLayers.js.
import { describe, it, expect } from "vitest";
import { BRICKS } from "../bricks";
import { buildStudioTimeline } from "../timeline";
import { stepEvents } from "../../audio/dispatch";
import { initialArrangement } from "../sections";
import { initialGeneratorSettings, playedDocument } from "../generate/studio";
import { LAYERS, layerOfRow } from "../layers";
import { changeStyle, isLayerLocked, NO_HELD, NO_LOCKS, sourceAt } from "../heldLayers";

const N = BRICKS.length;
const THEMES = ["A", "B"];
const SEEDED = initialGeneratorSettings();

const stateOf = (brickIndex, extra = {}) => ({
  brickIndex, theme: "A", customDrums: null, customRhythm: null, customProgression: null, suggestedBassTrack: null, customMelody: null,
  generators: SEEDED, arrangement: initialArrangement(), circle: null, locks: NO_LOCKS, held: NO_HELD, ...extra,
});

function played(state, theme) {
  const { customDrums, customRhythm, customProgression, suggestedBassTrack, customMelody } = state;
  const overrides = { customDrums, customRhythm, customProgression, suggestedBassTrack, customMelody };
  const { doc, cycleSteps } = sourceAt({ brickIndex: state.brickIndex, held: state.held, overrides }, theme, state.arrangement.active);
  const styleRoot = BRICKS[state.brickIndex].rootValue;
  return playedDocument(doc, state.generators, { theme, styleRoot, cycleSteps, circle: state.circle }).doc;
}

const rows = (doc, layer) => doc.tracks.filter((t) => layerOfRow(t.id) === layer).map(({ id, name, role, steps }) => ({ id, name, role, steps }));
const chordsOf = (doc) => doc.chords.map((c) => [(c.rootPc - doc.key.rootValue + 12) % 12, c.type, c.durationSteps, c.nns]);
/** What a layer is, wherever it plays: its rows, and for the chords the degrees and types. */
const layerIn = (doc, layer) => (layer === "chords" ? [rows(doc, layer), chordsOf(doc), doc.key.scaleKey] : rows(doc, layer));
const text = (value) => JSON.stringify(value);

const STYLES = BRICKS.map((_, i) => Object.fromEntries(THEMES.map((theme) => {
  const doc = buildStudioTimeline({ brickIndex: i, theme });
  return [theme, { root: doc.key.rootValue, layers: { drums: text(layerIn(doc, "drums")), chords: text(layerIn(doc, "chords")), bass: text(layerIn(doc, "bass")) } }];
})));

function everyPair(check) {
  const wrong = [];
  let cases = 0;
  for (let from = 0; from < N; from++) for (let to = 0; to < N; to++) {
    if (from === to) continue;
    const problems = check(from, to);
    cases += THEMES.length;
    if (problems.length) wrong.push(`${from}->${to}: ${problems.join(", ")}`);
  }
  return { cases, wrong };
}

describe("VMU-229 - a locked layer is the old style's, the rest the new one's", () => {
  for (const layer of ["drums", "chords", "bass"]) {
    it(`${layer}: every ordered pair, A and B`, () => {
      const { cases, wrong } = everyPair((from, to) => {
        const next = changeStyle(stateOf(from, { locks: { [layer]: true } }), to);
        return THEMES.flatMap((theme) => {
          const doc = played(next, theme);
          return ["drums", "chords", "bass"]
            .filter((l) => text(layerIn(doc, l)) !== STYLES[l === layer ? from : to][theme].layers[l])
            .concat(doc.key.rootValue === STYLES[to][theme].root ? [] : ["key"])
            .map((what) => `${theme} ${what}`);
        });
      });
      console.log(`locked ${layer}: ${cases} cases, ${wrong.length} wrong`);
      expect(wrong).toEqual([]);
      expect(cases).toBe(32 * 31 * 2);
    });
  }

  it("melody: every ordered pair, A and B, a proposed line", () => {
    const generators = { ...SEEDED, melody: { ...SEEDED.melody, on: true, seed: 7 } };
    const lines = BRICKS.map((_, i) => Object.fromEntries(THEMES.map((theme) => [theme, text(rows(played(stateOf(i, { generators }), theme), "melody"))])));
    const { cases, wrong } = everyPair((from, to) => {
      const next = changeStyle(stateOf(from, { generators }), to);
      return THEMES.flatMap((theme) => {
        const doc = played(next, theme);
        return ["drums", "chords", "bass"]
          .filter((l) => text(layerIn(doc, l)) !== STYLES[to][theme].layers[l])
          .concat(text(rows(doc, "melody")) === lines[from][theme] ? [] : ["melody"]);
      });
    });
    console.log(`locked melody: ${cases} cases, ${wrong.length} wrong`);
    expect(wrong).toEqual([]);
    expect(cases).toBe(32 * 31 * 2);
  });

  it("whether the bass leads into the next chord follows the bass", () => {
    const { wrong } = everyPair((from, to) =>
      ["bass", "drums"].filter((layer) => {
        const { key } = played(changeStyle(stateOf(from, { locks: { [layer]: true } }), to), "A");
        return key.leadingTone !== (BRICKS[layer === "bass" ? from : to].leadingTone === false ? false : undefined);
      }));
    expect(wrong).toEqual([]);
  });

  it("chords and bass locked together sound the same bass line, on the new tonic, step 15 included", () => {
    const { wrong } = everyPair((from, to) => {
      const next = changeStyle(stateOf(from, { locks: { bass: true, chords: true } }), to);
      return THEMES.filter((theme) => {
        const doc = played(next, theme);
        const own = buildStudioTimeline({ brickIndex: from, theme });
        const line = (d) => Array.from({ length: 64 }, (_, s) => stepEvents(d, s).filter((e) => e.role === "bass").map((e) => (e.midi[0] - d.key.rootValue + 120) % 12));
        return text(line(doc)) !== text(line(own));
      });
    });
    expect(wrong).toEqual([]);
  });
});

describe("VMU-229 - an edited layer stays edited, with nothing chosen (rule 2)", () => {
  const melodyLine = { name: "Melody", activeSteps: [0, 6], pitchSteps: { 0: "deg:1@0", 6: "deg:5@0" }, cycleLength: 16 };
  const withChance = (id) => ({ ...SEEDED, chance: { ...SEEDED.chance, chances: { [id]: { 0: 25, 4: 50 } }, density: { [id]: 60 } } });
  const EDITS = {
    drums: (i) => ({ customDrums: { [BRICKS[i].drumTracks?.[0]?.name ?? "Kick"]: [0, 3, 7], Cowbell: { activeSteps: [0, 5], cycleLength: 12 } }, generators: withChance("drum-1") }),
    chords: () => ({ customRhythm: [0, 6, 10], generators: { ...SEEDED, progression: { A: [{ nns: "2-", durationSteps: 16 }, { nns: "b7", durationSteps: 8 }], B: null } } }),
    bass: () => ({ generators: { ...withChance("melody-0"), bassline: { ...SEEDED.bassline, family: "acid", density: 75, accents: 30, slides: 25, octave: 1 } } }),
    melody: () => ({ customMelody: melodyLine, generators: withChance("melody-row") }),
  };
  for (const layer of LAYERS) {
    it(`${layer}: every ordered pair, A and B`, () => {
      const { cases, wrong } = everyPair((from, to) => {
        const before = stateOf(from, EDITS[layer](from));
        const next = changeStyle(before, to);
        return THEMES.flatMap((theme) => {
          const doc = played(next, theme);
          const own = played(before, theme);
          return ["drums", "chords", "bass", "melody"].filter((l) => {
            if (l === layer) return text(layerIn(doc, l)) !== text(layerIn(own, l));
            return l !== "melody" && text(layerIn(doc, l)) !== STYLES[to][theme].layers[l];
          });
        });
      });
      console.log(`edited ${layer}: ${cases} cases, ${wrong.length} wrong`);
      expect(wrong).toEqual([]);
    });
  }
});

describe("VMU-229 - no lock, no edit", () => {
  it("every document is the one core/timeline.js fills, over every ordered pair", () => {
    const { wrong } = everyPair((from, to) => {
      const next = changeStyle(stateOf(from), to);
      expect(LAYERS.some((layer) => isLayerLocked(next, layer))).toBe(false);
      return THEMES.filter((theme) => {
        const doc = played(next, theme);
        const plain = buildStudioTimeline({ brickIndex: to, theme });
        const { tracks, base, ...rest } = doc;
        const { tracks: ownTracks, base: ownBase, ...ownRest } = plain;
        // The empty « Mélodie » row (VMU-258) is the one thing the Studio adds.
        return text([rest, tracks.slice(0, -1), { ...base, tracks: base.tracks.slice(0, -1) }]) !== text([ownRest, ownTracks, ownBase]);
      });
    });
    expect(wrong).toEqual([]);
  });
});
