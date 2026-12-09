// VMU-261 — the « Mélodie » row on the phone (390 px, touch): the row, « Proposer »
// and writing a cell by hand, all reachable from the drawer.
//
//   - the row is drawn in the drawer, with its M / S, one writable cell per step;
//   - « Proposer » is the desktop panel, in the drawer, and drives the same
//     generator: the same seed gives the same cells as on the desktop page;
//   - a cell opens the note picker as a bottom sheet of the drawer, with the
//     right pastilles on C · G · Am · F (chord notes filled, the key's others
//     dotted); a choice writes `deg:N@o`, one note per cell; and an edit while
//     « Proposer » owns the row freezes it, as on the desktop (VMU-130).
//
// Same harness as PhoneDrawerParity.test.jsx: the phone query and ?prototype=a
// are set before the imports (src/layout.js reads the viewport once).
import { vi, describe, it, expect, afterEach, beforeEach } from "vitest";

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

// A choice is heard through audio/melodyPreview.js; there is no sound here, only the call.
const hearWrittenCell = vi.hoisted(() => vi.fn(async () => "heard"));
vi.mock("../../audio/melodyPreview", () => ({ hearWrittenCell }));

vi.mock("../../components/Visualizer/AudioVisualizer", () => ({ default: () => <div data-testid="mock-visualizer" /> }));
vi.mock("../../components/Instruments/PianoKeyboard", () => ({ default: () => <div data-testid="piano-stub" /> }));
vi.mock("../../components/Instruments/Fretboard", () => ({ default: () => <div data-testid="neck-stub" /> }));

