// VMU-205 on the phone: after the first playback the line keeps its room until
// the sheet changes height or view, then gives it back.
import { vi, describe, it, expect, afterEach } from "vitest";

vi.hoisted(() => {
  window.history.replaceState({}, "", "/?prototype=a");
  window.matchMedia = (query) => ({
    matches: query === "(max-width: 767px)",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});

vi.mock("tone", () => {
  const transport = {
    bpm: { value: 120 },
    scheduleRepeat: vi.fn(),
    clear: vi.fn(),
    cancel: vi.fn(),
    pause: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    state: "stopped",
  };
  return {
    start: vi.fn(),
    now: vi.fn(() => 0),
    getDraw: vi.fn(() => ({ schedule: vi.fn() })),
    context: { lookAhead: 0.1 },
    Transport: transport,
    getTransport: () => transport,
    Draw: { schedule: vi.fn() },
    Destination: { volume: { value: 0, rampTo: vi.fn() } },
    Analyser: vi.fn(() => ({ dispose: vi.fn() })),
    Frequency: vi.fn(() => ({ toMidi: () => 60 })),
  };
});

vi.mock("../../audio/AudioEngine", () => ({
  kickSynth: { triggerAttackRelease: vi.fn() },
  snareSynth: { triggerAttackRelease: vi.fn() },
  hatSynth: { triggerAttackRelease: vi.fn() },
  bassSynth: { triggerAttackRelease: vi.fn() },
  initPianoSampler: vi.fn(),
  initGuitarSampler: vi.fn(),
  applyGenrePreset: vi.fn(),
  setInstrumentVolume: vi.fn(),
  playDictionaryNote: vi.fn(),
  setBpm: vi.fn(),
  initAudio: vi.fn(),
  setMasterVolume: vi.fn(),
  masterAnalyser: { getValue: () => new Float32Array(8) },
}));

vi.mock("../../components/Visualizer/AudioVisualizer", () => ({ default: () => <div data-testid="mock-visualizer" /> }));
vi.mock("../../components/Instruments/PianoKeyboard", () => ({
  // The stub shows what the page asked of the keyboard: the window it chose.
  default: (props) => <div data-testid="piano-stub" data-window-start={props.windowStart} data-window-octaves={props.windowOctaves} />,
}));
vi.mock("../../components/Instruments/Fretboard", () => ({ default: () => <div data-testid="neck-stub" /> }));
vi.mock("../../components/Panels/SequencerPanel", () => ({ default: () => <div data-testid="sequencer-stub" /> }));

import React, { Suspense } from "react";
import { render, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { AppProvider } from "../../context/AppContext";
import AppDesktop from "../../AppDesktop";

const fn = (id) => document.querySelector(`[data-fn="${id}"]`);
const hint = () => document.querySelector('[data-testid="start-hint"]');
const click = (id) => act(async () => { fireEvent.click(fn(id)); });

async function playOnceAndStop() {
  render(
    <AppProvider>
      <Suspense fallback={null}>
        <AppDesktop />
      </Suspense>
    </AppProvider>
  );
  await waitFor(() => expect(hint()).not.toBeNull(), { timeout: 10_000 });
  await click("jouer.lecture");
  await click("jouer.lecture");
  expect(hint().classList.contains("is-spent")).toBe(true);
}

afterEach(cleanup);

describe("VMU-205 — the phone gives the line's room back", () => {
  it.each([["the sheet's height", "nav.tiroir-poignee"], ["the sheet's view", "nav.tiroir-vue-rhythm"]])(
    "when %s changes, not on stop",
    async (_, control) => {
      await playOnceAndStop();
      await click(control);
      expect(hint()).toBeNull();
    },
    20_000
  );
});
