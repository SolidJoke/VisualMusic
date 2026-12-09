// VMU-130 (step C) — the « Mélodie » row's note picker in the sequencer: a
// click (or Enter) on a cell opens the notes of the cell's chord as pastilles
// (filled = the chord's, dotted = the key's others); a choice writes the
// degree; the octave ↓ / ↑; « Silence »; the keyboard path (arrows, Enter,
// Escape, the focus back on the cell); the freeze notice; « Chance » mode
// leaves the cells alone.
import React, { useEffect } from "react";
import { render, fireEvent, act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, beforeEach, vi } from "vitest";
import SequencerPanel from "../../Panels/SequencerPanel";
import PianoRoll from "../PianoRoll";
import { AppProvider } from "../../../context/AppContext";
import { PlaybackProvider } from "../../../context/PlaybackContext";
import { useStudioMode } from "../../../hooks/useStudioMode";
import { MELODY_ROW_ID } from "../../../core/melodyRow";
import { cellChoices, noteName } from "../../../core/melodyWrite";
import { emptyChance } from "../../../core/chance";
import { translations } from "../../../i18n/translations";

beforeEach(() => window.localStorage.clear());

let studio;
const onHear = vi.fn();
function Harness() {
  const hook = useStudioMode();
  useEffect(() => {
    studio = hook;
  });
  const melody = {
    settings: hook.melody,
    circle: hook.mathCircle,
    onChange: hook.setMelody,
    onToggle: hook.toggleMelody,
    onNewVersion: hook.newMelodyVersion,
    onFreeze: hook.freezeMelody,
    write: { onChoose: hook.writeMelodyCell, onHear },
  };
  return (
    <AppProvider>
      <PlaybackProvider value={{ currentStep: -1, isPlaying: false, currentBpm: 120, togglePlayback: () => {}, handleBpmChange: () => {} }}>
        <SequencerPanel timeline={hook.timeline} currentStep={-1} currentBpm={120} activeBrick={hook.activeBrick} melody={melody} />
      </PlaybackProvider>
    </AppProvider>
  );
}

const T = translations.fr.melodyWrite;
const cell = (step) => document.querySelector(`[data-track="${MELODY_ROW_ID}"] [data-write="${step}"]`);
const picker = () => document.querySelector("[data-melody-pick]");
const pastille = (degree) => picker().querySelector(`[data-pick="${degree}"]`);
const rowLabel = (step) => cell(step).querySelector(".step__pitch-label")?.textContent ?? null;
const rowPitch = (step) => studio.timeline.tracks.find((t) => t.id === MELODY_ROW_ID).steps[step]?.pitch ?? null;

