// VMU-050 (first slice) - the app reopens on the last selection.
//
// "Reopening" is unmounting the application and mounting it again over the
// same localStorage (jsdom keeps it between the two renders; setupTests.js
// empties it before each TEST, so each test starts as a fresh browser).
//
// What is kept: mode, language, notation, played instrument, the Studio's style
// (by its name) and base octave, the Dictionary's root, type and octave. What
// is NOT kept, on purpose (slice 2): tempo, volume, metronome, and the edits
// (progression, rhythm, drums, bass line) - asserted below, so the day it
// changes it changes on purpose.
//
// VMU-191: the page driven here is A′ (the classic page it used to drive is
// gone): the header tabs and the notation / language buttons, the selection
// row's style, root and type menus, the Assistant drawer (open at load). A′ has
// no ‹ +2 › segment nor "Octave de base" menu any more (the piano head's
// ‹ Octave › is the setting), so the two octaves are asserted through what the
// app stored and what it restored (the stored object), not through a menu.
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
// The selection row's menus are CustomSelects: each keeps a native select.
const nativeSelect = (testId) => document.querySelector(`[data-testid="${testId}"]`).closest(".proto-a__field").querySelector("select");
const styleSelect = () => nativeSelect("selection-style");
const rootSelect = () => nativeSelect("selection-root-note");
const notationIs = (which) => fn(`nav.noms-notes-${which}`).getAttribute("aria-pressed") === "true";
const langSelect = () => fn("nav.langue").querySelector("select");

describe("VMU-050 - a fresh browser opens on the defaults", () => {
  it("studio, French, EU notation, the first style, root C", async () => {
    await mount();
    expect(modeIs("studio")).toBe(true);
    expect(notationIs("eu")).toBe(true);
    expect(langSelect().value).toBe("fr");
    expect(styleSelect().value).toBe("0");
  });
});

describe("VMU-050 - the Dictionary reopens as it was left", () => {
  it("mode, language, notation, root and family", async () => {
    const view = await mount();
    fireEvent.click(fn("nav.mode-dictionnaire"));
    fireEvent.change(rootSelect(), { target: { value: "7" } });
    // Family Chords (the selection row's family segment; the single note has no type menu).
    fireEvent.click(screen.getAllByRole("button", { name: /Accords/ })[0]);
    fireEvent.click(fn("nav.noms-notes-us"));
    fireEvent.change(langSelect(), { target: { value: "en" } });
    expect(notationIs("us")).toBe(true);
    expect(rootSelect().value).toBe("7");

    await reload(view);

    expect(modeIs("dictionnaire")).toBe(true);
    expect(rootSelect().value).toBe("7");
    expect(notationIs("us")).toBe(true);
    expect(langSelect().value).toBe("en");
    // The chord family (a chord type, not the single note).
    expect(stored().dictType).toMatch(/^chord_/);
    expect(document.querySelector('[data-testid="selection-chord-type"]')).not.toBeNull();
  });

  it("the octave (+2) is stored and restored", async () => {
    plant({ v: 1, appMode: "dictionary", dictType: "chord_major", dictOctave: 2, dictRoot: 5 });
    const view = await mount();
    await reload(view);
    expect(stored().dictOctave).toBe(2);
  });
});

describe("VMU-050 - the Studio reopens as it was left", () => {
  it("style (by name) and base octave", async () => {
    plant({ v: 1, chordOctaveOffset: 2 });
    const view = await mount();
    fireEvent.change(styleSelect(), { target: { value: "5" } });
    expect(styleSelect().value).toBe("5");

    await reload(view);

    expect(styleSelect().value).toBe("5");
    expect(stored().chordOctaveOffset).toBe(2);
  });

  it("finds a style by its name in the stored object", async () => {
    plant({ v: 1, brickId: BRICKS[7].name.en });
    await mount();
    expect(styleSelect().value).toBe("7");
  });

  it("does not read a stored number as a style (an index would drift with the list)", async () => {
    plant({ v: 1, brickId: 7, currentBrickIndex: 7 });
    await mount();
    expect(styleSelect().value).toBe("0");
  });

  it("ignores a style that no longer exists and keeps the rest", async () => {
    plant({ v: 1, brickId: "A Style Removed Last Year", lang: "en" });
    await mount();
    expect(styleSelect().value).toBe("0");
    expect(langSelect().value).toBe("en");
  });

  it("keeps the style's own tempo law: the badge shows the style's tempo, not a stored one", async () => {
    plant({ v: 1, brickId: BRICKS[7].name.en, bpm: 55, tempo: 55, currentBpm: 55 });
    await mount();
    expect(screen.queryByText(/^55$/)).toBeNull();
    expect(fn("jouer.tempo-saisie").textContent).not.toMatch(/(^|[^0-9])55([^0-9]|$)/);
    expect(stored()).not.toHaveProperty("bpm");
  });
});

describe("VMU-050 - what is kept, what is not", () => {
  it("writes only the kept fields, and no edit", async () => {
    const view = await mount();
    openStudio();
    fireEvent.click(screen.getByRole("button", { name: "II-V-I" }));
    await reload(view);
    expect(Object.keys(stored()).sort()).toEqual(
      [
        "appMode",
        "brickId",
        "chordOctaveOffset",
        "dictOctave",
        "dictRoot",
        "dictType",
        "lang",
        "notation",
        "playbackInstrumentByMode",
        "showDegrees",
        "v",
      ].sort(),
    );
    // The edit is not brought back (slice 2).
    openStudio();
    expect(screen.getByRole("button", { name: "II-V-I" }).className).not.toMatch(/(^|\s)active(\s|$)/);
  });
});

describe("VMU-050 - a damaged memory never stops the app", () => {
  it("corrupted JSON opens on the defaults, with no error in the console", async () => {
    plant("{broken");
    await mount();
    expect(modeIs("studio")).toBe(true);
    expect(langSelect().value).toBe("fr");
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("an unknown version opens on the defaults", async () => {
    plant({ v: 99, appMode: "dictionary", lang: "en" });
    await mount();
    expect(modeIs("studio")).toBe(true);
    expect(langSelect().value).toBe("fr");
  });

  it("an out-of-range octave is ignored and the other fields still apply", async () => {
    plant({ v: 1, appMode: "dictionary", lang: "en", dictType: "chord_major", dictOctave: 17, dictRoot: 5 });
    await mount();
    expect(modeIs("dictionnaire")).toBe(true);
    expect(langSelect().value).toBe("en");
    expect(rootSelect().value).toBe("5");
    expect(stored().dictOctave).not.toBe(17);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("a storage that throws on every read leaves the app on the defaults", async () => {
    track(vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    }));
    await mount();
    expect(modeIs("studio")).toBe(true);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("a storage that refuses every write still lets the app work", async () => {
    track(vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    }));
    await mount();
    fireEvent.click(fn("nav.mode-dictionnaire"));
    expect(modeIs("dictionnaire")).toBe(true);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
