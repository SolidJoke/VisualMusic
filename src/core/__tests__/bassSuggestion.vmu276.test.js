// @ts-check
import { describe, it, expect } from "vitest";
import { BRICKS } from "../bricks";
import { suggestBassPattern } from "../bassEngine";
import { resolveChordSemitones } from "../theory";
import { chordAt, loopSteps } from "../timeline";
import { buildHeldDocument } from "../heldLayers";
import { stepEvents } from "../../audio/dispatch";

/**
 * VMU-276 — « Suggérer Basse »: the third it writes is the chord's own, and
 * each style name gets the bass of its genre.
 */

/** The template each style's English name must get; "standard" is the default. */
const TEMPLATE_OF = {
  "Modern Pop (4 Chords)": "pop",
  "Rock / Blues (Basic)": "rock",
  "Doo-Wop Ballad (50s)": "standard",
  "Funk/Disco Loop": "funk",
  "Jazz Turnaround (ii-V-I)": "jazz",
  "Hypnotic Techno": "electronic",
  "Nostalgic Psytrance": "standard",
  "Epic Metal": "rock",
  "Joyful Reggae": "reggae",
  "Berlin School Ambient": "standard",
  "Oldschool Boom Bap": "standard",
  "Modern Trap": "standard",
  "Groovy Funk": "funk",
  "60s Rock": "rock",
  "Progressive Rock": "rock",
  "House": "electronic",
  "Groove Metal": "rock",
  "Middle Eastern": "standard",
  "Modern Pop (Ballad)": "pop",
  "Disco Funk": "funk",
  "Classic Rock": "rock",
  "Bossa Nova": "jazz",
  "Jazz Standard (Swing)": "jazz",
  "Liquid Drum & Bass": "standard",
  "Jungle / Breakbeat": "standard",
  "Afrobeat": "standard",
  "R&B / Neo-Soul": "standard",
  "Deep House": "electronic",
  "Acid House": "electronic",
  "Electro": "electronic",
  "UK Garage": "electronic",
  "Reggaeton": "pop",
};

/** A genre word that reaches each template. */
const GENRE_OF = { standard: "", rock: "rock", jazz: "jazz", pop: "pop", electronic: "electronic", funk: "funk", reggae: "reggae" };

describe("VMU-276 — the suggested bass template of each style", () => {
  it("is listed for every style", () => {
    expect(Object.keys(TEMPLATE_OF)).toEqual(expect.arrayContaining(BRICKS.map((b) => b.name.en)));
  });

  it.each(Object.entries(TEMPLATE_OF))("%s gets the %s bass", (name, key) => {
    expect(suggestBassPattern(name, [])).toEqual(suggestBassPattern(GENRE_OF[/** @type {keyof typeof GENRE_OF} */ (key)], []));
  });
});

describe("VMU-276 — the suggested bass: never a major third under a minor chord", () => {
  it("on every style, A and B", () => {
    /** @type {string[]} */
    const wrong = [];
    let minorThirds = 0;
    BRICKS.forEach((brick, brickIndex) => {
      const overrides = { suggestedBassTrack: suggestBassPattern(brick.name.en, []) };
      for (const theme of ["A", "B"]) {
        const doc = buildHeldDocument({ brickIndex, theme, overrides });
        for (let step = 0; step < loopSteps(doc); step++) {
          for (const event of stepEvents(doc, step, {})) {
            if (event.role !== "bass") continue;
            const chord = /** @type {any} */ (chordAt(doc, step)).chord;
            if (resolveChordSemitones(chord.type)?.semitones[1] !== 3) continue;
            const interval = (((event.midi[0] - chord.rootPc) % 12) + 12) % 12;
            if (interval === 4) wrong.push(`${brickIndex} ${brick.name.en} ${theme} step ${step}`);
            if (interval === 3) minorThirds++;
          }
        }
      }
    });
    expect(wrong).toEqual([]);
    expect(minorThirds).toBeGreaterThan(0);
  });
});
