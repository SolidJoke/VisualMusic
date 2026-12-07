import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CompositionPanel from "../Intelligence/CompositionPanel";
import { translations } from "../../i18n/translations";

/**
 * VMU-257 — "A melody that spins": degree pills instead of a free-text field
 * of English note names.
 */

const fr = translations.fr.comp;

const setup = (txt = translations.en.comp) => {
  const setters = { setSuggestedBassTrack: vi.fn(), setCustomRhythm: vi.fn(), setCustomDrums: vi.fn() };
  render(
    <CompositionPanel
      txt={txt}
      activeTracks={{ drums: [], melody: [], progression: ["I"], rhythm: [0] }}
      currentStep={-1}
      {...setters}
    />,
  );
  fireEvent.click(screen.getByTestId("comp-advanced-toggle"));
  fireEvent.click(screen.getByTestId("comp-mode-iso"));
  return setters;
};

const toBass = () => fireEvent.change(screen.getByTestId("comp-target"), { target: { value: "Bass" } });
// VMU-258: the recipe opens on the « Mélodie » row; a drum is chosen by hand.
const toKick = () => fireEvent.change(screen.getByTestId("comp-target"), { target: { value: "Kick" } });
const degrees = () => screen.getAllByTestId("comp-iso-degree").map((b) => Number(b.dataset.degree));
const lastBass = (fn) => fn.mock.calls[fn.mock.calls.length - 1][0];

describe("VMU-257 — the degree pills", () => {
  it("default to 1 · 3 · 5 · 7, with no text field and no grid", () => {
    setup();
    toBass();
    expect(degrees()).toEqual([1, 3, 5, 7]);
    expect(screen.queryByTestId("comp-iso-pitches")).toBeNull();
    expect(document.querySelector(".isorhythm-steps-grid")).toBeNull();
    expect(screen.getByTestId("comp-iso-section").textContent).not.toMatch(/talea|color|Silence|Rest/i);
  });

  it("+ opens the degrees 1 to 8 and adds the chosen one; a press removes a pill", () => {
    setup();
    toBass();
    fireEvent.click(screen.getByTestId("comp-iso-add"));
    expect(screen.getAllByTestId("comp-iso-pick").map((b) => Number(b.dataset.degree))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    fireEvent.click(screen.getAllByTestId("comp-iso-pick")[7]);
    expect(degrees()).toEqual([1, 3, 5, 7, 8]);
    expect(screen.queryByTestId("comp-iso-picker")).toBeNull();

    fireEvent.click(screen.getAllByTestId("comp-iso-degree")[1]);
    expect(degrees()).toEqual([1, 5, 7, 8]);
  });

  it("never removes the last pill", () => {
    setup();
    toBass();
    for (let i = 0; i < 6; i += 1) fireEvent.click(screen.getAllByTestId("comp-iso-degree")[0]);
    expect(degrees()).toEqual([7]);
  });

  it("work from the keyboard: Tab to a pill, Enter removes it, Space on + opens the picker", async () => {
    const user = userEvent.setup();
    setup();
    toBass();
    screen.getAllByTestId("comp-iso-degree")[0].focus();
    await user.keyboard("{Enter}");
    expect(degrees()).toEqual([3, 5, 7]);
    screen.getByTestId("comp-iso-add").focus();
    await user.keyboard(" ");
    expect(screen.getByTestId("comp-iso-picker")).toBeTruthy();
    screen.getAllByTestId("comp-iso-pick")[1].focus();
    await user.keyboard("{Enter}");
    expect(degrees()).toEqual([3, 5, 7, 2]);
  });

  it("send degree pitches to the bass, with no forced leading tone", () => {
    const { setSuggestedBassTrack } = setup();
    toBass();
    fireEvent.click(screen.getAllByTestId("comp-iso-degree")[3]); // 1 · 3 · 5
    const sent = lastBass(setSuggestedBassTrack);
    expect(sent.leadingTone).toBe(false);
    const pitches = Object.keys(sent.pitchSteps).map(Number).sort((a, b) => a - b).map((i) => sent.pitchSteps[i]);
    expect(pitches.slice(0, 6)).toEqual(["deg:1", "deg:3", "deg:5", "deg:1", "deg:3", "deg:5"]);
  });
});

describe("VMU-257 — a drum destination greys the pitches", () => {
  it("the pills are disabled and one sentence says a drum plays no notes", () => {
    setup();
    toKick();
    for (const pill of screen.getAllByTestId("comp-iso-degree")) expect(pill.disabled).toBe(true);
    expect(screen.getByTestId("comp-iso-add").disabled).toBe(true);
    expect(screen.getByTestId("comp-iso-hint").textContent).toBe(translations.en.comp.isoNotForDrum);
    toBass();
    expect(screen.getAllByTestId("comp-iso-degree")[0].disabled).toBe(false);
    expect(screen.getByTestId("comp-iso-hint").textContent).toBe(translations.en.comp.isoDegreeHint);
  });

  it("in French: « une caisse ne joue pas de notes »", () => {
    setup(fr);
    toKick();
    expect(screen.getByTestId("comp-iso-hint").textContent.toLowerCase()).toContain("une caisse ne joue pas de notes");
  });
});

describe("VMU-257 — no English note name in the French panel", () => {
  it("the melody section shows no C3 / E3 / G3 / B3", () => {
    setup(fr);
    toBass();
    const section = screen.getByTestId("comp-iso-section");
    expect(section.textContent).not.toMatch(/\b[A-G][#b]?\d\b/);
    expect(section.textContent).not.toMatch(/talea|color/i);
    expect(section.querySelector("input[type='text']")).toBeNull();
  });
});
