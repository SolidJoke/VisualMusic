// VMU-229 — « Garder cette version », on the page: AppDesktop with its effects
// (the "style changed" one sets the style's tempo and clears the edits), A′
// replaced by a probe of the props it receives.
//
// "The same" means: the document each variation plays, the chain of sections,
// the MIDI files, the tempo and the chord octave.
import { vi, describe, it, expect, afterEach, beforeEach } from "vitest";

const page = vi.hoisted(() => ({ props: null }));

vi.mock("../prototype/PrototypeA", () => ({
  default: (props) => {
    page.props = props;
    return <>{props.modals}</>;
  },
}));

vi.mock("tone", () => {
  const transport = {
    bpm: { value: 120 }, scheduleRepeat: vi.fn(), clear: vi.fn(), cancel: vi.fn(),
    pause: vi.fn(), start: vi.fn(), stop: vi.fn(), state: "stopped",
  };
  return {
    start: vi.fn(), now: vi.fn(() => 0), getDraw: vi.fn(() => ({ schedule: vi.fn() })),
    context: { lookAhead: 0.1 }, Transport: transport, getTransport: () => transport,
    Draw: { schedule: vi.fn() }, Destination: { volume: { value: 0, rampTo: vi.fn() } },
    Analyser: vi.fn(() => ({ dispose: vi.fn() })), Frequency: vi.fn(() => ({ toMidi: () => 60 })),
  };
});

vi.mock("../audio/AudioEngine", () => ({
  kickSynth: { triggerAttackRelease: vi.fn() }, snareSynth: { triggerAttackRelease: vi.fn() },
  hatSynth: { triggerAttackRelease: vi.fn() }, bassSynth: { triggerAttackRelease: vi.fn() },
  initPianoSampler: vi.fn(), initGuitarSampler: vi.fn(), applyGenrePreset: vi.fn(),
  setInstrumentVolume: vi.fn(), playDictionaryNote: vi.fn(), setBpm: vi.fn(), initAudio: vi.fn(),
  setMasterVolume: vi.fn(), masterAnalyser: { getValue: () => new Float32Array(8) },
}));

vi.mock("../audio/melodyPreview", () => ({ hearWrittenCell: vi.fn(async () => "heard") }));

import React, { Suspense } from "react";
import { render, screen, fireEvent, cleanup, within, act, waitFor } from "@testing-library/react";
import AppDesktop from "../AppDesktop";
import { AppProvider } from "../context/AppContext";
import { exportMidiFiles } from "../audio/MidiExporter";
import { BRICKS } from "../core/bricks";

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  page.props = null;
});

async function renderPage() {
  render(
    <AppProvider>
      <Suspense fallback={null}>
        <AppDesktop />
      </Suspense>
    </AppProvider>,
  );
  await waitFor(() => expect(page.props).not.toBeNull(), { timeout: 20_000 });
}

/** One gesture of the user: one batch, the effects run before the next. */
const gesture = (fn) => act(() => void fn(page.props));

/** Everything that has to come back: what plays and is exported, the tempo, the octave. */
function heard() {
  const { exportMidi, currentBpm, chordOctaveOffset } = page.props;
  const variations = ["A", "B"];
  const documents = variations.map((variation) => ({ variation, doc: exportMidi.documentFor(variation), chain: exportMidi.chainFor(variation) }));
  const files = exportMidiFiles({
    documents,
    parts: ["drums", "chords", "bass", "melody"],
    bpm: currentBpm,
    measures: exportMidi.windowMeasures,
    octaveOffset: exportMidi.octaveOffset,
    styleName: "x",
    lang: "fr",
  }).map((file) => [file.name, Array.from(new Uint8Array(file.data))]);
  return structuredClone({ documents, files, bpm: currentBpm, octave: chordOctaveOffset });
}

const loopOf = ({ documents }) => documents;

