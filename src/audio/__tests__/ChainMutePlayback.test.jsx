// VMU-250 — the chain « A (kick + hat) ×2 · B (+ bass) ×4 · C (no kick) ×1 · B ×4 »
// played: a track muted in a section makes no sound in that section's windows.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Midi } from "@tonejs/midi";

// The repeat callback useSequencer registers on the Transport, driven by hand
// (the harness of SequencerPlayingChord.test.jsx).
const loop = vi.hoisted(() => ({ repeat: null }));
const synths = vi.hoisted(() => ({ piano: [], bass: [], kick: [], snare: [], hat: [] }));

vi.mock("tone", () => {
  const transport = {
    bpm: { value: 120 },
    state: "stopped",
    ticks: 0,
    scheduleRepeat: vi.fn((cb) => {
      loop.repeat = cb;
      return 1;
    }),
    clear: vi.fn(),
    start: vi.fn(function () {
      this.state = "started";
    }),
    stop: vi.fn(function () {
      this.state = "stopped";
      this.ticks = 0;
    }),
  };
  return {
    start: vi.fn(() => Promise.resolve()),
    now: vi.fn(() => 0),
    context: { lookAhead: 0.1 },
    Transport: transport,
    getTransport: () => transport,
    Draw: { schedule: (fn) => fn() },
    Destination: { volume: { value: 0, rampTo: vi.fn() } },
  };
});

vi.mock("../AudioEngine", () => ({
  kickSynth: { triggerAttackRelease: vi.fn((_n, _d, at) => synths.kick.push(at)) },
  snareSynth: { triggerAttackRelease: vi.fn((_d, at) => synths.snare.push(at)) },
  hatSynth: { triggerAttackRelease: vi.fn((_d, at) => synths.hat.push(at)) },
  bassSynth: { triggerAttackRelease: vi.fn((note, _d, at) => synths.bass.push([note, at])), triggerRelease: vi.fn() },
  initPianoSampler: vi.fn(),
  initGuitarSampler: vi.fn(),
  applyGenrePreset: vi.fn(),
  setInstrumentVolume: vi.fn(),
  playDictionaryNote: vi.fn((instrument, notes, _d, at) => {
    if (instrument === "piano") notes.forEach((note) => synths.piano.push([note, at]));
  }),
  getPianoSynth: vi.fn(() => ({ releaseAll: vi.fn() })),
  getGuitarSynth: vi.fn(() => ({ releaseAll: vi.fn() })),
}));

import { useSequencer } from "../useSequencer";
import { getTransportState } from "../transportOwner";
import { buildStudioTimeline } from "../../core/timeline";
import { expandChain, toggleMute } from "../../core/sections";

const doc = buildStudioTimeline({ brickIndex: 0 });
let arrangement = {
  sections: [{ id: "A", chords: null }, { id: "B", chords: null }, { id: "C", chords: null }],
  chain: [{ section: "A", repeats: 2 }, { section: "B", repeats: 4 }, { section: "C", repeats: 1 }, { section: "B", repeats: 4 }],
  active: "A",
};
const mute = (section, ids) => ids.forEach((id) => { arrangement = toggleMute(arrangement, section, id); });
mute("A", ["drum-1", "chords", "melody-0"]);
mute("B", ["drum-1", "chords"]);
mute("C", ["drum-0", "drum-1", "chords"]);
const plan = expandChain(arrangement, () => doc);

beforeEach(() => {
  vi.clearAllMocks();
  loop.repeat = null;
  Object.values(synths).forEach((list) => { list.length = 0; });
});

describe("VMU-250: the masked chain, played", () => {
  it("no kick during C, no bass during A, no snare nor chord anywhere; hats play throughout", async () => {
    const { result } = renderHook(() =>
      useSequencer({
        appMode: "studio",
        activeBrick: { rootValue: 0, scaleKey: "scale_major", _group: "pop" },
        timeline: doc,
        chain: plan,
        currentRootValue: 0,
        setCurrentlyPlayingNotes: vi.fn(),
        chordOctaveOffset: 0,
      }),
    );
    await act(async () => {
      await result.current.togglePlayback();
    });
    const stepSeconds = 15 / getTransportState().bpm;
    for (let step = 0; step < plan.totalSteps; step++) act(() => loop.repeat(step * stepSeconds));
    const stepOf = (at) => Math.round(at / stepSeconds);
    const inSection = (list, section) =>
      list.filter((at) => plan.segments.some((s) => s.section === section && stepOf(at) >= s.startStep && stepOf(at) < s.startStep + s.steps));
    expect(inSection(synths.kick, "C")).toHaveLength(0);
    expect(inSection(synths.kick, "A").length).toBeGreaterThan(0);
    expect(inSection(synths.kick, "B").length).toBeGreaterThan(0);
    expect(inSection(synths.bass.map(([, at]) => at), "A")).toHaveLength(0);
    expect(inSection(synths.bass.map(([, at]) => at), "B").length).toBeGreaterThan(0);
    expect(synths.snare).toHaveLength(0);
    expect(synths.piano).toHaveLength(0);
    expect(inSection(synths.hat, "C").length).toBeGreaterThan(0);
  });
});
