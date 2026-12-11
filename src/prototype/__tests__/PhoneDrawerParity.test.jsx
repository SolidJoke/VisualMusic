// VMU-031 lot 3 (phone) — the drawer holds EVERY function of A′, and says so in
// a test: the inventory is src/prototype/aPrimeAccess.js (the registry A′'s
// own access test and the S1-20 probe read), and e5's table « Où va chaque
// fonction » says where each one goes (header: the two mode tabs and the help
// button; stage: the instrument; the sheet: everything else). A function that
// is missing from the phone render — or in the wrong place — fails here.
//
// Same harness as PrototypeAPhone.test.jsx (phone query + ?prototype=a before
// the imports; instrument drawings and the sequencer stubbed).
//
// src/layout.js reads the viewport once, when it loads. vi.hoisted() runs
// before this file's imports, so both the phone query and ?prototype=a are
// already in place when AppDesktop (and layout.js with it) is evaluated.
// Only the instrument drawings and the sequencer are stubbed (jsdom does no
// layout), and the audio engine is mocked as in the other integration tests.
import { vi, describe, it, expect, afterEach } from "vitest";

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

vi.mock("../../components/Visualizer/AudioVisualizer", () => ({ default: () => <div data-testid="mock-visualizer" /> }));
vi.mock("../../components/Instruments/PianoKeyboard", () => ({
  // The stub shows what the page asked of the keyboard: the window it chose.
  default: (props) => <div data-testid="piano-stub" data-window-start={props.windowStart} data-window-octaves={props.windowOctaves} />,
}));
vi.mock("../../components/Instruments/Fretboard", () => ({ default: () => <div data-testid="neck-stub" /> }));
// VMU-261: the sequencer is NOT stubbed here — the « Mélodie » row, « Proposer » and
// the note picker are registry entries (needs "melody*") that only exist in the real one.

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
    // VMU-261: « Mélodie » is a Studio row; « Proposer »'s panel and the note picker are states (tests below).
    if (f.needs === "melody" && mode !== "studio") return false;
    if (f.needs && f.needs.startsWith("melody:")) return false;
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
  // VMU-260: « Notes à viser » is one button in the head on desktop and tablet; on the phone, the selector is in the sheet.
  if (entry.fn === "jouer.notes-a-viser") return "sheet";
  if (entry.where === "instruments") return "stage";
  return "sheet";
}

const CONTAINER = { header: ".proto-a__header", stage: ".proto-a__stage", sheet: ".phone-drawer" };

// What e5 / the design decided NOT to carry on the phone.
const HIDDEN_ON_PHONE = ["son.visualiseur"];

