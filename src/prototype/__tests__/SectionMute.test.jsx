// VMU-250 — M / S in each row's header mute / solo the row in the ACTIVE
// section only; the section row shows which rows each section mutes.
import React, { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import PianoRoll from "../../components/Sequencer/PianoRoll";
import SectionRow from "../SectionRow";
import { translations } from "../../i18n/translations";
import { mutedTracks, soloTrack, toggleMute } from "../../core/sections";
import { buildStudioTimeline, loopSteps } from "../../core/timeline";

const T = translations.fr.protoA;
const timeline = buildStudioTimeline({ brickIndex: 0 });
const ids = timeline.tracks.map((t) => t.id);
const start = {
  sections: [{ id: "A", chords: null }, { id: "B", chords: null }],
  chain: [{ section: "A", repeats: 1 }, { section: "B", repeats: 1 }],
  active: "A",
};

function Harness({ initial = start }) {
  const [arrangement, setArrangement] = useState(initial);
  const muted = mutedTracks(arrangement, arrangement.active);
  const sections = { arrangement, select: () => {}, add: () => {}, duplicate: () => {}, remove: () => {}, addToChain: () => {}, removeFromChain: () => {}, moveInChain: () => {}, cycleRepeats: () => {} };
  const soloId = muted.length === ids.length - 1 ? ids.find((id) => !muted.includes(id)) : null;
  const mute = {
    T,
    section: arrangement.active,
    muted,
    soloId,
    onMute: (id) => setArrangement((a) => toggleMute(a, a.active, id)),
    onSolo: (id) => setArrangement((a) => soloTrack(a, a.active, id, ids)),
  };
  return (
    <>
      <SectionRow T={T} sections={sections} chain={null} timeline={timeline} chainPosition={null} isPlaying={false} />
      <PianoRoll tracks={timeline.tracks.filter((t) => t.role !== "chordHits")} totalSteps={loopSteps(timeline)} mute={mute} />
      <output data-testid="mask">{JSON.stringify(arrangement.sections.map((s) => [s.id, s.muted ?? []]))}</output>
    </>
  );
}

describe("VMU-250 mute / solo in the rows", () => {
  it("M on the Kick row mutes it in the active section only, and the section row shows it", () => {
    const { container } = render(<Harness />);
    const kickButton = container.querySelector('[data-mute="drum-0"]');
    expect(kickButton.getAttribute("aria-pressed")).toBe("false");
    expect(kickButton.getAttribute("aria-label")).toBe("Couper Kick dans la section A");
    fireEvent.click(kickButton);
    expect(screen.getByTestId("mask").textContent).toBe('[["A",["drum-0"]],["B",[]]]');
    expect(container.querySelector('[data-mute="drum-0"]').getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector('.track-row[data-track="drum-0"]').hasAttribute("data-muted")).toBe(true);
    expect(container.querySelector('.track-row[data-track="drum-1"]').hasAttribute("data-muted")).toBe(false);
    expect(screen.getByTestId("section-mutes-A").getAttribute("data-muted")).toBe("drum-0");
    expect(screen.queryByTestId("section-mutes-B")).toBeNull();
    fireEvent.click(container.querySelector('[data-mute="drum-0"]'));
    expect(screen.queryByTestId("section-mutes-A")).toBeNull();
  });

  it("S solos a row (the others muted), S again restores them", () => {
    const { container } = render(<Harness />);
    fireEvent.click(container.querySelector('[data-solo="drum-2"]'));
    const shown = JSON.parse(screen.getByTestId("mask").textContent);
    expect(shown[0][1]).not.toContain("drum-2");
    expect(shown[0][1].length).toBe(ids.length - 1);
    expect(container.querySelector('[data-solo="drum-2"]').getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(container.querySelector('[data-solo="drum-2"]'));
    expect(screen.getByTestId("mask").textContent).toBe('[["A",[]],["B",[]]]');
  });

  it("without `mute` the rows have no buttons (the Dictionary, the classic page)", () => {
    const { container } = render(<PianoRoll tracks={timeline.tracks} totalSteps={64} />);
    expect(container.querySelector(".track-mute")).toBeNull();
  });
});
