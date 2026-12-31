import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHash } from "node:crypto";
import { journalToText, caseFileName } from "./goldenText";
import { BRICKS, THEMES, SPECIAL_CASES, studioState } from "./goldenCases";

/**
 * T1 golden — what the playback loop triggers, call for call (entry of
 * VMU-116).
 *
 * T1 moves the "what plays on this step" decision out of useSequencer's
 * `repeat` callback into one pure function (src/audio/dispatch.js) that the
 * loop then translates into Tone calls. jsdom has no Web Audio, so "nothing
 * audible changed" is proven here at the one boundary a test can observe:
 * every call the loop makes on the synths, with every argument, in order —
 * plus the two things it publishes to React (the notes lit on screen, the
 * chord of the measure). The real sound is `npm run audio:check`'s job.
 *
 * Tone and AudioEngine are replaced by recorders (same capture of the
 * Transport callback as SequencerPlayingChord.test.jsx); the loop is driven
 * by hand for the 64 steps of the 4-measure loop, at 0.125 s per step. Each
 * case's full journal is fingerprinted (SHA-256 of its JSON) and counted,
 * **frozen from `main` at d277303, before the move**.
 *
 * If a fingerprint here ever has to change, that is a behaviour change of
 * playback, not a refactor: its own ticket, its own review.
 */

const rec = vi.hoisted(() => ({ repeat: null, log: [] }));

vi.mock("tone", () => {
  // transportOwner.js (VMU-163-fix2) reads Tone.getTransport(), never the
  // deprecated Tone.Transport — same object either way, so callers using
  // either spelling observe the same start/stop/scheduleRepeat calls.
  const transport = {
    bpm: { value: 120 },
    state: "stopped",
    ticks: 0,
    scheduleRepeat: vi.fn((cb) => {
      rec.repeat = cb;
      return 1;
    }),
    clear: vi.fn(),
    start: vi.fn(function () {
      this.state = "started";
    }),
    stop: vi.fn(function () {
      this.state = "stopped";
      this.ticks = 0;
    }),
  };
  return {
    start: vi.fn(() => Promise.resolve()),
    now: vi.fn(() => 0),
    context: { lookAhead: 0.1 },
    Transport: transport,
    getTransport: () => transport,
    Draw: { schedule: (fn) => fn() },
    Destination: { volume: { value: 0, rampTo: vi.fn() } },
  };
});

vi.mock("../AudioEngine", () => {
  // Every argument, as passed: a refactor that adds, drops or reorders one
  // shows up in the journal even when the sound would be the same.
  const recorder = (name) => (...args) => rec.log.push({ call: name, args });
  return {
    kickSynth: { triggerAttackRelease: recorder("kickSynth") },
    snareSynth: { triggerAttackRelease: recorder("snareSynth") },
    hatSynth: { triggerAttackRelease: recorder("hatSynth") },
    bassSynth: { triggerAttackRelease: recorder("bassSynth"), triggerRelease: vi.fn() },
    playDictionaryNote: recorder("playDictionaryNote"),
    initPianoSampler: vi.fn(),
    initGuitarSampler: vi.fn(),
    applyGenrePreset: vi.fn(),
    setInstrumentVolume: vi.fn(),
    getPianoSynth: vi.fn(() => ({ releaseAll: vi.fn() })),
    getGuitarSynth: vi.fn(() => ({ releaseAll: vi.fn() })),
  };
});

// VMU-230: the rim, clap, open hat, crash, ride and toms have voices of their own
// (drumVoices.js); the journal records which one is asked for, every argument.
vi.mock("../drumVoices", () => ({
  playExtraDrum: (...args) => {
    rec.log.push({ call: "extraDrum", args });
    return true;
  },
}));

import { useSequencer } from "../useSequencer";

const STEP_SECONDS = 0.125;
const LOOP_STEPS = 64;

