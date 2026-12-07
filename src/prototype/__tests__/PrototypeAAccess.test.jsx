// A′-ACCÈS (brief A-PRIME-ACCES, Gabriel 2026-10-06: "il manque toujours des
// features comme le volume") — every function of the classic design becomes
// reachable in ?prototype=a, reusing the classic components, in a PROVISIONAL
// place (the dock, the column heads and zone B come later).
//
// The whole app is rendered (AppDesktop with ?prototype=a), so what is checked
// is the real wiring, not a stub of it: the same Modal windows as the classic
// page with the same content, the same master-volume state, the real tempo
// owner. Only the three heavy instrument / sequencer components are stubbed,
// and the audio engine is mocked as in the other integration tests.
//
// What is asserted:
//   (a) every data-fn of the shared list (src/prototype/aPrimeAccess.js) is in
//       the page once, visible (jsdom: no hidden / display none);
//   (b) "Instruments & Audio" opens a window holding the seven mixer faders (the
//       master volume and the played instrument are the transport's and the
//       heads', VMU-216); "Math & Rythmes" opens
//       CompositionPanel (Studio) or its Dictionary warning; the Guide, the
//       Theory and About (with the CC BY credit of the piano samples) open;
//       Escape and the close button close each;
//   (c) the tempo can be typed: a click on the number opens a 60-200 field,
//       Enter commits, Escape cancels, 60 and 200 are accepted, 59 and 201 not;
//   (d) the transport's volume reaches the engine (Tone.Destination's ramp,
//       mocked here; the window's duplicate slider is gone, VMU-216);
//   (f) Escape closes the Assistant drawer, but with a window open over it,
//       Escape closes the window only;
//   the audio visualizer is a 60px band right under the transport;
//   no second note-name control next to "Sur les notes".
// The layout (sizes, no scroll, on top) is measured in Chromium by
// scripts/s1_probe.mjs (S1-20): jsdom does no layout.
import { vi, describe, it, expect, afterEach, beforeEach } from "vitest";

