// VMU-188 — which page the app shows. src/layout.js owns the choice (see its
// header): A′ by default from 1648 px (C-104; 1648..2559 shows one instrument
// column, 2560 and wider three), the classic page with ?layout=classic, A′
// still under ?prototype=a, the classic page below 1648 px only with ?layout=classic (lot 5). AppDesktop reads the
// choice once, when its module loads, so each case here sets the URL and the
// viewport, then loads a fresh copy of the app.
//
//   (a) no parameter, 3840 px -> A′ (its root, data-s1="center")
//   (b) ?layout=classic -> the classic page
//   (c) ?prototype=a -> A′, even on a window narrower than 1648 px
//   (d) no parameter, 1648 to 2559 px -> A′; 768 to 1647 px -> A′ in its tablet
//       variant (VMU-031 lot 5; ?layout=classic is the way back to the classic page)
//   (e) ?layout=classic&prototype=a -> the classic page
//   (f) pianoOwnsOctave follows the same choice (A′ => true, classic => false),
//       and there is one owner: no source file but src/layout.js reads the
//       layout or prototype parameter.
import { vi, describe, it, expect, afterEach } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Every call of useDictionaryMode is recorded, and the real hook still runs.
// `real` is set by openApp, after the module registry is reset: a mock factory
// that imported the hook itself would keep the AppContext of its first load.
const dictionary = vi.hoisted(() => ({ calls: [], real: null }));

vi.mock("../../hooks/useDictionaryMode", () => ({
  useDictionaryMode: (options) => {
    dictionary.calls.push(options);
    return dictionary.real(options);
  },
}));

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
import { render, cleanup, waitFor, fireEvent } from "@testing-library/react";
import { translations } from "../../i18n/translations";
import {
  choosePage,
  A_PRIME_MIN_WIDTH,
  A_PRIME_QUERY,
  DESKTOP_QUERY,
  PHONE_MAX_WIDTH,
  PHONE_QUERY,
} from "../../layout";

const FR = translations.fr;

// Each case loads the whole app (lazy A′ chunk included): generous limits.
vi.setConfig({ testTimeout: 60_000 });
const LOAD_TIMEOUT = 20_000;

/** matchMedia at a viewport `width`: "(min-width: Npx)" matches when width >= N,
 * "(max-width: Npx)" when width <= N (C-109's phone query). */
function viewport(width) {
  // VMU-031 lot 5: a query may join width terms with "and" (the tablet's range).
  const term = (t) => {
    const min = /^\(min-width:\s*(\d+)px\)$/.exec(t.trim());
    const max = /^\(max-width:\s*(\d+)px\)$/.exec(t.trim());
    return min ? width >= Number(min[1]) : max ? width <= Number(max[1]) : false;
  };
  return vi.fn().mockImplementation((query) => {
    return {
      matches: query.split(/\band\b/).every(term),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
  });
}

/** Sets the URL and the viewport width, loads a fresh copy of the app, and
 * reports which page it shows (A′ root [data-prototype="a"], else the classic
 * root). */
async function openApp(search, width = 3840) {
  cleanup();
  window.history.replaceState({}, "", `/${search}`);
  window.matchMedia = viewport(width);
  dictionary.calls.length = 0;
  vi.resetModules();
  const { AppProvider } = await import("../../context/AppContext");
  dictionary.real = (await vi.importActual("../../hooks/useDictionaryMode")).useDictionaryMode;
  const { default: AppDesktop } = await import("../../AppDesktop");
  render(
    <AppProvider>
      <Suspense fallback={<div data-testid="loading" />}>
        <AppDesktop />
      </Suspense>
    </AppProvider>
  );
  await waitFor(
    () => expect(document.querySelector('[data-prototype="a"], .app-container')).not.toBeNull(),
    { timeout: LOAD_TIMEOUT }
  );
  return {
    page: document.querySelector('[data-prototype="a"]') ? "a" : "classic",
    phone: Boolean(document.querySelector(".proto-a--phone")),
    pianoOwnsOctave: dictionary.calls.at(-1)?.pianoOwnsOctave,
  };
}

afterEach(() => cleanup());

describe("VMU-188: which page the app shows", () => {
  it("(a) no parameter at 3840 px shows A′", async () => {
    const { page } = await openApp("", 3840);
    expect(page).toBe("a");
    expect(document.querySelector('[data-s1="center"]')).not.toBeNull();
  });

  it("(b) ?layout=classic shows the classic page", async () => {
    const { page } = await openApp("?layout=classic", 3840);
    expect(page).toBe("classic");
    expect(document.querySelector('[data-s1="center"]')).toBeNull();
  });

  it("(c) ?prototype=a shows A′, also on a window narrower than 1648 px", async () => {
    const { page } = await openApp("?prototype=a", 1647);
    expect(page).toBe("a");
  });

  it("(d1) no parameter from 1648 to 2559 px shows A′", async () => {
    expect((await openApp("", 1648)).page).toBe("a");
    expect((await openApp("", 2559)).page).toBe("a");
  });

  it("(d2) no parameter from 768 to 1647 px shows A′ (tablet variant); ?layout=classic keeps the classic page there", async () => {
    expect((await openApp("", 1647)).page).toBe("a");
    expect((await openApp("", 768)).page).toBe("a");
    expect((await openApp("?layout=classic", 1647)).page).toBe("classic");
  });

  it("(e) ?layout=classic wins over ?prototype=a", async () => {
    const { page } = await openApp("?layout=classic&prototype=a", 3840);
    expect(page).toBe("classic");
  });

  it("(f) pianoOwnsOctave follows the choice: true on A′, false on the classic page", async () => {
    expect((await openApp("", 3840)).pianoOwnsOctave).toBe(true);
    expect((await openApp("?layout=classic", 3840)).pianoOwnsOctave).toBe(false);
  });

  it("(g) the classic page keeps the Math & Rythmes Modal and never shows the A′ dock", async () => {
    await openApp("?layout=classic", 3840);
    expect(document.querySelector(".math-dock")).toBeNull();
    const mathButton = [...document.querySelectorAll(".sidebar-cta-btn")].find(
      (b) => b.textContent === FR.mathRhythms
    );
    expect(mathButton, "the classic sidebar's Math & Rythmes button").toBeTruthy();
    fireEvent.click(mathButton);
    const modal = document.querySelector(".modal-container");
    expect(modal).not.toBeNull();
    expect(modal.querySelector("#composition-panel")).not.toBeNull();
    expect(modal.querySelector(".euclidean-svg")).not.toBeNull();
    expect(document.querySelector(".math-dock")).toBeNull();
  });

  it("(f) one owner: only src/layout.js reads the layout or prototype parameter", () => {
    // Relative to the working directory: npm test runs from the repository root.
    const srcDir = path.resolve("src");
    const READ = /\.(get|has)\(\s*["'](layout|prototype)["']\s*\)/;
    const readers = [];
    const walk = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "__tests__") walk(full);
          continue;
        }
        if (!/\.(js|jsx|ts|tsx)$/.test(entry.name) || /\.test\./.test(entry.name)) continue;
        if (READ.test(readFileSync(full, "utf8"))) {
          readers.push(path.relative(srcDir, full).split(path.sep).join("/"));
        }
      }
    };
    walk(srcDir);
    expect(readers).toEqual(["layout.js"]);
  });
});

