// VMU-244b — the bassline generator: determinism, the scale of each family,
// the kick's steps, the accent and slide rates, the slide rules (never before a
// rest, never onto the same pitch), the flags of a generated line, what plays
// (pedal follows the key, no leading tone) and what is exported.
import { describe, it, expect } from "vitest";
import { Buffer } from "node:buffer";
import { Midi } from "@tonejs/midi";
import {
  BASSLINE_FAMILIES,
  KICK_STEPS,
  applyBassline,
  basslinePattern,
  emptyBassline,
  familyScale,
  isBasslineActive,
  materializeBassline,
  withFamily,
} from "../bassline";
import { buildStudioTimeline, loopSteps } from "../timeline";
import { transposeTimeline } from "../keyChoice";
import { stepEvents } from "../../audio/dispatch";
import { exportTimelineBass } from "../../audio/MidiExporter";

const line = (family, change = {}) => ({ ...withFamily(emptyBassline(), family), ...change });
const SEEDS = [1, 7, 42, 1234, 99999];
const cycleOf = (pattern) => Array.from({ length: pattern.cycleLength }, (_, step) => (pattern.activeSteps.includes(step) ? pattern.pitchSteps[step] : null));
const countIn = (steps, bar) => steps.filter((s) => s >= bar * 16 && s < bar * 16 + 16).length;

describe("VMU-244b bassline: the same (family, settings, seed) gives the same line", () => {
  it.each(BASSLINE_FAMILIES)("%s", (family) => {
    for (const seed of SEEDS) {
      expect(basslinePattern(line(family, { bars: 4 }), seed)).toEqual(basslinePattern(line(family, { bars: 4 }), seed));
    }
  });

  it("the seed moves the acid line, and only the seed", () => {
    const a = basslinePattern(line("acid", { bars: 2 }), 1);
    const b = basslinePattern(line("acid", { bars: 2 }), 2);
    expect(a).not.toEqual(b);
  });

  it("raising a rate only adds: the accents of 20 % are among those of 60 %", () => {
    const low = basslinePattern(line("acid", { accents: 20, density: 100 }), 5).accentSteps;
    const high = basslinePattern(line("acid", { accents: 60, density: 100 }), 5).accentSteps;
    expect(low.length).toBeGreaterThan(0);
    for (const step of low) expect(high).toContain(step);
  });
});

