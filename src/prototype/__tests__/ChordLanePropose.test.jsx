// VMU-127 (lot 2) — the chord row's help with the chords (F10, F11):
// "Proposer" (a new progression each press, applied as one edit, an "Annuler"
// reminder for 5 s), the "Variante" line of a chord (▶ first, then replace)
// and "Renforcer l'arrivée" on the last chord (2-4 chips, ▶, apply, undo).
// The harness holds the list and a history as useStudioMode does.
import React, { useState } from "react";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import ChordLane, { UNDO_REMINDER_MS } from "../ChordLane";
import { translations } from "../../i18n/translations";
import { buildStudioTimeline } from "../../core/timeline";
import { applyEditedChords, progressionFromDoc } from "../../core/progressionEdit";
import { decodeChord } from "../../core/progressionPropose";

const LANGS = ["fr", "en", "pt", "zh"];

function Harness({ initial = null, lang = "fr", onHear = vi.fn() }) {
  const base = buildStudioTimeline({ brickIndex: 0 });
  const [history, setHistory] = useState([initial]);
  const list = history[history.length - 1];
  const timeline = list ? applyEditedChords(base, list) : base;
  const editChords = (operation) => {
    const start = list ?? progressionFromDoc(timeline);
    const next = operation(start);
    if (next !== start) setHistory((h) => [...h, next]);
  };
  const undo = () => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
  return (
    <>
      <ChordLane T={translations[lang].protoA} timeline={timeline} currentStep={-1} isPlaying={false} editedChords={list} editChords={editChords} notation="eu" onHear={onHear} onUndo={undo} />
      <output data-testid="list">{JSON.stringify(list)}</output>
    </>
  );
}

const listNow = () => JSON.parse(screen.getByTestId("list").textContent);
const key = () => buildStudioTimeline({ brickIndex: 0 }).key;
const FOUR = [
  { nns: "1", durationSteps: 16 },
  { nns: "6-", durationSteps: 16 },
  { nns: "2-", durationSteps: 16 },
  { nns: "4", durationSteps: 16 },
];
const chordButton = (i) => document.querySelector(`button[data-chord-index="${i}"]`);

afterEach(() => vi.useRealTimers());

