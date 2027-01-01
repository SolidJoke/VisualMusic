// VMU-284 — the « Continuer ma phrase » tab of the melody panel: the two tabs,
// one block per measure with its way, the reasons that switch the button off,
// what will be replaced, one click, Escape.
import React, { useEffect } from "react";
import { render, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import MelodyLane from "../MelodyLane";
import ContinuePhrase from "../ContinuePhrase";
import { useStudioMode } from "../../hooks/useStudioMode";
import { translations } from "../../i18n/translations";
import { MELODY_ROW_ID } from "../../core/melodyRow";
import { noteName, writtenPitch } from "../../core/melodyWrite";
import { describeChord } from "../../core/timeline";
import { measureChords } from "../../core/phraseContinue";

beforeEach(() => window.localStorage.clear());

let studio;
function Harness({ T = translations.fr.continuePhrase, bars }) {
  const hook = useStudioMode();
  useEffect(() => {
    studio = hook;
  });
  const timeline = hook.timeline;
  return (
    <MelodyLane
      T={translations.fr.melodyLane}
      settings={hook.melody}
      circle={hook.mathCircle}
      onChange={hook.setMelody}
      onToggle={hook.toggleMelody}
      onNewVersion={hook.newMelodyVersion}
      onFreeze={hook.freezeMelody}
      continuation={{
        T,
        preview: hook.previewContinuation,
        apply: hook.continueMelody,
        bars: bars ?? timeline.lengthMeasures,
        chordsAt: (bar) => measureChords(timeline, bar).map((c) => describeChord(timeline.key, c).chordNameEU).join(" "),
        noteName: (midi) => noteName(midi % 12, "eu"),
      }}
    />
  );
}
const q = (container, id) => container.querySelector(`[data-melody="${id}"]`);
const click = (container, id) => fireEvent.click(q(container, id));
const lit = () => studio.timeline.tracks.find((t) => t.id === MELODY_ROW_ID).steps.slice(0, 64).filter(Boolean).length;
const write = (pairs) => pairs.forEach(([step, degree]) => act(() => void studio.writeMelodyCell(step, writtenPitch(degree, 0))));
function openContinue() {
  const view = render(<Harness />);
  click(view.container, "open");
  click(view.container, "tab-continue");
  return view;
}

describe("VMU-284 the « Continuer ma phrase » tab", () => {
  it("opens on « Proposer », unchanged; the other tab takes its place", () => {
    const { container } = render(<Harness />);
    click(container, "open");
    expect(q(container, "tab-propose").getAttribute("aria-pressed")).toBe("true");
    expect(q(container, "propose")).not.toBeNull();
    expect(q(container, "continue")).toBeNull();
    click(container, "tab-continue");
    expect(q(container, "propose")).toBeNull();
    expect(q(container, "continue")).not.toBeNull();
    click(container, "tab-propose");
    expect(q(container, "propose")).not.toBeNull();
  });

  it("an empty phrase: the button is off and says why", () => {
    const { container } = openContinue();
    expect(q(container, "continue-go").disabled).toBe(true);
    expect(q(container, "reason").textContent).toBe("Écris d'abord quelques notes dans la mesure 1, ou touche Proposer.");
    click(container, "phrase-bars-2");
    expect(q(container, "reason").textContent).toBe(translations.fr.continuePhrase.reasonEmptyTwo);
  });

  it("a phrase outside the scale: the reason", () => {
    const { container } = openContinue();
    write([[0, 3]]);
    expect(q(container, "continue-go").disabled).toBe(false);
    act(() => studio.sections.add());
    act(() => studio.editChords(() => [{ nns: "2", rootPc: 2, type: "chord_major", durationSteps: 64 }]));
    write([[0, 3]]);
    expect(q(container, "reason").textContent).toBe(translations.fr.continuePhrase.reasonScale);
    expect(q(container, "continue-go").disabled).toBe(true);
  });

  it("a loop too short for the phrase: the reason", () => {
    const short = { reason: "tooShort", blocks: 0, ways: [], approximate: [], replaces: false, written: false, notes: [], pattern: null };
    const { container } = render(
      <ContinuePhrase
        api={{ T: translations.fr.continuePhrase, preview: () => short, apply: () => {}, bars: 1, chordsAt: () => "Do", noteName: () => "" }}
        proposing={false}
        phrase={{ bars: 1, ways: [] }}
        onPhrase={() => {}}
      />,
    );
    expect(q(container, "reason").textContent).toBe(translations.fr.continuePhrase.reasonShort);
    expect(q(container, "continue-go").disabled).toBe(true);
  });

  it("four blocks with a way each; the notes shown follow the way chosen", () => {
    const { container } = openContinue();
    write([[0, 3], [3, 2], [6, 3], [9, 5], [12, 3]]);
    const notes = (i) => q(container, `notes-${i}`).textContent;
    expect(notes(0)).toBe("Mi Ré Mi Sol Mi");
    expect([1, 2, 3].map((i) => q(container, `way-${i}`).value)).toEqual(["follow", "same", "wider"]);
    const before = [1, 2, 3].map(notes);
    fireEvent.change(q(container, "way-1"), { target: { value: "reversed" } });
    expect(q(container, "way-1").value).toBe("reversed");
    expect(notes(1)).toBe("Mi Fa Mi Do Mi");
    expect([2, 3].map(notes)).toEqual(before.slice(1));
  });

  it("says the notes already there are replaced, then that it is written; one click, one undo", () => {
    const { container } = openContinue();
    write([[0, 3], [3, 2], [33, 1]]);
    expect(q(container, "say").textContent).toBe(translations.fr.continuePhrase.replaces);
    click(container, "continue-go");
    expect(lit()).toBe(8);
    expect(q(container, "say").textContent).toBe(translations.fr.continuePhrase.written);
    act(() => studio.undo());
    expect(lit()).toBe(3);
  });

  it("a live proposal: says it will be frozen", () => {
    const { container } = openContinue();
    act(() => studio.toggleMelody());
    expect(q(container, "say").textContent).toContain(translations.fr.continuePhrase.freezes);
  });

  it("Escape closes the panel and gives its button the focus; not a window's Escape", () => {
    const { container } = openContinue();
    const outside = document.body.appendChild(document.createElement("button"));
    fireEvent.keyDown(outside, { key: "Escape" });
    expect(q(container, "panel")).not.toBeNull();
    outside.remove();
    const heard = [];
    const listen = () => heard.push("drawer");
    document.addEventListener("keydown", listen);
    fireEvent.keyDown(q(container, "tab-continue"), { key: "Escape" });
    document.removeEventListener("keydown", listen);
    expect(q(container, "panel")).toBeNull();
    expect(document.activeElement).toBe(q(container, "open"));
    expect(heard).toEqual([]);
  });

  it("the four languages have the same keys", () => {
    const keys = (lang) => Object.keys(translations[lang].continuePhrase).sort();
    for (const lang of ["en", "pt", "zh"]) expect(keys(lang)).toEqual(keys("fr"));
  });
});
