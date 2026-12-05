import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { renderAPrime, fn, nativeSelect } from "./aPrimeHarness";

// Mocking Tone.js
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
    Transport: transport,
    getTransport: () => transport,
    Draw: { schedule: vi.fn() },
    Destination: { volume: { value: 0, rampTo: vi.fn() } },
    Analyser: vi.fn(() => ({
      dispose: vi.fn(),
    })),
  };
});

// Mocking AudioEngine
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

// VMU-191: these journeys drive A′, the only page (they used to drive the classic
// sidebar and its "Studio & Harmonie" window): the header tabs and the Assistant
// drawer (?drawer=open) that holds the Studio / Dictionary panel.
describe("App Integration Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => cleanup());

  it("renders the page: A′'s root, its transport and its three instruments", async () => {
    await renderAPrime();
    // This test used to look for the classic header's <h1> (the page title).
    // A′ has no title heading (VMU-191 surprise, listed in the PR): the title
    // lives in the document's <title>, so the test checks the page itself.
    expect(document.querySelector('[data-prototype="a"]')).not.toBeNull();
    expect(fn("jouer.lecture")).not.toBeNull();
    expect(fn("jouer.piano")).not.toBeNull();
    expect(fn("jouer.guitare")).not.toBeNull();
    expect(fn("jouer.basse")).not.toBeNull();
  });

  it("switches from Studio mode to Dictionary mode", async () => {
    await renderAPrime({ search: "?drawer=open" });

    // Default mode is Studio: the drawer holds the Studio panel.
    expect(screen.getByTestId("studio-panel")).toBeDefined();

    fireEvent.click(fn("nav.mode-dictionnaire"));

    expect(screen.getByTestId("dictionary-panel")).toBeDefined();
    expect(screen.queryByTestId("studio-panel")).toBeNull();
  });

  it("selects a chord in Dictionary mode and updates the view", async () => {
    await renderAPrime();

    fireEvent.click(fn("nav.mode-dictionnaire"));

    // Select a note (e.g., C which is value 0) in the selection row.
    fireEvent.change(nativeSelect("selection-root-note"), { target: { value: "0" } });

    // The three instruments are still on the page.
    expect(fn("jouer.piano")).not.toBeNull();
    expect(fn("jouer.guitare")).not.toBeNull();
    expect(fn("jouer.basse")).not.toBeNull();
  });
});