vi.hoisted(() => {
  // AppDesktop reads ?prototype=a once, when its module is evaluated.
  window.history.replaceState({}, "", "/?prototype=a");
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

vi.mock("../../components/Visualizer/AudioVisualizer", () => ({
  default: (props) => <div data-testid="mock-visualizer" data-height={props.height} />,
}));
vi.mock("../../components/Instruments/PianoKeyboard", () => ({ default: () => <div data-testid="piano-stub" /> }));
vi.mock("../../components/Instruments/Fretboard", () => ({ default: () => <div data-testid="neck-stub" /> }));
vi.mock("../../components/Panels/SequencerPanel", () => ({ default: () => <div data-testid="sequencer-stub" /> }));

import React, { Suspense } from "react";
import { render, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import * as Tone from "tone";
import { AppProvider } from "../../context/AppContext";
import AppDesktop from "../../AppDesktop";
import { translations } from "../../i18n/translations";
import { A_PRIME_ACCESS } from "../aPrimeAccess";

const FR = translations.fr;

// A′ is a React.lazy chunk (AppDesktop): the first render of this file waits for
// a dynamic import. Alone it takes ~0.3 s; in the full suite (147 files, many
// workers sharing one transform server) it was measured at 0.3-0.5 s and, on a
// busy machine, it can pass the 1 s default of waitFor, leaving the Suspense
// fallback in the page. This is the ONE wait on that chunk, and it is explicit
// and large. It only bounds how long a slow import may take: every real failure
// (a missing data-fn, a window that does not open) is asserted AFTER the page is
// mounted and fails at once, with its own message.
const LAZY_LOAD_TIMEOUT = 10_000;
// The test's own timeout (5 s by default) must outlast that wait, or it would
// cut the wait short with a bare "Test timed out" instead of the message below.
vi.setConfig({ testTimeout: LAZY_LOAD_TIMEOUT + 5_000 });

async function waitForPrototype() {
  await waitFor(() => expect(document.querySelector('[data-prototype="a"]')).not.toBeNull(), {
    timeout: LAZY_LOAD_TIMEOUT,
    onTimeout: (error) =>
      new Error(
        document.querySelector('[data-testid="loading"]')
          ? `A′ is still behind the Suspense fallback after ${LAZY_LOAD_TIMEOUT} ms: its lazy chunk did not resolve.`
          : `A′ ([data-prototype="a"]) is not in the page although the lazy chunk resolved.\n${error.message}`
      ),
  });
  return document.querySelector('[data-prototype="a"]');
}

async function renderApp(search = "?prototype=a") {
  window.history.replaceState({}, "", `/${search}`);
  render(
    <AppProvider>
      <Suspense fallback={<div data-testid="loading" />}>
        <AppDesktop />
      </Suspense>
    </AppProvider>
  );
  return waitForPrototype();
}

const fn = (id) => document.querySelector(`[data-fn="${id}"]`);

/** Visible as far as jsdom can tell (no layout here): in the document, and no
 * ancestor hidden, display: none or visibility: hidden. */
function isVisible(el) {
  if (!el || !el.isConnected) return false;
  for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
    if (node.hidden) return false;
    const cs = window.getComputedStyle(node);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
  }
  return true;
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const escape = () => fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
  window.history.replaceState({}, "", "/?prototype=a");
});

describe("A′-ACCÈS (a): every function of the list is in the page, once, visible", () => {
  it("carries every data-fn of the shared list (the drawer's own once the drawer is open)", async () => {
    await renderApp();
    // compactOnly: the compact page's own (the help menu button), never at the
    // default mock's 2560px and wider; the compact describe below walks it.
    const expected = A_PRIME_ACCESS.filter((f) => !f.compactOnly && !f.needs && (!f.devOnly || import.meta.env.DEV));
    expect(expected.length).toBeGreaterThan(20);
    for (const f of expected) {
      const els = document.querySelectorAll(`[data-fn="${f.fn}"]`);
      expect(els.length, f.fn).toBe(1);
      expect(isVisible(els[0]), f.fn).toBe(true);
    }
  });

  it("carries the drawer's close button once the Assistant drawer is open", async () => {
    await renderApp("?prototype=a&drawer=open");
    for (const f of A_PRIME_ACCESS.filter((x) => x.needs === "drawer")) {
      expect(document.querySelectorAll(`[data-fn="${f.fn}"]`).length, f.fn).toBe(1);
      expect(isVisible(fn(f.fn)), f.fn).toBe(true);
    }
  });

  it("styles the Assistant button as its own (VMU-184), pressed while the drawer is open", async () => {
    await renderApp();
    const btn = fn("nav.studio-harmonie");
    expect(btn.classList.contains("proto-a__assistant")).toBe(true);
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(btn);
    expect(fn("nav.studio-harmonie").classList.contains("is-active")).toBe(true);
    expect(fn("nav.studio-harmonie").getAttribute("aria-pressed")).toBe("true");
  });

  it("has no second note-name control: the header's EU / US toggle is not mounted next to 'Sur les notes'", async () => {
    await renderApp();
    expect(document.querySelector('[data-testid="header-notation-toggle"]')).toBeNull();
    expect(fn("nav.notation")).toBeNull();
    expect(document.querySelectorAll('[role="group"][aria-label="Sur les notes"]')).toHaveLength(1);
  });
});

describe("A′-ACCÈS (b): the classic windows open from A′, with the classic content, and close", () => {
  it("'Instruments & Audio' opens the seven mixer faders without the duplicated controls; Escape and ✕ close it", async () => {
    await renderApp();
    fireEvent.click(fn("son.ouvrir"));
    const modal = document.querySelector(".modal-container");
    expect(modal).not.toBeNull();
    expect(modal.querySelector(".modal-title").textContent).toContain("Instruments & Audio");
    // VMU-216: the master volume and the played-instrument choice are the
    // transport's and the heads' now — the window keeps only the six faders.
    expect(modal.querySelectorAll('input[type="range"][min="-40"][max="0"]')).toHaveLength(0);
    expect(modal.querySelector('[data-testid="select-master-volume"]')).toBeNull();
    expect(modal.querySelector('[data-testid="select-instrument"]')).toBeNull();
    expect(modal.querySelectorAll('input[type="range"][orient="vertical"]')).toHaveLength(7); // VMU-258: + the « Mélodie » fader
    for (const name of ["Kick", "Snare/Clap", "Hi-Hat", "Bass Synth", "Piano", "Guitar"]) {
      expect(modal.textContent, name).toContain(name);
    }
    expect(modal.textContent).toContain("Shell Voicings");
    escape();
    expect(document.querySelector(".modal-container")).toBeNull();

    fireEvent.click(fn("son.ouvrir"));
    fireEvent.click(document.querySelector(".modal-container .modal-close-btn"));
    expect(document.querySelector(".modal-container")).toBeNull();
  });

  it("'Math & Rythmes' is always there in Studio (no transport button), and its Dictionary button opens the warning Modal", async () => {
    await renderApp();
    fireEvent.click(fn("nav.mode-studio"));
    // Studio: the dock is there on arrival — no opener, no ✕, nothing to close.
    const dock = document.querySelector(".math-dock");
    expect(dock).not.toBeNull();
    expect(dock.querySelector("#composition-panel")).not.toBeNull();
    expect(dock.querySelector(".euclidean-svg")).not.toBeNull();
    expect(fn("composer.math-ouvrir")).toBeNull();
    expect(fn("composer.math-fermer")).toBeNull();

    // Dictionary: the transport button stays, and opens the classic Modal with its warning.
    fireEvent.click(fn("nav.mode-dictionnaire"));
    fireEvent.click(fn("composer.math-ouvrir"));
    const modal = document.querySelector(".modal-container");
    expect(modal).not.toBeNull();
    expect(modal.textContent).toContain(FR.dictNoRhythmWarning);
    fireEvent.click(modal.querySelector(".modal-close-btn"));
    expect(document.querySelector(".modal-container")).toBeNull();
  });

  it("'Math & Rythmes' (VMU-195-A) carries one title and a Listen button wired to the main playback", async () => {
    await renderApp();
    fireEvent.click(fn("nav.mode-studio"));
    const dock = document.querySelector(".math-dock");
    // The dock's own title is the only one: no inner header, no second h3.
    expect(dock.querySelectorAll(".math-dock__title")).toHaveLength(1);
    expect(dock.querySelector(".math-dock__title").textContent).toBe(FR.protoA.mathRhythms);
    expect(dock.querySelector("#composition-panel .panel__header")).toBeNull();
    expect(dock.querySelector("#composition-panel h3")).toBeNull();
    // "Listen" is offered, and it starts/stops the main loop (its label follows isPlaying).
    const listen = dock.querySelector('[data-testid="comp-listen"]');
    expect(listen).not.toBeNull();
    expect(listen.textContent).toBe(FR.comp.listen);
    // Starting the loop is asynchronous (the audio engine wakes first).
    fireEvent.click(listen);
    await waitFor(() => expect(dock.querySelector('[data-testid="comp-listen"]').textContent).toBe(FR.comp.stopListen), { timeout: 5000 });
    fireEvent.click(dock.querySelector('[data-testid="comp-listen"]'));
    await waitFor(() => expect(dock.querySelector('[data-testid="comp-listen"]').textContent).toBe(FR.comp.listen), { timeout: 5000 });
  });

  describe("A′-ACCÈS (b bis): the recipes column (VMU-213, part 2)", () => {
    it("is there in the Studio, open by default, holding the advanced section portaled out of the dock", async () => {
      await renderApp();
      const col = document.querySelector(".proto-a__recipes");
      expect(col).not.toBeNull();
      expect(col.getAttribute("data-fn")).toBe("composer.recettes");
      expect(isVisible(col)).toBe(true);
      // The advanced section ("Pour aller plus loin") lives IN the column, open
      // by default, with its four recipes — never inline in the dock. The portal
      // rides a callback ref, so it settles a render after the column mounts.
      await waitFor(() => expect(col.querySelector(".advanced-section")).not.toBeNull());
      await waitFor(() => expect(col.querySelector('[data-testid="comp-advanced-toggle"]').getAttribute("aria-expanded")).toBe("true"));
      expect(col.querySelector('[data-testid="comp-advanced"]')).not.toBeNull();
      expect(col.querySelectorAll('[data-testid^="comp-mode-"]')).toHaveLength(4);
      expect(document.querySelector(".math-dock .advanced-section")).toBeNull();
    });

    it("leaves the dock without the tools: no advanced section and no comp-mode-* inside it", async () => {
      await renderApp();
      const dock = document.querySelector(".math-dock");
      expect(dock.querySelector(".advanced-section")).toBeNull();
      expect(dock.querySelectorAll('[data-testid^="comp-mode-"]')).toHaveLength(0);
    });

    it("does not appear in the Dictionary (Studio only)", async () => {
      await renderApp();
      fireEvent.click(fn("nav.mode-dictionnaire"));
      expect(document.querySelector(".proto-a__recipes")).toBeNull();
      expect(document.querySelector(".math-dock")).toBeNull();
    });

    it("Escape does not remove the dock nor the column", async () => {
      await renderApp();
      fireEvent.click(fn("nav.mode-studio"));
      await waitFor(() => expect(document.querySelector(".proto-a__recipes .advanced-section")).not.toBeNull());
      expect(document.querySelector(".math-dock")).not.toBeNull();

      escape();
      escape();
      expect(document.querySelector(".math-dock")).not.toBeNull();
      expect(document.querySelector(".proto-a__recipes .advanced-section")).not.toBeNull();

      fireEvent.click(fn("son.ouvrir"));
      expect(document.querySelector(".modal-container")).not.toBeNull();
      escape();
      expect(document.querySelector(".modal-container")).toBeNull();
      expect(document.querySelector(".math-dock")).not.toBeNull();
      expect(document.querySelector(".proto-a__recipes .advanced-section")).not.toBeNull();
    });
  });

  it("the Guide opens and Escape closes it", async () => {
    await renderApp();
    fireEvent.click(fn("aide.guide"));
    expect(document.querySelector(".help-modal-overlay")).not.toBeNull();
    escape();
    expect(document.querySelector(".help-modal-overlay")).toBeNull();
  });

  it("the Theory opens and Escape closes it (it used to close by ✖ only)", async () => {
    await renderApp();
    fireEvent.click(fn("aide.theorie"));
    expect(document.querySelector(".theory-modal-content")).not.toBeNull();
    escape();
    expect(document.querySelector(".theory-modal-content")).toBeNull();
    fireEvent.click(fn("aide.theorie"));
    fireEvent.click(document.querySelector(".theory-modal-content .modal-close-btn"));
    expect(document.querySelector(".theory-modal-content")).toBeNull();
  });

  it("About opens with the CC BY credit of the piano samples, and Escape closes it", async () => {
    await renderApp();
    fireEvent.click(fn("aide.a-propos"));
    const credit = [...document.querySelectorAll(".modal-content a")].find((a) => /creativecommons\.org\/licenses\/by\/3\.0/.test(a.getAttribute("href")));
    expect(credit).toBeDefined();
    expect(credit.textContent).toBe(FR.samplesCredit);
    escape();
    expect(document.querySelector(".modal-content")).toBeNull();
  });
});

describe("A′-ACCÈS (c): the tempo can be typed (VMU-181), like the classic badge", () => {
  async function typeTempo(value, key) {
    fireEvent.click(document.querySelector('button[data-fn="jouer.tempo-saisie"]'));
    const input = document.querySelector('input[data-fn="jouer.tempo-saisie"]');
    expect(input, "the number opens a field").not.toBeNull();
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key });
    await tick();
    expect(document.querySelector('input[data-fn="jouer.tempo-saisie"]'), "the field closes").toBeNull();
    return document.querySelector('button[data-fn="jouer.tempo-saisie"]').textContent;
  }

  it("opens a 60-200 number field on a click on the number", async () => {
    await renderApp();
    fireEvent.click(document.querySelector('button[data-fn="jouer.tempo-saisie"]'));
    const input = document.querySelector('input[data-fn="jouer.tempo-saisie"]');
    expect(input.getAttribute("type")).toBe("number");
    expect(input.getAttribute("min")).toBe("60");
    expect(input.getAttribute("max")).toBe("200");
  });

  it("'90' + Enter shows 90; Escape cancels; 60 and 200 are accepted, 59 and 201 are not", async () => {
    await renderApp();
    expect(await typeTempo("90", "Enter")).toBe("90");
    expect(await typeTempo("150", "Escape")).toBe("90");
    expect(await typeTempo("60", "Enter")).toBe("60");
    expect(await typeTempo("59", "Enter")).toBe("60");
    expect(await typeTempo("200", "Enter")).toBe("200");
    expect(await typeTempo("201", "Enter")).toBe("200");
  });
});

