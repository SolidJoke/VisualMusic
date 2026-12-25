// VMU-229 — the switches « Garder au changement de style », in the four languages.
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import LayerLocks from "../LayerLocks";
import { translations } from "../../i18n/translations";
import { BRICKS } from "../../core/bricks";
import { LAYERS } from "../../core/layers";

afterEach(cleanup);
const locksOf = (held, onToggle = vi.fn()) => ({
  layers: LAYERS.map((layer) => ({ layer, locked: held.includes(layer), from: held.includes(layer) ? BRICKS[3].name : null })),
  onToggle,
});

describe("VMU-229 - the locks on screen", () => {
  it("one named switch per layer, the held one says its style, in every language", () => {
    for (const lang of ["fr", "en", "pt", "zh"]) {
      const T = translations[lang].protoA;
      const onToggle = vi.fn();
      const { container, unmount } = render(<LayerLocks T={T} help={null} lang={lang} phone={false} locks={locksOf(["drums"], onToggle)} />);
      const buttons = [...container.querySelectorAll("button")];
      expect(buttons.map((b) => b.textContent)).toEqual([
        `🔒 ${T.locksLayers.drums} · ${BRICKS[3].name[lang] || BRICKS[3].name.en}`,
        ...["chords", "bass", "melody"].map((layer) => `🔓 ${T.locksLayers[layer]}`),
      ]);
      expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
      for (const b of buttons) expect(b.title).not.toMatch(/undefined|\{/);
      fireEvent.click(buttons[2]);
      expect(onToggle).toHaveBeenCalledWith("bass");
      expect(translations[lang].wordHelp.locks.text.length).toBeGreaterThan(20);
      unmount();
    }
  });

  it("on the phone: no switch, one line only when a layer comes from another style", () => {
    const T = translations.fr.protoA;
    const { container, rerender } = render(<LayerLocks T={T} help={null} lang="fr" phone locks={locksOf([])} />);
    expect(container.textContent).toBe("");
    rerender(<LayerLocks T={T} help={null} lang="fr" phone locks={locksOf(["drums", "bass"])} />);
    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).toBe(`Gardé d'un autre style : Batterie · ${BRICKS[3].name.fr}, Basse · ${BRICKS[3].name.fr}`);
  });
});
