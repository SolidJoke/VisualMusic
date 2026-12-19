import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

// The repeat callback useSequencer registers on the Transport, captured so
// individual 16th-note steps can be driven by hand — same harness as
// SequencerPitch.test.js.
const loop = vi.hoisted(() => ({ repeat: null }));

vi.mock("tone", () => {
  // transportOwner.js (VMU-163-fix2) reads Tone.getTransport(), never the
  // deprecated Tone.Transport — same object either way.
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
  kickSynth: { triggerAttackRelease: vi.fn() },
  snareSynth: { triggerAttackRelease: vi.fn() },
  hatSynth: { triggerAttackRelease: vi.fn() },
  bassSynth: { triggerAttackRelease: vi.fn(), triggerRelease: vi.fn() },
  initPianoSampler: vi.fn(),
  initGuitarSampler: vi.fn(),
  applyGenrePreset: vi.fn(),
  setInstrumentVolume: vi.fn(),
  playDictionaryNote: vi.fn(),
  getPianoSynth: vi.fn(() => ({ releaseAll: vi.fn() })),
  getGuitarSynth: vi.fn(() => ({ releaseAll: vi.fn() })),
}));

import { useSequencer } from "../useSequencer";
import { buildStudioTimeline } from "../../core/timeline";
import { applyEditedChords } from "../../core/progressionEdit";
import { expandChain } from "../../core/sections";

// VMU-159 — in Dictionary mode the step counter advanced twice per sixteenth
// (the dictionary branch of `repeat` bumped it, then the `finally` bumped it
// again): the grid lit every other cell, and back in Studio the loop was out
// of phase with the transport. One step per sixteenth, whatever the mode.
const brick = { rootValue: 0, scaleKey: "scale_major", _group: "pop" };

async function setup(initialMode = "studio", chain = null) {
  const { result, rerender } = renderHook(
    ({ appMode }) =>
      useSequencer({
        appMode,
        activeBrick: brick,
        currentRootValue: 0,
        setCurrentlyPlayingNotes: vi.fn(),
        chordOctaveOffset: 0,
        // The Studio plays the chain, the Dictionary has none (AppDesktop).
        chain: appMode === "studio" ? chain : null,
      }),
    { initialProps: { appMode: initialMode } },
  );
  await act(async () => {
    await result.current.togglePlayback();
  });
  let tick = 0;
  /** Runs `n` sixteenths; returns the step each one published. */
  const run = (n) => {
    const shown = [];
    for (let i = 0; i < n; i++) {
      act(() => loop.repeat(tick++ * 0.125));
      shown.push(result.current.currentStep);
    }
    return shown;
  };
  return { result, rerender, run };
}

describe("VMU-159: one step per sixteenth in Dictionary mode", () => {
  it("N repeats in dictionary mode advance the counter by N: the grid lights 0..15 in order", async () => {
    const { run } = await setup("dictionary");
    const shown = run(32);
    expect(shown).toEqual([...Array(16).keys(), ...Array(16).keys()]);
  });

  it.each([1, 2, 3, 5, 15, 16, 17, 31, 63, 64, 65, 100])(
    "Studio -> Dictionary (%i steps) -> Studio leaves the Studio step where it would have been",
    async (k) => {
      const before = 7;
      const reference = await setup("studio");
      const expected = reference.run(before + k + 1);
      // Stop it: the mocked transport is shared, a second Play would toggle off.
      await act(async () => {
        await reference.result.current.togglePlayback();
      });

      const { rerender, run } = await setup("studio");
      run(before);
      rerender({ appMode: "dictionary" });
      run(k);
      rerender({ appMode: "studio" });
      const back = run(1);
      expect(back[0]).toBe(expected[before + k]);
    },
  );
  // VMU-220: a chain (A x1, B x1: 6 measures = 96 steps, longer than the 64-step
  // loop). The Dictionary has no chain, so a counter wrapped there at 64 would
  // come back to the chain out of phase.
  it.each([1, 10, 33, 64, 70, 95, 96, 130])(
    "a Dictionary detour of %i steps during a chain leaves the chain where it would have been",
    async (k) => {
      const source = buildStudioTimeline({ brickIndex: 0 });
      const docs = { A: source, B: applyEditedChords(source, [{ nns: "6-", durationSteps: 16 }, { nns: "4", durationSteps: 16 }]) };
      const arrangement = { sections: [{ id: "A", chords: null }, { id: "B", chords: null }], chain: [{ section: "A", repeats: 1 }, { section: "B", repeats: 1 }], active: "A" };
      const chain = expandChain(arrangement, (id) => docs[id]);
      expect(chain.totalSteps).toBe(96);
      const before = 50;

      const reference = await setup("studio", chain);
      const expected = reference.run(before + k + 1);
      await act(async () => {
        await reference.result.current.togglePlayback();
      });

      const { result, rerender, run } = await setup("studio", chain);
      run(before);
      rerender({ appMode: "dictionary" });
      run(k);
      rerender({ appMode: "studio" });
      const back = run(1);
      expect(back[0]).toBe(expected[before + k]);
      expect(result.current.chainPosition).toBeTruthy();
    },
  );
});