/** Drives the real hook's loop for 64 steps and returns its journal. */
async function playbackJournal(state) {
  rec.log = [];
  rec.repeat = null;
  let lastPublished = [];
  const setCurrentlyPlayingNotes = (updater) => {
    // VMU-207: resolve a functional update the way React's useState setter
    // would, so the journal holds states, not functions — the loop's clear is
    // now an updater, and JSON.stringify of a function is `null`.
    const notes = typeof updater === "function" ? updater(lastPublished) : updater;
    lastPublished = notes;
    rec.log.push({ call: "setCurrentlyPlayingNotes", args: [notes] });
  };
  const { result, unmount } = renderHook(() =>
    useSequencer({
      appMode: "studio",
      activeBrick: state.brick,
      activeDrums: state.drums,
      activeMelody: state.melody,
      activeProgression: state.progression,
      activeRhythm: state.rhythm,
      currentRootValue: state.rootValue,
      setCurrentlyPlayingNotes,
      chordOctaveOffset: state.octaveOffset,
    }),
  );
  await act(async () => {
    await result.current.togglePlayback();
  });
  expect(rec.repeat).toBeTypeOf("function");
  rec.log = [];
  const steps = [];

  let published = result.current.currentPlayingChord;
  for (let step = 0; step < LOOP_STEPS; step++) {
    act(() => {
      rec.repeat(step * STEP_SECONDS);
    });
    if (result.current.currentPlayingChord !== published) {
      published = result.current.currentPlayingChord;
      rec.log.push({ call: "currentPlayingChord", args: [published] });
    }
    while (steps.length < rec.log.length) steps.push(step);
  }
  unmount();
  stepsOf.set(rec.log, steps);
  return rec.log;
}

// VMU-247: the loop step each journal entry was recorded in (a side array, so
// the journal and its fingerprint are untouched).
const stepsOf = new WeakMap();

function fingerprint(journal) {
  return createHash("sha256").update(JSON.stringify(journal)).digest("hex");
}

// Styles of different genres (expert, funk with its own chordRhythm,
// electronic, metal, reggae with its own chordRhythm, urban, locrian metal
// with diminished chords, pop, jazz), each in both themes.
const SAMPLE_STYLES = [0, 3, 5, 7, 8, 10, 16, 18, 21];

function allCases() {
  const cases = [];
  SAMPLE_STYLES.forEach((index) => {
    THEMES.forEach((theme) => {
      cases.push([`${index}:${theme} ${BRICKS[index].name.en}`, () => studioState(index, theme)]);
    });
  });
  Object.entries(SPECIAL_CASES).forEach(([name, build]) => cases.push([name, build]));
  // Playback only: with no progression there is no measure chord, and every
  // melodic track falls back to the tonic of the sequencer's root. (Export
  // has no such path: exportChords writes an empty track and exportBass
  // throws on an empty progression — see the T1 report.)
  cases.push(["empty-progression", () => studioState(0, "A", { progression: [], rootValue: 3 })]);
  return cases;
}

