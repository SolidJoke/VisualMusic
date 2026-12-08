// VMU-130 (step C) — « hear the measure » of a « Mélodie » cell written by
// hand: with the loop stopped, one measure of the document is played once on
// the loop's own synths (stepEvents -> playStepEvents), the written note on
// the melody voice; refused while the loop plays; a new preview, or Play,
// cancels the steps not played yet. The chosen note alone sounds at once.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const synths = vi.hoisted(() => ({ melody: [], kick: [], piano: [] }));

vi.mock("tone", () => {
  const transport = {
    bpm: { value: 120 },
    state: "stopped",
    ticks: 0,
    scheduleRepeat: vi.fn(() => 1),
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
  snareSynth: { triggerAttackRelease: vi.fn() },
  hatSynth: { triggerAttackRelease: vi.fn() },
  bassSynth: { triggerAttackRelease: vi.fn(), triggerRelease: vi.fn() },
  initPianoSampler: vi.fn(),
  initGuitarSampler: vi.fn(),
  applyGenrePreset: vi.fn(),
  setInstrumentVolume: vi.fn(),
  playDictionaryNote: vi.fn((instrument, notes, _d, at) => {
    if (instrument === "piano") synths.piano.push([notes, at]);
  }),
  getPianoSynth: vi.fn(() => ({ releaseAll: vi.fn() })),
  getGuitarSynth: vi.fn(() => ({ releaseAll: vi.fn() })),
}));

vi.mock("../melodyVoice", () => ({
  playMelodyNote: vi.fn((note, duration, at) => synths.melody.push([note, duration, at])),
  releaseMelody: vi.fn(),
}));

import { useSequencer } from "../useSequencer";
import { buildStudioTimeline, setCell } from "../../core/timeline";
import { MELODY_ROW_ID, withMelodyRow } from "../../core/melodyRow";
import { writtenMidi } from "../../core/melodyWrite";
import { midiToNoteName } from "../../core/theory";
import { hearWrittenCell, NOTE_THEN_MEASURE_DELAY } from "../melodyPreview";

const base = withMelodyRow(buildStudioTimeline({ brickIndex: 0 }));
const doc = setCell(base, MELODY_ROW_ID, 18, { vel: "normal", pitch: "deg:3@0" });

const options = {
  appMode: "studio",
  activeBrick: { rootValue: 0, scaleKey: "scale_major", _group: "pop" },
  timeline: doc,
  currentRootValue: 0,
  setCurrentlyPlayingNotes: vi.fn(),
  chordOctaveOffset: 0,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  Object.values(synths).forEach((list) => { list.length = 0; });
});
afterEach(() => vi.useRealTimers());

describe("VMU-130 the measure of a written cell, heard once", () => {
  it("plays the measure's steps once, the written note on the melody voice at its step", () => {
    const { result } = renderHook(() => useSequencer(options));
    let started;
    act(() => {
      started = result.current.previewMeasure(doc, 16);
    });
    expect(started).toBe(true);
    act(() => vi.runAllTimers());
    const stepSeconds = 15 / 120;
    expect(synths.melody).toHaveLength(1);
    const [note, , at] = synths.melody[0];
    expect(note).toBe(midiToNoteName(/** @type {number} */ (writtenMidi(doc, 18, "deg:3@0"))));
    expect(at).toBeCloseTo(0.05 + 2 * stepSeconds, 6);
    // The rest of the measure plays too (its chord, its kick), within the measure only.
    expect(synths.piano.length).toBeGreaterThan(0);
    expect(synths.kick.length).toBeGreaterThan(0);
    [...synths.kick, ...synths.piano.map(([, t]) => t)].forEach((t) => expect(t).toBeLessThan(0.05 + 16 * stepSeconds));
  });

  it("a new preview cancels the steps not played yet", () => {
    const { result } = renderHook(() => useSequencer(options));
    act(() => void result.current.previewMeasure(doc, 16, { delay: 1 }));
    act(() => void result.current.previewMeasure(doc, 0, { delay: 1 }));
    act(() => vi.runAllTimers());
    // Only the second measure (0..15) played: no melody note there.
    expect(synths.melody).toHaveLength(0);
    expect(synths.kick.length).toBeGreaterThan(0);
  });

  it("refused while the loop plays; Play cancels a preview", async () => {
    const { result } = renderHook(() => useSequencer(options));
    act(() => void result.current.previewMeasure(doc, 16, { delay: 1 }));
    await act(async () => {
      await result.current.togglePlayback();
    });
    act(() => vi.runAllTimers());
    expect(synths.melody).toHaveLength(0);
    let started;
    act(() => {
      started = result.current.previewMeasure(doc, 16);
    });
    expect(started).toBe(false);
  });

  it("the chosen note sounds at once on the melody voice", () => {
    const { result } = renderHook(() => useSequencer(options));
    act(() => result.current.previewMelodyNote(76));
    expect(synths.melody).toEqual([["E5", "8n", 0]]);
  });
});

describe("VMU-130 hearing a written cell (melodyPreview.js)", () => {
  /** @param {boolean} muted */
  const hear = async (muted, pitch) => {
    const calls = [];
    const outcome = await hearWrittenCell({
      doc: base,
      step: 18,
      pitch,
      muted,
      ensureAudioReady: async () => void calls.push(["unlock"]),
      playNote: (midi) => calls.push(["note", midi]),
      playMeasure: (played, first, { delay }) => calls.push(["measure", first, delay, played.tracks.find((t) => t.id === MELODY_ROW_ID).steps[18]]),
    });
    return { outcome, calls };
  };

  it("unlocks first, then the note at once, then its measure (with the note in it)", async () => {
    const { outcome, calls } = await hear(false, "deg:3@0");
    expect(outcome).toBe("heard");
    expect(calls).toEqual([
      ["unlock"],
      ["note", writtenMidi(doc, 18, "deg:3@0")],
      ["measure", 16, NOTE_THEN_MEASURE_DELAY, { vel: "normal", pitch: "deg:3@0" }],
    ]);
  });

  it("« Écouter la mesure »: the measure alone, as it stands", async () => {
    const { calls } = await hear(false, undefined);
    expect(calls).toEqual([["unlock"], ["measure", 16, 0, null]]);
  });

  it("silent — not even unlocked — when the row is muted", async () => {
    const { outcome, calls } = await hear(true, "deg:3@0");
    expect(outcome).toBe("muted");
    expect(calls).toEqual([]);
  });
});