describe("A′-ACCÈS (d): the transport's volume reaches the engine", () => {
  it("the slider drives Tone.Destination's ramp (the window's duplicate is gone, VMU-216)", async () => {
    await renderApp();
    const slider = fn("son.volume-general");
    expect(slider.tagName).toBe("INPUT");
    expect(slider.getAttribute("type")).toBe("range");
    expect(slider.getAttribute("min")).toBe("-40");
    expect(slider.getAttribute("max")).toBe("0");
    expect(slider.value).toBe("-12");

    fireEvent.change(slider, { target: { value: "-20" } });
    expect(fn("son.volume-general").value).toBe("-20");
    expect(document.querySelector('[data-s1="transport"]').textContent).toContain("-20 dB");
    const ramp = Tone.Destination.volume.rampTo;
    expect(Number(ramp.mock.calls.at(-1)[0])).toBe(-20);
  });
});

// VMU-194: the slider's fill is painted from --value, the percentage filled
// (-40 dB -> 0 %, 0 dB -> 100 %), read here from the inline style.
describe("A′-ACCÈS (d bis): the volume slider knows how full it is (VMU-194)", () => {
  it("carries --value: 100% at 0 dB and 50% at -20 dB", async () => {
    await renderApp();
    fireEvent.change(fn("son.volume-general"), { target: { value: "0" } });
    expect(fn("son.volume-general").style.getPropertyValue("--value")).toBe("100%");
    fireEvent.change(fn("son.volume-general"), { target: { value: "-20" } });
    expect(fn("son.volume-general").style.getPropertyValue("--value")).toBe("50%");
  });
});

