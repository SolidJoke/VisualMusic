// VMU-124 — which chords contain a note, and what the note is in each.
import { describe, it, expect } from "vitest";
import { chordsContainingNote, roleOfInterval, DEFAULT_CHORD_CATEGORIES } from "../chordsForNote";
import { CHORDS } from "../theory";

const E = 4;
const find = (list, root, type) => list.find((c) => c.root === root && c.type === type);

describe("chordsContainingNote: Gabriel's E", () => {
  const list = chordsContainingNote(E);
  it("E is the root of E minor", () => expect(find(list, 4, "chord_minor").role).toBe("root"));
  it("E is the (major) third of C major", () => expect(find(list, 0, "chord_major").role).toBe("thirdMajor"));
  it("E is the (perfect) fifth of A minor", () => expect(find(list, 9, "chord_minor").role).toBe("fifthPerfect"));
  it("E is the major seventh (11 semitones) of F maj7", () => {
    const c = find(list, 5, "chord_maj7");
    expect(c.role).toBe("seventhMajor");
    expect(c.interval).toBe(11);
  });
  it("E is the minor seventh (10 semitones) of F♯ m7♭5", () => {
    const c = find(list, 6, "chord_m7b5");
    expect(c.role).toBe("seventhMinor");
    expect(c.interval).toBe(10);
  });
  it("E is the minor third of C♯ minor", () => {
    expect(find(list, 1, "chord_minor").role).toBe("thirdMinor");
  });
  it("E is the diminished fifth of B♭ dim and the augmented fifth of A♭ aug", () => {
    expect(find(list, 10, "chord_dim").role).toBe("fifthDim");
    expect(find(list, 8, "chord_aug").role).toBe("fifthAug");
  });
  it("E is the ninth of D add9 and the suspended second of D sus2 / fourth of B sus4", () => {
    expect(find(list, 2, "chord_add9").role).toBe("ninth");
    expect(find(list, 2, "chord_sus2").role).toBe("sus2");
    expect(find(list, 11, "chord_sus4").role).toBe("sus4");
  });
  it("9 semitones is a diminished seventh in a dim7, a sixth elsewhere", () => {
    expect(roleOfInterval(9, [0, 3, 6, 9])).toBe("seventhDim");
    expect(roleOfInterval(9, [0, 4, 7, 9])).toBe("sixth");
  });
});

describe("chordsContainingNote: the list itself", () => {
  it("every result really contains the note, for the 12 pitch classes", () => {
    for (let pc = 0; pc < 12; pc += 1) {
      for (const c of chordsContainingNote(pc)) {
        const tones = CHORDS[c.type].semitones.map((s) => (c.root + s) % 12);
        expect(tones, `${pc} in ${c.root}/${c.type}`).toContain(pc);
        expect((c.root + c.interval) % 12).toBe(pc);
      }
    }
  });
  it("misses no chord of the dictionary", () => {
    for (let pc = 0; pc < 12; pc += 1) {
      let expected = 0;
      for (const chord of Object.values(CHORDS)) {
        for (let root = 0; root < 12; root += 1) {
          if (chord.semitones.some((s) => (root + s) % 12 === pc)) expected += 1;
        }
      }
      expect(chordsContainingNote(pc)).toHaveLength(expected);
    }
  });
  it("has no duplicate (root, type)", () => {
    for (let pc = 0; pc < 12; pc += 1) {
      const keys = chordsContainingNote(pc).map((c) => `${c.root}:${c.type}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it("Fb and E are one pitch class: same list (16 and -8 too)", () => {
    expect(chordsContainingNote(16)).toEqual(chordsContainingNote(E));
    expect(chordsContainingNote(-8)).toEqual(chordsContainingNote(E));
  });
  it("is grouped root, third, fifth, seventh, others; triads before sevenths inside a group", () => {
    const list = chordsContainingNote(E);
    const groups = ["root", "third", "fifth", "seventh", "other"];
    const idx = list.map((c) => groups.indexOf(c.roleGroup));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
    const cats = ["triads", "seventh", "extended", "suspended"];
    for (const g of groups) {
      const inGroup = list.filter((c) => c.roleGroup === g).map((c) => cats.indexOf(c.category));
      expect(inGroup, g).toEqual([...inGroup].sort((a, b) => a - b));
    }
    expect(list[0].role).toBe("root");
  });
  it("restricts by categories and by types", () => {
    const def = chordsContainingNote(E, { categories: DEFAULT_CHORD_CATEGORIES });
    expect(def.every((c) => ["triads", "seventh"].includes(c.category))).toBe(true);
    expect(def.length).toBeLessThan(chordsContainingNote(E).length);
    const only = chordsContainingNote(E, { types: ["chord_minor"] });
    expect(only.every((c) => c.type === "chord_minor")).toBe(true);
    expect(only).toHaveLength(3);
  });
  it("garbage in, empty out", () => {
    expect(chordsContainingNote(NaN)).toEqual([]);
    expect(chordsContainingNote(undefined)).toEqual([]);
  });
});
