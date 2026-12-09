// VMU-260 — « Notes à viser » in the « Mélodie » row's note picker: with a preset
// on, the pastilles that are target notes of the cell's chord carry the
// instruments' mark (data-target, the dashed --role-target ring in CSS) and the
// picker a one-line legend; « Aucune » marks nothing.
import React, { useEffect } from "react";
import { render, fireEvent, cleanup, act } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import SequencerPanel from "../../Panels/SequencerPanel";
import { AppProvider, useAppContext } from "../../../context/AppContext";
import { PlaybackProvider } from "../../../context/PlaybackContext";
import { useStudioMode } from "../../../hooks/useStudioMode";
import { MELODY_ROW_ID } from "../../../core/melodyRow";
import { translations } from "../../../i18n/translations";

beforeEach(() => {
  window.localStorage.clear();
  roll = undefined;
});
afterEach(cleanup);

let setPreset;
function Inner() {
  const hook = useStudioMode();
  const { dispatch } = useAppContext();
  useEffect(() => {
    setPreset = (value) => dispatch({ type: "SET_UI_VALUE", payload: { key: "targetNotesPreset", value } });
  });
  const melody = {
    settings: hook.melody,
    circle: hook.mathCircle,
    onChange: hook.setMelody,
    onToggle: hook.toggleMelody,
    onNewVersion: hook.newMelodyVersion,
    onFreeze: hook.freezeMelody,
    write: { onChoose: hook.writeMelodyCell, onHear: () => {} },
  };
  return (
    <PlaybackProvider value={{ currentStep: -1, isPlaying: false, currentBpm: 120, togglePlayback: () => {}, handleBpmChange: () => {} }}>
      <SequencerPanel timeline={hook.timeline} currentStep={-1} currentBpm={120} activeBrick={hook.activeBrick} melody={melody} />
    </PlaybackProvider>
  );
}
const Harness = () => (
  <AppProvider>
    <Inner />
  </AppProvider>
);

const T = translations.fr.melodyWrite;
const cell = (step) => document.querySelector(`[data-track="${MELODY_ROW_ID}"] [data-write="${step}"]`);
const picker = () => document.querySelector("[data-melody-pick]");
// The Studio's progression lasts four bars of 16 steps, one chord a bar: the cell
// of a later chord is on a later page of the melodic roll.
let roll;
const open = (step) => {
  roll ??= cell(0).closest(".piano-roll");
  if (!cell(step)) fireEvent.click(roll.querySelectorAll(".page-btn")[Math.floor(step / 16)]);
  fireEvent.click(cell(step));
  return picker();
};
const targeted = () => [...picker().querySelectorAll("[data-target]")].map((n) => n.querySelector(".melody-pick__name").textContent);

describe("VMU-260 « Notes à viser » on the picker's pastilles", () => {
  it("« Ce qui dit majeur ou mineur » on C · G · Am · F: exactly the third of each chord is marked", () => {
    render(<Harness />);
    // The preset is « majorMinor » by default; the Studio's first bar is C · G · Am · F.
    const thirds = [
      [0, "Mi"],
      [16, "Si"],
      [32, "Do"],
      [48, "La"],
    ];
    for (const [step, third] of thirds) {
      open(step);
            expect(targeted(), `step ${step}`).toEqual([third]);
      expect(picker().querySelector("[data-pick-legend]").textContent).toBe(T.targetLegend);
      const marked = picker().querySelector("[data-target]");
      expect(marked.getAttribute("aria-label")).toContain(T.noteTarget);
      fireEvent.keyDown(picker(), { key: "Escape" });
    }
  });

  it("« Aucune »: no pastille is marked, no legend", () => {
    render(<Harness />);
    act(() => setPreset("off"));
    open(0);
    expect(picker().querySelectorAll("[data-target]")).toHaveLength(0);
    expect(picker().querySelector("[data-pick-legend]")).toBeNull();
  });

  it("« Le squelette » marks the root and the fifth, the skeleton is the root and the fifth", () => {
    render(<Harness />);
    act(() => setPreset("skeleton"));
    open(0);
    expect(targeted().sort()).toEqual(["Do", "Sol"]);
  });
});
