import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, renderHook, act } from "@testing-library/react";
import CompositionPanel from "../Intelligence/CompositionPanel";
import { translations } from "../../i18n/translations";
import { useStudioMode } from "../../hooks/useStudioMode";
import { MELODY_ROW_ID } from "../../core/melodyRow";

/**
 * VMU-258 — « Une mélodie qui tourne » sends to the « Mélodie » row by default,
 * with its degree pills live; other recipes keep their destination.
 */

const setup = (txt = translations.fr.comp) => {
  const setters = { setSuggestedBassTrack: vi.fn(), setCustomRhythm: vi.fn(), setCustomDrums: vi.fn(), setCustomMelody: vi.fn() };
  render(<CompositionPanel txt={txt} currentStep={-1} {...setters} />);
  fireEvent.click(screen.getByTestId("comp-advanced-toggle"));
  return setters;
};
const target = () => screen.getByTestId("comp-target").value;
const last = (fn) => fn.mock.calls[fn.mock.calls.length - 1][0];

describe("VMU-258 — the isorhythm's destination", () => {
  it("the phrase offers « Mélodie », after the bass line", () => {
    setup();
    const options = [...screen.getByTestId("comp-target").querySelectorAll("option")].map((o) => [o.value, o.textContent]);
    expect(options.map(([v]) => v)).toEqual(["Kick", "Snare", "Hat", "Bass", "Melody", "Chords"]);
    expect(options[4][1]).toBe("Mélodie");
  });

  it("opens on « Mélodie » with live pills, and its line lands in the row as degrees", () => {
    const { setCustomMelody, setSuggestedBassTrack } = setup();
    expect(target()).toBe("Kick");
    fireEvent.click(screen.getByTestId("comp-mode-iso"));
    expect(target()).toBe("Melody");
    for (const pill of screen.getAllByTestId("comp-iso-degree")) expect(pill.disabled).toBe(false);
    expect(screen.getByTestId("comp-iso-add").disabled).toBe(false);
    expect(screen.getByTestId("comp-iso-hint").textContent).toBe(translations.fr.comp.isoDegreeHint);
    const sent = last(setCustomMelody);
    const pitches = Object.keys(sent.pitchSteps).map(Number).sort((a, b) => a - b).map((i) => sent.pitchSteps[i]);
    expect(pitches.slice(0, 4)).toEqual(["deg:1", "deg:3", "deg:5", "deg:7"]);
    expect(sent.cycleLength).toBe(64);
    expect(setSuggestedBassTrack).not.toHaveBeenCalled();
  });

  it("turned off, gives the phrase back to its drum and empties the row", () => {
    const { setCustomMelody } = setup();
    fireEvent.click(screen.getByTestId("comp-mode-iso"));
    fireEvent.click(screen.getByTestId("comp-mode-iso"));
    expect(target()).toBe("Kick");
    expect(setCustomMelody).toHaveBeenLastCalledWith(null);
  });

  it("keeps the bass when the bass was chosen; other recipes keep their destination", () => {
    setup();
    fireEvent.change(screen.getByTestId("comp-target"), { target: { value: "Bass" } });
    fireEvent.click(screen.getByTestId("comp-mode-iso"));
    expect(target()).toBe("Bass");
    fireEvent.change(screen.getByTestId("comp-target"), { target: { value: "Snare" } });
    fireEvent.click(screen.getByTestId("comp-mode-phasing"));
    expect(target()).toBe("Snare");
    fireEvent.click(screen.getByTestId("comp-mode-poly"));
    expect(target()).toBe("Snare");
  });

  it("a plain phrase sent to « Mélodie » plays the chord's root (degree 1)", () => {
    const { setCustomMelody } = setup();
    fireEvent.change(screen.getByTestId("comp-target"), { target: { value: "Melody" } });
    const sent = last(setCustomMelody);
    expect(Object.values(sent.pitchSteps).every((p) => p === "deg:1")).toBe(true);
    expect(sent.activeSteps).toHaveLength(5);
  });
});

describe("VMU-258 — the Studio's row receives it", () => {
  beforeEach(() => window.localStorage.clear());

  it("setCustomMelody fills the row, is an edit, is undone, and a style change empties it once unlocked", () => {
    const { result } = renderHook(() => useStudioMode());
    const row = () => result.current.timeline.tracks.find((t) => t.id === MELODY_ROW_ID);
    expect(row().steps.every((c) => c === null)).toBe(true);
    expect(result.current.hasEdits).toBe(false);

    act(() => result.current.setCustomMelody({ name: "Melody", activeSteps: [0, 4], pitchSteps: { 0: "deg:1", 4: "deg:3" }, cycleLength: 16 }));
    expect(row().steps[4]).toEqual({ vel: "normal", pitch: "deg:3" });
    expect(row().provenance[0]).toBe("math");
    expect(result.current.hasEdits).toBe(true);

    act(() => result.current.undo());
    expect(row().steps.every((c) => c === null)).toBe(true);
    act(() => result.current.redo());
    expect(row().steps[0]).toEqual({ vel: "normal", pitch: "deg:1" });

    act(() => result.current.toggleLock("melody"));
    act(() => result.current.setCurrentBrickIndex(1));
    expect(row().steps.every((c) => c === null)).toBe(true);
  });
});

describe("VMU-258 — the row shows its label and its degree numbers", () => {
  it("PianoRoll shows a row's label instead of its name, and a degree as its number", async () => {
    const { default: PianoRoll } = await import("../Sequencer/PianoRoll");
    const steps = Array.from({ length: 128 }, (_, i) => (i === 0 ? { vel: "normal", pitch: "deg:3" } : null));
    const { container } = render(
      <PianoRoll tracks={[{ id: MELODY_ROW_ID, name: "Melody", label: "Mélodie", role: "melody", steps }]} totalSteps={64} />,
    );
    expect(container.querySelector(".track-name__label").textContent).toBe("Mélodie");
    expect(container.querySelector(".track-row--melody")).toBeTruthy();
    expect(container.querySelector(".step__pitch-label").textContent).toBe("3");
  });
});
