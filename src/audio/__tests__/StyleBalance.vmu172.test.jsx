import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import bricks from "../../data/bricks.json";

// VMU-172 — « Équilibre du style »: on, off, a slider moved while on, a style
// change while on, a mode change. The nodes are simulated as in
// MixerApplied.test.jsx, so what is asserted is the level each one holds.
let nodes;

vi.mock("tone", () => {
  const transport = { bpm: { value: 120 }, state: "stopped", ticks: 0, scheduleRepeat: vi.fn(), clear: vi.fn(), cancel: vi.fn(), stop: vi.fn(), start: vi.fn() };
  return {
    context: { lookAhead: 0 },
    Transport: transport,
    getTransport: () => transport,
    Draw: { schedule: vi.fn((cb) => cb()) },
    start: vi.fn().mockResolvedValue(),
    Destination: { volume: { value: 0, rampTo: vi.fn() } },
  };
});

vi.mock("../AudioEngine", () => ({
  kickSynth: {},
  snareSynth: {},
  hatSynth: {},
  bassSynth: {},
  playDictionaryNote: vi.fn(),
  initPianoSampler: vi.fn(),
  initGuitarSampler: vi.fn(),
  applyGenrePreset: vi.fn(),
  setInstrumentVolume: vi.fn((instrument, db) => { nodes[instrument] = db; }),
  getPianoSynth: vi.fn(() => null),
  getGuitarSynth: vi.fn(() => null),
}));

import { useSequencer } from "../useSequencer";
import { DEFAULT_MIXER_LEVELS } from "../InstrumentPresets";
import { styleBalanceLevels } from "../styleMix";

const DEFAULTS = DEFAULT_MIXER_LEVELS.studio;
const brickNamed = (en) => bricks.find((brick) => brick.name.en === en);
const REGGAE = brickNamed("Joyful Reggae");
const METAL = brickNamed("Groove Metal");

function renderSequencer() {
  return renderHook(
    ({ appMode, activeBrick }) =>
      useSequencer({
        appMode,
        activeBrick,
        activeProgression: ["1"],
        currentRootValue: 0,
        setCurrentlyPlayingNotes: vi.fn(),
      }),
    { initialProps: { appMode: "studio", activeBrick: REGGAE } },
  );
}

const move = (result, channel, value) => act(() => { result.current.handleInstrumentVolumeChange(channel, value); });
const toggle = (result) => act(() => { result.current.styleBalance.toggle(); });

describe("style balance in the Studio mixer (VMU-172)", () => {
  beforeEach(() => { nodes = {}; });

  it("off by default, for every style: the levels sent are the defaults", () => {
    const { result, rerender } = renderSequencer();
    for (const activeBrick of bricks) {
      rerender({ appMode: "studio", activeBrick });
      expect(result.current.styleBalance.on).toBe(false);
      expect(result.current.instrumentVolumes).toEqual(DEFAULTS);
      expect(nodes).toEqual(DEFAULTS);
    }
  });

  it("on: default plus the style's offsets, shown and applied; off: the user's values exactly", () => {
    const { result } = renderSequencer();
    move(result, "bass", "-11");
    move(result, "hat", "2.5");
    const mine = { ...DEFAULTS, bass: -11, hat: 2.5 };

    toggle(result);
    expect(result.current.styleBalance.on).toBe(true);
    expect(result.current.instrumentVolumes).toEqual(styleBalanceLevels("Joyful Reggae"));
    expect(nodes).toEqual(styleBalanceLevels("Joyful Reggae"));

    toggle(result);
    expect(result.current.styleBalance.on).toBe(false);
    expect(result.current.instrumentVolumes).toEqual(mine);
    expect(nodes).toEqual(mine);
  });

  it("a slider moved while on keeps its value, turns the button off and moves no other", () => {
    const { result } = renderSequencer();
    toggle(result);
    move(result, "piano", "-20");
    const expected = { ...styleBalanceLevels("Joyful Reggae"), piano: -20 };
    expect(result.current.styleBalance.on).toBe(false);
    expect(result.current.instrumentVolumes).toEqual(expected);
    expect(nodes).toEqual(expected);
  });

  it("a style change while on brings the new style's balance", () => {
    const { result, rerender } = renderSequencer();
    toggle(result);
    rerender({ appMode: "studio", activeBrick: METAL });
    expect(result.current.styleBalance.on).toBe(true);
    expect(nodes).toEqual(styleBalanceLevels("Groove Metal"));
    toggle(result);
    expect(nodes).toEqual(DEFAULTS);
  });

  it("the Dictionary has no button and keeps its own levels; back in the Studio the balance is still on", () => {
    const { result, rerender } = renderSequencer();
    toggle(result);
    rerender({ appMode: "dictionary", activeBrick: REGGAE });
    expect(result.current.styleBalance).toBeNull();
    expect(nodes).toEqual(DEFAULT_MIXER_LEVELS.dictionary);
    move(result, "guitar", "-9");
    rerender({ appMode: "studio", activeBrick: REGGAE });
    expect(result.current.styleBalance.on).toBe(true);
    expect(nodes).toEqual(styleBalanceLevels("Joyful Reggae"));
  });

  it("the master volume does not move", () => {
    const { result } = renderSequencer();
    const before = result.current.masterVolume;
    toggle(result);
    expect(result.current.masterVolume).toBe(before);
  });
});
