import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CompositionPanel from "../Intelligence/CompositionPanel";
import { translations } from "../../i18n/translations";

// VMU-262 (lot 1; replaces VMU-213's portal into A′'s recipes column, which no
// longer exists). In the Studio's dock the panel is told `recipesInBand`: "Pour
// aller plus loin" is a row of pills inside the panel, always shown, with no
// fold; a lit recipe opens its settings under the pills. Without it (the
// classic Modal and most tests) the section keeps its fold, closed by default.

const renderPanel = (props = {}) =>
  render(
    <CompositionPanel
      activeTracks={{ drums: [], melody: [], progression: ["I"], rhythm: [0] }}
      setSuggestedBassTrack={vi.fn()}
      setCustomRhythm={vi.fn()}
      setCustomDrums={vi.fn()}
      currentStep={-1}
      txt={translations.fr.comp}
      {...props}
    />
  );

describe("CompositionPanel recipes in the band (VMU-262)", () => {
  it("shows the three recipe pills inside the panel at once, with no fold", () => {
    renderPanel({ recipesInBand: true });
    expect(screen.queryByTestId("comp-advanced-toggle")).toBeNull();
    expect(screen.getByTestId("comp-advanced")).toBeTruthy();
    expect(document.querySelectorAll("#composition-panel .advanced-section")).toHaveLength(1);
    expect(document.querySelector(".advanced-section").getAttribute("data-fn")).toBe("composer.recettes");
    for (const id of ["phasing", "iso", "poly"]) {
      expect(screen.getByTestId(`comp-mode-${id}`).getAttribute("aria-pressed")).toBe("false");
    }
    expect(document.querySelectorAll('[data-testid^="comp-mode-"]')).toHaveLength(4); // + the sentence's fit choice
  });

  it("a lit recipe opens its settings beside the pills, and one recipe lights at a time", () => {
    renderPanel({ recipesInBand: true });
    fireEvent.click(screen.getByTestId("comp-mode-phasing"));
    expect(screen.getByTestId("comp-mode-phasing").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("comp-advanced").contains(screen.getByTestId("comp-phasing-section"))).toBe(true);

    fireEvent.click(screen.getByTestId("comp-mode-iso"));
    expect(screen.getByTestId("comp-mode-phasing").getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByTestId("comp-phasing-section")).toBeNull();
    expect(screen.getByTestId("comp-iso-section")).toBeTruthy();
  });

  it("stays folded, with its toggle, without recipesInBand", () => {
    renderPanel();
    const toggle = screen.getByTestId("comp-advanced-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("#composition-panel .advanced-section")).not.toBeNull();
    expect(document.querySelectorAll(".advanced-section")).toHaveLength(1);
    expect(screen.queryByTestId("comp-advanced")).toBeNull();
  });
});
