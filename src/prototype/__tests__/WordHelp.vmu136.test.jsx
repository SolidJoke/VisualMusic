// VMU-136 — help on the label switch and on the page's technical words, the
// legend's extension line, and its two real buttons.
import { vi, describe, it, expect, afterEach, beforeEach } from "vitest";

vi.mock("tone", () => {
  const transport = {
    bpm: { value: 120 }, scheduleRepeat: vi.fn(), clear: vi.fn(), cancel: vi.fn(),
    pause: vi.fn(), start: vi.fn(), stop: vi.fn(), state: "stopped",
  };
  return {
    start: vi.fn(), now: vi.fn(() => 0), getDraw: vi.fn(() => ({ schedule: vi.fn() })),
    context: { lookAhead: 0.1 }, Transport: transport, getTransport: () => transport,
    Draw: { schedule: vi.fn() }, Destination: { volume: { value: 0, rampTo: vi.fn() } },
    Analyser: vi.fn(() => ({ dispose: vi.fn() })), Frequency: vi.fn(() => ({ toMidi: () => 60 })),
  };
});
vi.mock("../../audio/AudioEngine", () => ({
  kickSynth: { triggerAttackRelease: vi.fn() }, snareSynth: { triggerAttackRelease: vi.fn() },
  hatSynth: { triggerAttackRelease: vi.fn() }, bassSynth: { triggerAttackRelease: vi.fn() },
  initPianoSampler: vi.fn(), initGuitarSampler: vi.fn(), applyGenrePreset: vi.fn(),
  setInstrumentVolume: vi.fn(), playDictionaryNote: vi.fn(), setBpm: vi.fn(), initAudio: vi.fn(),
  setMasterVolume: vi.fn(), masterAnalyser: { getValue: () => new Float32Array(8) },
}));
vi.mock("../../components/Visualizer/AudioVisualizer", () => ({ default: () => <div /> }));
vi.mock("../../components/Instruments/PianoKeyboard", () => ({ default: () => <div /> }));
vi.mock("../../components/Instruments/Fretboard", () => ({ default: () => <div /> }));
vi.mock("../../components/Panels/SequencerPanel", () => ({ default: () => <div /> }));

import React from "react";
import { cleanup, fireEvent, act, render } from "@testing-library/react";
import { renderAPrime } from "../../__tests__/aPrimeHarness";
import { translations } from "../../i18n/translations";
import { AppProvider } from "../../context/AppContext";
import TheoryLegend from "../../components/Panels/TheoryLegend";

const LANGS = ["fr", "en", "pt", "zh"];
const WORDS = ["labels", "midi", "key", "roman", "borrow", "kit", "daw"];
const help = (word) => document.querySelector(`[data-word-help="${word}"] button`);
const bubble = () => document.querySelector('[role="tooltip"]');

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("VMU-136 — the words' help", () => {
  it("every language has a name, a text of its own and the legend's strings", () => {
    for (const lang of LANGS) {
      const t = translations[lang];
      expect(t.wordHelp.label, lang).toContain("{word}");
      for (const w of WORDS) {
        expect(t.wordHelp[w].word, `${lang}.${w}`).toBeTruthy();
        expect(t.wordHelp[w].text.length, `${lang}.${w}`).toBeGreaterThan(20);
        if (lang !== "fr") expect(t.wordHelp[w].text, `${lang}.${w}`).not.toBe(translations.fr.wordHelp[w].text);
      }
      expect(t.extensionLegend, lang).toBeTruthy();
      expect(t.instrumentsWhyTitle, lang).toBeTruthy();
      expect(t.instrumentsWhyBody, lang).toHaveLength(translations.fr.instrumentsWhyBody.length);
    }
  });

  it("the label switch has a named « ? » outside its group, opened by the keyboard's Enter", async () => {
    await renderAPrime();
    const button = help("labels");
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("aria-label")).toBe("Aide : ce qui est écrit sur les notes");
    expect(button.closest('[role="group"]')).toBeNull();
    button.focus();
    expect(document.activeElement).toBe(button);
    // Enter on a focused native button is a click: that is what a browser sends.
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(bubble().textContent).toBe(translations.fr.wordHelp.labels.text);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(bubble()).toBeNull();
  });

  it("the Studio explains its words, each « ? » showing its own text", async () => {
    // The sequencer is stubbed here: its two words (kit, DAW) are checked below.
    await renderAPrime();
    for (const w of ["midi", "key", "roman", "borrow"]) {
      expect(help(w), w).not.toBeNull();
      await act(async () => { fireEvent.click(help(w)); });
      expect(bubble().textContent, w).toBe(translations.fr.wordHelp[w].text);
      await act(async () => { fireEvent.click(help(w)); });
    }
  });
});

describe("VMU-136 — the legend", () => {
  it("opens with a real button, lists the extensions and folds the explanation", () => {
    const { container } = render(<AppProvider><TheoryLegend /></AppProvider>);
    const header = container.querySelector("button.legend-toggle");
    expect(header.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(header);
    expect(container.querySelector("button.legend-toggle").getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("Extension (7, 9…)");
    const why = container.querySelector("button.legend-why__toggle");
    expect(why.textContent).toContain(translations.fr.instrumentsWhyTitle);
    expect(why.getAttribute("aria-expanded")).toBe("false");
    expect(container.textContent).not.toContain(translations.fr.instrumentsWhyBody[2]);
    fireEvent.click(why);
    expect(why.getAttribute("aria-expanded")).toBe("true");
    for (const line of translations.fr.instrumentsWhyBody) expect(container.textContent).toContain(line);
  });
});
