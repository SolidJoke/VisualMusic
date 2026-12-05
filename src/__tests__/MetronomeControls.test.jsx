import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React, { Suspense } from "react";
import { AppProvider } from "../context/AppContext";
import AppDesktop from "../AppDesktop";

/**
 * MetronomeControls.test.jsx — TDD red #3 of the VMU-056 brief:
 * "le bouton existe dans la barre latérale, bascule son état, et le badge de
 * BPM garde son comportement d'édition (bornes 60-200 incluses)."
 *
 * Same Tone.js / AudioEngine mocking strategy as BpmControls.test.jsx, plus
 * VMU-191: it drives A′ now (the classic sidebar it used to drive is gone): the
 * transport's metronome button (data-fn jouer.metronome, aria-pressed) and tempo
 * field (jouer.tempo-saisie).
 *
 * `Synth` (metronome.js builds its own click synth on first use) and a
 * `getTransport()` that returns the same object as the deprecated `Transport`
 * — see metronome.js's own comment for why the module reads getTransport().
 */
vi.mock("tone", () => {
  const transport = {
    bpm: { value: 120 },
    scheduleRepeat: vi.fn(() => "metronome-repeat-id"),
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
    Synth: vi.fn().mockImplementation(() => ({
      connect: vi.fn().mockReturnThis(),
      triggerAttackRelease: vi.fn(),
    })),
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
  initAudio: vi.fn(() => Promise.resolve()),
  setMasterVolume: vi.fn(),
  masterAnalyser: {},
}));

vi.mock("../components/Visualizer/AudioVisualizer", () => ({
  default: () => <div data-testid="mock-visualizer">Visualizer Mock</div>,
}));

/** Renders A′ (a lazy chunk) and waits for it. */
async function renderApp(strict = false) {
  const tree = (
    <AppProvider>
      <Suspense fallback={null}>
        <AppDesktop />
      </Suspense>
    </AppProvider>
  );
  const view = render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
  await waitFor(() => expect(view.container.querySelector('[data-prototype="a"]')).not.toBeNull(), { timeout: 20_000 });
  return view;
}
const metronomeButton = (container) => container.querySelector('[data-fn="jouer.metronome"]');
const tempoField = (container) => container.querySelector('[data-fn="jouer.tempo-saisie"]');

describe("métronome — bouton du transport (VMU-056)", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("existe dans le transport, démarre éteint (pas de persistance — VMU-050)", async () => {
    const { container } = await renderApp();

    const btn = metronomeButton(container);
    expect(btn).not.toBeNull();
    expect(btn.getAttribute("aria-pressed")).toBe("false");
  });

  it("un clic bascule l'état via aria-pressed, un second clic revient à l'état initial", async () => {
    const { container } = await renderApp();
    const btn = metronomeButton(container);

    fireEvent.click(btn);
    await new Promise((r) => setTimeout(r, 0));
    expect(btn.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(btn);
    await new Promise((r) => setTimeout(r, 0));
    expect(btn.getAttribute("aria-pressed")).toBe("false");
  });

  it("le champ de tempo garde son comportement d'édition (bornes 60 et 200 incluses)", async () => {
    const { container } = await renderApp();

    expect(tempoField(container).textContent).toContain("120");

    // The field is a button until it is clicked, then an input (the same
    // element id): read it again after each step.
    const edit = async (value) => {
      fireEvent.click(tempoField(container));
      const input = tempoField(container);
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: "Enter" });
      await new Promise((r) => setTimeout(r, 0));
    };

    // Lower bound, inclusive: 60 must be accepted.
    await edit("60");
    expect(tempoField(container).textContent).toContain("60");

    // Upper bound, inclusive: 200 must be accepted.
    await edit("200");
    expect(tempoField(container).textContent).toContain("200");

    // Out of range: 201 is rejected, the field reverts to the last valid value.
    await edit("201");
    expect(tempoField(container).textContent).toContain("200");
  });

  it("le bouton métronome et le tempo sont indépendants : basculer le métronome ne change pas le BPM affiché", async () => {
    const { container } = await renderApp();
    const btn = metronomeButton(container);

    fireEvent.click(btn);
    await new Promise((r) => setTimeout(r, 0));

    expect(tempoField(container).textContent).toContain("120");
  });

  it("StrictMode : un seul clic ne planifie qu'une fois sur le transport (garde-fou du double montage)", async () => {
    const Tone = await import("tone");
    const { container } = await renderApp(true);

    const btn = metronomeButton(container);
    fireEvent.click(btn);
    await new Promise((r) => setTimeout(r, 0));

    const transport = Tone.getTransport();
    expect(transport.scheduleRepeat).toHaveBeenCalledTimes(1);
  });
});