describe("A′-ACCÈS (f): Escape closes the Assistant drawer, like the classic windows", () => {
  it("closes the open drawer", async () => {
    await renderApp("?prototype=a&drawer=open");
    expect(document.querySelector('[data-s1="drawer"]')).not.toBeNull();
    escape();
    expect(document.querySelector('[data-s1="drawer"]')).toBeNull();
  });

  it("with a window open over the drawer, Escape closes the window only, then the drawer", async () => {
    await renderApp("?prototype=a&drawer=open");
    fireEvent.click(fn("son.ouvrir"));
    expect(document.querySelector(".modal-container")).not.toBeNull();
    escape();
    expect(document.querySelector(".modal-container")).toBeNull();
    expect(document.querySelector('[data-s1="drawer"]')).not.toBeNull();
    escape();
    expect(document.querySelector('[data-s1="drawer"]')).toBeNull();
  });

  it("leaves the drawer open when Escape only cancels the tempo field", async () => {
    await renderApp("?prototype=a&drawer=open");
    fireEvent.click(document.querySelector('button[data-fn="jouer.tempo-saisie"]'));
    const input = document.querySelector('input[data-fn="jouer.tempo-saisie"]');
    fireEvent.keyDown(input, { key: "Escape" });
    await tick();
    expect(document.querySelector('[data-s1="drawer"]')).not.toBeNull();
  });
});