// Frozen from main at d277303 (before T1). [SHA-256 of the journal, entries].
// VMU-200: the journals are the same, entry for entry, except the arguments of
// `setCurrentlyPlayingNotes` — the loop now publishes tagged notes
// ({ absoluteValue, instrument }, melodic ones also `nearShape: true`) instead
// of bare MIDI numbers, so the fingerprints below changed while every synth
// call, every pitch and every entry count stayed the same (checked: counts
// unchanged for all 23 cases). Nothing audible moved.
// VMU-207: the loop's clear is now a functional update (it must not blank a note
// a later step published), and the recorder above resolves it the way React's
// useState setter would, so the journal still holds states, not the function. In
// this harness that state is the same `[]` the unconditional clear produced, so
// the fingerprints and entry counts below are unchanged — step 2 of the brief
// proved it: every case's hash with `setCurrentlyPlayingNotes` removed is
// byte-identical before and after. Nothing audible moved.
// VMU-226 (styles, lot 1) rewrote the data of styles 3 and 18, the only two of the nine it
// changes that this file samples. These four cases moved (entries before -> after; 18:B keeps
// its count, its progression is 1-5-6-4 now); the other 19, every sampled style it did not
// touch and the five particular cases, kept their frozen value:
//   18:A Modern Pop (Ballad): 108 -> 92 entries
//   18:B Modern Pop (Ballad): 124 -> 124 entries
//   3:A Funk/Disco Loop: 176 -> 172 entries
//   3:B Funk/Disco Loop: 176 -> 172 entries
// VMU-230 (drum voices): a row named Rim, Clap or Crash now asks for its own voice
// (drumVoices.js, one `extraDrum` entry in place of the `snareSynth` / `hatSynth` entry
// it was). These seven cases moved, entry counts unchanged for all 23: 7:B Epic Metal and
// 16:A Groove Metal (Crash), 8:A and 8:B Joyful Reggae (Rim), 18:A Modern Pop (Ballad) (Rim),
// 21:A and 21:B Bossa Nova (Rim). Kick, snare and hat entries are byte-identical in every case.
// VMU-275 (the kick of Bossa Nova follows the surdo, data only): 21:A 124 -> 132 entries,
// 21:B 160 -> 164; was a0ca2701 / 7f3ad203.
// VMU-275 (bass third follows the chord): 8:B, 21:A and 21:B moved, entry counts unchanged.
const GOLDEN = {
  "0:A Modern Pop (4 Chords)": ["d785c550ed37d0a3641984eed4164ee59990472c74160d0a460e568086e81283", 120],
  "0:B Modern Pop (4 Chords)": ["d785c550ed37d0a3641984eed4164ee59990472c74160d0a460e568086e81283", 120],
  "3:A Funk/Disco Loop": ["b119e4fb9dfb391ceb1bd1d387e81082a22d9c8f0f07027f5cb3bdfc17baca0f", 172],
  "3:B Funk/Disco Loop": ["b119e4fb9dfb391ceb1bd1d387e81082a22d9c8f0f07027f5cb3bdfc17baca0f", 172],
  // VMU-248 (bass leading tone per style): style 5 is electronic and now carries leadingTone:false,
  // so its bass plays the written pitch on step 15 instead of the leading tone. Entry count unchanged (244).
  // Was ca9fb34cbbcba022b8fe1d2018052d38bdee324fa72978bd8e2f36945a55a7e1.
  // VMU-249 (Hypnotic Techno, rewritten): 5:A and 5:B moved and are renamed (was "Euphoric Techno").
  // 5:A 244 -> 164 entries, 5:B 156 -> 196 entries; was 0d260fd1 / 0e3215f2.
  "5:A Hypnotic Techno": ["8059b8c8acae1f02ca15e7042755532754738a3769847a79ec5f66f69f0b79ce", 164],
  "5:B Hypnotic Techno": ["d54de225cd865a097a0d84bcb35bf4db5bf697905e0ede8a46600c6fe47a872c", 196],
  "7:A Epic Metal": ["d62400dc3ae89821c9bb96b114455a11be1017c33233346799c062eb0b7db7d7", 204],
  "7:B Epic Metal": ["6cd95db6a54eabbe245a10ab6ae90ce18cf17d0de9ed24bfed135de961d43936", 180],
  "8:A Joyful Reggae": ["e4364755c39022c6fe8b91595f51c6d906edbfb7a96f99bf3b2dfc0584598254", 140],
  "8:B Joyful Reggae": ["44154a3dfa0682b159489a475f72039237d01b1fb84350c1a8d4cd20e7db5781", 124],
  "10:A Oldschool Boom Bap": ["74bb4bb2416335ce2253926059c5ba453c5e2babc88c9faa1eae0364199a6d28", 132],
  "10:B Oldschool Boom Bap": ["6f11e5f5568cc561475b0d3b8d2151dff5e18499fd12fb7e702b69086b5779ed", 132],
  "16:A Groove Metal": ["a68b1438cd00da69ce56f31bf9dad2ae03a0c13522cc9b0faae9e4ac0d4a2736", 160],
  "16:B Groove Metal": ["9e5491e36908b1aa50db4523ea7d56751b21cd6ed395a6f0d5e2b9cf335352fe", 156],
  "18:A Modern Pop (Ballad)": ["11d00de0ce3b551dfab70bbaa4d6b7c6d0c66869f370e98b41363ae79232e508", 92],
  "18:B Modern Pop (Ballad)": ["7bcb300f325ae7f608884eff840c37e112b81aa6ed092327086304b7430b8ccc", 124],
  "21:A Bossa Nova": ["4f2c33e230669dda3008451298c79a66e717288faf63c76ecaa0358493abc64a", 132],
  "21:B Bossa Nova": ["3d7251c47d375743154d898b8332f0496b450cb20afc76518f734e23bcfd8a64", 164],
  "rhythm-absolute-0-6-10": ["1d10decb400c4ff57b27bdda4a157e80ff8f02909aa3e9a97170dcb939c6c8e8", 116],
  "octave-plus-1": ["8e7573f458a3c80cd6d8f271fc5f46e72f7df2178f9d173d625bb8f7bd65bfc7", 120],
  // VMU-169: the chord published to React carries its name, and the name is now
  // complete ("Dm" "G" "C" became "Dm7" "G7" "Cmaj7"; EU "Rém7" "Sol7" "Domaj7").
  // Nothing audible moved: the journals of the previous fingerprint and of this
  // one are identical once those two fields (chordNameUS, chordNameEU) are
  // taken out — same 120 entries, every synth call and every pitch the same.
  // Was 90e9c06209d8b18813554c1d68863a809baec5a25592c054cf3c81f90088f47c
  // (VMU-200 re-fingerprinted for the tagged published notes, same reason).
  // VMU-152: the Quick Start is ii V I I now, so measure 4 plays I: was a4c45a8f, entry count unchanged.
  // "progression-three-chords" holds the previous value.
  "progression-jazz_251_maj": ["6311c21536bb1f045ba4bad3e279d0321f5bbcd095f2f0396bd4d7c5e47ea9f7", 120],
  "progression-three-chords": ["a4c45a8f0ce9c9dab275368898236d4c456704263ca690d2c536e5044d32397f", 120],
  "non-bass-melodic-track": ["ef562e9a73977e697c328c84a4171441fe1cecc8a610989056351affe2170725", 168],
  "empty-progression": ["03f2e372a5b27165f2403233feba016549f22f629b6022a65a5b08d6f74ae039", 84],
};

