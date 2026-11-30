// @ts-check
import { describe, it, expect, vi } from "vitest";
import { BRICKS } from "../../core/bricks";
import { drumExportKey } from "../MidiExporter";
import { classifyDrumTrack, drumClass, drumGmKey, extraDrumVoice } from "../trackMapping";
import { playStepEvents } from "../playStep";

/**
 * VMU-230 — playback and export name a drum row the same way. Before, the
 * export read a table of names and playback sorted everything into kick /
 * snare / hat, so Rim, Clap and Crash were exported right and heard wrong.
 * Both now read trackMapping.js's one table; these tests keep it that way.
 */

/** Every drum row name the styles use, in both variations. */
function styleDrumNames() {
  const names = new Set();
  BRICKS.forEach((brick) => {
    [brick.drumTracks, brick.drumTracksVariation].forEach((tracks) =>
      (tracks || []).forEach((t) => names.add(t.name)),
    );
  });
  return [...names];
}

describe("drum names: playback and export agree", () => {
  it("every drum name of the style data has a class", () => {
    const names = styleDrumNames();
    expect(names.length).toBeGreaterThan(0);
    names.forEach((name) => expect(drumClass(name), name).not.toBeNull());
  });

  it("the export key of every name is the key of the class playback plays", () => {
    styleDrumNames().forEach((name) => {
      expect(drumExportKey(name, -1), name).toBe(drumGmKey(name, -2));
    });
  });

  it("the voice a name gets in playback depends only on its class", () => {
    const cases = [
      ["Kick", null], ["Snare", null], ["Hat", null], ["Closed Hat", null],
      ["Rim", "rim"], ["Clap", "clap"], ["Crash", "crash"], ["Ride", "ride"],
      ["Open Hat", "openHat"], ["Low Tom", "tomLow"], ["Tom", "tomMid"], ["High Tom", "tomHigh"],
    ];
    cases.forEach(([name, voice]) => expect(extraDrumVoice(name), name).toBe(voice));
  });

  it("kick, snare and hat keep the coarse voice they always had", () => {
    expect(classifyDrumTrack("Kick")).toBe("kick");
    expect(classifyDrumTrack("Snare")).toBe("snare");
    expect(classifyDrumTrack("Hat")).toBe("hat");
  });

  it("an unknown name keeps its coarse synth and the export's fallback", () => {
    expect(extraDrumVoice("Wobble")).toBeNull();
    expect(drumExportKey("Wobble", 42)).toBe(42);
  });
});

describe("playStep: rows go to their own voice", () => {
  const synth = () => ({ triggerAttackRelease: vi.fn() });
  const hit = (track, instrument) => ({
    voice: "drums", instrument, role: instrument, midi: [38], durationSteps: 1, velocity: 0.8, track,
  });

  it("sends a Rim, Clap and Crash to extraDrum, not to snare or hat", () => {
    const synths = { kickSynth: synth(), snareSynth: synth(), hatSynth: synth(), bassSynth: synth(), playDictionaryNote: vi.fn(), extraDrum: vi.fn(() => true) };
    playStepEvents(synths, [hit("Rim", "snare"), hit("Clap", "snare"), hit("Crash", "hat"), hit("Snare", "snare"), hit("Hat", "hat")], 1);
    expect(synths.extraDrum.mock.calls.map((c) => c[0])).toEqual(["rim", "clap", "crash"]);
    expect(synths.snareSynth.triggerAttackRelease).toHaveBeenCalledTimes(1);
    expect(synths.hatSynth.triggerAttackRelease).toHaveBeenCalledTimes(1);
  });

  it("falls back to the coarse synth when the voice is unavailable or absent", () => {
    const base = { kickSynth: synth(), snareSynth: synth(), hatSynth: synth(), bassSynth: synth(), playDictionaryNote: vi.fn() };
    playStepEvents({ ...base, extraDrum: vi.fn(() => false) }, [hit("Rim", "snare")], 1);
    expect(base.snareSynth.triggerAttackRelease).toHaveBeenCalledTimes(1);
    playStepEvents(base, [hit("Crash", "hat")], 1);
    expect(base.hatSynth.triggerAttackRelease).toHaveBeenCalledTimes(1);
  });
});
