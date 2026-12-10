import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CompositionPanel from "../Intelligence/CompositionPanel";
import { forcedRealignment, generateEuclideanRhythm } from "../../core/compositionEngine";
import { translations } from "../../i18n/translations";

// VMU-262 (lot 1): « Caler sur une mesure » is a choice of the sentence, no
// longer a recipe: a pill after « joués par », and, once on, the length of the
// bar as a − / + inside the sentence. What it does has not changed: the pattern
// is cut to that length and starts again, and that is what is sent.

const props = (setters = {}) => ({
  activeTracks: { drums: [], melody: [], progression: ["I"], rhythm: [0] },
  setSuggestedBassTrack: vi.fn(),
  setCustomRhythm: vi.fn(),
  setCustomDrums: vi.fn(),
  currentStep: -1,
  txt: translations.fr.comp,
  ...setters,
});

const lastKick = (setCustomDrums) =>
  setCustomDrums.mock.calls[setCustomDrums.mock.calls.length - 1][0]({}).Kick;

describe("« Caler sur une mesure » in the sentence (VMU-262)", () => {
  it("is off at the start and shows no length", () => {
    render(<CompositionPanel {...props()} />);
    const pill = screen.getByTestId("comp-mode-mesh");
    expect(pill.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("comp-phrase").contains(pill)).toBe(true);
    expect(screen.queryByTestId("comp-realign-section")).toBeNull();
    expect(screen.queryByTestId("comp-bound-value")).toBeNull();
  });

  it("turned on, shows the bar's length (16) in the sentence, and sends the pattern cut to it", () => {
    const setCustomDrums = vi.fn();
    render(<CompositionPanel {...props({ setCustomDrums })} />);
    fireEvent.click(screen.getByTestId("comp-mode-mesh"));
    const section = screen.getByTestId("comp-realign-section");
    expect(screen.getByTestId("comp-phrase").contains(section)).toBe(true);
    expect(screen.getByTestId("comp-bound-value").textContent).toBe("16");

    for (let i = 0; i < 4; i += 1) fireEvent.click(screen.getByTestId("comp-bound-minus")); // 16 -> 12
    const expected = forcedRealignment(generateEuclideanRhythm(16, 5, 0).pattern, 12);
    expect(lastKick(setCustomDrums)).toEqual({
      activeSteps: expected.flatMap((v, i) => (v === 1 ? [i] : [])),
      cycleLength: 12,
    });
  });

  it("the length stays between 8 and 64", () => {
    render(<CompositionPanel {...props()} />);
    fireEvent.click(screen.getByTestId("comp-mode-mesh"));
    for (let i = 0; i < 12; i += 1) fireEvent.click(screen.getByTestId("comp-bound-minus"));
    expect(screen.getByTestId("comp-bound-value").textContent).toBe("8");
    expect(screen.getByTestId("comp-bound-minus").hasAttribute("disabled")).toBe(true);
    for (let i = 0; i < 60; i += 1) fireEvent.click(screen.getByTestId("comp-bound-plus"));
    expect(screen.getByTestId("comp-bound-value").textContent).toBe("64");
    expect(screen.getByTestId("comp-bound-plus").hasAttribute("disabled")).toBe(true);
  });

  it("turning it off sends the plain pattern again, and the wheel follows the cut meanwhile", () => {
    const setCustomDrums = vi.fn();
    const { container } = render(<CompositionPanel {...props({ setCustomDrums })} />);
    fireEvent.click(screen.getByTestId("comp-mode-mesh"));
    for (let i = 0; i < 8; i += 1) fireEvent.click(screen.getByTestId("comp-bound-minus")); // -> 8
    expect(container.querySelectorAll(".euclidean-node")).toHaveLength(8);
    fireEvent.click(screen.getByTestId("comp-mode-mesh"));
    expect(screen.queryByTestId("comp-realign-section")).toBeNull();
    expect(container.querySelectorAll(".euclidean-node")).toHaveLength(16);
    expect(lastKick(setCustomDrums).cycleLength).toBe(16);
  });

  it("is one at a time with the recipes, both ways", () => {
    render(<CompositionPanel {...props({ recipesInBand: true })} />);
    fireEvent.click(screen.getByTestId("comp-mode-mesh"));
    fireEvent.click(screen.getByTestId("comp-mode-poly"));
    expect(screen.getByTestId("comp-mode-mesh").getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByTestId("comp-realign-section")).toBeNull();
    fireEvent.click(screen.getByTestId("comp-mode-mesh"));
    expect(screen.getByTestId("comp-mode-poly").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("comp-realign-section")).toBeTruthy();
  });
});
