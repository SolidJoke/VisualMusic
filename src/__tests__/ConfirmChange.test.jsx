// VMU-126 - ask before a change of style or of mode wipes the user's edits.
//
// VMU-229: a change of style keeps the locked layers, and an edited layer is
// locked by itself: the question about the style opens only for an edited layer
// the user unlocked. The mode's question is unchanged.
//
// Changing the Studio's style, or the mode, clears what the user built on top
// of the style: the progression (a Quick Start), the rhythm, the drums, the
// suggested bass line (AppDesktop.jsx, the effect on [currentBrickIndex,
// appMode, activeBrick]). It did so without a word. Now, when at least one of
// those exists, a request to change opens a confirmation first; "Garder mes
// modifications" (the safe choice, the default) leaves everything as it was.
//
// The page rendered here is A′ (the only page since VMU-191; the file used to
// drive the classic page's sidebar and Studio window): its header tabs and its
// selection row's style menu make the two requests, its Assistant drawer (open
// at load with ?drawer=open) holds the Studio panel and the Quick Starts. That
// A′ hands the requests over is also held by PrototypeAConfirmWiring and
// measured in Chromium by s1:probe (S1-24).
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import React, { Suspense } from "react";
import AppDesktop from "../AppDesktop";
import { AppProvider } from "../context/AppContext";
import { BRICKS } from "../core/bricks";
import { MELODY_ROW_ID } from "../core/melodyRow";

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

// A written note is heard through audio/melodyPreview.js: no sound here.
vi.mock("../audio/melodyPreview", () => ({ hearWrittenCell: vi.fn(async () => "heard") }));

vi.mock("../components/Visualizer/AudioVisualizer", () => ({
  default: () => <div data-testid="mock-visualizer">Visualizer Mock</div>,
}));

const KEEP = /Garder mes modifications/;
const CHANGE_STYLE = { name: "Changer de style" };
const CHANGE_MODE = { name: "Changer de mode" };

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

async function renderApp() {
  window.history.replaceState({}, "", "/?drawer=open");
  render(
    <AppProvider>
      <Suspense fallback={null}>
        <AppDesktop />
      </Suspense>
    </AppProvider>,
  );
  // A′ is a lazy chunk: wait for its Assistant drawer.
  await waitFor(() => expect(screen.getByTestId("studio-panel")).toBeTruthy(), { timeout: 20_000 });
}

const modeTab = (name) => document.querySelector(`[data-fn="nav.mode-${name}"]`);

/** The Assistant drawer's Studio panel (open at load), where the Quick Starts are. */
function openStudio() {
  return screen.getByTestId("studio-panel");
}

/** Creates an edit: loads a Quick Start progression. Returns its button. */
function makeAnEdit() {
  const quickStart = screen.getByRole("button", { name: "II-V-I" });
  expect(quickStart.className).not.toMatch(/\bactive\b/);
  fireEvent.click(quickStart);
  expect(screen.getByRole("button", { name: "II-V-I" }).className).toMatch(/\bactive\b/);
}

/** Unlocks a layer with its switch (VMU-229): its edits are not kept. */
function unlock(layer) {
  const button = document.querySelector(`[data-lock="${layer}"]`);
  expect(button.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button);
  expect(button.getAttribute("aria-pressed")).toBe("false");
}

/** An edit the next change of style would lose. */
function makeAnEditToLose() {
  makeAnEdit();
  unlock("chords");
}

const quickStartLoaded = () => /\bactive\b/.test(screen.getByRole("button", { name: "II-V-I" }).className);

/** The selection row's style menu (CustomSelect keeps a hidden native select for accessibility). */
const styleMenu = () => document.querySelector('[data-testid="selection-style"]');
const styleSelect = () => styleMenu().closest(".proto-a__field").querySelector("select");
const styleIndex = () => Number(styleSelect().value);

function chooseStyle(index) {
  fireEvent.change(styleSelect(), { target: { value: String(index) } });
}

const dialog = () => screen.queryByRole("alertdialog");

describe("VMU-126 - no edit, no question", () => {
  it("changes the style at once", async () => {
    await renderApp();
    openStudio();
    chooseStyle(3);
    expect(dialog()).toBeNull();
    expect(styleIndex()).toBe(3);
  });

  it("changes the mode at once", async () => {
    await renderApp();
    openStudio();
    fireEvent.click(modeTab("dictionnaire"));
    expect(dialog()).toBeNull();
    expect(screen.getByTestId("dictionary-panel")).toBeTruthy();
  });
});