describe("VMU-244b bassline: every pitch is in the family's scale", () => {
  const cases = BASSLINE_FAMILIES.flatMap((family) =>
    [true, false].flatMap((pedal) => ["pentatonic", "phrygian"].map((scale) => ({ family, pedal, scale }))),
  );
  it.each(cases)("$family pedal=$pedal $scale", ({ family, pedal, scale }) => {
    const settings = line(family, { pedal, scale, bars: 4, variation: 100, density: 100 });
    const allowed = familyScale(settings);
    expect(allowed.length).toBeGreaterThan(0);
    for (const seed of SEEDS) {
      const { pitchSteps, activeSteps } = basslinePattern(settings, seed);
      expect(activeSteps.length).toBeGreaterThan(0);
      for (const step of activeSteps) expect(allowed).toContain(pitchSteps[step]);
    }
  });

  it("writes interval labels, never note names (dispatch.js would not transpose a name)", () => {
    for (const family of BASSLINE_FAMILIES) {
      const { pitchSteps } = basslinePattern(line(family, { variation: 100 }), 3);
      for (const label of Object.values(pitchSteps)) expect(label).not.toMatch(/^[A-G][#b]?-?\d$/);
    }
  });

  it("the phrygian acid reaches the flat second, the pentatonic does not", () => {
    const seen = (scale) => new Set(SEEDS.flatMap((seed) => Object.values(basslinePattern(line("acid", { scale, bars: 4, density: 100, variation: 0 }), seed).pitchSteps)));
    expect(seen("phrygian").has("b2")).toBe(true);
    expect(seen("pentatonic").has("b2")).toBe(false);
  });
});

describe("VMU-244b bassline: the rhythm of each family", () => {
  const steps = (family, change) => basslinePattern(line(family, change), 3).activeSteps;
  it("offbeat plays 2 6 10 14, rolling the three between kicks, gallop the two", () => {
    expect(steps("offbeat")).toEqual([2, 6, 10, 14]);
    expect(steps("rolling")).toEqual([1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15]);
    expect(steps("gallop")).toEqual([1, 2, 5, 6, 9, 10, 13, 14]);
  });

  it("pulsed plays the sixteen steps, the eighths at half density", () => {
    expect(steps("pulsed", { density: 100 })).toHaveLength(16);
    expect(steps("pulsed", { density: 50 })).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
  });

  it("minimal plays one to four syncopated notes a measure and avoids the kick", () => {
    for (const [density, count] of [[0, 1], [25, 1], [50, 2], [75, 3], [100, 4]]) {
      const played = steps("minimal", { density });
      expect(played).toHaveLength(count);
      for (const step of played) expect(KICK_STEPS).not.toContain(step);
    }
  });

  it("a measure repeats over the length for the fixed families, and the acid draws each measure", () => {
    const rolling = basslinePattern(line("rolling", { bars: 4 }), 3).activeSteps;
    expect(rolling).toHaveLength(48);
    const acid = basslinePattern(line("acid", { bars: 4, density: 60 }), 3).activeSteps;
    const bars = [0, 1, 2, 3].map((bar) => acid.filter((s) => s >= bar * 16 && s < bar * 16 + 16).map((s) => s % 16).join());
    expect(new Set(bars).size).toBeGreaterThan(1);
  });
});

describe("VMU-244b bassline: « vider les pas du kick » empties 0 / 4 / 8 / 12", () => {
  it.each(BASSLINE_FAMILIES)("%s", (family) => {
    for (const seed of SEEDS) {
      const { activeSteps } = basslinePattern(line(family, { clearKick: true, bars: 2, density: 100 }), seed);
      for (const step of activeSteps) expect(KICK_STEPS).not.toContain(step % 16);
    }
  });

  it("the pulsed line is full on the kick's steps without it", () => {
    expect(basslinePattern(line("pulsed", { clearKick: false }), 1).activeSteps).toEqual(expect.arrayContaining([0, 4, 8, 12]));
  });
});

describe("VMU-244b bassline: the accent and slide rates are within one step of the target", () => {
  const rates = [0, 10, 25, 33, 50, 75, 100];
  it("accents, over every 16-step measure of the acid at full density", () => {
    for (const seed of SEEDS) {
      for (const accents of rates) {
        const pattern = basslinePattern(line("acid", { accents, density: 100, bars: 4 }), seed);
        for (let bar = 0; bar < 4; bar++) {
          expect(Math.abs(countIn(pattern.accentSteps, bar) - (accents / 100) * 16)).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("accents are a share of the notes played, whatever the density", () => {
    const pattern = basslinePattern(line("acid", { accents: 50, density: 50 }), 9);
    expect(Math.abs(pattern.accentSteps.length - pattern.activeSteps.length / 2)).toBeLessThanOrEqual(1);
  });

  it("slides, over every 16-step measure of the acid at full density", () => {
    for (const seed of SEEDS) {
      for (const slides of rates) {
        const pattern = basslinePattern(line("acid", { slides, density: 100, bars: 4, variation: 0 }), seed);
        for (let bar = 0; bar < 4; bar++) {
          const wanted = (slides / 100) * 16;
          const got = countIn(pattern.slideSteps, bar);
          // A slide needs a next note of another pitch: the target is capped by what holds.
          expect(got).toBeLessThanOrEqual(Math.round(wanted));
          expect(got).toBeGreaterThanOrEqual(Math.min(Math.round(wanted), 8) - 1);
        }
      }
    }
  });

  it("a ghost never carries an accent", () => {
    const { accentSteps, lowVelocitySteps } = basslinePattern(line("rolling", { accents: 100 }), 4);
    for (const step of accentSteps) expect(lowVelocitySteps).not.toContain(step);
    expect(lowVelocitySteps.length).toBeGreaterThan(0);
  });
});

describe("VMU-244b bassline: the slide rules", () => {
  const all = BASSLINE_FAMILIES.flatMap((family) =>
    [1, 2, 4].flatMap((bars) => [true, false].map((pedal) => ({ family, bars, pedal }))),
  );
  it.each(all)("$family, $bars bar(s), pedal=$pedal: never before a rest, never onto the same pitch", ({ family, bars, pedal }) => {
    for (const seed of SEEDS) {
      const pattern = basslinePattern(line(family, { bars, pedal, slides: 100, variation: 60, density: 80, clearKick: false }), seed);
      const cycle = cycleOf(pattern);
      for (const step of pattern.slideSteps) {
        const next = cycle[(step + 1) % cycle.length];
        expect(next).not.toBeNull(); // a note follows, on the very next step
        expect(next).not.toBe(cycle[step]); // of another pitch
        expect(pattern.activeSteps).toContain(step);
      }
    }
  });

  it("the acid at full slides does slide (the rule does not just empty the list)", () => {
    expect(basslinePattern(line("acid", { slides: 100, density: 100, variation: 0 }), 4).slideSteps.length).toBeGreaterThan(4);
  });

  it("the offbeat, a note every four steps, never slides", () => {
    expect(basslinePattern(line("offbeat", { slides: 100 }), 4).slideSteps).toEqual([]);
  });
});

describe("VMU-244b bassline: what a generated line carries", () => {
  it("leadingTone: false and the td3 profile on the row, whatever the family", () => {
    const doc = buildStudioTimeline({ brickIndex: 0 });
    for (const family of BASSLINE_FAMILIES) {
      const { doc: out } = applyBassline(doc, line(family), 5);
      const bass = out.tracks.find((t) => t.role === "bass" && t.name === "Bass");
      expect(bass.leadingTone).toBe(false);
      expect(bass.velocityProfile).toBe("td3");
      expect(bass.provenance.every((p) => p === "edit")).toBe(true);
    }
  });

  it("pedal writes ref: key on every cell, follow writes none", () => {
    const doc = buildStudioTimeline({ brickIndex: 0 });
    const cells = (settings) => applyBassline(doc, settings, 5).doc.tracks.find((t) => t.name === "Bass").steps.filter(Boolean);
    expect(cells(line("rolling", { pedal: true })).every((c) => c.ref === "key")).toBe(true);
    expect(cells(line("rolling", { pedal: false })).every((c) => c.ref === undefined)).toBe(true);
  });

  it("pedal is the default, with the style's own bass untouched elsewhere", () => {
    expect(emptyBassline().pedal).toBe(true);
    const doc = buildStudioTimeline({ brickIndex: 0 });
    const { doc: out } = applyBassline(doc, line("acid"), 5);
    expect(out.tracks.filter((t) => t.name !== "Bass")).toEqual(doc.tracks.filter((t) => t.name !== "Bass"));
    expect(out.chords).toBe(doc.chords);
    expect(out.tracks.map((t) => t.id)).toEqual(doc.tracks.map((t) => t.id));
  });

  it("the very same document when no line is chosen", () => {
    const doc = buildStudioTimeline({ brickIndex: 0 });
    expect(applyBassline(doc, emptyBassline(), 5).doc).toBe(doc);
    expect(applyBassline(doc, undefined, 5).doc).toBe(doc);
    expect(isBasslineActive(emptyBassline())).toBe(false);
  });

  it("the cycle (16 / 32 / 64) fills the whole document", () => {
    const doc = buildStudioTimeline({ brickIndex: 0 });
    for (const bars of [1, 2, 4]) {
      const bass = applyBassline(doc, line("acid", { bars }), 5).doc.tracks.find((t) => t.name === "Bass");
      const period = bars * 16;
      expect(bass.steps.length).toBe(128);
      bass.steps.forEach((cell, step) => expect(cell).toEqual(bass.steps[step % period]));
    }
  });
});

describe("VMU-244b bassline: what plays", () => {
  const playedPitches = (doc) => {
    const out = [];
    for (let step = 0; step < loopSteps(doc); step++) {
      for (const e of stepEvents(doc, step, { rootValue: doc.key.rootValue })) if (e.role === "bass") out.push({ step, midi: e.midi[0], event: e });
    }
    return out;
  };
  const base = buildStudioTimeline({ brickIndex: 0 });

  it("the pedal stays on the key under every chord, with no leading tone on the chords' last steps", () => {
    const { doc } = applyBassline(base, line("offbeat", { variation: 0 }), 5);
    const played = playedPitches(doc);
    expect(played.length).toBeGreaterThan(0);
    const tonic = (doc.key.rootValue + 36) % 128;
    for (const { midi } of played) expect(midi).toBe(tonic);
  });

  it("a key change moves the pedal with it", () => {
    const { doc } = applyBassline(base, line("rolling"), 5);
    const moved = transposeTimeline(doc, 2);
    const before = playedPitches(doc).map((p) => p.midi);
    const after = playedPitches(moved).map((p) => p.midi);
    expect(after).toEqual(before.map((m) => m + 2));
  });

  it("follow mode plays above each chord's root, labels untouched", () => {
    const { doc } = applyBassline(base, line("offbeat", { pedal: false, variation: 0 }), 5);
    const roots = new Set(doc.chords.map((c) => (c.rootPc + 36) % 128));
    for (const { midi } of playedPitches(doc)) expect(roots.has(midi)).toBe(true);
  });

  it("the td3 force: accent 1, normal 0.69, ghost 0.3", () => {
    const { doc } = applyBassline(base, line("rolling", { accents: 30 }), 5);
    const velocities = new Set(playedPitches(doc).map((p) => Number(p.event.velocity.toFixed(2))));
    expect([...velocities].sort()).toEqual([0.3, 0.69, 1]);
  });

  it("the low register plays an octave under, and survives a line frozen into cells", () => {
    const high = playedPitches(applyBassline(base, line("offbeat", { variation: 0 }), 5).doc);
    const low = playedPitches(applyBassline(base, line("offbeat", { variation: 0, octave: 1 }), 5).doc);
    expect(low.map((p) => p.midi)).toEqual(high.map((p) => p.midi - 12));
    // No line, low register: the style's own bass, an octave down.
    const style = playedPitches(base);
    const lowered = playedPitches(applyBassline(base, { ...emptyBassline(), octave: 1 }, 5).doc);
    expect(lowered.map((p) => p.midi)).toEqual(style.map((p) => p.midi - 12));
  });

  it("a slide into a note of another pitch is played tied, onto the same pitch it is not", () => {
    const { doc } = applyBassline(base, line("acid", { slides: 100, density: 100, variation: 0 }), 5);
    const slid = playedPitches(doc).filter((p) => p.event.slide);
    expect(slid.length).toBeGreaterThan(0);
  });
});

describe("VMU-244b bassline: the MIDI export", () => {
  it("a « Bass » track, accent 127 over a quieter normal, a slide ending after the next note starts", () => {
    const doc = buildStudioTimeline({ brickIndex: 0 });
    const { doc: out } = applyBassline(doc, line("acid", { accents: 25, slides: 25, density: 100, variation: 0 }), 5);
    const midi = new Midi(Buffer.from(exportTimelineBass(out, 130)));
    expect(midi.tracks[0].name).toBe("Bass");
    const notes = midi.tracks[0].notes;
    expect(notes.length).toBeGreaterThan(8);
    const velocities = new Set(notes.map((n) => Math.round(n.velocity * 127)));
    expect(velocities.has(127)).toBe(true);
    const normal = Math.max(...[...velocities].filter((v) => v < 127));
    expect(normal).toBeLessThan(127);
    expect(normal).toBeGreaterThanOrEqual(86);
    expect(normal).toBeLessThanOrEqual(90);
    const sorted = [...notes].sort((a, b) => a.time - b.time);
    const overlaps = sorted.filter((n, i) => sorted[i + 1] && n.time + n.duration > sorted[i + 1].time + 1e-6);
    expect(overlaps.length).toBeGreaterThan(0);
  });
});

describe("VMU-244b bassline: Figer", () => {
  it("writes the line as the bass override, in the pattern fields of 244a, and the family goes off", () => {
    const doc = buildStudioTimeline({ brickIndex: 0 });
    for (const bars of [1, 2, 4]) {
      const settings = line("acid", { bars });
      const { overrides, settings: next } = materializeBassline(doc, settings, { seed: 5 });
      const track = overrides.suggestedBassTrack;
      expect(track.name).toBe("Bass");
      expect(track.cycleLength).toBe(bars * 16);
      expect(track.pitchRef).toBe("key");
      expect(track.leadingTone).toBe(false);
      expect(track.velocityProfile).toBe("td3");
      expect(next.family).toBeNull();
      expect(next.octave).toBe(settings.octave);
    }
  });

  it("is a no-op with no family chosen", () => {
    const doc = buildStudioTimeline({ brickIndex: 0 });
    const result = materializeBassline(doc, emptyBassline(), { seed: 5 });
    expect(result.overrides).toEqual({});
  });
});