/** A loop with every kind of work on it, at its own tempo, key and octave. */
function buildAVersion() {
  const drums = page.props.timeline.tracks.filter((track) => track.role !== "bass" && track.id.startsWith("drum-"));
  gesture((p) => p.setCustomDrums({ [drums[0].name]: [0, 3, 8, 11] }));
  gesture((p) => p.bassline.onFamily("acid"));
  gesture((p) => p.bassline.onFreeze());
  gesture((p) => p.melody.write.onChoose(0, "deg:5@0"));
  gesture((p) => p.editChords((list) => [...list].reverse()));
  gesture((p) => p.sections.add());
  gesture((p) => p.sections.toggleMute(drums[1].id));
  gesture((p) => p.chance.onCycle(drums[0].id, 0));
  gesture((p) => p.setKeyRoot((p.keyRoot + 5) % 12));
  gesture((p) => p.setChordOctaveOffset(1));
  gesture((p) => p.handleBpmChange(97));
}

const confirm = (name) => fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name }));

/** Another style with nothing kept: every layer of the version is unlocked first. */
function changeStyle(index) {
  for (const { layer, locked } of page.props.locks.layers) if (locked) gesture((p) => p.locks.onToggle(layer));
  gesture((p) => p.setCurrentBrickIndex(index));
  confirm("Changer de style");
}