describe("Playback golden — T1 changes no synth call", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("covers the sampled styles in both themes, plus the particular cases", () => {
    const genres = new Set(SAMPLE_STYLES.map((i) => BRICKS[i]._group));
    expect(genres.size).toBeGreaterThanOrEqual(6);
    expect(Object.keys(GOLDEN).sort()).toEqual(allCases().map(([name]) => name).sort());
  });

  // Positive control: an empty journal would also be "stable".
  it("records drums, chords, bass and the published chord for the default style", async () => {
    const journal = await playbackJournal(studioState(0, "A"));
    const calls = new Set(journal.map((e) => e.call));
    ["kickSynth", "snareSynth", "hatSynth", "bassSynth", "playDictionaryNote", "setCurrentlyPlayingNotes", "currentPlayingChord"].forEach(
      (call) => expect(calls).toContain(call),
    );
  });

  // VMU-247: the journal as text, one snapshot per case (see goldenText.js).
  it.each(allCases())("%s, readable journal", async (name, build) => {
    const journal = await playbackJournal(build());
    await expect(journalToText(journal, stepsOf.get(journal))).toMatchFileSnapshot(
      `./golden-events/playback/${caseFileName(name)}`,
    );
  });

  it.each(allCases())("%s", async (name, build) => {
    const journal = await playbackJournal(build());
    expect([fingerprint(journal), journal.length]).toEqual(GOLDEN[name]);
  });
});
