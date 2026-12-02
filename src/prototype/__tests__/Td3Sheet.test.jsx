// VMU-245 — « Fiche TD-3 »: the button opens the sheet (length, at most 16
// columns a pattern, A / S marks), is disabled without a bass line, and the
// labels are in fr and en.
import React from "react";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import BassLane from "../BassLane";
import { useStudioMode } from "../../hooks/useStudioMode";
import { translations } from "../../i18n/translations";
import { td3SheetOfDocument } from "../../audio/td3SheetDoc";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

function Harness({ lang = "fr", sheet }) {
  const hook = useStudioMode();
  const own = () => td3SheetOfDocument(hook.timeline, { measures: hook.timeline.lengthMeasures });
  return (
    <BassLane
      T={translations[lang].bassline}
      sheetT={translations[lang].td3Sheet}
      sheet={sheet ?? own}
      settings={hook.bassline}
      onChange={hook.setBassline}
      onFamily={hook.chooseBasslineFamily}
      onFreeze={hook.freezeBassline}
      onBegin={hook.beginGesture}
      onEnd={hook.endGesture}
    />
  );
}
const q = (sel) => document.querySelector(sel);
const qa = (sel) => [...document.querySelectorAll(sel)];
const openPanel = (container) => fireEvent.click(container.querySelector('[data-bass="open"]'));

describe("VMU-245 Td3Sheet", () => {
  it("opens the sheet: length, 16 columns at most, A and S marks", () => {
    const { container } = render(<Harness />);
    openPanel(container);
    fireEvent.click(container.querySelector('[data-bass="family-acid"]'));
    const button = container.querySelector('[data-bass="td3"]');
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe("Fiche TD-3");
    fireEvent.click(button);
    expect(q('[data-td3="sheet"]')).not.toBeNull();
    const patterns = qa('[data-td3="pattern"]');
    expect(patterns.length).toBeGreaterThan(0);
    patterns.forEach((p) => {
      expect(p.querySelector('[data-td3="length"]').textContent).toMatch(/Longueur : \d+ pas/);
      expect(p.querySelectorAll('[data-td3="step"]').length).toBeLessThanOrEqual(16);
      expect(p.querySelectorAll('[data-td3="time"]').length).toBe(p.querySelectorAll('[data-td3="step"]').length);
    });
    // the pitch line holds one entry per NOTE of the TIME line, nothing for ties and rests
    patterns.forEach((p) => {
      expect(p.querySelectorAll('[data-td3="note"]').length).toBe(p.querySelectorAll('[data-kind="note"]').length);
    });
  });

  it("shows A and S for a line with accents and slides", () => {
    const { container } = render(<Harness />);
    openPanel(container);
    fireEvent.click(container.querySelector('[data-bass="family-acid"]'));
    fireEvent.click(container.querySelector('[data-bass="td3"]'));
    const marks = qa('[data-td3="accent"], [data-td3="slide"]').map((m) => m.textContent);
    expect(marks).toContain("A");
    expect(marks).toContain("S");
  });

  it("is disabled without a bass line, and the sheet is closed with Fermer", () => {
    const { container } = render(<Harness sheet={() => [{ length: 16, notes: [], time: Array(16).fill("rest"), warnings: [] }]} />);
    openPanel(container);
    expect(container.querySelector('[data-bass="td3"]').disabled).toBe(true);
    expect(q('[data-td3="sheet"]')).toBeNull();
  });

  it("closes", () => {
    const { container } = render(<Harness />);
    openPanel(container);
    fireEvent.click(container.querySelector('[data-bass="family-offbeat"]'));
    fireEvent.click(container.querySelector('[data-bass="td3"]'));
    fireEvent.click(q('[data-td3="close"]'));
    expect(q('[data-td3="sheet"]')).toBeNull();
  });

  it("has its labels in fr and en", () => {
    const flat = (o) => Object.keys(o).sort();
    expect(flat(translations.en.td3Sheet)).toEqual(flat(translations.fr.td3Sheet));
    const { container } = render(<Harness lang="en" />);
    openPanel(container);
    fireEvent.click(container.querySelector('[data-bass="family-offbeat"]'));
    expect(container.querySelector('[data-bass="td3"]').textContent).toBe("TD-3 sheet");
    fireEvent.click(container.querySelector('[data-bass="td3"]'));
    expect(q('[data-td3="length"]').textContent).toMatch(/Length: \d+ steps/);
    expect(q('[data-td3="sheet"]').getAttribute("aria-label")).toBe("TD-3 sheet");
  });
});
