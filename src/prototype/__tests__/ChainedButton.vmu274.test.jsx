// VMU-274 — the « Enchaînés » button of the selection row, its state and its
// words in the four languages.
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import SelectionRow from "../SelectionRow";
import { translations } from "../../i18n/translations";

const LANGS = ["fr", "en", "pt", "zh"];

function row(chaining, lang = "fr") {
  const txt = translations[lang];
  return render(
    <SelectionRow T={txt.protoA} txt={txt} lang={lang} notation="eu" isDictionary={false} currentBrickIndex={0} dictRoot={0} dictType="chord_major" chaining={chaining} />,
  );
}

describe("VMU-274: the button", () => {
  it.each(LANGS)("shows its state and its help in %s", (lang) => {
    const toggle = vi.fn();
    const view = row({ on: false, toggle }, lang);
    const button = screen.getByRole("button", { name: translations[lang].protoA.chainedButton });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.title).toBe(translations[lang].wordHelp.chained.text);
    expect(view.container.querySelector('[data-word-help="chained"]')).not.toBeNull();
    fireEvent.click(button);
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("reads pressed when on, and is absent without its setting", () => {
    const view = row({ on: true, toggle: vi.fn() });
    expect(screen.getByTestId("selection-chained").getAttribute("aria-pressed")).toBe("true");
    view.unmount();
    row(null);
    expect(screen.queryByTestId("selection-chained")).toBeNull();
  });
});
