// VMU-220 — the section row of A′ (SectionRow.jsx): what it draws comes from
// the arrangement and the transport's position; each touch is one call of
// useStudioMode's `sections`.
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import SectionRow from "../SectionRow";
import { translations } from "../../i18n/translations";

const T = translations.fr.protoA;
const timeline = { lengthMeasures: 4 };
const arrangement = {
  sections: [{ id: "A", chords: null }, { id: "B", chords: null }],
  chain: [{ section: "A", repeats: 2 }, { section: "B", repeats: 1 }],
  active: "B",
};
const chain = { totalSteps: (4 * 2 + 2) * 16, segments: [] };
const api = () => ({
  arrangement,
  select: vi.fn(),
  add: vi.fn(),
  duplicate: vi.fn(),
  remove: vi.fn(),
  addToChain: vi.fn(),
  removeFromChain: vi.fn(),
  moveInChain: vi.fn(),
  cycleRepeats: vi.fn(),
});

describe("VMU-220 SectionRow", () => {
  it("draws the sections (the edited one pressed), the chain « A ×2 · B ×1 » and its total", () => {
    const { container } = render(<SectionRow T={T} sections={api()} chain={chain} timeline={timeline} chainPosition={null} isPlaying={false} />);
    const chips = container.querySelectorAll("button[data-section]:not([data-chain-entry])");
    expect([...chips].map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([["A", "false"], ["B", "true"]]);
    expect([...container.querySelectorAll("[data-chain-entry]")].map((b) => b.textContent)).toEqual(["A ×2", "B ×1"]);
    expect(screen.getByTestId("chain-total").textContent).toBe("10 mesures en tout");
    expect(container.querySelector('[data-fn="composer.sections"]')).not.toBeNull();
    expect(container.querySelector('[data-fn="composer.enchainement"]')).not.toBeNull();
  });

  it("touching a section edits it; touching an entry adds a repeat and shows its tools", () => {
    const sections = api();
    const { container } = render(<SectionRow T={T} sections={sections} chain={chain} timeline={timeline} chainPosition={null} isPlaying={false} />);
    fireEvent.click(container.querySelector('button[data-section="A"]:not([data-chain-entry])'));
    expect(sections.select).toHaveBeenCalledWith("A");
    fireEvent.click(container.querySelector('[data-chain-entry="1"]'));
    expect(sections.cycleRepeats).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByTestId("chain-earlier"));
    expect(sections.moveInChain).toHaveBeenCalledWith(1, -1);
    fireEvent.click(screen.getByTestId("chain-add"));
    expect(sections.addToChain).toHaveBeenCalledWith("B");
    fireEvent.click(screen.getByTestId("section-add"));
    expect(sections.add).toHaveBeenCalled();
  });

  it("during playback, rings the entry and the section that play, and says which repeat", () => {
    const { container } = render(
      <SectionRow T={T} sections={api()} chain={chain} timeline={timeline} chainPosition={{ entry: 0, section: "A", repetition: 2, repeats: 2 }} isPlaying />,
    );
    const entry = container.querySelector('[data-chain-entry="0"]');
    expect(entry.className).toContain("is-playing");
    expect(entry.textContent).toBe("A 2/2");
    expect(entry.getAttribute("data-repetition")).toBe("2");
    expect(container.querySelector('button[data-section="A"]:not([data-chain-entry])').className).toContain("is-playing");
  });

  it("every language has every key of the row (nothing renders undefined)", () => {
    const keys = ["sectionsTitle", "sectionsGroup", "sectionChip", "sectionChipHint", "sectionAdd", "sectionAddHint", "sectionDuplicate", "sectionDuplicateHint", "sectionRemove", "chainTitle", "chainGroup", "chainEntry", "chainEntryHint", "chainEarlier", "chainLater", "chainRemove", "chainAddHint", "chainTotal", "chainTotalOne"];
    for (const lang of Object.keys(translations)) {
      for (const key of keys) expect(typeof translations[lang].protoA?.[key], `${lang}.${key}`).toBe("string");
      for (const key of ["lengthChain", "chainNote"]) expect(typeof translations[lang].exportMidi?.[key], `${lang}.${key}`).toBe("string");
    }
  });
});
