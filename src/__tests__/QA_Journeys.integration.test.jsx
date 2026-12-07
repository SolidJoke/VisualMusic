import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React from "react";
import { AppProvider } from "../context/AppContext";
import AppRouter from "../AppRouter";
import { renderAPrime, fn, nativeSelect } from "./aPrimeHarness";

// Mocking Tone.js with full context structure to prevent errors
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
  // AppRouter preloads the samplers on mount (VMU-102); the mock has to carry
  // the export or the dynamic import rejects after the test has finished, which
  // fails the run without failing any test.
  preloadSamplers: vi.fn(),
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

// VMU-191: the journeys drive A′, the only page (they used to drive the classic
// sidebar, its "Studio & Harmonie" window and its breakpoint switch). The mixer's
// six faders are the vertical ranges of the "Instruments & Audio" window.
describe("QA Testing Sessions - Integration Journeys", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe("Journey 1 : Mode Dictionnaire (Stabilité Fretboard & Playback)", () => {
    it("devrait charger le dictionnaire, sélectionner Hirajoshi en C#, tester le playback et le mixer", async () => {
      // 1. Render A′ with its Assistant drawer open (the Studio panel).
      await renderAPrime({ search: "?drawer=open" });
      expect(screen.getByTestId("studio-panel")).toBeDefined();

      // 2. Basculer en mode Dictionnaire
      fireEvent.click(fn("nav.mode-dictionnaire"));
      expect(screen.getByTestId("dictionary-panel")).toBeDefined();

      // 3. Sélectionner C# (value 1) comme fondamentale (selection row)
      fireEvent.change(nativeSelect("selection-root-note"), { target: { value: "1" } });

      // 4. Sélectionner le type de dictionnaire Gammes (Note/Chord/Scale)
      fireEvent.click(screen.getAllByRole("button", { name: /gammes/i })[0]);

      // Les trois instruments sont affichés.
      expect(fn("jouer.piano")).not.toBeNull();
      expect(fn("jouer.guitare")).not.toBeNull();
      expect(fn("jouer.basse")).not.toBeNull();

      // 5. Cliquer sur le bouton Play/Stop pour le Playback (transport)
      fireEvent.click(fn("jouer.lecture"));

      // 6. Ouvrir la modale Instrument & Audio (Mixer)
      fireEvent.click(fn("son.ouvrir"));

      const sliders = document.querySelectorAll('.modal-container input[type="range"][orient="vertical"]');
      expect(sliders.length).toBe(7); // VMU-258: + the « Mélodie » fader

      // On teste qu'on peut changer la valeur d'un slider (ex: kick ou bass)
      fireEvent.change(sliders[3], { target: { value: "-10" } });

      // Pas de crash !
      expect(screen.getByTestId("dictionary-panel")).toBeDefined();
    });
  });

  describe("Journey 2 : Mode Studio (Séquenceur & Voice Leading)", () => {
    it("devrait démarrer la progression, modifier le BPM et l'instrument", async () => {
      await renderAPrime({ search: "?drawer=open" });

      // 1. Vérifier StudioPanel
      expect(screen.getByTestId("studio-panel")).toBeDefined();

      // Lancer la lecture générale
      fireEvent.click(fn("jouer.lecture"));

      // Modifier le BPM (champ de tempo du transport)
      fireEvent.click(fn("jouer.tempo-saisie"));
      const input = fn("jouer.tempo-saisie");
      fireEvent.change(input, { target: { value: "100" } });
      fireEvent.keyDown(input, { key: "Enter" });
      await waitFor(() => expect(fn("jouer.tempo-saisie").textContent).toContain("100"));

      // 3. Changer l'instrument joué (tuiles des têtes d'instrument)
      fireEvent.click(fn("jouer.instrument-tuile-piano"));
      fireEvent.click(fn("jouer.instrument-tuile-guitar"));
      expect(fn("jouer.instrument-tuile-guitar").getAttribute("aria-pressed")).toBe("true");

      expect(screen.getByTestId("studio-panel")).toBeDefined();
    });
  });

  describe("Journey 3 : AppRouter", () => {
    it("monte A′, la seule page, quel que soit le viewport (plus de bascule par breakpoint)", async () => {
      render(
        <AppProvider>
          <AppRouter />
        </AppProvider>
      );

      await waitFor(() => expect(document.querySelector('[data-prototype="a"]')).not.toBeNull(), { timeout: 20_000 });
      expect(fn("jouer.lecture")).not.toBeNull();
    });
  });
});
