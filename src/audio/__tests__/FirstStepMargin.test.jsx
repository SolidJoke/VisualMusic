import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * VMU-266 — the first steps after Play keep their margin.
 *
 * At 3840x2160 with the Melody row playing, the render that Play triggers
 * held the main thread until the first step's callback was already due, and
 * that step's notes started late (VMU-263 audit § 1.2, measured in a real
 * browser by `scratch/c263_realtime.local.mjs`). What this file keeps, in
 * jsdom, are the two decisions that fix it, so they cannot be undone without
 * a red test:
 *
 *   1. Play starts the transport a short delay later than the usual start
 *      (transportOwner.js PLAY_START_DELAY_SEC), on the one transport the
 *      metronome and the step loop both ride.
 *   2. The lazy voices the loop is about to use (the melody voice, the extra
 *      drums) are built at Play, before the transport starts, not inside the
 *      first step's callback.
 *
 * The margin itself (milliseconds on a loaded main thread) is not something
 * jsdom can measure; the numbers are in the PR.
 */

const log = vi.hoisted(() => ({
  events: /** @type {string[]} */ ([]),
  repeat: /** @type {((time: number) => void) | null} */ (null),
  draws: 0,
  transitions: 0,
}));

// React's startTransition, counted (it still runs its callback at once).
vi.mock("react", async (importOriginal) => {
  const actual = /** @type {any} */ (await importOriginal());
  return {
    ...actual,
    startTransition: (/** @type {() => void} */ update) => {
      log.transitions++;
      actual.startTransition(update);
    },
  };
});