describe("VMU-127 lot 2: Proposer", () => {
  it("applies a progression of the loop's length that starts on the tonic and does not end on it", () => {
    render(<Harness initial={FOUR} />);
    fireEvent.click(screen.getByTestId("chord-propose"));
    const list = listNow();
    expect(list.length).toBe(4);
    expect(decodeChord(key(), list[0].nns).interval).toBe(0);
    expect(decodeChord(key(), list[3].nns).interval).not.toBe(0);
  });

  it("shows an Annuler reminder for 5 s, with the proposed chords as chips; Annuler gives the progression back", () => {
    vi.useFakeTimers();
    render(<Harness initial={FOUR} />);
    fireEvent.click(screen.getByTestId("chord-propose"));
    const reminder = screen.getByTestId("chord-undo-reminder");
    expect(reminder.querySelectorAll(".proto-a__chord-chip").length).toBe(4);
    fireEvent.click(within(reminder).getByTestId("chord-undo"));
    expect(listNow()).toEqual(FOUR);
    expect(screen.queryByTestId("chord-undo-reminder")).toBeNull();

    fireEvent.click(screen.getByTestId("chord-propose"));
    expect(screen.getByTestId("chord-undo-reminder")).toBeTruthy();
    act(() => vi.advanceTimersByTime(UNDO_REMINDER_MS + 10));
    expect(screen.queryByTestId("chord-undo-reminder")).toBeNull();
  });

  // VMU-254: seed 28 draws FOUR itself (1 6- 2- 4), about 1.2 % of the seeds.
  // A press that handed the list back changed nothing: no history entry, no
  // reminder (CI flaked 1 run in 40). A press now always gives a new list.
  it("a press never hands back the progression already in place (seed 28 draws it)", () => {
    vi.useFakeTimers();
    const draws = [28, 28, 29];
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation((buf) => {
      buf[0] = draws.length > 1 ? draws.shift() : draws[0];
      return buf;
    });
    try {
      render(<Harness initial={FOUR} />);
      fireEvent.click(screen.getByTestId("chord-propose"));
      expect(screen.getByTestId("chord-undo-reminder")).toBeTruthy();
      expect(listNow()).not.toEqual(FOUR);
    } finally {
      spy.mockRestore();
    }
  });

  it("the Emprunts toggle is off by default and is a pressed button", () => {
    render(<Harness initial={FOUR} />);
    const toggle = screen.getByTestId("chord-borrow");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("VMU-127 lot 2: Variante", () => {
  it("a chord shows at most two variants, each with ▶ that plays without replacing, and a phrase", () => {
    const onHear = vi.fn();
    render(<Harness initial={FOUR} onHear={onHear} />);
    fireEvent.click(chordButton(0));
    const line = screen.getByTestId("chord-variants");
    const offers = line.querySelectorAll("[data-variant]");
    expect(offers.length).toBeGreaterThan(0);
    expect(offers.length).toBeLessThanOrEqual(2);
    onHear.mockClear();
    fireEvent.click(offers[0].querySelector(".proto-a__btn--square"));
    expect(onHear).toHaveBeenCalledTimes(1);
    expect(listNow()).toEqual(FOUR);
    expect(offers[0].textContent).toContain(translations.fr.protoA.variantWhy.relativeFromMajor);
  });

  it("touching a variant replaces the chord, one undo gives it back", () => {
    render(<Harness initial={FOUR} />);
    fireEvent.click(chordButton(0));
    const offer = screen.getByTestId("chord-variants").querySelector("[data-variant]");
    const nns = offer.getAttribute("data-variant");
    fireEvent.click(offer.querySelector(".proto-a__chord-suggestion"));
    expect(listNow()[0].nns).toBe(nns);
    fireEvent.click(screen.getByTestId("chord-undo"));
    expect(listNow()).toEqual(FOUR);
  });
});

describe("VMU-127 lot 2: Renforcer l'arrivée", () => {
  it("only on the last chord, 2 to 4 chips", () => {
    render(<Harness initial={FOUR} />);
    fireEvent.click(chordButton(1));
    expect(screen.queryByTestId("chord-cadences")).toBeNull();
    fireEvent.click(chordButton(3));
    const chips = screen.getByTestId("chord-cadences").querySelectorAll("[data-cadence]");
    expect(chips.length).toBeGreaterThanOrEqual(2);
    expect(chips.length).toBeLessThanOrEqual(4);
  });

  it("▶ plays the new chords then the arrival; ii–V applies as two half-measure blocks, undo restores", () => {
    vi.useFakeTimers();
    const onHear = vi.fn();
    render(<Harness initial={FOUR} onHear={onHear} />);
    fireEvent.click(chordButton(3));
    const chip = screen.getByTestId("chord-cadences").querySelector('[data-cadence="turnaround"]');
    onHear.mockClear();
    fireEvent.click(chip.querySelector(".proto-a__btn--square"));
    act(() => vi.advanceTimersByTime(3000));
    expect(onHear).toHaveBeenCalledTimes(3); // ii7, V7, then the first chord
    expect(listNow()).toEqual(FOUR);
    fireEvent.click(chip.querySelector(".proto-a__chord-suggestion"));
    expect(listNow().map((c) => c.durationSteps)).toEqual([16, 16, 16, 8, 8]);
    const halves = [...document.querySelectorAll("button[data-chord-index]")].slice(3, 5);
    expect(halves.map((b) => b.style.gridColumn)).toEqual(["7 / span 1", "8 / span 1"]);
    fireEvent.click(screen.getByTestId("chord-undo"));
    expect(listNow()).toEqual(FOUR);
  });
});

describe("VMU-127 lot 2: words", () => {
  it("every language has the new words", () => {
    for (const lang of LANGS) {
      const T = translations[lang].protoA;
      for (const k of ["proposeGroup", "proposeButton", "proposeHint", "borrowToggle", "borrowHint", "proposeDone", "variantDone", "cadenceDone", "undoAction", "previewAria", "variantLabel", "variantReplace", "cadenceLabel", "cadenceApply"]) {
        expect(typeof T[k], `${lang}.${k}`).toBe("string");
      }
      for (const kind of ["dominant", "turnaround", "secondary", "minorFour"]) expect(T.cadence[kind].label && T.cadence[kind].why).toBeTruthy();
      expect(Object.keys(T.variantWhy).sort()).toEqual(["mediant", "relativeFromMajor", "relativeFromMinor"]);
    }
  });
});
