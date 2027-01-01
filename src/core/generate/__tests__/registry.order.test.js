// @ts-check
// VMU-222 — the place of Varier in the registry, FIXED. The order is part of
// what plays (registry.js says why); this test fixes it, and shows what each
// neighbour would lose if Varier moved.
import { describe, it, expect } from "vitest";
import { GENERATORS } from "../registry";
import { runGenerators } from "../contract";
import { BRICKS } from "../../bricks";
import { buildStudioTimeline } from "../../timeline";
import { cycleChance, emptyChance } from "../../chance";
import { emptyVary } from "../../vary";

const ids = GENERATORS.map((g) => g.id);

describe("VMU-222: the registry order", () => {
  it("is progression, melody, bassline, arpeggio, chance, vary, transpose, groove, chained", () => {
    expect(ids).toEqual(["progression", "melody", "bassline", "arpeggio", "chance", "vary", "transpose", "groove", "chained"]);
  });

  it("VMU-225: puts the melody after the progression and before the bassline (a Figer of the melody runs the bassline's afterFreeze otherwise)", () => {
    expect(ids.indexOf("melody")).toBe(ids.indexOf("progression") + 1);
    expect(ids.indexOf("melody")).toBeLessThan(ids.indexOf("bassline"));
    expect(ids.indexOf("melody")).toBeLessThan(ids.indexOf("chance"));
    expect(ids.indexOf("melody")).toBeLessThan(ids.indexOf("transpose"));
  });

  it("puts Varier after the chance and before the key and the groove", () => {
    expect(ids.indexOf("vary")).toBe(ids.indexOf("chance") + 1);
    expect(ids.indexOf("vary")).toBeLessThan(ids.indexOf("transpose"));
    expect(ids.indexOf("vary")).toBeLessThan(ids.indexOf("groove"));
  });

  it("makes Varier an edit that can be frozen, and the chance one that settles when it is", () => {
    const vary = GENERATORS.find((g) => g.id === "vary");
    expect(vary.kind).toBe("edit");
    expect(typeof vary.materialize).toBe("function");
    expect(typeof GENERATORS.find((g) => g.id === "chance").afterFreeze).toBe("function");
  });

  it("after the chance: a hit the chance removed is gone from every cycle, not drawn again on the copy", () => {
    const source = buildStudioTimeline({ brickIndex: 0, theme: "A" });
    const kick = source.tracks.find((t) => t.role === "kick");
    const first = kick.steps.findIndex(Boolean);
    // Remove the first kick hit with density 0 on the kick.
    const chance = { ...emptyChance(7), density: { [kick.id]: 0 } };
    const settings = { progression: null, chance, vary: { amount: 40, track: null }, transpose: null, groove: { swing: 50, humanize: 0 } };
    const context = { theme: "A", styleRoot: BRICKS[0].rootValue, cycleSteps: 0, seed: 7 };
    const { doc } = runGenerators(source, settings, context, { registry: GENERATORS });
    const out = doc.tracks.find((t) => t.id === kick.id);
    expect(out.steps[first]).toBeNull();
    // Cycle 1 starts as a copy of the thinned loop: it has no kick hit but the ones Varier ADDED (ghosts).
    for (const cell of out.steps.slice(64)) if (cell) expect(cell.vel).toBe("ghost");
  });

  it("before the key: the cells are the style's, and the key moves the chords, never the cells", () => {
    const source = buildStudioTimeline({ brickIndex: 0, theme: "A" });
    const base = { progression: null, chance: emptyChance(1), vary: { amount: 60, track: null }, groove: { swing: 50, humanize: 0 } };
    const context = { theme: "A", styleRoot: BRICKS[0].rootValue, cycleSteps: 0, seed: 1 };
    const plain = runGenerators(source, { ...base, transpose: null }, context, { registry: GENERATORS }).doc;
    const keyed = runGenerators(source, { ...base, transpose: (BRICKS[0].rootValue + 5) % 12 }, context, { registry: GENERATORS }).doc;
    expect(keyed.tracks.map((t) => t.steps)).toEqual(plain.tracks.map((t) => t.steps));
    expect(keyed.chords).not.toEqual(plain.chords);
  });

  it("with Varier off the chain is the chain of before: the very same document", () => {
    const source = buildStudioTimeline({ brickIndex: 0, theme: "A" });
    const settings = { progression: null, chance: cycleChance(emptyChance(1), "drum-0", 0), vary: emptyVary(), transpose: null, groove: { swing: 50, humanize: 0 } };
    const context = { theme: "A", styleRoot: BRICKS[0].rootValue, cycleSteps: 0, seed: 1 };
    const withVary = runGenerators(source, settings, context, { registry: GENERATORS }).doc;
    const without = runGenerators(source, settings, context, { registry: GENERATORS.filter((g) => g.id !== "vary") }).doc;
    expect(JSON.stringify(withVary)).toBe(JSON.stringify(without));
  });
});