describe("VMU-229 - a kept version comes back whole", () => {
  it("after a change of style: same document, files, tempo and octave; ↶ returns to before", async () => {
    await renderPage();
    const bare = heard();
    buildAVersion();
    const version = heard();
    // The work is really in it.
    expect(version.files.length).toBeGreaterThanOrEqual(6);
    expect(version.files.every(([, bytes]) => bytes.length > 0)).toBe(true);
    expect(version.files).not.toEqual(bare.files);
    expect(version.bpm).toBe(97);
    expect(version.octave).toBe(1);
    expect(version.documents[0].chain).not.toBeNull();
    gesture((p) => p.kept.onKeep());
    expect(page.props.kept.current).toBe(1);

    changeStyle(3);
    gesture((p) => p.handleBpmChange(150));
    gesture((p) => p.setChordOctaveOffset(-1));
    const before = heard();
    expect(before.files).not.toEqual(version.files);
    expect(page.props.kept.current).toBeNull();

    gesture((p) => p.kept.onRecall(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(page.props.currentBrickIndex).toBe(0);
    expect(heard()).toEqual(version);
    expect(page.props.kept.current).toBe(1);

    gesture((p) => p.undo());
    expect(page.props.currentBrickIndex).toBe(3);
    expect(loopOf(heard())).toEqual(loopOf(before));
    // The tempo and the octave are not in the history: the style gives its
    // own tempo (as ↶ across a style change always did), the octave stays.
    expect(page.props.currentBpm).toBe(BRICKS[3].bpm);
    expect(page.props.chordOctaveOffset).toBe(1);
  });

  it("work that was not kept comes back with ↶ after a recall in the same style", async () => {
    await renderPage();
    gesture((p) => p.handleBpmChange(88));
    gesture((p) => p.kept.onKeep());
    buildAVersion();
    const unkept = heard();
    gesture((p) => p.kept.onRecall(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(page.props.currentBpm).toBe(88);
    expect(page.props.chordOctaveOffset).toBe(0);
    gesture((p) => p.undo());
    expect(loopOf(heard())).toEqual(loopOf(unkept));
  });

  it("survives a trip to the Dictionary and back", async () => {
    await renderPage();
    buildAVersion();
    const version = heard();
    gesture((p) => p.kept.onKeep());
    gesture((p) => p.onRequestAppMode("dictionary"));
    confirm("Changer de mode");
    gesture((p) => p.onRequestAppMode("studio"));
    expect(page.props.kept.versions.map((v) => v.number)).toEqual([1]);
    expect(heard().files).not.toEqual(version.files);
    gesture((p) => p.kept.onRecall(1));
    expect(heard()).toEqual(version);
  });

  // Lot 2, commit 1: « Rythme : du cercle » reads Math & Rythmes' circle, which
  // is the panel's and not an edit. The version holds the one it was heard with.
  it("a proposed melody comes back on the circle it was heard with, and the panel's circle stays", async () => {
    await renderPage();
    const heardWith = { activeSteps: [0, 3, 5], cycleLength: 8 };
    const later = { activeSteps: [0, 7], cycleLength: 12 };
    gesture((p) => p.onMathCircle(heardWith));
    gesture((p) => p.melody.onToggle());
    const version = heard();
    gesture((p) => p.kept.onKeep());

    gesture((p) => p.onMathCircle(later));
    const before = heard();
    expect(loopOf(before)).not.toEqual(loopOf(version));
    expect(page.props.kept.current).toBeNull();

    gesture((p) => p.kept.onRecall(1));
    expect(heard()).toEqual(version);
    expect(page.props.kept.current).toBe(1);
    // The melody controls describe the line that is heard; the panel keeps its own circle:
    // reporting it again (a re-render) changes nothing, moving it takes the melody along.
    expect(page.props.melody.circle).toEqual(heardWith);
    gesture((p) => p.onMathCircle(later));
    expect(heard()).toEqual(version);
    gesture((p) => p.undo());
    expect(loopOf(heard())).toEqual(loopOf(before));
    gesture((p) => p.redo());
    expect(heard()).toEqual(version);
    const moved = { activeSteps: [0, 1], cycleLength: 16 };
    gesture((p) => p.onMathCircle(moved));
    expect(page.props.melody.circle).toEqual(moved);
    expect(loopOf(heard())).not.toEqual(loopOf(version));
  });

  it("eight at most, none dropped; keeping twice adds nothing; a removed number is not reused", async () => {
    await renderPage();
    const numbers = () => page.props.kept.versions.map((v) => v.number);
    gesture((p) => p.kept.onKeep());
    gesture((p) => p.kept.onKeep());
    expect(numbers()).toEqual([1]);
    for (let n = 2; n <= 8; n += 1) {
      gesture((p) => p.handleBpmChange(60 + n));
      gesture((p) => p.kept.onKeep());
    }
    expect(numbers()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(page.props.kept.full).toBe(true);
    gesture((p) => p.handleBpmChange(140));
    gesture((p) => p.kept.onKeep());
    expect(numbers()).toHaveLength(8);
    gesture((p) => p.kept.onRemove(8));
    expect(page.props.kept.full).toBe(false);
    gesture((p) => p.kept.onKeep());
    expect(numbers()).toEqual([1, 2, 3, 4, 5, 6, 7, 9]);
  });
});

describe("VMU-229 - a change of style with locked layers, on the page", () => {
  it("asks nothing, keeps the edits, and takes the new style's tempo and sounds", async () => {
    const { applyGenrePreset } = await import("../audio/AudioEngine");
    await renderPage();
    buildAVersion();
    gesture((p) => p.locks.onToggle("drums"));
    gesture((p) => p.locks.onToggle("drums"));
    const before = heard();
    const melodyOf = ({ documents }) => documents.map(({ doc }) => doc.tracks.at(-1).steps);
    gesture((p) => p.setCurrentBrickIndex(3));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const after = heard();
    expect(after.bpm).toBe(BRICKS[3].bpm);
    expect(vi.mocked(applyGenrePreset).mock.lastCall).toEqual([BRICKS[3]._group]);
    expect(melodyOf(after)).toEqual(melodyOf(before));
    expect(after.documents.map((d) => d.doc.tracks)).toEqual(before.documents.map((d) => d.doc.tracks));
    expect(after.octave).toBe(before.octave);
    expect(page.props.locks.layers.every(({ locked, from }) => locked && from === BRICKS[0].name)).toBe(true);
  });
});