describe("VMU-130 the note picker of a « Mélodie » cell", () => {
  it("every cell of the row is a button that opens the picker; one tab stop for the row", () => {
    render(<Harness />);
    const cells = document.querySelectorAll(`[data-track="${MELODY_ROW_ID}"] [data-write]`);
    expect(cells.length).toBe(16);
    expect([...cells].filter((c) => c.tabIndex === 0)).toHaveLength(1);
    expect(cell(0).getAttribute("role")).toBe("button");
    expect(cell(0).getAttribute("aria-haspopup")).toBe("dialog");
    expect(cell(0).getAttribute("aria-label")).toBe(T.cellEmpty.replace("{t}", "Mélodie").replace("{n}", "1"));
    // The other rows are not writable.
    expect(document.querySelectorAll("[data-write]").length).toBe(16);
    expect(picker()).toBeNull();
    fireEvent.click(cell(4));
    expect(picker()).not.toBeNull();
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe(T.dialog.replace("{n}", "5"));
    expect(cell(4).getAttribute("aria-expanded")).toBe("true");
  });

  it("shows the cell's chord: its notes filled, the key's other notes dotted, labelled by degree and note name", () => {
    render(<Harness />);
    fireEvent.click(cell(0));
    const choices = cellChoices(studio.timeline, 0);
    const chordNotes = [...picker().querySelectorAll('[data-kind="chord"]')];
    const keyNotes = [...picker().querySelectorAll('[data-kind="key"]')];
    expect(chordNotes.map((b) => Number(b.dataset.pick))).toEqual(choices.notes.filter((n) => n.kind === "chord").map((n) => n.degree));
    expect(keyNotes.map((b) => Number(b.dataset.pick))).toEqual(choices.notes.filter((n) => n.kind === "key").map((n) => n.degree));
    expect(chordNotes.length + keyNotes.length).toBe(7);
    chordNotes.forEach((b) => expect(b.className).toContain("melody-pick__note--chord"));
    keyNotes.forEach((b) => expect(b.className).toContain("melody-pick__note--key"));
    const first = choices.notes[0];
    expect(chordNotes[0].textContent).toBe(`${first.degree}${noteName(first.pc, "eu")}`);
    expect(chordNotes[0].getAttribute("aria-label")).toBe(T.noteChord.replace("{d}", String(first.degree)).replace("{name}", noteName(first.pc, "eu")));
    expect(picker().textContent).toContain(T.chordTones);
    expect(picker().textContent).toContain(T.keyNotes);
  });

  it("a choice writes the degree, the octave ↓ / ↑ moves it, « Silence » empties the cell", () => {
    render(<Harness />);
    fireEvent.click(cell(2));
    fireEvent.click(pastille(3));
    expect(rowPitch(2)).toBe("deg:3@0");
    expect(rowLabel(2)).toBe("3");
    expect(pastille(3).getAttribute("aria-pressed")).toBe("true");
    expect(onHear).not.toHaveBeenCalled();
    // One note per cell.
    fireEvent.click(pastille(5));
    expect(rowPitch(2)).toBe("deg:5@0");
    expect(pastille(3).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(picker().querySelector('[data-pick-octave="up"]'));
    expect(rowPitch(2)).toBe("deg:5@1");
    expect(rowLabel(2)).toBe("5↑");
    expect(picker().querySelector('[data-pick-octave="value"]').textContent).toBe("+1");
    fireEvent.click(picker().querySelector('[data-pick-octave="up"]'));
    expect(picker().querySelector('[data-pick-octave="up"]').disabled).toBe(true);
    fireEvent.click(picker().querySelector('[data-pick="silence"]'));
    expect(rowPitch(2)).toBeNull();
    expect(picker().querySelector('[data-pick="silence"]').getAttribute("aria-pressed")).toBe("true");
    // « Écouter la mesure » asks to hear this cell's measure.
    fireEvent.click(picker().querySelector("[data-pick-hear]"));
    expect(onHear).toHaveBeenCalledWith(2);
  });

  it("keyboard: Enter opens, the arrows move, Enter chooses, Escape closes and gives the focus back to the cell", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    act(() => cell(0).focus());
    // The arrows move along the row's cells.
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(document.activeElement).toBe(cell(2));
    await user.keyboard("{Enter}");
    expect(picker()).not.toBeNull();
    const notes = [...picker().querySelectorAll("[data-kind]")];
    expect(document.activeElement).toBe(notes[0]);
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(notes[1]);
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(document.activeElement).toBe(picker().querySelector('[data-pick="silence"]'));
    await user.keyboard("{Home}{ArrowDown}{Enter}");
    expect(rowPitch(2)).toBe(`deg:${notes[1].dataset.pick}@0`);
    await user.keyboard("{Escape}");
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(cell(2));
    // Reopened, the focus is on the note in the cell.
    await user.keyboard(" ");
    expect(document.activeElement).toBe(pastille(notes[1].dataset.pick));
  });

  it("an edit while « Proposer » owns the row freezes it, and says so", () => {
    render(<Harness />);
    act(() => studio.toggleMelody());
    const step = studio.timeline.tracks.find((t) => t.id === MELODY_ROW_ID).steps.findIndex(Boolean);
    fireEvent.click(cell(step));
    const current = rowPitch(step);
    // The picker opens on the cell's own octave and writes there: another note
    // is another DEGREE. (Comparing against `deg:N@0` picked the cell's own
    // degree whenever the seeded line sat at octave +1 / -1, a no-op the row
    // rightly does not freeze for: a random-seed failure of ~1 in 4.)
    const currentDegree = /^deg:(\d+)@/.exec(current)[1];
    const other = [...picker().querySelectorAll("[data-kind]")].find((b) => b.dataset.pick !== currentDegree);
    fireEvent.click(other);
    expect(studio.melody.on).toBe(false);
    expect(picker().querySelector("[data-pick-notice]").textContent).toBe(T.frozeProposal);
  });

  it("« Fermer » closes; a press outside closes too", () => {
    render(<Harness />);
    fireEvent.click(cell(1));
    fireEvent.click(picker().querySelector("[data-pick-close]"));
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(cell(1));
    fireEvent.click(cell(1));
    fireEvent.pointerDown(document.body);
    expect(picker()).toBeNull();
  });
});

describe("VMU-130 « Chance » mode leaves the row's cells alone", () => {
  it("no writable cell while a touch sets a chance", () => {
    const track = { id: MELODY_ROW_ID, name: "Melody", role: "melody", steps: Array(128).fill(null) };
    const write = { trackId: MELODY_ROW_ID, T, notation: "eu", playing: false, muted: false, describe: () => ({ choices: null, chordName: "" }), onChoose: vi.fn(), onHear: vi.fn() };
    const chance = { T: translations.fr.chance, settings: emptyChance(1), dropped: {}, mode: true, onCycle: vi.fn(), onDensity: vi.fn() };
    const { rerender } = render(<PianoRoll tracks={[track]} totalSteps={64} write={write} chance={chance} />);
    expect(document.querySelectorAll("[data-write]").length).toBe(0);
    rerender(<PianoRoll tracks={[track]} totalSteps={64} write={write} chance={{ ...chance, mode: false }} />);
    expect(document.querySelectorAll("[data-write]").length).toBe(16);
  });
});
