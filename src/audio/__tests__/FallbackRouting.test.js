/**
 * VMU-022 / VMU-023 — the fallback synth takes the same path as the sampler.
 *
 * The piano and guitar fallbacks used to go through a chorus their samplers do
 * not have, so the timbre depended on whether the samples had loaded. The
 * contract: for each instrument, fallback and sampler connect to the same node.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("tone", () => {
  const node = () => ({
    connect: vi.fn().mockReturnThis(),
    toDestination: vi.fn().mockReturnThis(),
    set: vi.fn(),
    start: vi.fn(),
    volume: { rampTo: vi.fn(), value: 0 },
  });

  const destination = { volume: { rampTo: vi.fn(), value: 0 }, connect: vi.fn() };

  return {
    context: { lookAhead: 0 },
    Destination: destination,
    getDestination: () => destination,
    Transport: { bpm: { value: 120 } },
    Volume: vi.fn().mockImplementation(node),
    PolySynth: vi.fn().mockImplementation(node),
    MonoSynth: vi.fn().mockImplementation(node),
    MembraneSynth: vi.fn().mockImplementation(node),
    NoiseSynth: vi.fn().mockImplementation(node),
    Synth: vi.fn().mockImplementation(node),
    FMSynth: vi.fn().mockImplementation(node),
    Filter: vi.fn().mockImplementation(node),
    Reverb: vi.fn().mockImplementation(node),
    Chorus: vi.fn().mockImplementation(node),
    Analyser: vi.fn().mockImplementation(node),
    Compressor: vi.fn().mockImplementation(node),
    Limiter: vi.fn().mockImplementation(node),
    WaveShaper: vi.fn().mockImplementation(node),
    Sampler: vi.fn().mockImplementation(node),
  };
});

import {
  initPianoSampler,
  initGuitarSampler,
  getPianoSynth,
  getGuitarSynth,
} from "../AudioEngine";
import * as Tone from "tone";

/** The nodes `source` was wired into. */
const targets = (source) => source.connect.mock.calls.map(([node]) => node);

describe.each([
  ["piano", getPianoSynth, initPianoSampler],
  ["guitar", getGuitarSynth, initGuitarSampler],
])("VMU-022/023 — %s fallback routing", (_instrument, getSynth, initSampler) => {
  it("connects the fallback synth to the same node as the sampler", () => {
    const fallback = getSynth(); // nothing loaded yet
    initSampler();
    const sampler = vi.mocked(Tone.Sampler).mock.results.at(-1)?.value;

    expect(sampler).toBeDefined();
    expect(sampler).not.toBe(fallback);
    expect(targets(sampler)).toHaveLength(1);
    expect(targets(fallback)).toHaveLength(1);
    expect(targets(fallback)[0]).toBe(targets(sampler)[0]);
  });
});