describe("A′-ACCÈS: the audio visualizer", () => {
  it("is a 60px band right under the transport, fed by the master analyser", async () => {
    await renderApp();
    const band = fn("son.visualiseur");
    expect(band.previousElementSibling).toBe(document.querySelector('[data-s1="transport"]'));
    const viz = band.querySelector('[data-testid="mock-visualizer"]');
    expect(viz).not.toBeNull();
    expect(viz.getAttribute("data-height")).toBe("60px");
  });
});

describe("A′-ACCÈS (g): the transport's play button marks playback (VMU-197)", () => {
  it("has no is-playing class at rest, and carries it while playback runs", async () => {
    await renderApp();
    expect(fn("jouer.lecture").classList.contains("is-playing")).toBe(false);
    fireEvent.click(fn("jouer.lecture"));
    await waitFor(() => expect(fn("jouer.lecture").classList.contains("is-playing")).toBe(true));
    fireEvent.click(fn("jouer.lecture"));
    await waitFor(() => expect(fn("jouer.lecture").classList.contains("is-playing")).toBe(false));
  });
});

describe("A′ header: the internal subtitle is gone (VMU-188)", () => {
  it("renders no bench subtitle in the header, and no language still carries the key", async () => {
    await renderApp("?prototype=a");
    expect(document.querySelector(".proto-a__title")).not.toBeNull();
    expect(document.querySelector(".proto-a__subtitle")).toBeNull();
    expect(document.body.textContent).not.toMatch(/banc de mesure|measuring bench|bancada de medi|测量台/);
    for (const table of Object.values(translations)) {
      expect(table.protoA).not.toHaveProperty("subtitle");
    }
  });
});

// C-107 (Step 3b, part 4) — the shared list read BELOW 2560 px. There A′ shows
// ONE instrument column (C-104) and the compact header (C-106), so an entry
// carrying `compactNeeds` exists only once its extra state is set: the "Aide et
// réglages" menu open, or its own instrument chosen. `compactOnly` is the
// mirror image: the menu button exists only here (the other tests of this file
// run wide and skip it). window.matchMedia is mocked so the 2560 query does NOT
// match; the setup file's default mock is restored after each test.
const defaultMatchMedia = window.matchMedia;

