// VMU-220 — sections A to D and their chain: the pure rules (core/sections.js).
// The Studio's wiring, playback and export: hooks/__tests__/useStudioMode.sections.test.js
// and audio/__tests__/ChainPlayback.test.jsx.
import { describe, it, expect } from "vitest";
import {
  addChainEntry,
  addSection,
  cycleRepeats,
  expandChain,
  initialArrangement,
  isArrangementActive,
  MAX_CHAIN,
  moveChainEntry,
  removeChainEntry,
  removeSection,
  sectionChords,
  segmentAt,
  selectSection,
  setRepeats,
} from "../sections";

const listA = { A: [{ nns: "1", durationSteps: 16 }] };
const listB = { A: [{ nns: "6-", durationSteps: 16 }, { nns: "4", durationSteps: 16 }] };
const listC = { A: [{ nns: "5", durationSteps: 16 }] };

/** A fake document of `measures` measures, named for the test. */
const doc = (name, measures) => ({ name, lengthMeasures: measures });

/** A, B, C with their own chords, A active again: the chain is « A ×1 · B ×1 · C ×1 ». */
function threeSections() {
  let a = initialArrangement();
  let p = listA;
  ({ arrangement: a, progression: p } = addSection(a, p, listB));
  ({ arrangement: a, progression: p } = addSection(a, p, listC));
  ({ arrangement: a, progression: p } = selectSection(a, p, "A"));
  return { a, p };
}

describe("VMU-220 sections: the set", () => {
  it("starts as one section A played once, which changes nothing", () => {
    const a = initialArrangement();
    expect(a).toEqual({ sections: [{ id: "A", chords: null }], chain: [{ section: "A", repeats: 1 }], active: "A" });
    expect(isArrangementActive(a)).toBe(false);
    expect(isArrangementActive(setRepeats(a, 0, 2))).toBe(true);
  });

  it("adds a section with its chords, makes it the edited one and plays it at the end, once", () => {
    const { arrangement, progression } = addSection(initialArrangement(), listA, listB);
    expect(arrangement.active).toBe("B");
    expect(progression).toBe(listB);
    expect(arrangement.chain).toEqual([{ section: "A", repeats: 1 }, { section: "B", repeats: 1 }]);
    // A's chords left the progression for A's slot; B's slot is empty (B's are the progression).
    expect(arrangement.sections).toEqual([{ id: "A", chords: listA }, { id: "B", chords: null }]);
    expect(sectionChords(arrangement, progression, "A")).toBe(listA);
    expect(sectionChords(arrangement, progression, "B")).toBe(listB);
  });

  it("selecting swaps the chords between the progression and the slots, and back exactly", () => {
    const { a, p } = threeSections();
    expect(a.active).toBe("A");
    expect(p).toBe(listA);
    expect(sectionChords(a, p, "B")).toBe(listB);
    expect(sectionChords(a, p, "C")).toBe(listC);
    const toC = selectSection(a, p, "C");
    expect(toC.progression).toBe(listC);
    const back = selectSection(toC.arrangement, toC.progression, "A");
    expect(back.arrangement).toEqual(a);
    expect(back.progression).toBe(listA);
  });

  it("refuses a fifth section, an unknown one, the active one again: the SAME arrangement back", () => {
    let a = initialArrangement();
    let p = null;
    for (let i = 0; i < 3; i++) ({ arrangement: a, progression: p } = addSection(a, p, null));
    expect(a.sections.map((s) => s.id)).toEqual(["A", "B", "C", "D"]);
    expect(addSection(a, p, listA).arrangement).toBe(a);
    expect(selectSection(a, p, "E").arrangement).toBe(a);
    expect(selectSection(a, p, a.active).arrangement).toBe(a);
  });

  it("removes a section and its chain entries; never the last one; the first left becomes the edited one", () => {
    const { a, p } = threeSections();
    const chained = addChainEntry(a, "B");
    const { arrangement, progression } = removeSection(chained, p, "B");
    expect(arrangement.sections.map((s) => s.id)).toEqual(["A", "C"]);
    expect(arrangement.chain).toEqual([{ section: "A", repeats: 1 }, { section: "C", repeats: 1 }]);
    expect(progression).toBe(listA);
    const removedActive = removeSection(arrangement, progression, "A");
    expect(removedActive.arrangement.active).toBe("C");
    expect(removedActive.progression).toBe(listC);
    expect(removedActive.arrangement.chain).toEqual([{ section: "C", repeats: 1 }]);
    expect(removeSection(removedActive.arrangement, removedActive.progression, "C").arrangement).toBe(removedActive.arrangement);
  });

  it("a removed letter is the next one added (A, C → B)", () => {
    const { a, p } = threeSections();
    const { arrangement, progression } = removeSection(a, p, "B");
    const added = addSection(arrangement, progression, listB).arrangement;
    expect(added.sections.map((s) => s.id)).toEqual(["A", "B", "C"]);
    expect(added.active).toBe("B");
  });
});

