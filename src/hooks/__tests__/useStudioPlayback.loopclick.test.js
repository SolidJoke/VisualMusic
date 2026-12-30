// VMU-274 — a click on a chord of the loop plays what the loop plays at its
// place, whatever was clicked before; a chord of no place sounds in root
// position, as it did.
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { useStudioPlayback } from "../useStudioPlayback";
import { BRICKS } from "../../core/bricks";
import { buildHeldDocument } from "../../core/heldLayers";
import { chordsInWindow, describeChord } from "../../core/timeline";
import { resolveChordAt } from "../../audio/dispatch";

vi.mock("tone", () => ({
  now: vi.fn(() => 1.0),
  getDraw: vi.fn(() => ({ schedule: vi.fn() })),
  Transport: { scheduleOnce: vi.fn(), start: vi.fn() },
}));

vi.mock("../../audio/AudioEngine", () => ({ playDictionaryNote: vi.fn() }));

const scheduler = {
  ensureAudioReady: vi.fn(() => Promise.resolve()),
  startPlaybackSession: vi.fn(() => 1),
  isCurrentSession: vi.fn(() => true),
};

/** Renders the click on `loopDoc` and returns (chord, place) => the notes it played. */
function clicker(loopDoc, chordOctaveOffset = 0) {
  let heard = [];
  let shown = [];
  const { result, rerender } = renderHook(
    (props) =>
      useStudioPlayback({
        playbackInstrument: "piano",
        selectedRootStringGuitar: null,
        selectedRootStringBass: null,
        activeBrick: null,
        chordOctaveOffset,
        currentAbsoluteNotes: props.current,
        loopDoc,
        setCurrentAbsoluteNotes: (notes) => (heard = notes),
        setCurrentlyPlayingNotes: (notes) => notes.length && (shown = notes),
        setClickedChord: vi.fn(),
        scheduler,
      }),
    { initialProps: { current: [] } },
  );
  return async (chord, place) => {
    await act(() => result.current.handleChordClick(chord, place));
    rerender({ current: heard });
    expect(shown).toEqual(heard);
    return heard;
  };
}

/** Clicks every chord of the loop, last to first then first to last. */
async function clickRound(doc, octave) {
  const click = clicker(doc, octave);
  const spans = chordsInWindow(doc);
  const order = [...spans].reverse().concat(spans);
  let cases = 0;
  for (const span of order) {
    const notes = await click(describeChord(doc.key, span.chord), span.index);
    expect(notes, `${doc.key.rootValue} place ${span.index}`).toEqual(resolveChordAt(doc, span.startStep, octave).absolutePitches);
    cases++;
  }
  return cases;
}

describe("VMU-274: a click on a chord of the loop", () => {
  it.each(["off", "on"])("button %s: the loop's notes, over the 27 styles, A and B", async (state) => {
    let cases = 0;
    for (const theme of ["A", "B"]) {
      for (let brickIndex = 0; brickIndex < BRICKS.length; brickIndex++) {
        const plain = buildHeldDocument({ brickIndex, theme });
        const doc = state === "on" ? { ...plain, chainedChords: true } : plain;
        cases += await clickRound(doc, 0);
      }
    }
    console.log(`VMU-274: ${cases} clicks compared with the loop (button ${state})`);
    expect(cases).toBeGreaterThan(400);
  });

  it("follows « Octave des accords »", async () => {
    await clickRound({ ...buildHeldDocument({ brickIndex: 0, theme: "A" }), chainedChords: true }, 2);
  });

  it("a chord with no place, or whose place holds another chord, sounds in root position", async () => {
    const doc = { ...buildHeldDocument({ brickIndex: 0, theme: "A" }), chainedChords: true };
    const click = clicker(doc);
    const second = describeChord(doc.key, doc.chords[1]);
    const root = await click(second);
    expect(root).not.toEqual(resolveChordAt(doc, doc.chords[0].durationSteps).absolutePitches);
    expect(await click(second, 0)).toEqual(root);
    expect(await click(second, 99)).toEqual(root);
  });
});
