// VMU-225 — « Proposer une mélodie »: one button until opened; « Proposer »
// fills the « Mélodie » row; each setting, « Une autre version » and « Figer »
// go through the Studio; the labels are in fr and en.
import React, { useEffect } from "react";
import { render, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import MelodyLane from "../MelodyLane";
import { useStudioMode } from "../../hooks/useStudioMode";
import { translations } from "../../i18n/translations";
import { MELODY_ROW_ID } from "../../core/melodyRow";
import { formatSeed } from "../../core/random";

beforeEach(() => window.localStorage.clear());

let studio;
function Harness({ T = translations.fr.melodyLane }) {
  const hook = useStudioMode();
  useEffect(() => {
    studio = hook;
  });
  return (
    <MelodyLane
      T={T}
      settings={hook.melody}
      circle={hook.mathCircle}
      onChange={hook.setMelody}
      onToggle={hook.toggleMelody}
      onNewVersion={hook.newMelodyVersion}
      onFreeze={hook.freezeMelody}
    />
  );
}
const rowCells = () => JSON.stringify(studio.timeline.tracks.find((t) => t.id === MELODY_ROW_ID).steps);
const filled = () => studio.timeline.tracks.find((t) => t.id === MELODY_ROW_ID).steps.filter(Boolean).length;
const q = (container, id) => container.querySelector(`[data-melody="${id}"]`);
const click = (container, id) => fireEvent.click(q(container, id));

describe("VMU-225 MelodyLane", () => {
  it("is one button until it is opened", () => {
    const { container } = render(<Harness />);
    expect(q(container, "panel")).toBeNull();
    expect(q(container, "open").textContent).toBe("Proposer une mélodie");
    click(container, "open");
    expect(q(container, "panel")).not.toBeNull();
    click(container, "close");
    expect(q(container, "panel")).toBeNull();
  });

  it("« Proposer » fills the row, « Retirer la mélodie » empties it", () => {
    const { container } = render(<Harness />);
    click(container, "open");
    expect(filled()).toBe(0);
    expect(q(container, "freeze").disabled).toBe(true);
    click(container, "propose");
    expect(filled()).toBeGreaterThan(0);
    expect(q(container, "propose").textContent).toBe("Retirer la mélodie");
    expect(q(container, "propose").getAttribute("aria-pressed")).toBe("true");
    click(container, "propose");
    expect(filled()).toBe(0);
  });

  it("each choice is pressed when chosen and changes the line", () => {
    const { container } = render(<Harness />);
    click(container, "open");
    click(container, "propose");
    expect(q(container, "density")).toBeNull();
    const seen = new Set([rowCells()]);
    for (const id of ["leaps-large", "range-two", "chordTones-sometimes", "rhythm-free", "density-many", "rhythm-offKick"]) {
      click(container, id);
      expect(q(container, id).getAttribute("aria-pressed")).toBe("true");
      seen.add(rowCells());
    }
    expect(seen.size).toBeGreaterThan(4);
    expect(studio.melody).toMatchObject({ leaps: "large", range: "two", chordTones: "sometimes", rhythm: "offKick", density: "many" });
  });

  it("« Une autre version » shows the new version code and redraws the line", () => {
    const { container } = render(<Harness />);
    click(container, "open");
    click(container, "rhythm-free");
    click(container, "new-version");
    expect(studio.melody.on).toBe(true);
    expect(q(container, "seed").textContent).toBe(`version ${formatSeed(studio.melody.seed)}`);
    const lines = new Set([rowCells()]);
    for (let i = 0; i < 4; i++) {
      click(container, "new-version");
      lines.add(rowCells());
    }
    expect(lines.size).toBeGreaterThan(1);
  });

  it("« Figer » keeps the same notes as the row's own cells, in one undo step", () => {
    const { container } = render(<Harness />);
    click(container, "open");
    click(container, "propose");
    const line = rowCells();
    click(container, "freeze");
    expect(studio.melody.on).toBe(false);
    expect(rowCells().replaceAll('"math"', '"edit"')).toBe(line);
    act(() => studio.undo());
    expect(studio.melody.on).toBe(true);
    expect(studio.customMelody).toBeNull();
  });

  it("« du cercle » says the circle it follows", () => {
    const { container } = render(<Harness />);
    click(container, "open");
    expect(q(container, "rhythm-circle").textContent).toBe("Du cercle (5 sur 16)");
    act(() => studio.setMathCircle({ activeSteps: [0, 3, 6], cycleLength: 8 }));
    expect(q(container, "rhythm-circle").textContent).toBe("Du cercle (3 sur 8)");
  });

  it("speaks English", () => {
    const { container } = render(<Harness T={translations.en.melodyLane} />);
    expect(q(container, "open").textContent).toBe("Propose a melody");
    click(container, "open");
    expect(q(container, "propose").textContent).toBe("Propose");
    expect(q(container, "rhythm-circle").textContent).toBe("From the circle (5 in 16)");
    expect(q(container, "leaps-small").textContent).toBe("Small steps");
    expect(q(container, "freeze").textContent).toBe("Freeze");
  });
});
