// VMU-220 — the chain of sections: what the transport plays, in order, is what
// the MIDI file holds (displayed = played = exported, as VMU-221 asked of the
// chance), over the whole chain; the file is exactly as long as the chain, its
// notes cut at its end (#203); a chain of one section played once is, byte for
// byte, the file of the one loop.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Midi } from "@tonejs/midi";

// The repeat callback useSequencer registers on the Transport, driven by hand
// (the harness of SequencerPlayingChord.test.jsx).
const loop = vi.hoisted(() => ({ repeat: null }));
const synths = vi.hoisted(() => ({ piano: [], bass: [] }));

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
  kickSynth: { triggerAttackRelease: vi.fn() },
  snareSynth: { triggerAttackRelease: vi.fn() },
  hatSynth: { triggerAttackRelease: vi.fn() },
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
import { exportTimelineBass, exportTimelineChords, exportTimelineDrums } from "../MidiExporter";
import { getTransportState } from "../transportOwner";
import { buildStudioTimeline, STEPS_PER_MEASURE } from "../../core/timeline";
import { applyEditedChords } from "../../core/progressionEdit";
import { expandChain } from "../../core/sections";

const BPM = 120;
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteName = (midi) => `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const ms = (seconds) => Math.round(seconds * 1000);

// A style with a bass line (bricks.json's first), and three sections of
// different chords and lengths: A (the style's 4 measures), B (2 measures),
// C (1 measure, two half-measure chords).
const source = buildStudioTimeline({ brickIndex: 0 });
const docs = {
  A: source,
  B: applyEditedChords(source, [{ nns: "6-", durationSteps: 16 }, { nns: "4", durationSteps: 16 }]),
  C: applyEditedChords(source, [{ nns: "5", durationSteps: 8 }, { nns: "1", durationSteps: 8 }]),
};
const arrangement = {
  sections: [{ id: "A", chords: null }, { id: "B", chords: null }, { id: "C", chords: null }],
  chain: [{ section: "A", repeats: 2 }, { section: "B", repeats: 1 }, { section: "A", repeats: 1 }, { section: "C", repeats: 2 }],
  active: "A",
};
const plan = expandChain(arrangement, (id) => docs[id]);

/** Plays `steps` steps of the loop the hook was given; returns the positions it published. */
async function play(chain, steps) {
  const setCurrentlyPlayingNotes = vi.fn();
  const { result } = renderHook(() =>
    useSequencer({
      appMode: "studio",
      activeBrick: { rootValue: 0, scaleKey: "scale_major", _group: "pop" },
      timeline: docs.A,
      chain,
      currentRootValue: 0,
      setCurrentlyPlayingNotes,
      chordOctaveOffset: 0,
    }),
  );
  await act(async () => {
    await result.current.togglePlayback();
  });
  const stepSeconds = 15 / getTransportState().bpm;
  const positions = [];
  for (let step = 0; step < steps; step++) {
    act(() => loop.repeat(step * stepSeconds));
    const p = result.current.chainPosition;
    positions.push(p ? `${p.section}${p.repetition}/${p.repeats}@${result.current.currentStep}` : null);
  }
  return { result, positions, stepSeconds };
}

/** The file's notes as [name, ms] in time order. */
function fileNotes(data) {
  return new Midi(data).tracks.flatMap((track) => track.notes.map((n) => [noteName(n.midi), ms(n.time)]));
}
const sorted = (list) => [...list].map(([n, t]) => `${t}:${n}`).sort();

beforeEach(() => {
  vi.clearAllMocks();
  loop.repeat = null;
  synths.piano.length = 0;
  synths.bass.length = 0;
});

describe("VMU-220: the chain expanded at play time", () => {
  it("is longer than the 128-step document: 30 measures", () => {
    expect(plan.totalSteps).toBe((4 * 2 + 2 + 4 + 1 * 2) * STEPS_PER_MEASURE);
    expect(plan.totalSteps).toBeGreaterThan(128);
  });

  it("the transport walks the windows in order, with each repeat, and says which one plays", async () => {
    const { positions } = await play(plan, plan.totalSteps + 1);
    expect(positions[0]).toBe("A1/2@0");
    expect(positions[63]).toBe("A1/2@63");
    expect(positions[64]).toBe("A2/2@0");
    expect(positions[128]).toBe("B1/1@0");
    expect(positions[160]).toBe("A1/1@0");
    expect(positions[224]).toBe("C1/2@0");
    expect(positions[240]).toBe("C2/2@0");
    // After the last window, the chain starts again.
    expect(positions[plan.totalSteps]).toBe("A1/2@0");
    // The order of the windows, as published.
    const order = positions.slice(0, plan.totalSteps).map((p) => p.split("@")[0]).filter((p, i, all) => p !== all[i - 1]);
    expect(order).toEqual(["A1/2", "A2/2", "B1/1", "A1/1", "C1/2", "C2/2"]);
  });

  it("played = exported: every chord and bass note the loop sounds is in the file, at the same time, and nothing else", async () => {
    await play(plan, plan.totalSteps);
    const chords = fileNotes(exportTimelineChords(docs.A, BPM, { chain: plan }));
    const bass = fileNotes(exportTimelineBass(docs.A, BPM, { chain: plan }));
    expect(synths.piano.length).toBeGreaterThan(0);
    expect(synths.bass.length).toBeGreaterThan(0);
    expect(sorted(chords)).toEqual(sorted(synths.piano.map(([n, at]) => [n, ms(at)])));
    expect(sorted(bass)).toEqual(sorted(synths.bass.map(([n, at]) => [n, ms(at)])));
  });

  it("the chord of each window is that section's: B's minor sixth after A's two passes", async () => {
    await play(plan, plan.totalSteps);
    const at = (step) => synths.piano.filter(([, t]) => ms(t) === ms(step * 0.125)).map(([n]) => n).sort();
    // Step 128 is B's first chord (6- in C: A C E, the chord row's register); step 0 is A's first (the style's).
    expect(at(128)).toEqual(["A4", "C5", "E5"].sort());
    expect(at(64)).toEqual(at(0));
  });
});

describe("VMU-220: the exported file of a chain", () => {
  it("is exactly the chain long: the clip ends on the chain's last tick, notes cut there", () => {
    for (const data of [
      exportTimelineDrums(docs.A, BPM, { chain: plan }),
      exportTimelineChords(docs.A, BPM, { chain: plan }),
      exportTimelineBass(docs.A, BPM, { chain: plan }),
    ]) {
      const midi = new Midi(data);
      const end = (plan.totalSteps / STEPS_PER_MEASURE) * 4 * midi.header.ppq;
      const clip = midi.tracks[midi.tracks.length - 1];
      expect(clip.endOfTrackTicks).toBe(end);
      clip.notes.forEach((note) => expect(note.ticks + note.durationTicks).toBeLessThanOrEqual(end));
    }
  });

  it("a chain of one section played once is, byte for byte, the file of the one loop", () => {
    const once = expandChain({ ...arrangement, chain: [{ section: "A", repeats: 1 }] }, (id) => docs[id]);
    expect(Array.from(exportTimelineDrums(docs.A, BPM, { chain: once }))).toEqual(Array.from(exportTimelineDrums(docs.A, BPM)));
    expect(Array.from(exportTimelineChords(docs.A, BPM, { chain: once }))).toEqual(Array.from(exportTimelineChords(docs.A, BPM)));
    expect(Array.from(exportTimelineBass(docs.A, BPM, { chain: once }))).toEqual(Array.from(exportTimelineBass(docs.A, BPM)));
  });

  it("without a chain the loop plays and wraps as before (no position published)", async () => {
    const { positions } = await play(null, 65);
    expect(positions.every((p) => p === null)).toBe(true);
  });
});