vi.mock("tone", () => {
  const transport = {
    bpm: { value: 120 },
    state: "stopped",
    ticks: 0,
    scheduleRepeat: vi.fn((/** @type {(time: number) => void} */ cb) => {
      log.repeat = cb;
      return 1;
    }),
    clear: vi.fn(),
    start: vi.fn(function (/** @type {any} */ at) {
      log.events.push(`start(${at ?? ""})`);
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
    Draw: {
      schedule: (/** @type {() => void} */ fn) => {
        log.draws++;
        fn();
      },
    },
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

vi.mock("../melodyVoice", () => ({
  playMelodyNote: vi.fn(),
  releaseMelody: vi.fn(),
  warmMelodyVoice: vi.fn(() => {
    log.events.push("warm-melody");
    return true;
  }),
}));

vi.mock("../drumVoices", () => ({
  playExtraDrum: vi.fn(() => true),
  warmExtraDrums: vi.fn(() => {
    log.events.push("warm-drums");
    return true;
  }),
}));

import { useSequencer } from "../useSequencer";
import { PLAY_START_DELAY_SEC } from "../transportOwner";
import { lazyVoicesUsedBy } from "../warmVoices";
import { buildStudioTimeline, setCell } from "../../core/timeline";
import { MELODY_ROW_ID, withMelodyRow } from "../../core/melodyRow";
import { expandChain } from "../../core/sections";

const brick = { rootValue: 0, scaleKey: "scale_major", _group: "pop" };
const plain = buildStudioTimeline({ brickIndex: 0 });
const emptyMelody = withMelodyRow(plain);
const melodyDoc = setCell(emptyMelody, MELODY_ROW_ID, 0, { vel: "normal", pitch: "deg:1@0" });
const crashDoc = {
  ...plain,
  tracks: plain.tracks.map((track) => (track.role === "hat" ? { ...track, name: "Crash" } : track)),
};

/** Mounts the hook on `timeline` (and `chain`) and clicks Play; returns what happened before the first step. */
async function play(timeline, chain = null) {
  log.events.length = 0;
  const { result } = renderHook(() =>
    useSequencer({
      appMode: "studio",
      activeBrick: brick,
      timeline,
      chain,
      currentRootValue: 0,
      setCurrentlyPlayingNotes: vi.fn(),
      chordOctaveOffset: 0,
    }),
  );
  await act(async () => {
    await result.current.togglePlayback();
  });
  return { result, events: [...log.events] };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("VMU-266: Play starts the transport a moment later than the usual start", () => {
  it("the delay is a few tens of milliseconds, well inside one sixteenth at 120 bpm", () => {
    expect(PLAY_START_DELAY_SEC).toBeGreaterThanOrEqual(0.04);
    expect(PLAY_START_DELAY_SEC).toBeLessThan(0.125);
  });

  it("Play starts the transport PLAY_START_DELAY_SEC from now, not at once", async () => {
    const { events } = await play(plain);
    expect(events).toContain(`start(+${PLAY_START_DELAY_SEC})`);
    expect(events).not.toContain("start()");
  });

  it("Stop, then Play again, starts it with the same delay", async () => {
    const { result } = await play(plain);
    await act(async () => {
      await result.current.togglePlayback(); // Stop
    });
    log.events.length = 0;
    await act(async () => {
      await result.current.togglePlayback(); // Play
    });
    expect(log.events).toEqual([`start(+${PLAY_START_DELAY_SEC})`]);
  });
});

describe("VMU-266: the lazy voices the loop uses are built at Play, before the transport starts", () => {
  it("a melody row with a note builds the melody voice first", async () => {
    const { events } = await play(melodyDoc);
    expect(events).toEqual(["warm-melody", `start(+${PLAY_START_DELAY_SEC})`]);
  });

  it("an empty melody row builds nothing (a loop without melody never pays for it)", async () => {
    const { events } = await play(emptyMelody);
    expect(events).toEqual([`start(+${PLAY_START_DELAY_SEC})`]);
  });

  it("a style without a melody row or an extra drum builds nothing", async () => {
    const { events } = await play(plain);
    expect(events).toEqual([`start(+${PLAY_START_DELAY_SEC})`]);
  });

  it("an extra drum row (Crash) builds the extra drum voices first", async () => {
    const { events } = await play(crashDoc);
    expect(events).toEqual(["warm-drums", `start(+${PLAY_START_DELAY_SEC})`]);
  });

  it("a chain builds what any of its sections uses, not only the one on screen", async () => {
    const docs = { A: plain, B: melodyDoc };
    const arrangement = {
      sections: [{ id: "A", chords: null }, { id: "B", chords: null }],
      chain: [{ section: "A", repeats: 1 }, { section: "B", repeats: 1 }],
      active: "A",
    };
    const chain = expandChain(arrangement, (id) => docs[id]);
    const { events } = await play(plain, chain);
    expect(events).toEqual(["warm-melody", `start(+${PLAY_START_DELAY_SEC})`]);
  });
});

describe("VMU-266: the playhead's screen updates do not hold the thread that schedules the next step", () => {
  it("every update the Draw fires for a step (the lit step, the chord, the notes, their clearing) is a React transition", async () => {
    await play(melodyDoc);
    log.draws = 0;
    log.transitions = 0;
    act(() => log.repeat?.(0)); // step 0: the chord changes, the melody note sounds
    expect(log.draws).toBeGreaterThanOrEqual(4);
    expect(log.transitions).toBe(log.draws);
  });
});

describe("VMU-266: which lazy voices a document asks for", () => {
  it("says so from the filled rows only", () => {
    expect(lazyVoicesUsedBy(plain)).toEqual({ melody: false, extraDrums: false });
    expect(lazyVoicesUsedBy(emptyMelody)).toEqual({ melody: false, extraDrums: false });
    expect(lazyVoicesUsedBy(melodyDoc)).toEqual({ melody: true, extraDrums: false });
    expect(lazyVoicesUsedBy(crashDoc)).toEqual({ melody: false, extraDrums: true });
  });

  it("a row named like an extra drum but with no cell asks for nothing", () => {
    const silent = {
      ...plain,
      tracks: plain.tracks.map((track) =>
        track.role === "hat" ? { ...track, name: "Crash", steps: track.steps.map(() => null) } : track,
      ),
    };
    expect(lazyVoicesUsedBy(silent).extraDrums).toBe(false);
  });

  it("no document, no voice", () => {
    expect(lazyVoicesUsedBy(null)).toEqual({ melody: false, extraDrums: false });
  });
});
