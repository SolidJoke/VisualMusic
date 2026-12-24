// VMU-205 — « Où commencer ? »: shown at first in the Studio, gone after a
// playback started by the button or by the keyboard, never back (remount),
// no crash when storage throws, absent in the Dictionary.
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
import { cleanup, fireEvent, act } from "@testing-library/react";
import { renderAPrime, fn } from "../../__tests__/aPrimeHarness";
import { START_HINT_KEY } from "../../hooks/useStartHint";
import { translations } from "../../i18n/translations";

const TEXT = translations.fr.protoA.startHint;
const hint = () => document.querySelector('[data-testid="start-hint"]');
/** Drawn and visible: the spent line keeps its room, invisible and unread. */
const visible = () => Boolean(hint()) && !hint().classList.contains("is-spent");
const play = () => act(async () => { fireEvent.click(fn("jouer.lecture")); });
const space = () => act(async () => { fireEvent.keyDown(window, { key: " ", code: "Space" }); });

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("VMU-205 — « Où commencer ? »", () => {
  it("is shown at first in the Studio, takes no focus, and its button opens the Guide", async () => {
    await renderAPrime();
    expect(visible()).toBe(true);
    expect(hint().textContent).toContain(TEXT);
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(document.querySelector('[data-testid="start-hint-guide"]'));
    expect(document.querySelector(".help-modal-overlay")).not.toBeNull();
  });

  it.each([["the button", play], ["the keyboard", space]])("goes after a playback started by %s, and is still gone after a remount", async (_, start) => {
    const view = await renderAPrime();
    await start();
    expect(visible()).toBe(false);
    expect(hint().getAttribute("aria-hidden")).toBe("true");
    await start(); // stop: it does not come back
    expect(visible()).toBe(false);
    expect(window.localStorage.getItem(START_HINT_KEY)).toBe("played");
    view.unmount();
    await renderAPrime();
    expect(hint()).toBeNull();
  });

  it("keeps its room through play and stop, and releases it at the next Studio / Dictionary switch", async () => {
    await renderAPrime();
    await play();
    await play();
    expect(visible()).toBe(false);
    expect(hint()).not.toBeNull(); // spent: the room is still there
    fireEvent.click(fn("nav.mode-dictionnaire"));
    fireEvent.click(fn("nav.mode-studio"));
    expect(hint()).toBeNull();
  });

  it("does not crash when storage throws, and goes for the visit", async () => {
    const refuse = () => { throw new Error("refused"); };
    const spies = ["getItem", "setItem"].map((m) => vi.spyOn(Storage.prototype, m).mockImplementation(refuse));
    try {
      await renderAPrime();
      expect(visible()).toBe(true);
      await play();
      expect(visible()).toBe(false);
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });

  it("is absent in the Dictionary", async () => {
    await renderAPrime();
    fireEvent.click(fn("nav.mode-dictionnaire"));
    expect(hint()).toBeNull();
  });
});
