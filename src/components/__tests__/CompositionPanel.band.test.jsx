import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CompositionPanel from "../Intelligence/CompositionPanel";
import { generateEuclideanRhythm, EUCLIDEAN_PRESETS } from "../../core/compositionEngine";
import { translations } from "../../i18n/translations";

// VMU-262 (lot 1): every tool still works from the Studio's band (`recipesInBand`,
// the recipes are pills, no fold): « Essayer », the sentence's « joués par »,
// two copies that slide, a melody that spins (to the « Mélodie » row), stacked
// rhythms. (« Caler sur une mesure »: CompositionPanel.fit.test.jsx.)

const setup = (extra = {}) => {
  const fns = {
    setSuggestedBassTrack: vi.fn(),
    setCustomRhythm: vi.fn(),
    setCustomDrums: vi.fn(),
    setCustomMelody: vi.fn(),
  };
  render(
    <CompositionPanel
      activeTracks={{ drums: [], melody: [], progression: ["I"], rhythm: [0] }}
      currentStep={-1}
      txt={translations.fr.comp}
      recipesInBand
      {...fns}
      {...extra}
    />
  );
  return fns;
};

const drums = (setCustomDrums) => setCustomDrums.mock.calls[setCustomDrums.mock.calls.length - 1][0]({});
const lastCall = (fn) => fn.mock.calls[fn.mock.calls.length - 1][0];

describe("every tool works from the band (VMU-262)", () => {
  it("« Essayer » sets the three numbers and sends the preset's pattern to the kick", () => {
    const { setCustomDrums } = setup();
    fireEvent.click(screen.getByTestId("comp-preset-tresillo"));
    const { n, k } = EUCLIDEAN_PRESETS.tresillo;
    expect(screen.getByTestId("comp-n-value").textContent).toBe(String(n));
    expect(screen.getByTestId("comp-k-value").textContent).toBe(String(k));
    const sent = drums(setCustomDrums).Kick;
    expect(sent.cycleLength).toBe(n);
    expect(sent.activeSteps).toEqual(generateEuclideanRhythm(n, k, 0).indices);
  });

  it("two copies that slide: the copy sounds on its own drum, off again gives it back", () => {
    const { setCustomDrums } = setup();
    fireEvent.click(screen.getByTestId("comp-mode-phasing"));
    fireEvent.change(screen.getByTestId("comp-slider-shift"), { target: { value: "3" } });
    const both = drums(setCustomDrums);
    expect(Object.keys(both).sort()).toEqual(["Kick", "Snare"]);
    expect(both.Snare.activeSteps).not.toEqual(both.Kick.activeSteps);
    fireEvent.click(screen.getByTestId("comp-mode-phasing"));
    expect(Object.keys(drums(setCustomDrums))).not.toContain("Snare");
  });

  it("a melody that spins goes to the « Mélodie » row, in degrees, and its pills edit the line", () => {
    const { setCustomMelody } = setup();
    fireEvent.click(screen.getByTestId("comp-mode-iso"));
    expect(screen.getByTestId("comp-target").value).toBe("Melody");
    const first = lastCall(setCustomMelody);
    expect(first.name).toBe("Melody");
    expect(Object.values(first.pitchSteps).every((p) => String(p).startsWith("deg:"))).toBe(true);
    const pills = screen.getAllByTestId("comp-iso-degree");
    expect(pills).toHaveLength(4);
    fireEvent.click(pills[3]); // remove the 4th degree
    expect(screen.getAllByTestId("comp-iso-degree")).toHaveLength(3);
    // Off again: the row is emptied and the phrase goes back to where it was.
    fireEvent.click(screen.getByTestId("comp-mode-iso"));
    expect(setCustomMelody.mock.calls[setCustomMelody.mock.calls.length - 1][0]).toBeNull();
    expect(screen.getByTestId("comp-target").value).toBe("Kick");
  });

  it("stacked rhythms: the sum is sent to the kick and the voices can be added and removed", () => {
    const { setCustomDrums } = setup();
    fireEvent.click(screen.getByTestId("comp-mode-poly"));
    expect(screen.getByText("Rythme 1 · 3 coups")).toBeTruthy();
    expect(screen.getByText("Rythme 2 · 4 coups")).toBeTruthy();
    const sent = drums(setCustomDrums).Kick;
    expect(sent.activeSteps.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId("comp-poly-add"));
    expect(screen.getByText("Rythme 3 · 3 coups")).toBeTruthy();
    expect(screen.getByTestId("comp-balance-word")).toBeTruthy();
  });

  it("the footer still sends, listens and gives the style's rhythm back", () => {
    const togglePlayback = vi.fn();
    const { setCustomDrums, setCustomMelody, setSuggestedBassTrack, setCustomRhythm } = setup({ togglePlayback });
    fireEvent.click(screen.getByTestId("comp-listen"));
    expect(togglePlayback).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("comp-send"));
    expect(setCustomDrums).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("comp-reset"));
    expect(setCustomDrums).toHaveBeenLastCalledWith(null);
    expect(setCustomMelody).toHaveBeenLastCalledWith(null);
    expect(setSuggestedBassTrack).toHaveBeenLastCalledWith(null);
    expect(setCustomRhythm).toHaveBeenLastCalledWith(null);
  });
});
