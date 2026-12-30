// VMU-273 — the four pieces of composing advice: their words exist in the four
// languages, and each stands where it is read.
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import MelodyLane from "../MelodyLane";
import { emptyMelody } from "../../core/melody";
import { translations } from "../../i18n/translations";

const LANGS = ["fr", "en", "pt", "zh"];

describe("VMU-273: the four pieces of advice", () => {
  it.each(LANGS)("exist in %s, none left in French", (lang) => {
    const t = translations[lang];
    for (const text of [t.composeTips.ownIdea, t.composeTips.sing, t.composeTips.singCell, t.protoA.cadenceHelp]) {
      expect(text.length).toBeGreaterThan(10);
      if (lang !== "fr") {
        expect([...Object.values(translations.fr.composeTips), translations.fr.protoA.cadenceHelp]).not.toContain(text);
      }
    }
  });

  it("the melody panel shows the two on one's own idea", () => {
    const { ownIdea, sing } = translations.fr.composeTips;
    const none = () => {};
    const circle = { activeSteps: [0, 4, 8], cycleLength: 16 };
    render(<MelodyLane T={{ ...translations.fr.melodyLane, ownIdea, sing }} settings={emptyMelody()} circle={circle} onChange={none} onToggle={none} onNewVersion={none} onFreeze={none} />);
    fireEvent.click(screen.getByRole("button", { name: translations.fr.melodyLane.open }));
    expect(screen.getByText(ownIdea)).toBeTruthy();
    expect(screen.getByText(sing)).toBeTruthy();
  });
});
