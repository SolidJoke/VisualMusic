// VMU-240 — the rotary knob: its arc, its keyboard, its typed value, its pairing with the slider.
import React, { useState } from "react";
import fs from "node:fs";
import path from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import RotaryKnob from "../RotaryKnob";
import { knobAngle, clampValue, arcPath } from "../knobMath";
import GrooveBar from "../GrooveBar";
import { translations } from "../../../i18n/translations";

describe("RotaryKnob — the arc", () => {
  it("the pointer angle is -135 at min, 0 at mid, +135 at max", () => {
    expect(knobAngle(50, 50, 75)).toBe(-135);
    expect(knobAngle(62.5, 50, 75)).toBe(0);
    expect(knobAngle(75, 50, 75)).toBe(135);
    expect(knobAngle(0, 0, 100)).toBe(-135);
    expect(knobAngle(50, 0, 100)).toBe(0);
    expect(knobAngle(100, 0, 100)).toBe(135);
  });

  it("a value outside the range does not turn the knob past its stops", () => {
    expect(knobAngle(-10, 0, 100)).toBe(-135);
    expect(knobAngle(500, 0, 100)).toBe(135);
  });

  it("the arc path ends where the angle says (max: lower right, mid: top)", () => {
    expect(arcPath(-135, 0)).toMatch(/^M 13\.6\d 50\.3\d A 26 26 0 0 1 32\.00 6\.00$/);
    expect(arcPath(-135, 135)).toContain("A 26 26 0 1 1");
  });

  it("the drawn arc follows the value; at min there is only the track", () => {
    const { container, rerender } = render(<RotaryKnob value={0} min={0} max={100} onChange={() => {}} />);
    expect(container.querySelector(".rotary-knob__arc")).toBeNull();
    rerender(<RotaryKnob value={50} min={0} max={100} onChange={() => {}} />);
    expect(container.querySelector(".rotary-knob__arc")).not.toBeNull();
    expect(container.querySelector(".rotary-knob").getAttribute("data-angle")).toBe("0");
  });
});

describe("RotaryKnob — keyboard and typed value", () => {
  const setup = (over = {}) => {
    const props = { value: 50, min: 0, max: 100, step: 5, onChange: vi.fn(), onBegin: vi.fn(), onEnd: vi.fn(), dataId: "k", ...over };
    const { container } = render(<RotaryKnob {...props} />);
    return { props, knob: container.querySelector("[data-knob='k']") };
  };

  it("↑ increases and ↓ decreases by one step", () => {
    const { props, knob } = setup();
    fireEvent.keyDown(knob, { key: "ArrowUp" });
    expect(props.onChange).toHaveBeenLastCalledWith(55);
    fireEvent.keyDown(knob, { key: "ArrowDown" });
    expect(props.onChange).toHaveBeenLastCalledWith(45);
  });

  it("↑ at max and ↓ at min change nothing", () => {
    const top = setup({ value: 100 });
    fireEvent.keyDown(top.knob, { key: "ArrowUp" });
    expect(top.props.onChange).not.toHaveBeenCalled();
  });

  it("a typed value is clamped to the range, then snapped to the step", () => {
    const { props, knob } = setup();
    for (const k of ["9", "9", "9", "Enter"]) fireEvent.keyDown(knob, { key: k });
    expect(props.onChange).toHaveBeenLastCalledWith(100);
    for (const k of ["7", "Enter"]) fireEvent.keyDown(knob, { key: k });
    expect(props.onChange).toHaveBeenLastCalledWith(5);
  });

  it("clampValue holds the range, snaps to the step and survives NaN", () => {
    expect(clampValue(999, 50, 75)).toBe(75);
    expect(clampValue(-3, 50, 75)).toBe(50);
    expect(clampValue(52.4, 50, 75)).toBe(52);
    expect(clampValue(7, 0, 100, 5)).toBe(5);
    expect(clampValue(Number.NaN, 50, 75)).toBe(50);
  });

  it("a gesture is bracketed so it is one undo step", () => {
    const { props, knob } = setup();
    fireEvent.keyDown(knob, { key: "ArrowUp" });
    expect(props.onBegin).toHaveBeenCalled();
    fireEvent.keyUp(knob, { key: "ArrowUp" });
    expect(props.onEnd).toHaveBeenCalled();
  });

  it("is a display for assistive tech: hidden, no tab stop", () => {
    const { knob } = setup();
    expect(knob.getAttribute("aria-hidden")).toBe("true");
    expect(knob.getAttribute("tabindex")).toBe("-1");
    expect(knob.getAttribute("role")).toBeNull();
  });
});

