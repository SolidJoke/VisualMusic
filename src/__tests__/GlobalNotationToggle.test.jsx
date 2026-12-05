import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { renderAPrime, fn } from "./aPrimeHarness";

// Same Tone.js / AudioEngine mocking strategy as EuNotationDefault.test.jsx.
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
 * VMU-134 — the notation switch is a single, global control in HeaderActions,
 * and is not in DictionaryPanel (decision #1-2 of the brief: "un seul
 * interrupteur", "retire du panneau Dictionnaire").
 *
 * VMU-191: driven on A′ (the classic page is gone). Its header holds the EU / US
 * pair (data-fn nav.noms-notes-eu / -us); the Assistant drawer (?drawer=open)
 * holds the Dictionary panel, the selection row the root note's menu.
 */
describe("VMU-134 — the notation control is global, not duplicated", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("DictionaryPanel no longer renders its own US/EU toggle", async () => {
    await renderAPrime({ search: "?drawer=open" });

    fireEvent.click(fn("nav.mode-dictionnaire"));

    const panel = screen.getByTestId("dictionary-panel");
    expect(panel.querySelector('[data-fn^="nav.noms-notes"]')).toBeNull();
    expect(panel.querySelector('[data-testid="header-notation-toggle"]')).toBeNull();
    // The old DictionaryPanel control was a DualToggle; confirm none remain
    // anywhere in the tree.
    expect(document.querySelector(".dual-toggle-slider")).toBeNull();

    // Exactly one notation control exists anywhere on the page: the header's pair.
    expect(document.querySelectorAll('[data-fn="nav.noms-notes-eu"]').length).toBe(1);
    expect(document.querySelectorAll('[data-fn="nav.noms-notes-us"]').length).toBe(1);
  });

  it("changing notation from the header changes what the Dictionary selection displays", async () => {
    await renderAPrime();

    fireEvent.click(fn("nav.mode-dictionnaire"));

    // Root note defaults to pitch class 0: "Do" in the default (eu) notation
    // — see EuNotationDefault.test.jsx's "first render shows note labels in
    // EU notation".
    const rootSelect = screen.getByTestId("selection-root-note").closest(".custom-select-container");
    const before = rootSelect.querySelector(".current-value").textContent;
    expect(before).toBe("Do");

    fireEvent.click(fn("nav.noms-notes-us"));

    const after = rootSelect.querySelector(".current-value").textContent;
    expect(after).toBe("C");
    expect(after).not.toBe(before);
  });
});