describe("VMU-229 - an edited layer is locked by itself", () => {
  it("a change of style asks nothing and keeps the edit", async () => {
    await renderApp();
    openStudio();
    makeAnEdit();
    chooseStyle(3);
    expect(dialog()).toBeNull();
    expect(styleIndex()).toBe(3);
    expect(document.querySelector('[data-lock="chords"]').textContent).toContain(`Accords · ${BRICKS[0].name.fr}`);
    // The mode still asks: it loses the held layer.
    fireEvent.click(modeTab("dictionnaire"));
    expect(within(dialog()).getByText("Changer de mode ?")).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole("button", CHANGE_MODE));
    fireEvent.click(modeTab("studio"));
    expect(document.querySelector('[data-lock="chords"]').textContent).toBe("🔓 Accords");
  });
});

describe("VMU-126 - an edit exists, a change of style asks first", () => {
  it("opens the confirmation instead of changing the style", async () => {
    await renderApp();
    openStudio();
    makeAnEditToLose();
    chooseStyle(3);
    const box = dialog();
    expect(box).not.toBeNull();
    expect(within(box).getByText("Changer de style ?")).toBeTruthy();
    expect(within(box).getByText("Couches modifiées mais pas verrouillées : Accords. Changer de style efface ces modifications.")).toBeTruthy();
    expect(styleIndex()).toBe(0);
    expect(quickStartLoaded()).toBe(true);
  });

  it("is a labelled, modal alertdialog", async () => {
    await renderApp();
    openStudio();
    makeAnEditToLose();
    chooseStyle(3);
    const box = dialog();
    expect(box.getAttribute("aria-modal")).toBe("true");
    const title = document.getElementById(box.getAttribute("aria-labelledby"));
    const body = document.getElementById(box.getAttribute("aria-describedby"));
    expect(title.textContent).toBe("Changer de style ?");
    expect(body.textContent).toMatch(/efface ces modifications/);
  });

  it("'Garder mes modifications' keeps the style AND the edit", async () => {
    await renderApp();
    openStudio();
    makeAnEditToLose();
    chooseStyle(3);
    fireEvent.click(within(dialog()).getByRole("button", { name: KEEP }));
    expect(dialog()).toBeNull();
    expect(styleIndex()).toBe(0);
    expect(quickStartLoaded()).toBe(true);
  });

  it("'Changer de style' applies the style and clears the edit", async () => {
    await renderApp();
    openStudio();
    makeAnEditToLose();
    chooseStyle(3);
    fireEvent.click(within(dialog()).getByRole("button", CHANGE_STYLE));
    expect(dialog()).toBeNull();
    expect(styleIndex()).toBe(3);
    expect(quickStartLoaded()).toBe(false);
  });

  it("choosing the style already in use asks nothing and changes nothing", async () => {
    await renderApp();
    openStudio();
    makeAnEditToLose();
    // Through the open list, on the item that is already selected.
    fireEvent.click(styleMenu().closest(".proto-a__field").querySelector(".custom-select-header"));
    fireEvent.click(document.querySelector(".custom-select-body .select-item.selected"));
    expect(dialog()).toBeNull();
    expect(styleIndex()).toBe(0);
    expect(quickStartLoaded()).toBe(true);
  });
});

describe("VMU-126 - an edit exists, a change of mode asks first", () => {
  it("opens the confirmation instead of changing the mode", async () => {
    await renderApp();
    openStudio();
    makeAnEdit();
    fireEvent.click(modeTab("dictionnaire"));
    const box = dialog();
    expect(box).not.toBeNull();
    expect(within(box).getByText("Changer de mode ?")).toBeTruthy();
    expect(within(box).getByText(/Changer de mode efface ces modifications\./)).toBeTruthy();
    expect(screen.getByTestId("studio-panel")).toBeTruthy();
    expect(screen.queryByTestId("dictionary-panel")).toBeNull();
  });

  it("'Garder mes modifications' stays in the mode with the edit", async () => {
    await renderApp();
    openStudio();
    makeAnEdit();
    fireEvent.click(modeTab("dictionnaire"));
    fireEvent.click(within(dialog()).getByRole("button", { name: KEEP }));
    expect(dialog()).toBeNull();
    expect(screen.getByTestId("studio-panel")).toBeTruthy();
    expect(screen.queryByTestId("dictionary-panel")).toBeNull();
    expect(quickStartLoaded()).toBe(true);
  });

  it("'Changer de mode' switches and the edit is gone on coming back", async () => {
    await renderApp();
    openStudio();
    makeAnEdit();
    fireEvent.click(modeTab("dictionnaire"));
    fireEvent.click(within(dialog()).getByRole("button", CHANGE_MODE));
    expect(dialog()).toBeNull();
    expect(screen.getByTestId("dictionary-panel")).toBeTruthy();
    // Back in the Studio, nothing to lose: no question, and no edit left.
    fireEvent.click(modeTab("studio"));
    expect(dialog()).toBeNull();
    expect(screen.getByTestId("studio-panel")).toBeTruthy();
    expect(quickStartLoaded()).toBe(false);
  });

  it("asking for the mode already in use asks nothing", async () => {
    await renderApp();
    openStudio();
    makeAnEdit();
    fireEvent.click(modeTab("studio"));
    expect(dialog()).toBeNull();
    expect(quickStartLoaded()).toBe(true);
  });
});