import React, { Suspense, useEffect } from "react";
import { render, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { AppProvider } from "../../context/AppContext";
import { PlaybackProvider } from "../../context/PlaybackContext";
import AppDesktop from "../../AppDesktop";
import SequencerPanel from "../../components/Panels/SequencerPanel";
import { useStudioMode } from "../../hooks/useStudioMode";
import { MELODY_ROW_ID } from "../../core/melodyRow";
import { translations } from "../../i18n/translations";

const T = translations.fr.melodyWrite;
const LAZY_LOAD_TIMEOUT = 10_000;
vi.setConfig({ testTimeout: LAZY_LOAD_TIMEOUT + 5_000 });

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

/** « Une autre version » aside, the seed of a page is drawn once: pinned, two pages share it. */
const SEED = 0x2f6e2b1;
beforeEach(() => {
  window.localStorage.clear();
  hearWrittenCell.mockClear();
  vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation((buffer) => {
    buffer[0] = SEED;
    return buffer;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function renderPhone() {
  render(
    <AppProvider>
      <Suspense fallback={<div data-testid="loading" />}>
        <AppDesktop />
      </Suspense>
    </AppProvider>
  );
  await waitFor(() => expect(document.querySelector('[data-prototype="a"]')).not.toBeNull(), { timeout: LAZY_LOAD_TIMEOUT });
  await settle();
}

const q = (selector) => document.querySelector(selector);
const drawer = () => q(".phone-drawer");
const row = () => q(`.track-row[data-track="${MELODY_ROW_ID}"]`);
const cell = (step) => q(`.track-row[data-track="${MELODY_ROW_ID}"] [data-write="${step}"]`);
const picker = () => q("[data-melody-pick]");
const press = async (element) => {
  fireEvent.click(element);
  await settle();
};
/** The visible page of the row, as the roll draws it: which cells are lit, with their label. */
const rowCells = () => [...row().querySelectorAll(".step-lamp")].map((lamp) => (lamp.classList.contains("active") ? lamp.querySelector(".step__pitch-label")?.textContent ?? "·" : "-"));
/** Shows page `n` (1-based) of the melodic roll. */
const showPage = async (n) => {
  const buttons = row().closest(".piano-roll").querySelectorAll(".page-btn");
  await press(buttons[n - 1]);
};
const pastilles = (kind) => [...picker().querySelectorAll(`[data-kind="${kind}"]`)].map((b) => b.querySelector(".melody-pick__name").textContent);

describe("VMU-261: the « Mélodie » row on the phone", () => {
  it("is drawn in the drawer, one writable cell per step, with its M / S", async () => {
    await renderPhone();
    expect(drawer().contains(row())).toBe(true);
    expect(row().querySelector(".track-name__label").textContent).toBe("Mélodie");
    expect(row().querySelectorAll("[data-write]")).toHaveLength(16);
    expect(row().querySelector(`[data-mute="${MELODY_ROW_ID}"]`)).not.toBeNull();
    expect(row().querySelector(`[data-solo="${MELODY_ROW_ID}"]`)).not.toBeNull();
    // Its cells come in beats of four (the phone's 4 x 4), like every row.
    expect(row().querySelectorAll(".steps-group")).toHaveLength(4);
  });

  it("M and S act on the row, as on the other rows", async () => {
    await renderPhone();
    await press(q(`[data-mute="${MELODY_ROW_ID}"]`));
    expect(q(`[data-mute="${MELODY_ROW_ID}"]`).getAttribute("aria-pressed")).toBe("true");
    expect(row().getAttribute("data-muted")).toBe("");
    await press(q(`[data-mute="${MELODY_ROW_ID}"]`));
    await press(q(`[data-solo="${MELODY_ROW_ID}"]`));
    expect(q(`[data-solo="${MELODY_ROW_ID}"]`).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("VMU-261: « Proposer » in the drawer is the desktop's panel, the same generator", () => {
  // The desktop path: the sequencer page without the phone's drawer, the studio hook alone.
  let desktop;
  function DesktopSequencer() {
    const hook = useStudioMode();
    useEffect(() => {
      desktop = hook;
    });
    const melody = {
      settings: hook.melody,
      circle: hook.mathCircle,
      onChange: hook.setMelody,
      onToggle: hook.toggleMelody,
      onNewVersion: hook.newMelodyVersion,
      onFreeze: hook.freezeMelody,
      write: { onChoose: hook.writeMelodyCell, onHear: () => {} },
    };
    return (
      <AppProvider>
        <PlaybackProvider value={{ currentStep: -1, isPlaying: false, currentBpm: 120, togglePlayback: () => {}, handleBpmChange: () => {} }}>
          <SequencerPanel timeline={hook.timeline} currentStep={-1} currentBpm={120} activeBrick={hook.activeBrick} melody={melody} />
        </PlaybackProvider>
      </AppProvider>
    );
  }

  const proposeAndRead = async (setUp) => {
    await setUp();
    await press(q('[data-melody="open"]'));
    await press(q('[data-melody="propose"]'));
    const pages = [];
    for (let n = 1; n <= 4; n += 1) {
      await showPage(n);
      pages.push(rowCells());
    }
    return { pages, seed: q('[data-melody="seed"]').textContent, rhythm: q('[data-melody="rhythm-circle"]').getAttribute("aria-pressed") };
  };

  it("the panel is the desktop's: the same settings, buttons and words, inside the drawer", async () => {
    await renderPhone();
    await press(q('[data-melody="open"]'));
    const panel = q('[data-melody="panel"]');
    expect(drawer().contains(panel)).toBe(true);
    const labels = (root) =>
      [...root.querySelectorAll("button")].map((b) => b.textContent.trim()).filter((text) => text !== translations.fr.melodyLane.open);
    // Three settings, the rhythm source, « Proposer », « Une autre version », « Figer ».
    for (const key of ["leaps", "chordTones", "range", "rhythm"]) expect(panel.querySelector(`[data-melody="${key}"]`), key).not.toBeNull();
    for (const id of ["propose", "new-version", "freeze"]) expect(panel.querySelector(`[data-melody="${id}"]`), id).not.toBeNull();
    expect(labels(panel)).toContain("Proposer");
    expect(labels(panel)).toContain("Une autre version");
    expect(labels(panel)).toContain("Figer");
  });

  it("the same seed gives the same cells, version and rhythm as on the desktop page", async () => {
    const onPhone = await proposeAndRead(renderPhone);
    cleanup();
    const onDesktop = await proposeAndRead(async () => {
      render(<DesktopSequencer />);
      await settle();
    });
    expect(onPhone.seed).toBe(onDesktop.seed);
    expect(onPhone.rhythm).toBe("true");
    expect(onPhone.pages.flat().filter((cellText) => cellText !== "-").length).toBeGreaterThan(0);
    expect(onPhone.pages).toEqual(onDesktop.pages);
    expect(desktop.melody.seed).toBe(SEED);
  });

  it("« Une autre version » and « Figer » work from the drawer", async () => {
    await renderPhone();
    await press(q('[data-melody="open"]'));
    expect(q('[data-melody="freeze"]').disabled).toBe(true);
    await press(q('[data-melody="propose"]'));
    expect(q('[data-melody="freeze"]').disabled).toBe(false);
    await press(q('[data-melody="freeze"]'));
    // Frozen: the proposal is off, the line stays in the row.
    expect(q('[data-melody="propose"]').getAttribute("aria-pressed")).toBe("false");
    await showPage(1);
    expect(rowCells().some((cellText) => cellText !== "-")).toBe(true);
  });
});

describe("VMU-261: a « Mélodie » cell opens its note picker as a bottom sheet", () => {
  it("is a sheet of the drawer, with the chord's notes filled and the key's others dotted, on C · G · Am · F", async () => {
    await renderPhone();
    const expected = [
      // step, the chord, its notes, the key's other degrees
      [0, "Do", ["Do", "Mi", "Sol"], ["Ré", "Fa", "La", "Si"]],
      [16, "Sol", ["Sol", "Si", "Ré"], ["Do", "Mi", "Fa", "La"]],
      [32, "Lam", ["La", "Do", "Mi"], ["Si", "Ré", "Fa", "Sol"]],
      [48, "Fa", ["Fa", "La", "Do"], ["Sol", "Si", "Ré", "Mi"]],
    ];
    for (const [step, chord, chordNotes, keyNotes] of expected) {
      await showPage(step / 16 + 1);
      await press(cell(step));
      expect(picker(), `step ${step}`).not.toBeNull();
      const sheet = picker();
      expect(sheet.classList.contains("melody-pick--sheet")).toBe(true);
      expect(sheet.parentElement).toBe(drawer());
      expect(sheet.querySelector(".melody-pick__title").textContent).toBe(T.title.replace("{n}", String(step + 1)).replace("{chord}", chord));
      expect(pastilles("chord")).toEqual(chordNotes);
      expect(pastilles("key").sort()).toEqual([...keyNotes].sort());
      expect(pastilles("outside")).toEqual([]);
      sheet.querySelectorAll('[data-kind="chord"]').forEach((b) => expect(b.className).toContain("melody-pick__note--chord"));
      sheet.querySelectorAll('[data-kind="key"]').forEach((b) => expect(b.className).toContain("melody-pick__note--key"));
      await press(sheet.querySelector("[data-pick-close]"));
      expect(picker()).toBeNull();
    }
  });

  it("has « Silence », the octave ↓ / ↑ and « ▶ Écouter la mesure »", async () => {
    await renderPhone();
    await press(cell(2));
    const sheet = picker();
    expect(sheet.querySelector('[data-pick="silence"]').textContent).toBe(T.silence);
    expect(sheet.querySelector('[data-pick-octave="down"]').getAttribute("aria-label")).toBe(T.octaveDown);
    expect(sheet.querySelector('[data-pick-octave="up"]').getAttribute("aria-label")).toBe(T.octaveUp);
    expect(sheet.querySelector("[data-pick-hear]").textContent).toBe(T.hear);
  });

  it("a choice writes the cell, one note per cell, and is heard; « Silence » empties it", async () => {
    await renderPhone();
    await press(cell(2));
    await press(picker().querySelector('[data-pick="3"]'));
    expect(cell(2).querySelector(".step__pitch-label").textContent).toBe("3");
    expect(hearWrittenCell).toHaveBeenCalledTimes(1);
    expect(hearWrittenCell.mock.calls[0][0]).toMatchObject({ step: 2, pitch: "deg:3@0", muted: false });
    // Another note REPLACES it.
    await press(picker().querySelector('[data-pick="5"]'));
    expect(cell(2).querySelector(".step__pitch-label").textContent).toBe("5");
    expect(row().querySelectorAll(".step-lamp.active")).toHaveLength(1);
    await press(picker().querySelector('[data-pick-octave="up"]'));
    expect(cell(2).querySelector(".step__pitch-label").textContent).toBe("5↑");
    await press(picker().querySelector('[data-pick="silence"]'));
    expect(row().querySelectorAll(".step-lamp.active")).toHaveLength(0);
    // « Écouter la mesure » asks to hear the measure.
    await press(picker().querySelector("[data-pick-hear]"));
    expect(hearWrittenCell.mock.calls.at(-1)[0]).toMatchObject({ step: 2, pitch: undefined });
  });

  it("an edit while « Proposer » owns the row freezes it, and says so (the desktop's rule)", async () => {
    await renderPhone();
    await press(q('[data-melody="open"]'));
    await press(q('[data-melody="propose"]'));
    expect(q('[data-melody="propose"]').getAttribute("aria-pressed")).toBe("true");
    await showPage(1);
    const lit = [...row().querySelectorAll(".step-lamp")].findIndex((lamp) => lamp.classList.contains("active"));
    expect(lit).toBeGreaterThanOrEqual(0);
    await press(cell(lit));
    const current = /^(\d)/.exec(cell(lit).querySelector(".step__pitch-label").textContent)[1];
    const other = [...picker().querySelectorAll("[data-kind]")].find((b) => b.dataset.pick !== current);
    await press(other);
    expect(picker().querySelector("[data-pick-notice]").textContent).toBe(T.frozeProposal);
    expect(q('[data-melody="propose"]').getAttribute("aria-pressed")).toBe("false");
    // The rest of the line stays: only the cell changed.
    expect(row().querySelectorAll(".step-lamp.active").length).toBeGreaterThan(1);
  });

  it("Escape closes the sheet and gives the focus back to the cell, without folding the drawer", async () => {
    await renderPhone();
    const drawerHeight = () => drawer().getAttribute("data-drawer-height");
    await press(q('[data-fn="nav.tiroir-poignee"]'));
    const before = drawerHeight();
    await press(cell(1));
    expect(picker()).not.toBeNull();
    fireEvent.keyDown(picker().querySelector("[data-kind]"), { key: "Escape" });
    await settle();
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(cell(1));
    expect(drawerHeight()).toBe(before);
  });
});
