// VMU-188, rewritten by VMU-191 — which page the app shows. There is ONE page,
// A′, at every width (the classic page and ?layout=classic are gone); src/layout.js
// owns which VARIANT of it a viewport gets (see its header): the desktop layout
// from 1648 px (C-104; 1648..2559 shows one instrument column, 2560 and wider
// three), the tablet variant 768..1647 px (VMU-031 lot 5), the phone variant below
// 768 px or landscape, short and touch (lots 1 and 4). ?prototype=a is an alias
// kept for bookmarks, the S1 probe and the A′ tests: the compact A′ page at any
// width. AppDesktop reads the choice once, when its module loads, so each case
// here sets the URL and the viewport, then loads a fresh copy of the app.
//
//   (a) no parameter, 3840 px -> A′ (its root, data-s1="center")
//   (b) an old ?layout=classic URL opens A′ too (at 3840, 1647 and 390 px)
//   (c) ?prototype=a -> A′, even on a window narrower than 1648 px
//   (d) no parameter, 1648 to 2559 px -> A′; 768 to 1647 px -> A′ in its tablet variant
//   (e) pianoOwnsOctave is true (the piano owns its octave on A′)
//   (f) there is one owner: no source file but src/layout.js reads the layout or
//       prototype parameter.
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
import { render, cleanup, waitFor } from "@testing-library/react";
import {
  A_PRIME_MIN_WIDTH,
  DESKTOP_QUERY,
  PHONE_MAX_WIDTH,
  PHONE_QUERY,
} from "../../layout";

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
 * reports which variant of A′ it shows. */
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
    () => expect(document.querySelector('[data-prototype="a"]')).not.toBeNull(),
    { timeout: LOAD_TIMEOUT }
  );
  return {
    page: document.querySelector('[data-prototype="a"]') ? "a" : "none",
    phone: Boolean(document.querySelector(".proto-a--phone")),
    pianoOwnsOctave: dictionary.calls.at(-1)?.pianoOwnsOctave,
  };
}

afterEach(() => cleanup());

describe("VMU-191: which page the app shows", () => {
  it("(a) no parameter at 3840 px shows A′", async () => {
    const { page } = await openApp("", 3840);
    expect(page).toBe("a");
    expect(document.querySelector('[data-s1="center"]')).not.toBeNull();
  });

  it("(b) an old ?layout=classic URL opens A′, at 3840, 1647 and 390 px", async () => {
    expect((await openApp("?layout=classic", 3840)).page).toBe("a");
    expect(document.querySelector('[data-s1="center"]')).not.toBeNull();
    expect((await openApp("?layout=classic", 1647)).page).toBe("a");
    expect(document.querySelector(".proto-a--tablet")).not.toBeNull();
    const phone = await openApp("?layout=classic", 390);
    expect(phone.page).toBe("a");
    expect(phone.phone).toBe(true);
  });

  it("(c) ?prototype=a shows A′, also on a window narrower than 1648 px", async () => {
    const { page } = await openApp("?prototype=a", 1647);
    expect(page).toBe("a");
    expect(document.querySelector(".proto-a--tablet")).toBeNull();
  });

  it("(d) no parameter shows A′ from 1648 to 2559 px, and its tablet variant from 768 to 1647 px", async () => {
    expect((await openApp("", 1648)).page).toBe("a");
    expect((await openApp("", 2559)).page).toBe("a");
    expect((await openApp("", 1647)).page).toBe("a");
    expect(document.querySelector(".proto-a--tablet")).not.toBeNull();
    expect((await openApp("", 768)).page).toBe("a");
    expect(document.querySelector(".proto-a--tablet")).not.toBeNull();
  });

  it("(e) pianoOwnsOctave is true on every URL", async () => {
    expect((await openApp("", 3840)).pianoOwnsOctave).toBe(true);
    expect((await openApp("?layout=classic", 3840)).pianoOwnsOctave).toBe(true);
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

  it("(g) the layout parameter is not read at all any more (only prototype)", () => {
    const text = readFileSync(path.resolve("src/layout.js"), "utf8");
    expect(text).not.toMatch(/\.(get|has)\(\s*["']layout["']\s*\)/);
  });
});

// C-104: the page's threshold is one constant, 1648 px (C-107); DESKTOP_QUERY keeps
// meaning three columns.
describe("C-104: the constants", () => {
  it("keeps the constants: the desktop layout at 1648, three columns at 2560", () => {
    expect(A_PRIME_MIN_WIDTH).toBe(1648);
    expect(DESKTOP_QUERY).toBe("(min-width: 2560px)");
  });
});

// C-109 (phone, lot 1): A′ below 768 px wears its phone variant.
describe("C-109: the phone threshold", () => {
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

  it("?prototype=a on a phone keeps the phone variant", async () => {
    const forcedA = await openApp("?prototype=a", 390);
    expect(forcedA.page).toBe("a");
    expect(forcedA.phone).toBe(true);
  });
});