function mockCompactViewport() {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const countFn = (id) => document.querySelectorAll(`[data-fn="${id}"]`).length;

async function renderCompact(search) {
  mockCompactViewport();
  await renderApp(search);
  await settle();
}

async function press(id) {
  const el = fn(id);
  expect(el, id).not.toBeNull();
  await act(async () => {
    fireEvent.click(el);
  });
  await settle();
}

describe("C-107 (Step 3b, part 4): below 2560 px, the list follows the one column and the help menu", () => {
  afterEach(() => {
    window.matchMedia = defaultMatchMedia;
  });

  const studioEntries = A_PRIME_ACCESS.filter((f) => !f.devOnly && (!f.needs || f.needs === "studio"));
  const dictionaryEntries = A_PRIME_ACCESS.filter((f) => !f.devOnly && f.needs === "dictionary");
  const withNeeds = (entries, needs) => entries.filter((f) => f.compactNeeds === needs);

  function expectPresent(entries) {
    for (const f of entries) {
      expect(countFn(f.fn), f.fn).toBe(1);
      expect(isVisible(fn(f.fn)), f.fn).toBe(true);
    }
  }
  function expectAbsent(entries) {
    for (const f of entries) expect(countFn(f.fn), f.fn).toBe(0);
  }

  it("Studio: the plain entries are there; the menu and instrument ones wait for their state", async () => {
    await renderCompact("?prototype=a");
    // The list really carries the states this test walks: a filter typo, or a
    // compactNeeds dropped from the list, must fail right here.
    expect(A_PRIME_ACCESS.filter((f) => f.compactOnly).map((f) => f.fn)).toEqual(["nav.aide-reglages"]);
    // Four: the fifth menu control is the dev-only Debug, which this test skips.
    expect(withNeeds(studioEntries, "menu").length).toBe(4);
    expect(withNeeds(studioEntries, "instrument:piano").length).toBeGreaterThan(0);
    expect(withNeeds(studioEntries, "instrument:guitar").length).toBeGreaterThan(0);
    expect(withNeeds(studioEntries, "instrument:bass").length).toBeGreaterThan(0);

    expectPresent(studioEntries.filter((f) => !f.compactNeeds));
    // The piano is the Studio's default instrument: its own entries are there.
    expectPresent(withNeeds(studioEntries, "instrument:piano"));
    expectAbsent(withNeeds(studioEntries, "menu"));
    expectAbsent(withNeeds(studioEntries, "instrument:guitar"));
    expectAbsent(withNeeds(studioEntries, "instrument:bass"));

    await press("nav.aide-reglages");
    expectPresent(withNeeds(studioEntries, "menu"));

    await press("jouer.instrument-tuile-guitar");
    expectPresent(withNeeds(studioEntries, "instrument:guitar"));
    await press("jouer.instrument-tuile-bass");
    expectPresent(withNeeds(studioEntries, "instrument:bass"));
  });

  it("Dictionary: the same, for the entries that only exist there", async () => {
    await renderCompact("?prototype=a&scenario=cmaj");
    expect(withNeeds(dictionaryEntries, "instrument:piano").length).toBeGreaterThan(0);
    expect(withNeeds(dictionaryEntries, "instrument:guitar").length).toBeGreaterThan(0);
    expect(withNeeds(dictionaryEntries, "instrument:bass").length).toBeGreaterThan(0);

    expectPresent(dictionaryEntries.filter((f) => !f.compactNeeds));
    expectPresent(withNeeds(dictionaryEntries, "instrument:piano"));
    expectAbsent(withNeeds(dictionaryEntries, "instrument:guitar"));
    expectAbsent(withNeeds(dictionaryEntries, "instrument:bass"));

    // The piano's column is the one the guitar replaces: its own entries leave
    // with it. (The Studio keeps the octave arrows in the selection row, whatever
    // instrument is chosen, so only the Dictionary can say that of them.)
    await press("jouer.instrument-tuile-guitar");
    expectPresent(withNeeds(dictionaryEntries, "instrument:guitar"));
    expectAbsent(withNeeds(dictionaryEntries, "instrument:piano"));

    await press("jouer.instrument-tuile-bass");
    expectPresent(withNeeds(dictionaryEntries, "instrument:bass"));
    expectAbsent(withNeeds(dictionaryEntries, "instrument:guitar"));
  });
});
