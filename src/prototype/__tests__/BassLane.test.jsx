// VMU-244b — « Basse électro »: choosing a family changes the bass row, Figer
// keeps the same notes (and the line becomes editable cells), the labels are
// in fr and en, the knob has its slider and the controls follow the family.
import React, { useEffect } from "react";
import { render, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import BassLane from "../BassLane";
import { useStudioMode } from "../../hooks/useStudioMode";
import { translations } from "../../i18n/translations";
import { BASSLINE_FAMILIES } from "../../core/bassline";

beforeEach(() => window.localStorage.clear());

let studio;
function Harness({ T = translations.fr.bassline }) {
  const hook = useStudioMode();
  useEffect(() => {
    studio = hook;
  });
  return (
    <BassLane
      T={T}
      settings={hook.bassline}
      onChange={hook.setBassline}
      onFamily={hook.chooseBasslineFamily}
      onFreeze={hook.freezeBassline}
      onBegin={hook.beginGesture}
      onEnd={hook.endGesture}
    />
  );
}
const bassCells = () => studio.timeline.tracks.find((t) => t.role === "bass" && t.name === "Bass").steps.map((c) => (c ? `${c.vel}:${c.pitch ?? "R"}:${c.slide ? "s" : ""}:${c.ref ?? ""}` : null));
const hits = () => studio.timeline.tracks.map((t) => t.steps.map((c) => (c ? 1 : 0)).join(""));
const open = (container) => fireEvent.click(container.querySelector('[data-bass="open"]'));
const pick = (container, id) => fireEvent.click(container.querySelector(`[data-bass="${id}"]`));

describe("VMU-244b BassLane", () => {
  it("is one button until it is opened, and names the family once chosen", () => {
    const { container } = render(<Harness />);
    expect(container.querySelector('[data-bass="panel"]')).toBeNull();
    expect(container.querySelector('[data-bass="open"]').textContent).toBe("Basse électro");
    open(container);
    pick(container, "family-acid");
    expect(container.querySelector('[data-bass="open"]').textContent).toBe("Basse électro · Acid");
  });

  it("choosing a family changes the bass row, and « Aucune » gives the style's back", () => {
    const { container } = render(<Harness />);
    const style = bassCells();
    open(container);
    pick(container, "family-offbeat");
    const offbeat = bassCells();
    expect(offbeat).not.toEqual(style);
    expect(offbeat.slice(0, 16).map((c, i) => (c ? i : null)).filter((i) => i !== null)).toEqual([2, 6, 10, 14]);
    pick(container, "family-rolling");
    expect(bassCells()).not.toEqual(offbeat);
    pick(container, "family-none");
    expect(bassCells()).toEqual(style);
  });

  it("every family has its chip, with its hint", () => {
    const { container } = render(<Harness />);
    open(container);
    for (const family of BASSLINE_FAMILIES) {
      const chip = container.querySelector(`[data-bass="family-${family}"]`);
      expect(chip.textContent).toBe(translations.fr.bassline[family]);
      expect(chip.getAttribute("title")).toBe(translations.fr.bassline[`${family}Hint`]);
    }
  });

  it("pedal on the key by default; « Suivre les accords » drops the key reference", () => {
    const { container } = render(<Harness />);
    open(container);
    pick(container, "family-rolling");
    expect(container.querySelector('[data-bass="pedal"]').getAttribute("aria-pressed")).toBe("true");
    expect(bassCells().filter(Boolean).every((c) => c.endsWith(":key"))).toBe(true);
    pick(container, "follow");
    expect(bassCells().filter(Boolean).some((c) => c.endsWith(":key"))).toBe(false);
  });

  it("each rate has a knob, a slider and a written value; the slider moves the line and the value", () => {
    const { container } = render(<Harness />);
    open(container);
    pick(container, "family-acid");
    for (const key of ["accents", "slides", "density", "variation"]) {
      expect(container.querySelector(`[data-knob="bass-${key}"]`)).not.toBeNull();
      expect(container.querySelector(`[data-bass="${key}-input"]`)).not.toBeNull();
      expect(container.querySelector(`[data-bass="${key}-value"]`)).not.toBeNull();
    }
    const before = bassCells();
    const density = container.querySelector('[data-bass="density-input"]');
    fireEvent.change(density, { target: { value: "30" } });
    expect(container.querySelector('[data-bass="density-value"]').textContent).toBe("30 %");
    expect(bassCells().filter(Boolean).length).toBeLessThan(before.filter(Boolean).length);
  });

  it("the scale choice is the acid's, the soft first hit the rolling's", () => {
    const { container } = render(<Harness />);
    open(container);
    pick(container, "family-rolling");
    expect(container.querySelector('[data-bass="scale-phrygian"]')).toBeNull();
    expect(container.querySelector('[data-bass="ghost-first"]')).not.toBeNull();
    pick(container, "family-acid");
    expect(container.querySelector('[data-bass="scale-phrygian"]')).not.toBeNull();
    expect(container.querySelector('[data-bass="ghost-first"]')).toBeNull();
  });

  it("the register: low drops the played bass an octave", () => {
    const { container } = render(<Harness />);
    open(container);
    pick(container, "family-offbeat");
    expect(container.querySelector('[data-bass="octave-2"]').getAttribute("aria-pressed")).toBe("true");
    expect(studio.generators.bassline.octave).toBe(2);
    pick(container, "octave-1");
    expect(studio.generators.bassline.octave).toBe(1);
    expect(studio.timeline.tracks.find((t) => t.name === "Bass").octave).toBe(1);
  });

  it("Figer is off with no family; with one it keeps the same notes, turns the family off and leaves editable cells", () => {
    const { container } = render(<Harness />);
    open(container);
    expect(container.querySelector('[data-bass="freeze"]').disabled).toBe(true);
    pick(container, "family-acid");
    pick(container, "bars-2");
    const cells = bassCells();
    const before = hits();
    expect(container.querySelector('[data-bass="freeze"]').disabled).toBe(false);
    pick(container, "freeze");
    expect(studio.bassline.family).toBeNull();
    expect(studio.suggestedBassTrack.cycleLength).toBe(32);
    expect(bassCells()).toEqual(cells);
    expect(hits()).toEqual(before);
    // One step of the history: ↶ gives the line back as a generator, not as cells.
    act(() => studio.undo());
    expect(studio.bassline.family).toBe("acid");
    expect(studio.suggestedBassTrack).toBeNull();
    expect(bassCells()).toEqual(cells);
  });

  it("« Écouter l'original » leaves the line out", () => {
    const { container } = render(<Harness />);
    const style = bassCells();
    open(container);
    pick(container, "family-gallop");
    expect(studio.hasEdits).toBe(true);
    act(() => studio.setListenOriginal(true));
    expect(bassCells()).toEqual(style);
    act(() => studio.setListenOriginal(false));
    expect(bassCells()).not.toEqual(style);
  });

  it("the labels are in French and in English, with the same keys", () => {
    const fr = translations.fr.bassline;
    const en = translations.en.bassline;
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
    expect(fr.title).toBe("Basse électro");
    expect(en.title).toBe("Electro bass");
    const { container } = render(<Harness T={en} />);
    expect(container.querySelector('[data-bass="open"]').textContent).toBe("Electro bass");
    open(container);
    expect(container.querySelector('[data-bass="family-offbeat"]').textContent).toBe("Offbeat");
    expect(container.querySelector('[data-bass="freeze"]').textContent).toBe("Freeze");
    // Sentence case: no title-cased words.
    for (const text of [fr.title, en.title, fr.pedal, en.follow]) expect(text).not.toMatch(/\b[A-Z]\w+ [A-Z]\w+/);
  });
});
