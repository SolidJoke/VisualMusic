// VMU-031 lot 5 (tablet) — A′ in its tablet variant: 768..1647 px, no parameter.
// One instrument on the stage, the drawer's whole content in a column that is
// ALWAYS open (same registry, same places as PhoneDrawerParity.test.jsx and
// PhoneLandscape.test.jsx), the orientation followed live with no remount.
//
// vi.hoisted() runs before the imports, so layout.js (read once at load) sees a
// 820 x 1180 touch tablet. The mock evaluates the media queries it is asked from
// a live viewport: `view.width = 1180; view.height = 820; view.fire()` turns the
// tablet and tells the listeners, as a browser does on rotation.
import { vi, describe, it, expect, afterEach } from "vitest";

const view = vi.hoisted(() => {
  const state = { width: 820, height: 1180, coarse: true, listeners: new Set() };
  window.history.replaceState({}, "", "/");
  const term = (t) => {
    const m = /^\(\s*([a-z-]+)\s*(?::\s*([^)]+?))?\s*\)$/.exec(t.trim());
    if (!m) return false;
    const [, feature, value] = m;
    const n = parseFloat(value);
    switch (feature) {
      case "min-width": return state.width >= n;
      case "max-width": return state.width <= n;
      case "max-height": return state.height <= n;
      case "orientation": return value === (state.width > state.height ? "landscape" : "portrait");
      case "pointer": return value === (state.coarse ? "coarse" : "fine");
      default: return false;
    }
  };
  const evaluate = (query) => query.split(",").some((alt) => alt.split(/\band\b/).every(term));
  window.matchMedia = (query) => ({
    get matches() {
      return evaluate(query);
    },
    media: query,
    addEventListener: (type, cb) => { if (type === "change") state.listeners.add(cb); },
    removeEventListener: (type, cb) => { if (type === "change") state.listeners.delete(cb); },
  });
  state.fire = () => state.listeners.forEach((cb) => cb({ matches: true }));
  return state;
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

vi.mock("../../components/Visualizer/AudioVisualizer", () => ({ default: () => <div data-testid="mock-visualizer" /> }));
vi.mock("../../components/Instruments/PianoKeyboard", () => ({
  // The stub shows what the page asked of the keyboard: the window it chose.
  default: (props) => <div data-testid="piano-stub" data-across={String(Boolean(props.across))} data-window-start={props.windowStart} data-window-octaves={props.windowOctaves} />,
}));
vi.mock("../../components/Instruments/Fretboard", () => ({ default: (props) => <div data-testid="neck-stub" data-across={String(Boolean(props.across))} /> }));
vi.mock("../../components/Panels/SequencerPanel", () => ({ default: () => <div data-testid="sequencer-stub" /> }));

import React, { Suspense } from "react";
import { render, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { AppProvider } from "../../context/AppContext";
import AppDesktop from "../../AppDesktop";
import { translations } from "../../i18n/translations";
import { A_PRIME_ACCESS } from "../aPrimeAccess";

const T = translations.fr.protoA;
const LAZY_LOAD_TIMEOUT = 10_000;
vi.setConfig({ testTimeout: LAZY_LOAD_TIMEOUT + 5_000 });

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function renderPhone() {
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
  await settle();
  return document.querySelector('[data-prototype="a"]');
}


const fn = (id) => document.querySelector(`[data-fn="${id}"]`);
const all = (id) => document.querySelectorAll(`[data-fn="${id}"]`);
const drawer = () => document.querySelector(".phone-drawer");

afterEach(() => cleanup());

/** Entries A′ shows in the default state of a mode (piano chosen, no panel, no menu). */
function applicable(mode) {
  return A_PRIME_ACCESS.filter((f) => {
    if (f.compactOnly) return true; // nav.aide-reglages: the phone has it too
    if (f.needs === "panel" || f.needs === "drawer") return false;
    // VMU-261: the « Mélodie » row's entries need the real sequencer (stubbed here).
    if (f.needs && f.needs.startsWith("melody")) return false;
    if (f.needs === "dictionary:chord" || f.needs === "dictionary:scale") return false;
    if (f.needs === "studio" && mode !== "studio") return false;
    if (f.needs === "dictionary" && mode !== "dictionary") return false;
    // VMU-124: the band for a single note; the Dictionary opens on a single note.
    if (f.needs === "dictionary:note" && mode !== "dictionary") return false;
    if (f.compactNeeds && f.compactNeeds !== "menu" && f.compactNeeds !== "instrument:piano") return false;
    return true;
  });
}

/** Where e5 puts a function: the phone's header, its stage, or the sheet. */
function placeOf(entry, mode) {
  // VMU-186: in the Studio the piano's octave pair is "Octave des accords", in the
  // selection row of the sheet (e5: "Studio : mi"); in the Dictionary it is the head's.
  if (mode === "studio" && entry.fn.startsWith("jouer.octave-piano-")) return "sheet";
  if (entry.fn === "nav.mode-studio" || entry.fn === "nav.mode-dictionnaire" || entry.fn === "nav.aide-reglages") return "header";
  if (entry.where === "instruments") return "stage";
  return "sheet";
}

const CONTAINER = { header: ".proto-a__header", stage: ".proto-a__stage", sheet: ".phone-drawer" };

// What e5 / the design decided NOT to carry on the phone.
const HIDDEN_ON_PHONE = ["son.visualiseur"];

const root = () => document.querySelector('[data-prototype="a"]');

afterEach(() => {
  view.width = 820;
  view.height = 1180;
  view.listeners.clear();
});

const turn = async (width, height) => {
  view.width = width;
  view.height = height;
  await act(async () => view.fire());
};

describe("VMU-031 lot 5: the tablet page", () => {
  it("is A′ in its tablet variant: stage + the drawer as an always-open column, not the phone", async () => {
    await renderPhone();
    expect(root().classList.contains("proto-a--tablet")).toBe(true);
    expect(root().classList.contains("proto-a--phone")).toBe(false);
    expect(root().getAttribute("data-layout-variant")).toBe("tablet");
    expect(root().getAttribute("data-phone-orientation")).toBe("portrait");
    expect(document.querySelector('[data-s1="stage"]')).not.toBeNull();
    expect(drawer()).not.toBeNull();
    expect(drawer().getAttribute("data-drawer-column")).toBe("always-open");
    // The classic page is not rendered.
    expect(document.querySelector(".main-layout-grid")).toBeNull();
  });

  it("shows ONE instrument on the stage (the piano by default), upright", async () => {
    await renderPhone();
    expect(document.querySelectorAll(".proto-a__instrument")).toHaveLength(1);
    expect(document.querySelectorAll('[data-testid="piano-stub"]')).toHaveLength(1);
    expect(document.querySelector('[data-testid="piano-stub"]').getAttribute("data-across")).toBe("false");
  });

  for (const [label, width, height] of [["upright (820 x 1180)", 820, 1180], ["sideways (1180 x 820)", 1180, 820]]) {
    for (const mode of ["studio", "dictionary"]) {
      it(`${label}, ${mode}: the column holds every entry of the registry exactly once, in the place e5 gives it`, async () => {
        view.width = width;
        view.height = height;
        await renderPhone();
        if (mode === "dictionary") {
          fireEvent.click(document.querySelectorAll(".proto-a__tab")[1]);
          await settle();
        }
        const expected = applicable(mode).filter((f) => !HIDDEN_ON_PHONE.includes(f.fn) && (!f.devOnly || import.meta.env.DEV));
        expect(expected.length).toBeGreaterThan(25);
        const problems = [];
        for (const f of expected) {
          const found = all(f.fn);
          if (found.length !== 1) {
            problems.push(`${f.fn}: ${found.length} in the page`);
            continue;
          }
          const place = placeOf(f, mode);
          if (!found[0].closest(CONTAINER[place])) problems.push(`${f.fn}: not in the ${place}`);
        }
        expect(problems).toEqual([]);
      });
    }
  }

  it("the audio visualiser is not rendered (same as the phone drawer)", async () => {
    await renderPhone();
    expect(all("son.visualiseur")).toHaveLength(0);
  });

  it("the column's settings hold the Guide, the Theory, About, the Assistant, the labels and the language; the header keeps only the tabs and the help button", async () => {
    await renderPhone();
    const settings = drawer().querySelector('[data-s1="phone-settings"]');
    expect(settings).not.toBeNull();
    for (const id of ["aide.guide", "aide.theorie", "aide.a-propos", "nav.studio-harmonie", "nav.noms-notes-eu", "nav.noms-notes-us", "nav.etiquettes-doigts", "nav.degres", "nav.langue"]) {
      expect(settings.querySelector(`[data-fn="${id}"]`), id).not.toBeNull();
    }
    expect(document.querySelector(".proto-a__header").querySelector('[data-fn="nav.studio-harmonie"], [data-fn="nav.noms-notes-eu"]')).toBeNull();
  });

  it("the header's help button reveals the settings in the column — there is no sheet to raise, no menu", async () => {
    await renderPhone();
    fireEvent.click(fn("nav.aide-reglages"));
    await settle();
    expect(drawer().getAttribute("data-drawer-height")).toBe("folded");
    expect(document.querySelector(".proto-a__help-panel")).toBeNull();
    expect(document.activeElement && document.activeElement.id).toBe("phone-settings-title");
  });

  // VMU-262 lot 2 — the column's two views: the band is one tap away, never more scrolling than the tools.
  for (const [label, width, height] of [["upright (820 x 1180)", 820, 1180], ["sideways (1180 x 820)", 1180, 820], ["sideways (1366 x 768)", 1366, 768]]) {
    it(`${label}: the column's head has « Boucle » and « Rythme »; one tap shows the band and the column stays as high as the window`, async () => {
      view.width = width;
      view.height = height;
      await renderPhone();
      const rhythm = fn("nav.tiroir-vue-rhythm");
      const loop = fn("nav.tiroir-vue-loop");
      expect([loop.textContent.trim(), rhythm.textContent.trim()]).toEqual([T.viewLoop, T.viewRhythm]);
      expect(loop.getAttribute("aria-pressed")).toBe("true");
      expect(root().getAttribute("data-drawer-view")).toBe("loop");
      expect(document.querySelector(".math-dock").closest("[hidden]")).not.toBeNull();
      fireEvent.click(rhythm);
      await settle();
      expect(rhythm.getAttribute("aria-pressed")).toBe("true");
      expect(root().getAttribute("data-drawer-view")).toBe("rhythm");
      expect(document.querySelector(".math-dock").closest("[hidden]")).toBeNull();
      expect(drawer().querySelector('[data-s1="transport"]').closest("[hidden]")).not.toBeNull();
      // The column has no sheet to raise: the tap changes the view only.
      expect(drawer().getAttribute("data-drawer-height")).toBe("folded");
      expect(all("composer.recettes")).toHaveLength(1);
      fireEvent.click(loop);
      await settle();
      expect(document.querySelector(".math-dock").closest("[hidden]")).not.toBeNull();
      expect(drawer().querySelector('[data-s1="transport"]').closest("[hidden]")).toBeNull();
    });
  }

  it("the header's help button brings « Boucle » back before it reveals the settings", async () => {
    await renderPhone();
    fireEvent.click(fn("nav.tiroir-vue-rhythm"));
    await settle();
    fireEvent.click(fn("nav.aide-reglages"));
    await settle();
    expect(fn("nav.tiroir-vue-loop").getAttribute("aria-pressed")).toBe("true");
    expect(drawer().querySelector('[data-s1="phone-settings"]').closest("[hidden]")).toBeNull();
    expect(document.activeElement && document.activeElement.id).toBe("phone-settings-title");
  });

  it("keeps the full mode labels and the title (the tablet has room), and no « Plein écran »", async () => {
    await renderPhone();
    expect(fn("nav.mode-dictionnaire").textContent.trim()).toBe(T.tabDictionary);
    expect(all("nav.plein-ecran")).toHaveLength(0);
  });

  it("turning the tablet switches the instrument's orientation live, with no remount and no reset", async () => {
    await renderPhone();
    fireEvent.click(document.querySelectorAll(".proto-a__tab")[1]);
    await settle();
    fireEvent.click(fn("jouer.instrument-tuile-guitar"));
    await settle();
    const node = root();
    const column = drawer();
    expect(root().classList.contains("proto-a--landscape")).toBe(false);
    expect(document.querySelector('[data-testid="neck-stub"]').getAttribute("data-across")).toBe("false");

    await turn(1180, 820);
    expect(root(), "same root node: not remounted").toBe(node);
    expect(drawer(), "same column node").toBe(column);
    expect(root().classList.contains("proto-a--tablet")).toBe(true);
    expect(root().classList.contains("proto-a--landscape")).toBe(true);
    expect(root().getAttribute("data-phone-orientation")).toBe("landscape");
    expect(fn("jouer.instrument-tuile-guitar").getAttribute("aria-pressed")).toBe("true");
    expect(fn("nav.mode-dictionnaire").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector('[data-testid="neck-stub"]').getAttribute("data-across")).toBe("true");

    await turn(820, 1180);
    expect(root()).toBe(node);
    expect(root().classList.contains("proto-a--landscape")).toBe(false);
    expect(root().getAttribute("data-phone-orientation")).toBe("portrait");
    expect(fn("jouer.instrument-tuile-guitar").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector('[data-testid="neck-stub"]').getAttribute("data-across")).toBe("false");
  });
});