// C-104 (Step 3b): the page's threshold is one constant, 1648 px (C-107). The
// pure rule answers the same at the boundary; DESKTOP_QUERY keeps meaning three
// columns.
describe("C-104: choosePage at the 1648 px threshold", () => {
  it("1647 px -> classic; 1648 and 2559 px -> A′ (2560 keeps A′ too)", () => {
    const at = (width) => choosePage("", width >= A_PRIME_MIN_WIDTH);
    expect(at(1647)).toBe("classic");
    expect(at(1648)).toBe("a");
    expect(at(2559)).toBe("a");
    expect(at(2560)).toBe("a");
  });

  it("keeps the constants: the page at 1648, three columns at 2560", () => {
    expect(A_PRIME_MIN_WIDTH).toBe(1648);
    expect(A_PRIME_QUERY).toBe("(min-width: 1648px)");
    expect(DESKTOP_QUERY).toBe("(min-width: 2560px)");
  });
});

// C-109 (phone, lot 1): A′ is also served below 768 px, in its phone variant.
describe("C-109: choosePage at the phone threshold", () => {
  const at = (width) => choosePage("", width >= A_PRIME_MIN_WIDTH, width <= PHONE_MAX_WIDTH);

  it("767 px -> A′; 768 and 1647 px -> classic by the pure rule (the tablet argument, lot 5, turns them into A′); 1648 px -> A′ (not phone)", () => {
    expect(at(767)).toBe("a");
    expect(at(768)).toBe("classic");
    expect(at(1647)).toBe("classic");
    expect(at(1648)).toBe("a");
  });

  it("keeps the phone constants", () => {
    expect(PHONE_MAX_WIDTH).toBe(767);
    expect(PHONE_QUERY).toBe("(max-width: 767px)");
  });

  it("767 px mounts A′ with proto-a--phone; 768 px mounts A′ in its tablet variant (not phone)", async () => {
    const phone = await openApp("", 767);
    expect(phone.page).toBe("a");
    expect(phone.phone).toBe(true);

    const tablet = await openApp("", 768);
    expect(tablet.page).toBe("a");
    expect(tablet.phone).toBe(false);
    expect(document.querySelector(".proto-a--tablet")).not.toBeNull();
  });

  it("1647 px is the tablet variant; 1648 px is A′ without the phone or tablet variant", async () => {
    expect((await openApp("", 1647)).page).toBe("a");
    expect(document.querySelector(".proto-a--tablet")).not.toBeNull();
    const wide = await openApp("", 1648);
    expect(wide.page).toBe("a");
    expect(wide.phone).toBe(false);
    expect(document.querySelector(".proto-a--tablet")).toBeNull();
  });

  it("?prototype=a on a phone keeps the phone variant; ?layout=classic still wins", async () => {
    const forcedA = await openApp("?prototype=a", 390);
    expect(forcedA.page).toBe("a");
    expect(forcedA.phone).toBe(true);

    const forcedClassic = await openApp("?layout=classic", 390);
    expect(forcedClassic.page).toBe("classic");
    expect(forcedClassic.phone).toBe(false);
  });
});
