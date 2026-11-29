// VMU-222 — the grid marks the cells Varier changed, with a shape (never a
// colour alone), and VaryBar's tools call their handlers.
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import PianoRoll from "../PianoRoll";
import VaryBar from "../VaryBar";
import { translations } from "../../../i18n/translations";

const T = translations.fr.vary;
const steps = (on) => Array.from({ length: 128 }, (_, i) => (on.includes(i) ? { vel: "normal" } : null));
const hat = { id: "drum-2", name: "Hat", role: "hat", steps: steps([0, 2, 4, 66]) };
const lamps = (container) => [...container.querySelectorAll(".step-lamp")];

describe("PianoRoll without vary", () => {
  it("draws exactly what it drew: no mark, no legend", () => {
    const { container } = render(<PianoRoll tracks={[hat]} totalSteps={64} />);
    expect(container.querySelector("[data-varied]")).toBeNull();
    expect(container.querySelector(".step--varied")).toBeNull();
    expect(container.querySelector('[data-vary="legend"]')).toBeNull();
  });
});

describe("PianoRoll with vary", () => {
  it("marks an added cell and a removed one, apart from the others, with a legend", () => {
    // Page 2 of a 128-step loop: steps 64-127; 66 is lit (added), 70 is empty (removed).
    const { container } = render(<PianoRoll tracks={[hat]} totalSteps={128} currentStep={70} vary={{ T, steps: { "drum-2": [66, 70] } }} />);
    fireEvent.click(screen.getByText("64"));
    fireEvent.click(screen.getByText("2"));
    const cells = lamps(container);
    const marked = cells.filter((c) => c.hasAttribute("data-varied"));
    expect(marked.map((c) => c.getAttribute("data-varied")).sort()).toEqual(["added", "removed"]);
    for (const c of marked) expect(c.classList.contains("step--varied")).toBe(true);
    expect(cells[2].getAttribute("title")).toContain(T.cellAdded);
    expect(cells[6].getAttribute("title")).toContain(T.cellRemoved);
    expect(container.querySelector('[data-vary="legend"]').textContent).toContain(T.legend);
    // Unmarked cells carry no mark.
    expect(cells.filter((c) => !c.hasAttribute("data-varied")).every((c) => !c.classList.contains("step--varied"))).toBe(true);
  });

  it("shows no legend when this roll has no varied cell", () => {
    const { container } = render(<PianoRoll tracks={[hat]} totalSteps={64} vary={{ T, steps: { "drum-9": [3] } }} />);
    expect(container.querySelector('[data-vary="legend"]')).toBeNull();
    expect(container.querySelector("[data-varied]")).toBeNull();
  });

  it("marks with a shape in tokens: a dotted ring and a corner, no literal colour, no gradient, no shadow", () => {
    const css = fs.readFileSync(path.resolve("src/components/Sequencer/Vary.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = css.match(/\.step-lamp\.step--varied\s*\{[^}]*\}/)[0];
    expect(rule).toMatch(/outline:\s*3px dotted var\(--text-primary\)/);
    expect(css).toMatch(/\.step-lamp\.step--varied::after/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|rgba\(|hsl\(|gradient|box-shadow|--tint-/);
  });
});

describe("VaryBar", () => {
  const props = () => ({
    T,
    amount: 20,
    track: null,
    tracks: [{ id: "drum-0", name: "Kick" }, { id: "drum-1", name: "Snare" }],
    onAmount: vi.fn(), onToggle: vi.fn(), onTrack: vi.fn(), onShift: vi.fn(), onDouble: vi.fn(), onFreeze: vi.fn(), onBegin: vi.fn(), onEnd: vi.fn(),
  });

  it("is one button until opened, and says the amount when Varier is on", () => {
    const { container } = render(<VaryBar {...props()} />);
    expect(container.querySelector('[data-vary="panel"]')).toBeNull();
    expect(screen.getByRole("button", { name: /Varier · 20 %/ })).toBeTruthy();
  });

  it("calls the tools: shift both ways by 1 and 4, double, freeze, track, amount", () => {
    const p = props();
    const { container } = render(<VaryBar {...p} />);
    fireEvent.click(container.querySelector('[data-vary="open"]'));
    for (const steps of [-4, -1, 1, 4]) fireEvent.click(container.querySelector(`[data-vary="shift"][data-steps="${steps}"]`));
    expect(p.onShift.mock.calls.map((c) => c[0])).toEqual([-4, -1, 1, 4]);
    fireEvent.click(container.querySelector('[data-vary="double"]'));
    expect(p.onDouble).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector('[data-vary="freeze"]'));
    expect(p.onFreeze).toHaveBeenCalledTimes(1);
    fireEvent.change(container.querySelector('[data-vary="track"]'), { target: { value: "drum-1" } });
    expect(p.onTrack).toHaveBeenCalledWith("drum-1");
    fireEvent.change(container.querySelector('[data-vary="track"]'), { target: { value: "" } });
    expect(p.onTrack).toHaveBeenLastCalledWith(null);
    fireEvent.change(container.querySelector('[data-vary="amount"]'), { target: { value: "55" } });
    expect(p.onAmount).toHaveBeenCalledWith(55);
    fireEvent.click(container.querySelector('[data-vary="toggle"]'));
    expect(p.onToggle).toHaveBeenCalledTimes(1);
  });

  it("cannot freeze while Varier is off, and says why", () => {
    const { container } = render(<VaryBar {...props()} amount={0} />);
    fireEvent.click(container.querySelector('[data-vary="open"]'));
    const freeze = container.querySelector('[data-vary="freeze"]');
    expect(freeze.disabled).toBe(true);
    expect(freeze.getAttribute("aria-label")).toContain(T.freezeNeeds);
  });
});

describe("the texts, in the four languages", () => {
  it("every language has every key of the French block, with a text", () => {
    const keys = Object.keys(translations.fr.vary);
    for (const lang of ["en", "pt", "zh"]) {
      expect(Object.keys(translations[lang].vary).sort()).toEqual([...keys].sort());
      for (const key of keys) expect(String(translations[lang].vary[key]).length).toBeGreaterThan(0);
    }
    for (const lang of ["fr", "en", "pt", "zh"]) {
      expect(translations[lang].vary.shiftLeft).toContain("{n}");
      expect(translations[lang].vary.shiftRight).toContain("{n}");
    }
  });
});