describe("VMU-031 lot 3: the phone render holds every A′ function", () => {
  for (const mode of ["studio", "dictionary"]) {
    it(`${mode}: every entry of the registry is there exactly once, in the place e5 gives it`, async () => {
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

  it("the audio visualiser is hidden on the phone (design decision 6): not rendered at all", async () => {
    await renderPhone();
    expect(all("son.visualiseur")).toHaveLength(0);
    expect(document.querySelector('[data-s1="visualizer"]')).toBeNull();
    expect(document.querySelector('[data-testid="mock-visualizer"]')).toBeNull();
  });

  it("the Guide, the Theory, About and the Assistant open from the sheet's settings", async () => {
    await renderPhone();
    const settings = drawer().querySelector('[data-s1="phone-settings"]');
    expect(settings).not.toBeNull();
    for (const id of ["aide.guide", "aide.theorie", "aide.a-propos", "nav.studio-harmonie", "nav.noms-notes-eu", "nav.noms-notes-us", "nav.etiquettes-doigts", "nav.degres", "nav.langue"]) {
      expect(settings.querySelector(`[data-fn="${id}"]`), id).not.toBeNull();
    }
    // The header keeps no label modes and no Assistant on the phone.
    expect(document.querySelector(".proto-a__header").querySelector('[data-fn="nav.studio-harmonie"], [data-fn="nav.noms-notes-eu"]')).toBeNull();
  });

  it("the header's help button raises the sheet to full (not a menu)", async () => {
    await renderPhone();
    expect(drawer().getAttribute("data-drawer-height")).toBe("folded");
    fireEvent.click(fn("nav.aide-reglages"));
    await settle();
    expect(drawer().getAttribute("data-drawer-height")).toBe("full");
    expect(document.querySelector(".proto-a__help-panel")).toBeNull();
  });

  it("language: ONE segmented FR / EN control, no native select, changes the page's language", async () => {
    await renderPhone();
    const group = fn("nav.langue");
    expect(all("nav.langue")).toHaveLength(1);
    expect(group.getAttribute("role")).toBe("group");
    expect(group.getAttribute("aria-label")).toBe(T.languageGroup);
    const buttons = [...group.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["FR", "EN"]);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    // No <select> and no CustomSelect for the language anywhere in the settings.
    expect(drawer().querySelector('[data-s1="phone-settings"] select')).toBeNull();
    expect(drawer().querySelector('[data-s1="phone-settings"] .header-lang-select')).toBeNull();

    fireEvent.click(buttons[1]);
    await settle();
    const after = [...fn("nav.langue").querySelectorAll("button")];
    expect(after.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    expect(fn("nav.aide-reglages").textContent.trim()).toBe(translations.en.protoA.helpSettings);
  });

  it("no element hidden by an inline style is a native select that the page paints in a header or a field", async () => {
    await renderPhone();
    // The hidden native <select> of every CustomSelect keeps its inline
    // display:none (CustomSelect.jsx): nothing of the page may re-show it.
    const hidden = [...document.querySelectorAll('select[style*="display: none"]')];
    expect(hidden.length).toBeGreaterThan(0);
    for (const el of hidden) expect(getComputedStyle(el).display, "hidden select").toBe("none");
  });
});

// VMU-261 — the « Mélodie » row on the phone, through the same registry: the row,
// its M / S and the button of « Proposer » are there at once (the loop above); the
// panel and the note picker are states, each entry once and inside the sheet — the
// DOM of the drawer: « no new modal over the instrument » (VMU-040).
describe("VMU-261: the « Mélodie » row, « Proposer » and writing by hand are in the sheet, by the registry", () => {
  const entriesOf = (needs) => A_PRIME_ACCESS.filter((f) => f.needs === needs);
  const inSheet = (list) => {
    const problems = [];
    for (const f of list) {
      const found = all(f.fn);
      if (found.length !== 1) problems.push(`${f.fn}: ${found.length} in the page`);
      else if (!found[0].closest(".phone-drawer")) problems.push(`${f.fn}: not in the sheet`);
    }
    return problems;
  };

  it("the registry carries the four states and the row's entries", () => {
    expect(entriesOf("melody").map((f) => f.fn)).toEqual(["composer.melodie", "composer.melodie-muet", "composer.melodie-solo", "composer.melodie-proposer"]);
    expect(entriesOf("melody:propose").length).toBe(7);
    expect(entriesOf("melody:propose-free").map((f) => f.fn)).toEqual(["composer.melodie-densite"]);
    expect(entriesOf("melody:write").length).toBe(6);
  });

  it("the Dictionary has no « Mélodie » row (a Studio row)", async () => {
    await renderPhone();
    fireEvent.click(document.querySelectorAll(".proto-a__tab")[1]);
    await settle();
    for (const f of entriesOf("melody")) expect(all(f.fn), f.fn).toHaveLength(0);
  });

  it("« Proposer » opens inside the sheet (no portal, no window), with every setting of the desktop panel", async () => {
    await renderPhone();
    expect(all("composer.melodie-proposer")).toHaveLength(1);
    // Closed: none of the panel's entries exists.
    for (const f of entriesOf("melody:propose")) expect(all(f.fn), f.fn).toHaveLength(0);
    fireEvent.click(fn("composer.melodie-proposer"));
    await settle();
    expect(inSheet(entriesOf("melody:propose"))).toEqual([]);
    // « Libre » adds the density; it is in the sheet too.
    expect(all("composer.melodie-densite")).toHaveLength(0);
    fireEvent.click(document.querySelector('[data-melody="rhythm-free"]'));
    await settle();
    expect(inSheet(entriesOf("melody:propose-free"))).toEqual([]);
    expect(fn("composer.melodie-proposer-lancer").closest("[data-melody='panel']").closest(".phone-drawer")).not.toBeNull();
  });

  it("a « Mélodie » cell opens its note picker as a bottom sheet of the drawer, with the registry's entries", async () => {
    await renderPhone();
    expect(all("composer.melodie-ecrire")).toHaveLength(0);
    fireEvent.click(document.querySelector('[data-track="melody-row"] [data-write="0"]'));
    await settle();
    expect(inSheet(entriesOf("melody:write"))).toEqual([]);
    const sheet = fn("composer.melodie-ecrire");
    expect(sheet.classList.contains("melody-pick--sheet")).toBe(true);
    expect(sheet.parentElement).toBe(drawer());
  });
});

// VMU-262 lot 2 — the sheet has two views in the Studio, « Boucle » (the loop's tools,
// every entry of the registry but the recipes) and « Rythme » (Math & Rythmes, one tap
// away). One DOM: both views are mounted, the one not shown is `hidden`, so the band
// keeps its state and every data-fn stays in the page exactly once (the first describe).
describe("VMU-262 lot 2: the sheet's two views, « Boucle » and « Rythme »", () => {
  const viewButton = (id) => document.querySelector(`[data-fn="nav.tiroir-vue-${id}"]`);
  const pressed = (id) => viewButton(id).getAttribute("aria-pressed");
  const hiddenIn = (el) => Boolean(el.closest("[hidden]"));
  const tap = async (id) => {
    fireEvent.click(viewButton(id));
    await settle();
  };
  const studioEntries = () =>
    applicable("studio").filter((f) => !HIDDEN_ON_PHONE.includes(f.fn) && (!f.devOnly || import.meta.env.DEV));

  it("the Studio's sheet offers both views, « Boucle » pressed; the Dictionary's sheet has none (it has no band)", async () => {
    await renderPhone();
    const row = drawer().querySelector(".phone-drawer__views");
    expect(row.getAttribute("aria-label")).toBe(T.drawerViews);
    expect([...row.querySelectorAll("button")].map((b) => b.textContent.trim())).toEqual([T.viewLoop, T.viewRhythm]);
    expect([pressed("loop"), pressed("rhythm")]).toEqual(["true", "false"]);
    // The handle is still the one control that raises the sheet.
    expect(all("nav.tiroir-poignee")).toHaveLength(1);
    fireEvent.click(document.querySelectorAll(".proto-a__tab")[1]);
    await settle();
    expect(drawer().querySelector(".phone-drawer__views")).toBeNull();
    expect(all("nav.tiroir-poignee")).toHaveLength(1);
  });

  it("« Rythme » is one tap from the folded sheet: the sheet rises to full, the band shows, the tools step aside; « Boucle » brings them back", async () => {
    await renderPhone();
    expect(drawer().getAttribute("data-drawer-height")).toBe("folded");
    expect(hiddenIn(document.querySelector(".math-dock"))).toBe(true);
    await tap("rhythm");
    expect(drawer().getAttribute("data-drawer-height")).toBe("full");
    expect([pressed("loop"), pressed("rhythm")]).toEqual(["false", "true"]);
    expect(hiddenIn(document.querySelector(".math-dock"))).toBe(false);
    for (const sel of ['[data-s1="transport"]', '[data-s1="sequencer"]', '[data-s1="legend"]', '[data-s1="phone-settings"]']) {
      expect(hiddenIn(document.querySelector(sel)), sel).toBe(true);
    }
    expect(document.querySelector('[data-prototype="a"]').getAttribute("data-drawer-view")).toBe("rhythm");
    // The wheel is the band's first thing in the view (the sentence is under it, CSS order).
    expect(document.querySelector(".math-dock .circle-container")).not.toBeNull();
    await tap("loop");
    expect(drawer().getAttribute("data-drawer-height")).toBe("full");
    expect(hiddenIn(document.querySelector(".math-dock"))).toBe(true);
    for (const sel of ['[data-s1="transport"]', '[data-s1="sequencer"]', '[data-s1="legend"]', '[data-s1="phone-settings"]']) {
      expect(hiddenIn(document.querySelector(sel)), sel).toBe(false);
    }
  });

  it("from the folded sheet « Boucle » raises it to half, and a view button never lowers a sheet that is already up", async () => {
    await renderPhone();
    await tap("loop");
    expect(drawer().getAttribute("data-drawer-height")).toBe("half");
    await tap("rhythm");
    expect(drawer().getAttribute("data-drawer-height")).toBe("half");
    await tap("loop");
    expect(drawer().getAttribute("data-drawer-height")).toBe("half");
  });

  it("the registry, view by view: only the recipes are the band's, and each view hides the other's entries", async () => {
    await renderPhone();
    const sheetEntries = studioEntries().filter((f) => placeOf(f, "studio") === "sheet");
    const inBand = sheetEntries.filter((f) => fn(f.fn)?.closest(".math-dock"));
    expect(inBand.map((f) => f.fn)).toEqual(["composer.recettes"]);
    const inLoop = sheetEntries.filter((f) => !inBand.includes(f));
    expect(inLoop.length).toBeGreaterThan(20);
    // Boucle: the tools show, the band is hidden.
    expect(inLoop.filter((f) => hiddenIn(fn(f.fn))).map((f) => f.fn)).toEqual([]);
    expect(inBand.filter((f) => !hiddenIn(fn(f.fn))).map((f) => f.fn)).toEqual([]);
    // Rythme: the band shows, the tools are hidden — and still in the page, once each.
    await tap("rhythm");
    expect(inBand.filter((f) => hiddenIn(fn(f.fn))).map((f) => f.fn)).toEqual([]);
    expect(inLoop.filter((f) => !hiddenIn(fn(f.fn))).map((f) => f.fn)).toEqual([]);
    expect(sheetEntries.filter((f) => all(f.fn).length !== 1).map((f) => f.fn)).toEqual([]);
    // The header, the stage and the handle never go away with a view.
    for (const f of studioEntries().filter((e) => placeOf(e, "studio") !== "sheet")) {
      expect(hiddenIn(fn(f.fn)), f.fn).toBe(false);
    }
  });

  it("the band is the same component with the same state in both views: a preset and a recipe survive a round trip, and the recipes open in the sheet", async () => {
    await renderPhone();
    await tap("rhythm");
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    fireEvent.click(q("comp-preset-tresillo"));
    await settle();
    expect([q("comp-k-value").textContent, q("comp-n-value").textContent]).toEqual(["3", "8"]);
    // Every recipe opens its settings inside the sheet, in the band.
    for (const [mode, setting] of [["phasing", "comp-slider-shift"], ["iso", "comp-iso-degree"], ["poly", "comp-poly-add"]]) {
      fireEvent.click(q(`comp-mode-${mode}`));
      await settle();
      expect(document.querySelector(`.phone-drawer .math-dock [data-testid="${setting}"]`), `${mode}: ${setting}`).not.toBeNull();
      fireEvent.click(q(`comp-mode-${mode}`)); // off again
      await settle();
    }
    await tap("loop");
    await tap("rhythm");
    expect([q("comp-k-value").textContent, q("comp-n-value").textContent]).toEqual(["3", "8"]);
    expect(document.querySelectorAll(".math-dock")).toHaveLength(1);
  });

  it("each view keeps its own scroll position", async () => {
    await renderPhone();
    const body = drawer().querySelector(".phone-drawer__body");
    await tap("loop");
    body.scrollTop = 321;
    await tap("rhythm");
    expect(body.scrollTop).toBe(0);
    body.scrollTop = 77;
    await tap("loop");
    expect(body.scrollTop).toBe(321);
    await tap("rhythm");
    expect(body.scrollTop).toBe(77);
  });

  it("« Aide et réglages » from the « Rythme » view brings « Boucle » back, with the settings in view", async () => {
    await renderPhone();
    await tap("rhythm");
    expect(hiddenIn(document.querySelector('[data-s1="phone-settings"]'))).toBe(true);
    fireEvent.click(fn("nav.aide-reglages"));
    await settle();
    expect(pressed("loop")).toBe("true");
    expect(hiddenIn(document.querySelector('[data-s1="phone-settings"]'))).toBe(false);
    expect(drawer().getAttribute("data-drawer-height")).toBe("full");
    expect(document.activeElement && document.activeElement.id).toBe("phone-settings-title");
  });

  it("the Dictionary shows no view and the Studio's choice is not lost by a visit to it", async () => {
    await renderPhone();
    await tap("rhythm");
    fireEvent.click(document.querySelectorAll(".proto-a__tab")[1]);
    await settle();
    expect(document.querySelector('[data-prototype="a"]').getAttribute("data-drawer-view")).toBeNull();
    expect(document.querySelector('[data-s1="transport"]').hasAttribute("hidden")).toBe(false);
    fireEvent.click(document.querySelectorAll(".proto-a__tab")[0]);
    await settle();
    expect(pressed("rhythm")).toBe("true");
  });
});
