// VMU-255 — A′ carries one visually hidden <h1> with the app title (the
// classic header's heading, removed with it in VMU-191). Desktop variant here;
// the phone variant is in PrototypeATitleHeadingPhone.test.jsx. layout.js is
// read once at load, so each width has its own file (as TabletPage does).
//
// The default setupTests matchMedia answers "desktop" (>= 2560 px).
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, waitFor, act } from "@testing-library/react";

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
vi.mock("../../components/Instruments/PianoKeyboard", () => ({ default: () => <div data-testid="piano-stub" /> }));
vi.mock("../../components/Instruments/Fretboard", () => ({ default: () => <div data-testid="neck-stub" /> }));
vi.mock("../../components/Panels/SequencerPanel", () => ({ default: () => <div data-testid="sequencer-stub" /> }));

import React, { Suspense } from "react";
import { AppProvider } from "../../context/AppContext";
import AppDesktop from "../../AppDesktop";
import { translations } from "../../i18n/translations";

const T = translations.fr.protoA;
const LAZY_LOAD_TIMEOUT = 10_000;
vi.setConfig({ testTimeout: LAZY_LOAD_TIMEOUT + 5_000 });

async function renderPage() {
  window.history.replaceState({}, "", "/?prototype=a");
  render(
    <AppProvider>
      <Suspense fallback={<div data-testid="loading" />}>
        <AppDesktop />
      </Suspense>
    </AppProvider>
  );
  await waitFor(() => expect(document.querySelector('[data-prototype="a"]')).not.toBeNull(), {
    timeout: LAZY_LOAD_TIMEOUT,
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => cleanup());

describe("VMU-255: A′ page title heading (desktop)", () => {
  it("renders exactly one level-1 heading with the app title", async () => {
    await renderPage();
    const headings = document.querySelectorAll("h1");
    expect(headings).toHaveLength(1);
    const h1 = document.querySelector("h1");
    expect(h1.textContent).toBe(T.title);
    expect(h1.getAttribute("role")).toBeNull();
  });

  it("the heading is visually hidden with the screen-reader-only class", async () => {
    await renderPage();
    const h1 = document.querySelector("h1");
    expect(h1.classList.contains("visually-hidden")).toBe(true);
  });
});
