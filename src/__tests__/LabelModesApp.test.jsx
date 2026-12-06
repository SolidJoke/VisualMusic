// VMU-155 — the label control has FOUR segments (Noms EU, Noms US, Doigts,
// Degrés); choosing "Degrés" changes what the pastilles of the necks read, and
// the choice survives a reload (the same kept-settings mechanism as the
// notation). Real page (A′), real necks.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React, { Suspense } from "react";
import AppDesktop from "../AppDesktop";
import { AppProvider } from "../context/AppContext";
import { BRICKS } from "../core/bricks";
import { STORAGE_KEY } from "../utils/persistedState";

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
    Transport: transport,
    getTransport: () => transport,
    Draw: { schedule: vi.fn() },
    Destination: { volume: { value: 0, rampTo: vi.fn() } },
    Analyser: vi.fn(() => ({ dispose: vi.fn() })),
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

// Spies are restored one by one: vi.restoreAllMocks() would also wipe the
// matchMedia mock setupTests.js installs once for the whole file.
let spies = [];
const track = (spy) => {
  spies.push(spy);
  return spy;
};
let errorSpy;
let warnSpy;
beforeEach(() => {
  vi.clearAllMocks();
  errorSpy = track(vi.spyOn(console, "error").mockImplementation(() => {}));
  warnSpy = track(vi.spyOn(console, "warn").mockImplementation(() => {}));
});
afterEach(() => {
  cleanup();
  spies.forEach((s) => s.mockRestore());
  spies = [];
});

/** Mounts A′ (a lazy chunk) with its Assistant drawer open, and waits for it. */
async function mount() {
  window.history.replaceState({}, "", "/?drawer=open");
  const view = render(
    <AppProvider>
      <Suspense fallback={null}>
        <AppDesktop />
      </Suspense>
    </AppProvider>,
  );
  await waitFor(() => expect(document.querySelector('[data-prototype="a"]')).not.toBeNull(), { timeout: 20_000 });
  return view;
}

/** Closes the application and opens it again, as a reload does. */
async function reload(view) {
  view.unmount();
  return mount();
}

const plant = (value) => window.localStorage.setItem(STORAGE_KEY, typeof value === "string" ? value : JSON.stringify(value));
const fn = (id) => document.querySelector(`[data-fn="${id}"]`);
const modeIs = (name) => fn(`nav.mode-${name}`).getAttribute("aria-pressed") === "true";
const stored = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY));
const openStudio = () => screen.getByTestId("studio-panel");
const notationIs = (which) => fn(`nav.noms-notes-${which}`).getAttribute("aria-pressed") === "true";


const pastilles = (instrument) =>
  Array.from(document.querySelectorAll(`.fretboard-container.instrument-${instrument} .note-marker`))
    .filter((el) => Array.from(el.classList).some((c) => c.startsWith("role-")))
    .map((el) => el.textContent.trim())
    .filter(Boolean);
const distinct = (list) => [...new Set(list)].sort();
// The bass plays a chord's root and fifth (no third): its labels are a non-empty subset of the chord's.
const subsetOf = (list, allowed) => list.length > 0 && distinct(list).every((t) => allowed.includes(t));
const segmentIds = () => Array.from(document.querySelectorAll("[data-labels]")).map((b) => b.getAttribute("data-labels"));
const labelsPressed = (id) => document.querySelector(`[data-labels="${id}"]`).getAttribute("aria-pressed") === "true";

describe("VMU-155 - the label control and its Degrés mode", () => {
  it("has four segments, and C major reads names in Noms, degrees in Degrés, on guitar and bass", async () => {
    plant({ v: 1, appMode: "dictionary", dictType: "chord_major", dictRoot: 0 });
    await mount();
    expect(segmentIds()).toEqual(["eu", "us", "fingers", "degrees"]);

    expect(distinct(pastilles("guitar")), "guitar Noms EU").toEqual(["Do", "Mi", "Sol"]);
    expect(subsetOf(pastilles("bass"), ["Do", "Mi", "Sol"]), `bass Noms EU: ${pastilles("bass")}`).toBe(true);
    fireEvent.click(fn("nav.noms-notes-us"));
    expect(distinct(pastilles("guitar")), "guitar Noms US").toEqual(["C", "E", "G"]);
    expect(subsetOf(pastilles("bass"), ["C", "E", "G"]), `bass Noms US: ${pastilles("bass")}`).toBe(true);
    fireEvent.click(fn("nav.degres"));
    expect(labelsPressed("degrees")).toBe(true);
    expect(labelsPressed("us")).toBe(false);
    expect(distinct(pastilles("guitar")), "guitar Degrés").toEqual(["1", "3", "5"]);
    expect(subsetOf(pastilles("bass"), ["1", "3", "5"]), `bass Degrés: ${pastilles("bass")}`).toBe(true);
  });

  it("A minor pentatonic reads A C D E G in Noms US, 1 b3 4 5 b7 in Degrés", async () => {
    plant({ v: 1, appMode: "dictionary", dictType: "scale_pentatonic_minor", dictRoot: 9, notation: "us" });
    await mount();
    expect(distinct(pastilles("bass"))).toEqual(["A", "C", "D", "E", "G"]);
    fireEvent.click(fn("nav.degres"));
    expect(distinct(pastilles("bass"))).toEqual(["1", "4", "5", "b3", "b7"]);
    expect(distinct(pastilles("guitar"))).toEqual(["1", "4", "5", "b3", "b7"]);
  });

  it("the choice survives a reload, and choosing Noms again is remembered too", async () => {
    plant({ v: 1, appMode: "dictionary", dictType: "chord_major", dictRoot: 0 });
    const view = await mount();
    fireEvent.click(fn("nav.degres"));
    expect(stored().showDegrees).toBe(true);

    const again = await reload(view);
    expect(labelsPressed("degrees")).toBe(true);
    expect(subsetOf(pastilles("bass"), ["1", "3", "5"])).toBe(true);

    fireEvent.click(fn("nav.noms-notes-eu"));
    expect(stored().showDegrees).toBe(false);
    await reload(again);
    expect(labelsPressed("eu")).toBe(true);
    expect(subsetOf(pastilles("bass"), ["Do", "Mi", "Sol"])).toBe(true);
  });
});
