// VMU-124 - "Accords avec cette note": in the A′ Dictionary, with a single note
// selected, the chords that contain it, each one a button that selects it.
// Same harness as PrototypeASelection.test.jsx (PrototypeA, heavy children stubbed).
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";

vi.mock("../../components/Instruments/PianoKeyboard", () => ({ default: () => <div data-testid="piano-stub" /> }));
vi.mock("../../components/Instruments/Fretboard", () => ({ default: () => <div data-testid="neck-stub" /> }));
vi.mock("../../components/Panels/SequencerPanel", () => ({ default: () => <div data-testid="sequencer-stub" /> }));
vi.mock("../../components/Panels/TheoryLegend", () => ({ default: () => <div data-testid="legend-stub" /> }));
vi.mock("../../utils/debug", () => ({ log: vi.fn() }));

import PrototypeA from "../PrototypeA";
import StudioPanel from "../../components/Panels/StudioPanel";
import DictionaryPanel from "../../components/Panels/DictionaryPanel";
import { AppProvider } from "../../context/AppContext";
import { BRICKS } from "../../core/bricks";
import { NOTES, SCALES, CHORDS } from "../../core/theory";
import { translations } from "../../i18n/translations";
import { A_PRIME_ACCESS } from "../aPrimeAccess";

const noop = () => {};

function renderPage({
  appMode = "studio",
  lang = "fr",
  notation = "eu",
  dictRoot = 0,
  dictType = "chord_major",
  currentBrickIndex = 0,
  setDictRoot = noop,
  setDictType = noop,
  setCurrentBrickIndex = noop,
  withStudioState = true,
} = {}) {
  window.history.replaceState({}, "", "/?prototype=a");
  const studioState = withStudioState ? { currentBrickIndex, setCurrentBrickIndex } : {};
  return render(
    <PrototypeA
      txt={translations[lang]}
      lang={lang}
      notation={notation}
      setNotation={noop}
      appMode={appMode}
      setAppMode={noop}
      isPlaying={false}
      togglePlayback={noop}
      playDictionaryAudio={noop}
      currentBpm={100}
      handleBpmChange={noop}
      metronomeOn={false}
      toggleMetronome={noop}
      showFingerNumbers={false}
      setShowFingerNumbers={noop}
      dictRoot={dictRoot}
      dictType={dictType}
      setDictRoot={setDictRoot}
      setDictType={setDictType}
      {...studioState}
      timeline={[]}
      currentStep={0}
      activeBrick={null}
      chordOctaveOffset={0}
      musicEngineContextValue={{ activeNotes: [], guitarFingering: null, bassFingering: null }}
      playbackContextValue={{}}
      drawerPanel={null}
    />
  ).container;
}


const band = (page) => page.querySelector('[data-fn="dico.accords-note"]');
const chip = (page, root, type) => page.querySelector(`[data-chord="${root}:${type}"]`);

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

describe("VMU-124: the band 'Accords avec cette note'", () => {
  it("shows for the note E: E minor (fondamentale), C major (tierce), A minor (quinte)", () => {
    const page = renderPage({ appMode: "dictionary", dictRoot: 4, dictType: "single_note" });
    const b = band(page);
    expect(b).not.toBeNull();
    expect(b.textContent).toContain(translations.fr.protoA.chordsForNoteLabel);
    expect(chip(page, 4, "chord_minor").textContent).toContain("fondamentale");
    expect(chip(page, 0, "chord_major").textContent).toContain("tierce");
    expect(chip(page, 9, "chord_minor").textContent).toContain("quinte");
    expect(chip(page, 4, "chord_minor").textContent).toContain("Mim");
    expect(chip(page, 0, "chord_major").getAttribute("aria-label")).toContain("tierce majeure");
  });

  it("pressing a chord selects it: root and type, the same two setters as the menus", () => {
    const setDictRoot = vi.fn();
    const setDictType = vi.fn();
    const page = renderPage({ appMode: "dictionary", dictRoot: 4, dictType: "single_note", setDictRoot, setDictType });
    fireEvent.click(chip(page, 0, "chord_major"));
    expect(setDictRoot).toHaveBeenLastCalledWith(0);
    expect(setDictType).toHaveBeenLastCalledWith("chord_major");
  });

  it("is in the A′-ACCÈS list, and is absent for a chord, a scale and the Studio", () => {
    const entry = A_PRIME_ACCESS.find((f) => f.fn === "dico.accords-note");
    expect(entry).toMatchObject({ where: "centre", needs: "dictionary:note" });
    for (const dictType of ["chord_major", "scale_major"]) {
      const page = renderPage({ appMode: "dictionary", dictRoot: 4, dictType });
      expect(band(page), dictType).toBeNull();
      cleanup();
    }
    expect(band(renderPage({ appMode: "studio" }))).toBeNull();
  });

  it("'Tous les accords' reveals more chords; the default is triads and sevenths", () => {
    const page = renderPage({ appMode: "dictionary", dictRoot: 4, dictType: "single_note" });
    const count = () => page.querySelectorAll(".proto-a__chords-for-note-chip").length;
    const before = count();
    expect(chip(page, 2, "chord_add9")).toBeNull();
    expect(chip(page, 11, "chord_sus4")).toBeNull();
    const all = page.querySelector('[data-testid="chords-for-note-all"]');
    expect(all.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(all);
    expect(count()).toBeGreaterThan(before);
    expect(chip(page, 2, "chord_add9")).not.toBeNull();
    expect(all.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(all);
    expect(count()).toBe(before);
  });

  it("names the chords in the page's notation and speaks fr and en", () => {
    const us = renderPage({ appMode: "dictionary", dictRoot: 4, dictType: "single_note", notation: "us" });
    expect(chip(us, 4, "chord_minor").textContent).toContain("Em");
    cleanup();
    const en = renderPage({ appMode: "dictionary", dictRoot: 4, dictType: "single_note", lang: "en", notation: "us" });
    expect(band(en).textContent).toContain(translations.en.protoA.chordsForNoteLabel);
    expect(chip(en, 4, "chord_minor").textContent).toContain("root");
    expect(chip(en, 0, "chord_major").textContent).toContain("third");
    expect(chip(en, 9, "chord_minor").textContent).toContain("fifth");
    expect(chip(en, 5, "chord_maj7").getAttribute("aria-label")).toContain("major seventh");
    for (const lang of ["fr", "en"]) {
      const T = translations[lang].protoA;
      for (const k of ["chordsForNoteLabel", "chordsForNoteAll", "roleRoot", "roleThird", "roleFifth", "roleSeventh", "roleSeventhMajor", "roleSeventhMinor", "roleSeventhDim"]) {
        expect(T[k], `${lang}.${k}`).toBeTruthy();
      }
    }
  });
});