describe("VMU-229 - a melody written by hand is an edit too", () => {
  const melodyCell = () => document.querySelector(`.track-row[data-track="${MELODY_ROW_ID}"] [data-write="0"]`);
  const melodyLit = () => melodyCell().classList.contains("active");

  /** Writes the first cell of the « Mélodie » row with the picker's first note of the chord. */
  function writeANote() {
    expect(melodyLit()).toBe(false);
    fireEvent.click(melodyCell());
    fireEvent.click(document.querySelector('[data-melody-pick] [data-kind="chord"]'));
    expect(melodyLit()).toBe(true);
  }

  it("asks before a change of style, and keeping leaves the note", async () => {
    await renderApp();
    writeANote();
    unlock("melody");
    chooseStyle(3);
    expect(dialog()).not.toBeNull();
    expect(within(dialog()).getByText(/pas verrouillées : Mélodie\./)).toBeTruthy();
    fireEvent.click(within(dialog()).getByRole("button", { name: KEEP }));
    expect(styleIndex()).toBe(0);
    expect(melodyLit()).toBe(true);
  });

  it("asks before a change of mode", async () => {
    await renderApp();
    writeANote();
    fireEvent.click(modeTab("dictionnaire"));
    expect(dialog()).not.toBeNull();
    expect(within(dialog()).getByText("Changer de mode ?")).toBeTruthy();
  });
});

describe("VMU-126 - how the box behaves", () => {
  async function openTheBox() {
    await renderApp();
    openStudio();
    makeAnEditToLose();
    chooseStyle(3);
  }

  it("puts the focus on the safe choice", async () => {
    await openTheBox();
    expect(document.activeElement).toBe(within(dialog()).getByRole("button", { name: KEEP }));
  });

  it("Escape keeps", async () => {
    await openTheBox();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(dialog()).toBeNull();
    expect(styleIndex()).toBe(0);
    expect(quickStartLoaded()).toBe(true);
  });

  it("a click outside the box keeps", async () => {
    await openTheBox();
    fireEvent.click(screen.getByTestId("confirm-dialog-overlay"));
    expect(dialog()).toBeNull();
    expect(styleIndex()).toBe(0);
    expect(quickStartLoaded()).toBe(true);
  });

  it("a click inside the box does not close it", async () => {
    await openTheBox();
    fireEvent.click(dialog());
    expect(dialog()).not.toBeNull();
  });

  it("Escape does not also close the window under it", async () => {
    await openTheBox();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(screen.getByTestId("studio-panel")).toBeTruthy();
  });

  it("gives the focus back to the control it came from", async () => {
    await renderApp();
    openStudio();
    makeAnEditToLose();
    const quickStart = screen.getByRole("button", { name: "II-V-I" });
    quickStart.focus();
    chooseStyle(3);
    expect(document.activeElement).not.toBe(quickStart);
    fireEvent.click(within(dialog()).getByRole("button", { name: KEEP }));
    expect(document.activeElement).toBe(quickStart);
  });

  it("keeps Tab inside the box", async () => {
    await openTheBox();
    const keep = within(dialog()).getByRole("button", { name: KEEP });
    const change = within(dialog()).getByRole("button", CHANGE_STYLE);
    change.focus();
    fireEvent.keyDown(change, { key: "Tab" });
    expect(document.activeElement).toBe(keep);
    fireEvent.keyDown(keep, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(change);
  });

  it("the global shortcuts wait while it is open, and work again after", async () => {
    await renderApp();
    openStudio();
    makeAnEdit();
    fireEvent.click(modeTab("dictionnaire"));
    expect(within(dialog()).getByText("Changer de mode ?")).toBeTruthy();
    // 'd' asks for the Dictionary again: the box stays as it is, nothing applies.
    fireEvent.keyDown(document.activeElement, { key: "d" });
    expect(screen.queryByTestId("dictionary-panel")).toBeNull();
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    fireEvent.click(within(dialog()).getByRole("button", { name: KEEP }));
    // After: the shortcut is alive again (and, the edit still there, it asks).
    fireEvent.keyDown(document.body, { key: "d" });
    expect(within(dialog()).getByText("Changer de mode ?")).toBeTruthy();
  });
});

describe("VMU-126 - what counts as an edit", () => {
  it("a style no edit touched stays free to change after an edit was cleared", async () => {
    await renderApp();
    openStudio();
    makeAnEdit();
    fireEvent.click(screen.getByRole("button", { name: /Reset/ }));
    expect(quickStartLoaded()).toBe(false);
    chooseStyle(3);
    expect(dialog()).toBeNull();
    expect(styleIndex()).toBe(3);
  });

  it("the data this file relies on is there (a style 3 different from style 0)", async () => {
    expect(BRICKS.length).toBeGreaterThan(3);
  });
});
