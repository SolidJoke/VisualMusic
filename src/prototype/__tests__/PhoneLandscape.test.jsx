// VMU-031 lot 4 (phone in landscape) — the drawer's column holds EVERY function
// of A′ too (same registry, same places as PhoneDrawerParity.test.jsx, turned
// sideways), the layout follows the orientation live with no reload, and the
// « Plein écran » button follows its rule (Android only).
//
// vi.hoisted() runs before the imports, so layout.js (read once at load) sees a
// phone held sideways: 844 x 390, landscape. The mock's media queries are live:
// `phone.landscape = false; phone.fire()` turns it upright and tells the
// listeners, as a browser does on rotation.
import { vi, describe, it, expect, afterEach } from "vitest";

const phone = vi.hoisted(() => {
  const state = { landscape: true, listeners: new Set() };
  window.history.replaceState({}, "", "/?prototype=a");
  window.matchMedia = (query) => ({
    get matches() {
      if (query === "(max-width: 767px)") return !state.landscape;
      if (query === "(orientation: landscape) and (max-height: 500px) and (pointer: coarse)") return state.landscape;
      return false;
    },
    media: query,
    addEventListener: (type, cb) => { if (type === "change") state.listeners.add(cb); },
    removeEventListener: (type, cb) => { if (type === "change") state.listeners.delete(cb); },
  });
  state.fire = () => state.listeners.forEach((cb) => cb({ matches: state.landscape }));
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
  // VMU-260: « Notes à viser » is one button in the head on desktop and tablet; on the phone, the selector is in the sheet.
  if (entry.fn === "jouer.notes-a-viser") return "sheet";
  if (entry.where === "instruments") return "stage";
  return "sheet";
}

const CONTAINER = { header: ".proto-a__header", stage: ".proto-a__stage", sheet: ".phone-drawer" };

// What e5 / the design decided NOT to carry on the phone.
const HIDDEN_ON_PHONE = ["son.visualiseur"];

const root = () => document.querySelector('[data-prototype="a"]');

afterEach(() => {
  phone.landscape = true;
  phone.listeners.clear();
  delete document.documentElement.requestFullscreen;
});

describe("VMU-031 lot 4: the phone held sideways", () => {
  it("wears the landscape layout: stage + the drawer as the column, same sheet", async () => {
    await renderPhone();
    expect(root().classList.contains("proto-a--phone")).toBe(true);
    expect(root().classList.contains("proto-a--landscape")).toBe(true);
    expect(root().getAttribute("data-phone-orientation")).toBe("landscape");
    expect(document.querySelector('[data-s1="stage"]')).not.toBeNull();
    expect(drawer()).not.toBeNull();
    // The piano is laid along x, not down the stage.
    expect(document.querySelector('[data-testid="piano-stub"]').getAttribute("data-across")).toBe("true");
  });

  for (const mode of ["studio", "dictionary"]) {
    it(`${mode}: the column holds every entry of the registry exactly once, in the place e5 gives it`, async () => {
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

  it("turning the phone switches the layout live, with no remount and no reset", async () => {
    await renderPhone();
    // A choice made while sideways: the guitar, in the Dictionary.
    fireEvent.click(document.querySelectorAll(".proto-a__tab")[1]);
    await settle();
    fireEvent.click(fn("jouer.instrument-tuile-guitar"));
    await settle();
    const node = root();
    expect(fn("jouer.instrument-tuile-guitar").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector('[data-testid="neck-stub"]').getAttribute("data-across")).toBe("true");

    phone.landscape = false;
    await act(async () => phone.fire());
    expect(root(), "same root node: not remounted").toBe(node);
    expect(root().classList.contains("proto-a--landscape")).toBe(false);
    expect(root().classList.contains("proto-a--phone")).toBe(true);
    expect(root().getAttribute("data-phone-orientation")).toBe("portrait");
    expect(fn("jouer.instrument-tuile-guitar").getAttribute("aria-pressed")).toBe("true");
    expect(fn("nav.mode-dictionnaire").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector('[data-testid="neck-stub"]').getAttribute("data-across")).toBe("false");

    phone.landscape = true;
    await act(async () => phone.fire());
    expect(root().classList.contains("proto-a--landscape")).toBe(true);
    expect(fn("jouer.instrument-tuile-guitar").getAttribute("aria-pressed")).toBe("true");
  });

  describe("« Plein écran »", () => {
    const setUserAgent = (ua, touch = 0) => {
      Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
      Object.defineProperty(window.navigator, "maxTouchPoints", { value: touch, configurable: true });
    };
    const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
    const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

    it("shown once, in the header, where the API exists and the platform is Android", async () => {
      setUserAgent(ANDROID, 5);
      document.documentElement.requestFullscreen = vi.fn(() => Promise.resolve());
      await renderPhone();
      expect(all("nav.plein-ecran")).toHaveLength(1);
      expect(fn("nav.plein-ecran").closest(".proto-a__header")).not.toBeNull();
      expect(fn("nav.plein-ecran").textContent.trim()).toBe(T.fullscreen);
      fireEvent.click(fn("nav.plein-ecran"));
      expect(document.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it("upright, the same single button is in the drawer's settings, not in the header", async () => {
      setUserAgent(ANDROID, 5);
      document.documentElement.requestFullscreen = vi.fn(() => Promise.resolve());
      phone.landscape = false;
      await renderPhone();
      expect(all("nav.plein-ecran")).toHaveLength(1);
      expect(fn("nav.plein-ecran").closest('[data-s1="phone-settings"]')).not.toBeNull();
      expect(fn("nav.plein-ecran").closest(".proto-a__header")).toBeNull();
    });

    it("absent without the element-fullscreen API", async () => {
      setUserAgent(ANDROID, 5);
      await renderPhone();
      expect(all("nav.plein-ecran")).toHaveLength(0);
    });

    it("absent on iOS even where an API is declared", async () => {
      setUserAgent(IPHONE, 5);
      document.documentElement.requestFullscreen = vi.fn(() => Promise.resolve());
      await renderPhone();
      expect(all("nav.plein-ecran")).toHaveLength(0);
    });
  });
});
