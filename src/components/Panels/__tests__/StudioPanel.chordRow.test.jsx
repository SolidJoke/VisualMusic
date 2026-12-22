/**
 * VMU-270 — the Studio panel's chord row: one chord lit (by place, not by
 * degree), a plain line instead of the warning sign when the loop ends on the
 * tonic, and the suggestions block read from src/i18n.
 *
 * jsdom does no layout: whether four chords fit a phone is a matter for a
 * browser, not for this file.
 */
import React, { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import StudioPanel from "../StudioPanel";
import { BRICKS } from "../../../core/bricks";
import { generateChordsFromNNS } from "../../../core/theory";
import { translations } from "../../../i18n/translations";

let mockLang = "en";
vi.mock("../../../context/AppContext", () => ({
  useAppContext: () => ({
    lang: mockLang,
    txt: translations[mockLang],
    notation: "us",
    state: { uiTheme: "modern" },
  }),
}));

afterEach(() => {
  cleanup();
  mockLang = "en";
});

// BRICKS[0]: C major.
const brick = BRICKS[0];

function Harness({ initial = brick.nnsProgression }) {
  const [progression, setProgression] = useState(initial);
  const [clicked, setClicked] = useState(null);
  // As useStudioMode's editChords does: the operation runs at once, on a list.
  const editChords = (operation) => {
    const next = operation(progression.map((nns) => ({ nns, durationSteps: 4 })));
    setProgression(next.map((chord) => chord.nns));
  };
  return (
    <>
      {/* A chord touched elsewhere (the key's pills): its own object, no place. */}
      <button type="button" onClick={() => setClicked(generateChordsFromNNS(brick.rootValue, brick.scaleKey, ["1"])[0])}>
        pill
      </button>
      <StudioPanel
        currentBrickIndex={0}
        setCurrentBrickIndex={() => {}}
        activeBrick={brick}
        currentTheme="A"
        setCurrentTheme={() => {}}
        chordOctaveOffset={0}
        setChordOctaveOffset={() => {}}
        setCurrentAbsoluteNotes={() => {}}
        activeProgression={progression}
        clickedChord={clicked}
        setClickedChord={setClicked}
        handleChordClick={(chord) => setClicked(chord)}
        inversionText=""
        suggestedBassTrack={null}
        setSuggestedBassTrack={() => {}}
        setCustomProgression={(next) => setProgression(next ?? brick.nnsProgression)}
        editChords={editChords}
        customRhythm={null}
        setCustomRhythm={() => {}}
        targetNotesPreset={null}
        setTargetNotesPreset={() => {}}
      />
    </>
  );
}

const row = () => [...document.querySelector(".magic-progression-container").children];
const chordButtons = () => row().map((cell) => cell.querySelector("button"));
const lit = () => chordButtons().flatMap((button, i) => (button.classList.contains("active") ? [i] : []));
const touch = (i) => fireEvent.click(chordButtons()[i]);
const quickStart = (name) => fireEvent.click(screen.getByRole("button", { name }));

describe("VMU-270 — one chord lit: the touched place", () => {
  it("II-V-I ends on two I chords: touching one lights that one only", () => {
    render(<Harness />);
    quickStart("II-V-I");
    expect(chordButtons().map((b) => b.textContent)).toEqual(["Dm7", "G7", "Cmaj7", "Cmaj7"]);

    touch(3);
    expect(lit()).toEqual([3]);
    touch(2);
    expect(lit()).toEqual([2]);
  });

  it("a chord touched elsewhere has no place: every chord of its degree is lit, as before", () => {
    render(<Harness initial={["1", "5", "1", "4"]} />);
    touch(2);
    fireEvent.click(screen.getByRole("button", { name: "pill" }));
    expect(lit()).toEqual([0, 2]);
  });

  it("no place stays lit after another progression is loaded, nor after the same one is loaded again", () => {
    render(<Harness />);
    quickStart("II-V-I");
    touch(3);
    quickStart("Pop Standard I-V-vi-IV");
    expect(lit()).toEqual([]);

    quickStart("II-V-I");
    expect(lit()).toEqual([]);
    touch(3);
    quickStart("II-V-I");
    expect(lit()).toEqual([]);
  });

  it("a suggestion goes after the second of two identical chords, which stays the one lit", () => {
    render(<Harness initial={["2-7", "1", "1", "5"]} />);
    touch(2);
    fireEvent.click(screen.getAllByTestId("suggestion-place-after")[0]);
    expect(chordButtons().map((b) => b.textContent)).toEqual(["Dm7", "C", "C", "F", "G"]);
    expect(lit()).toEqual([2]);
  });
});

describe("VMU-270 — the loop ends on the tonic: a plain line, no warning sign", () => {
  const tip = () => screen.queryByTestId("loop-tip");

  it.each(["en", "fr", "pt", "zh"])("%s: the line is under the row, from src/i18n, with no hover text", (lang) => {
    mockLang = lang;
    render(<Harness initial={["2-", "5", "1"]} />);
    expect(translations[lang].studioLoopTip).toBeTruthy();
    expect(tip().textContent).toBe(translations[lang].studioLoopTip);
    expect(tip().getAttribute("title")).toBeNull();
    // Outside the row: the layout probes read each of its children as a chord.
    expect(row()).toHaveLength(3);
    expect(document.body.textContent).not.toContain("⚠");
    expect(document.querySelector('[title^="Alerte tension"]')).toBeNull();
  });

  it("not shown when the loop ends on another degree", () => {
    render(<Harness initial={["2-", "1", "5"]} />);
    expect(tip()).toBeNull();
  });

  it("not shown for two chords", () => {
    render(<Harness initial={["5", "1"]} />);
    expect(tip()).toBeNull();
  });
});

describe("VMU-270 — the suggestions block speaks the page's language", () => {
  it.each(["en", "fr", "pt", "zh"])("%s: title and reasons come from src/i18n", (lang) => {
    mockLang = lang;
    const { protoA } = translations[lang];
    render(<Harness initial={["1", "5", "6-", "4"]} />);
    touch(0);
    const block = document.querySelector(".dict-panel__emotion-card");
    expect(block.textContent).toContain(protoA.chordSuggestionsLabel);
    expect(block.textContent).toContain(protoA.chordReasons.diatonic);
    expect(block.textContent).toContain(protoA.chordReasons.dominantFor.replace("{target}", "IV"));
    expect(block.textContent).not.toContain("Accords Suivants Suggérés");
    expect(block.textContent).not.toContain("Enchaînement diatonique classique");
  });
});