describe("VMU-220 sections: the chain", () => {
  it("repeat counts go 1 → 2 → 3 → 4 → 1, and only 1 to 4 are set", () => {
    let a = initialArrangement();
    const seen = [];
    for (let i = 0; i < 5; i++) {
      a = cycleRepeats(a, 0);
      seen.push(a.chain[0].repeats);
    }
    expect(seen).toEqual([2, 3, 4, 1, 2]);
    expect(setRepeats(a, 0, 0)).toBe(a);
    expect(setRepeats(a, 0, 5)).toBe(a);
    expect(setRepeats(a, 3, 2)).toBe(a);
  });

  it("moves an entry, refuses past either end, removes one but never the last", () => {
    const { a } = threeSections();
    const moved = moveChainEntry(a, 2, -2);
    expect(moved.chain.map((e) => e.section)).toEqual(["C", "A", "B"]);
    expect(moveChainEntry(a, 0, -1)).toBe(a);
    expect(moveChainEntry(a, 2, 1)).toBe(a);
    const one = removeChainEntry(removeChainEntry(a, 0), 0);
    expect(one.chain).toEqual([{ section: "C", repeats: 1 }]);
    expect(removeChainEntry(one, 0)).toBe(one);
  });

  it("holds at most eight entries, and only known sections", () => {
    let a = initialArrangement();
    for (let i = 0; i < 12; i++) a = addChainEntry(a, "A");
    expect(a.chain).toHaveLength(MAX_CHAIN);
    expect(addChainEntry(a, "Z")).toBe(a);
  });
});

describe("VMU-220 chain expansion: order, repetitions, total length", () => {
  // « A ×2 · B ×1 · A ×1 · C ×2 », with sections of 4, 2 and 8 measures.
  const { a } = threeSections();
  const chain = { ...a, chain: [{ section: "A", repeats: 2 }, { section: "B", repeats: 1 }, { section: "A", repeats: 1 }, { section: "C", repeats: 2 }] };
  const docs = { A: doc("A", 4), B: doc("B", 2), C: doc("C", 8) };

  it("plays the entries in order, each as many times as it repeats", () => {
    const plan = expandChain(chain, (id) => docs[id]);
    expect(plan.segments.map((s) => `${s.section}${s.repetition}/${s.repeats}`)).toEqual(["A1/2", "A2/2", "B1/1", "A1/1", "C1/2", "C2/2"]);
    expect(plan.segments.map((s) => s.entry)).toEqual([0, 0, 1, 2, 3, 3]);
    expect(plan.segments.map((s) => s.doc.name)).toEqual(["A", "A", "B", "A", "C", "C"]);
  });

  it("each window lasts its section's window; the total is the sum of sections × repeats", () => {
    const plan = expandChain(chain, (id) => docs[id]);
    expect(plan.segments.map((s) => s.steps)).toEqual([64, 64, 32, 64, 128, 128]);
    expect(plan.segments.map((s) => s.startStep)).toEqual([0, 64, 128, 160, 224, 352]);
    expect(plan.totalSteps).toBe((4 * 2 + 2 * 1 + 4 * 1 + 8 * 2) * 16);
    expect(plan.totalSteps).toBe(480); // 30 measures: far past the 128-step document
  });

  it("asks each section's document once, whatever its repeats", () => {
    const asked = [];
    expandChain(chain, (id) => (asked.push(id), docs[id]));
    expect(asked).toEqual(["A", "B", "C"]);
  });

  it("segmentAt: the window and the step inside it, wrapping at the end", () => {
    const plan = expandChain(chain, (id) => docs[id]);
    expect(segmentAt(plan, 0)).toMatchObject({ localStep: 0, segment: { section: "A", repetition: 1 } });
    expect(segmentAt(plan, 63)).toMatchObject({ localStep: 63, segment: { section: "A", repetition: 1 } });
    expect(segmentAt(plan, 64)).toMatchObject({ localStep: 0, segment: { section: "A", repetition: 2 } });
    expect(segmentAt(plan, 130)).toMatchObject({ localStep: 2, segment: { section: "B" } });
    expect(segmentAt(plan, 479)).toMatchObject({ localStep: 127, segment: { section: "C", repetition: 2 } });
    expect(segmentAt(plan, 480)).toMatchObject({ localStep: 0, segment: { index: 0 } });
    expect(segmentAt(plan, -1)).toBe(null);
  });

  it("is deterministic: the same arrangement gives the same plan", () => {
    const one = expandChain(chain, (id) => docs[id]);
    const two = expandChain(JSON.parse(JSON.stringify(chain)), (id) => docs[id]);
    expect(JSON.stringify(two)).toBe(JSON.stringify(one));
  });
});
