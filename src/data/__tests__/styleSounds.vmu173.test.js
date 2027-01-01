import { describe, it, expect } from "vitest";
import bricks from "../bricks.json";
import styleSounds from "../styleSounds.json";
import { styleBalanceLevels } from "../../audio/styleMix";
import { DEFAULT_MIXER_LEVELS } from "../../audio/InstrumentPresets";

// VMU-173 / VMU-172 — the data of the 32 styles: « Sons du style » and the
// mixer balance that says the same thing as its « Mixage » line.

const LANGS = ["fr", "en", "pt", "zh"];
const CHANNELS = Object.keys(DEFAULT_MIXER_LEVELS.studio);
const NAMES = bricks.map((brick) => brick.name.en);
/** The French words the « Mixage » line uses for a channel. */
const WORDS = {
  kick: ["grosse caisse", "batterie", "percussions"],
  snare: ["caisse claire", "clap", "rim", "batterie", "percussions"],
  hat: ["charley", "batterie"],
  bass: ["basse"],
  piano: ["piano", "accords"],
  guitar: ["guitare"],
  melody: ["mélodie"],
};

describe("styleSounds.json (VMU-173 / VMU-172)", () => {
  it("has exactly the 32 styles of bricks.json", () => {
    expect(NAMES).toHaveLength(32);
    expect(Object.keys(styleSounds).sort()).toEqual([...NAMES].sort());
  });

  it.each(NAMES)("%s: three lines in four languages, at most 110 characters", (name) => {
    for (const line of ["timbres", "effects", "mixing"]) {
      for (const lang of LANGS) {
        const text = styleSounds[name][line][lang];
        expect(text, `${line}.${lang}`).toBeTruthy();
        expect(text.length, `${line}.${lang}: ${text}`).toBeLessThanOrEqual(110);
      }
    }
  });

  it.each(NAMES)("%s: seven offsets between -6 and 0, on the slider's half-dB steps", (name) => {
    const { offsets } = styleSounds[name];
    expect(Object.keys(offsets).sort()).toEqual([...CHANNELS].sort());
    for (const value of Object.values(offsets)) {
      expect(value).toBeGreaterThanOrEqual(-6);
      expect(value).toBeLessThanOrEqual(0);
      expect(Number.isInteger(value * 2)).toBe(true);
    }
    for (const [channel, level] of Object.entries(styleBalanceLevels(name))) {
      expect(level).toBeLessThanOrEqual(DEFAULT_MIXER_LEVELS.studio[channel]);
    }
  });

  it.each(NAMES)("%s: no channel named in front sits below one named behind", (name) => {
    const { front, back, mixing } = styleSounds[name];
    const levels = styleBalanceLevels(name);
    expect(front.length).toBeGreaterThan(0);
    expect(back.length).toBeGreaterThan(0);
    const lowestFront = Math.min(...front.map((channel) => levels[channel]));
    const highestBack = Math.max(...back.map((channel) => levels[channel]));
    expect(lowestFront).toBeGreaterThanOrEqual(highestBack);
    // The channels the order is checked on are the ones the line names.
    const line = mixing.fr.toLowerCase();
    for (const channel of front) {
      expect(WORDS[channel].some((word) => line.includes(word)), `${channel} in "${mixing.fr}"`).toBe(true);
    }
  });

  it("no balance for a name that is not a style", () => {
    expect(styleBalanceLevels("Nope")).toBeNull();
    expect(styleBalanceLevels(undefined)).toBeNull();
  });
});
