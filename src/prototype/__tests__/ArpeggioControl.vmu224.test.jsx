// VMU-224 — the arpeggio's control in the selection row, in the four languages.
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import SelectionRow from "../SelectionRow";
import { translations } from "../../i18n/translations";
import { emptyArpeggio } from "../../core/arpeggio";

const LANGS = ["fr", "en", "pt", "zh"];

function row(arpeggio, lang = "fr") {
  const txt = translations[lang];
  return render(
    <SelectionRow T={txt.protoA} txt={txt} lang={lang} notation="eu" isDictionary={false} currentBrickIndex={0} dictRoot={0} dictType="chord_major" arpeggio={arpeggio} />,
  );
}

describe("VMU-224: the control", () => {
  it.each(LANGS)("says it is off, and opens five patterns and two speeds in %s", (lang) => {
    const onChange = vi.fn();
    const T = translations[lang].protoA;
    const view = row({ settings: emptyArpeggio(), onChange }, lang);
    const button = screen.getByTestId("selection-arpeggio");
    expect(button.textContent).toContain(`${T.arpeggioButton} : ${T.arpeggioOff}`);
    expect(view.container.querySelector('[data-word-help="arpeggio"]')).not.toBeNull();
    expect(screen.queryByTestId("arpeggio-panel")).toBeNull();
    fireEvent.click(button);
    const panel = within(screen.getByTestId("arpeggio-panel"));
    expect(panel.getAllByRole("button").map((b) => b.textContent)).toEqual([
      T.arpeggioOff,
      ...["up", "down", "upDown", "broken", "random"].map((p) => T.arpeggioPatterns[p]),
      T.arpeggioSpeeds[8],
      T.arpeggioSpeeds[16],
    ]);
    fireEvent.click(panel.getByRole("button", { name: T.arpeggioPatterns.broken }));
    expect(onChange).toHaveBeenLastCalledWith({ on: true, pattern: "broken" });
    fireEvent.click(panel.getByRole("button", { name: T.arpeggioSpeeds[16] }));
    expect(onChange).toHaveBeenLastCalledWith({ speed: 16 });
    fireEvent.click(panel.getByRole("button", { name: T.arpeggioOff }));
    expect(onChange).toHaveBeenLastCalledWith({ on: false });
  });

  it("names the pattern playing, and Escape or a press outside close it", () => {
    row({ settings: { ...emptyArpeggio(), on: true, pattern: "upDown" }, onChange: vi.fn() });
    const button = screen.getByTestId("selection-arpeggio");
    expect(button.textContent).toContain("Arpège : Aller-retour");
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("arpeggio-panel")).toBeNull();
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId("arpeggio-panel")).toBeNull();
  });

  it("is absent without its setting", () => {
    row(null);
    expect(screen.queryByTestId("selection-arpeggio")).toBeNull();
  });
});
