import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, cleanup, within, waitFor, act } from "@testing-library/react";
import React, { Suspense } from "react";
import { AppProvider } from "../context/AppContext";
import AppDesktop from "../AppDesktop";

// VMU-191: drives A′ (the only page; the classic sidebar's tempo badge this file
// used to drive is gone): the sequencer panel's slider and the transport's tempo
// field (data-fn jouer.tempo-saisie).
//
// Same Tone.js / AudioEngine mocking strategy as the other integration tests.
vi.mock("tone", () => {
  // VMU-056: metronome.js reads Tone.getTransport() (never the deprecated
  // Transport snapshot — see that module's own comment for why). Same object
  // both ways, as in the real module, so a test asserting on either sees the
  // same calls.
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

vi.mock("../audio/AudioEngine", () => ({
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
  masterAnalyser: {},
}));

vi.mock("../components/Visualizer/AudioVisualizer", () => ({
  default: () => <div data-testid="mock-visualizer">Visualizer Mock</div>,
}));

/**
 * The BPM control had two callers and one signature, and they disagreed.
 *
 * useSequencer.handleBpmChange took a change event and read `e.target.value`.
 * SequencerPanel — the control shown on the phone and tablet layouts — passed
 * the number instead, so every touch on that slider threw "Cannot read
 * properties of undefined (reading 'value')" and the value snapped back to 120.
 * Sidebar, on desktop, wrapped its number in a fake `{target:{value}}` object to
 * satisfy a signature it never needed, which is why the defect only ever showed
 * on the layouts Gabriel uses on his phone.
 *
 * Both call sites are covered here, because a contract with two callers is only
 * as good as the caller nobody tested.
 */
/** Renders A′ (a lazy chunk) and waits for it. */
async function renderApp() {
  const view = render(
    <AppProvider>
      <Suspense fallback={null}>
        <AppDesktop />
      </Suspense>
    </AppProvider>
  );
  await waitFor(() => expect(view.container.querySelector('[data-prototype="a"]')).not.toBeNull(), { timeout: 20_000 });
  // VMU-272: the page can be in the DOM before React has run its effects; the
  // one that sets the style's tempo would then undo the test's first gesture.
  await act(async () => {});
  return view;
}

describe("contrôle du BPM", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  /** Collect errors React re-throws asynchronously, which fireEvent will not surface. */
  function captureUncaught() {
    const uncaught = [];
    const onError = (e) => uncaught.push(e.error?.message ?? e.message);
    const onRejection = (e) => uncaught.push(`rejection: ${e.reason?.message ?? e.reason}`);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return {
      uncaught,
      stop: () => {
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onRejection);
      },
    };
  }

  it("le slider du séquenceur (mobile/tablette) change le tempo sans planter", async () => {
    const { container } = await renderApp();

    const controls = container.querySelector(".sequencer-mobile-controls");
    expect(controls).not.toBeNull();

    const slider = controls.querySelector('input[type="range"]');
    expect(slider).not.toBeNull();
    expect(slider.value).toBe("120");

    const watcher = captureUncaught();
    try {
      fireEvent.change(slider, { target: { value: "150" } });
      await new Promise((r) => setTimeout(r, 0));
    } finally {
      watcher.stop();
    }

    // Before the fix: ["Cannot read properties of undefined (reading 'value')"],
    // and the slider stayed at 120.
    expect(watcher.uncaught).toEqual([]);
    expect(within(controls).getByText("150")).toBeDefined();
  });

  it("l'édition du BPM dans le transport (desktop) change le tempo", async () => {
    const { container } = await renderApp();

    const field = () => container.querySelector('[data-fn="jouer.tempo-saisie"]');
    expect(field().textContent).toContain("120");

    fireEvent.click(field());
    const input = field();
    expect(input.tagName).toBe("INPUT");

    fireEvent.change(input, { target: { value: "90" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await new Promise((r) => setTimeout(r, 0));

    expect(field().textContent).toContain("90");
  });
});