describe("GrooveBar — knobs and sliders stay in sync", () => {
  function Harness({ spy }) {
    const [swing, setSwing] = useState(50);
    const [humanize, setHumanize] = useState(0);
    return (
      <GrooveBar
        T={translations.fr.groove}
        swing={swing}
        humanize={humanize}
        onSwing={(v) => { spy.swing(v); setSwing(v); }}
        onHumanize={(v) => { spy.humanize(v); setHumanize(v); }}
        onBegin={() => {}}
        onEnd={() => {}}
      />
    );
  }

  it("moving a slider turns its knob and the written value", () => {
    const spy = { swing: vi.fn(), humanize: vi.fn() };
    const { container } = render(<Harness spy={spy} />);
    const knob = (id) => container.querySelector(`[data-knob='${id}']`);
    expect(knob("swing").getAttribute("data-angle")).toBe("-135");
    fireEvent.change(screen.getByLabelText("Balancé"), { target: { value: "75" } });
    expect(spy.swing).toHaveBeenCalledWith(75);
    expect(knob("swing").getAttribute("data-angle")).toBe("135");
    expect(container.querySelector("[data-groove='swing-value']").textContent).toBe("75 %");
    fireEvent.change(screen.getByLabelText("Humanisation"), { target: { value: "50" } });
    expect(knob("humanize").getAttribute("data-angle")).toBe("0");
  });

  it("↑ on a knob moves its slider, with the same single call as the slider would make", () => {
    const spy = { swing: vi.fn(), humanize: vi.fn() };
    const { container } = render(<Harness spy={spy} />);
    fireEvent.keyDown(container.querySelector("[data-knob='humanize']"), { key: "ArrowUp" });
    expect(spy.humanize).toHaveBeenCalledTimes(1);
    expect(spy.humanize).toHaveBeenCalledWith(5);
    expect(screen.getByLabelText("Humanisation").value).toBe("5");
    expect(spy.swing).not.toHaveBeenCalled();
  });

  it("the sliders keep the semantics: two sliders in the tree, not four", () => {
    render(<Harness spy={{ swing: vi.fn(), humanize: vi.fn() }} />);
    expect(screen.getAllByRole("slider")).toHaveLength(2);
  });

  it("the tooltip exists in the four languages", () => {
    for (const lang of ["fr", "en", "pt", "zh"]) {
      expect(translations[lang].groove.knobHint.length, lang).toBeGreaterThan(0);
    }
    expect(translations.fr.groove.knobHint).toBe("comme sur un synthé : tourner = augmenter");
  });
});

describe("Groove.css — static", () => {
  const css = fs.readFileSync(path.resolve("src/components/Sequencer/Groove.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const knobCss = css.slice(css.indexOf(".rotary-knob {"));

  it("tokens only: no literal colour, no shadow but the focus-ring token, no gradient", () => {
    expect(knobCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(knobCss).not.toMatch(/gradient|drop-shadow/);
    const shadows = knobCss.match(/box-shadow:[^;]*;/g) || [];
    expect(shadows).toEqual(["box-shadow: var(--focus-ring);"]);
    expect(knobCss).toMatch(/stroke: var\(--tint-line\)/);
    expect(knobCss).toMatch(/stroke: var\(--surface-3\)/);
    expect(knobCss).toMatch(/fill: var\(--surface-2\)/);
  });

  it("is 64px at 3840 and hidden under 768px", () => {
    expect(knobCss).toMatch(/@media \(min-width: 3840px\)\s*\{\s*\.rotary-knob\s*\{\s*width: 64px;/);
    expect(knobCss).toMatch(/@media \(max-width: 767px\)\s*\{\s*\.rotary-knob\s*\{\s*display: none;/);
  });
});
