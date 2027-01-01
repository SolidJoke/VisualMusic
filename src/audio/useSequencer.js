// @ts-check
import { useState, useEffect, useRef, useMemo, useSyncExternalStore, startTransition } from "react";
import * as Tone from "tone";
import {
  kickSynth,
  snareSynth,
  hatSynth,
  bassSynth,
  initPianoSampler,
  initGuitarSampler,
  applyGenrePreset,
  setInstrumentVolume,
  playDictionaryNote,
  getPianoSynth,
  getGuitarSynth
} from "./AudioEngine";
import { DEFAULT_MIXER_LEVELS } from "./InstrumentPresets";
import { styleBalanceLevels } from "./styleMix";
import { grooveOfDoc, resolveChordAt, stepEvents } from "./dispatch";
import { offsetSeconds, stepOffsetSeconds } from "../core/groove";
import { playStepEvents } from "./playStep";
import { playExtraDrum } from "./drumVoices";
import { playMelodyNote, releaseMelody } from "./melodyVoice";
import { warmVoicesFor } from "./warmVoices";
import { STEPS_PER_MEASURE, describeChord, loopSteps, timelineFromSelection } from "../core/timeline";
import { midiToNoteName } from "../core/theory";
import { guitarGripCells } from "../core/guitarGrip";
import { TUNINGS } from "../core/tunings";
import { segmentAt } from "../core/sections";
import {
  playMusic,
  stopMusic,
  setTempo,
  unlockAudio,
  subscribe as subscribeTransport,
  getTransportState,
} from "./transportOwner";

/** The synths the Studio loop plays a step on (playStep.js). */
const STUDIO_SYNTHS = { kickSynth, snareSynth, hatSynth, bassSynth, playDictionaryNote, extraDrum: playExtraDrum, playMelody: playMelodyNote };

/** Defaults of the pre-T3 selection options: nothing selected (frozen: shared by every call). */
const NOTHING = /** @type {any[]} */ (Object.freeze([]));

/**
 * The Studio's playback loop. It plays a timeline document (core/timeline.js)
 * over the document's own length: `timeline`, which useStudioMode builds.
 *
 * Callers that predate T3 pass the style's selection instead —
 * `activeDrums`, `activeMelody`, `activeProgression`, `activeRhythm`, the
 * shape useStudioMode handed over before — and the loop fills the document
 * from it with the function the Studio fills it with
 * (`timelineFromSelection`). The tests drive the hook that way, among them
 * PlaybackGolden.test.jsx, which is frozen. `timeline` has no default on
 * purpose: HookOptionContracts.test.js then requires the app's call site to
 * pass it, where forgetting it would leave the Studio playing an empty
 * selection.
 *
 * @param {Object} options
 * @param {string} options.appMode
 * @param {any} options.activeBrick the style; its genre preset is applied on the first play
 * @param {import("../core/timeline").TimelineDoc} options.timeline what the loop plays
 * @param {any[]} [options.activeDrums] pre-T3 selection, when there is no `timeline`
 * @param {any[]} [options.activeMelody] pre-T3 selection, when there is no `timeline`
 * @param {any[]} [options.activeProgression] pre-T3 selection, when there is no `timeline`
 * @param {any} [options.activeRhythm] pre-T3 selection, when there is no `timeline`
 * @param {number} options.currentRootValue
 * @param {Function} options.setCurrentlyPlayingNotes
 * @param {number} [options.chordOctaveOffset]
 * @param {'piano'|'guitar'|'bass'} [options.playbackInstrument] the instrument
 *   the user chose in the Studio (VMU-209). "guitar" makes the loop's chord
 *   voice play the grip drawn on the guitar neck; anything else (piano, or
 *   bass — whose loop voice stays its bass line) keeps the chord on the piano.
 *   Defaults to "piano", the pre-VMU-209 voice.
 * @param {number|null} [options.selectedRootStringGuitar] the Studio's chosen
 *   guitar root string; read only when `playbackInstrument` is "guitar", so the
 *   loop's grip is the same position the neck draws.
 * @param {import("../core/sections").ChainPlan|null} [options.chain] VMU-220:
 *   the chain of sections to play instead of `timeline` alone — its windows in
 *   order (core/sections.js expandChain), each over its own document. Null or
 *   absent: the one loop, exactly as before.
 */
export function useSequencer({
  appMode,
  activeBrick,
  timeline,
  activeDrums = NOTHING,
  activeMelody = NOTHING,
  activeProgression = NOTHING,
  activeRhythm = null,
  currentRootValue,
  setCurrentlyPlayingNotes,
  chordOctaveOffset = 0,
  playbackInstrument = "piano",
  selectedRootStringGuitar = null,
  chain = null
}) {
  const [isAudioReady, setIsAudioReady] = useState(false);
  // T2 (VMU-025, decision 4): whether the music plays and the tempo are the
  // transport owner's state, read here — no React copy of either to keep in
  // step with it (transportOwner.js, "One copy of the state").
  const { musicPlaying: isPlaying, bpm: currentBpm } = useSyncExternalStore(
    subscribeTransport,
    getTransportState,
    getTransportState, // server snapshot: AppRoot.test.jsx renders to a string
  );
  const [masterVolume, setMasterVolume] = useState(-12);
  const [currentStep, setCurrentStep] = useState(-1);
  const [isPianoReady, setIsPianoReady] = useState(false);
  // VMU-129: the chord this measure of the loop is playing, published once
  // per measure so useMusicEngine can make the instruments follow it during
  // playback instead of the last clicked chord. Same shape as clickedChord
  // ({ rootNote: { value }, nns, ... }) plus absolutePitches. Null at rest.
  const [currentPlayingChord, setCurrentPlayingChord] = useState(null);
  // VMU-220: where the chain is — which entry, section and repetition plays —
  // published once per window, with the step. Null at rest and without a chain.
  const [chainPosition, setChainPosition] = useState(/** @type {null|{ index: number, entry: number, section: string, repetition: number, repeats: number }} */ (null));
  
  // VMU-171: one mixer setting per mode. The Studio and the Dictionary each
  // keep their own levels; `instrumentVolumes` is the active mode's, which is
  // what the mixer shows, what its sliders change, and what the effect below
  // applies — so switching mode applies that mode's levels.
  const mixerMode = appMode === "dictionary" ? "dictionary" : "studio";
  const [mixerLevels, setMixerLevels] = useState(() => ({
    studio: { ...DEFAULT_MIXER_LEVELS.studio },
    dictionary: { ...DEFAULT_MIXER_LEVELS.dictionary },
  }));
  // VMU-172: « Équilibre du style » (Studio only). While on, the Studio shows
  // and plays the style's balance; `mixerLevels.studio` is left untouched, so
  // turning it off gives back exactly the values the user had, and a style
  // change brings the new style's balance.
  const [styleBalanceOn, setStyleBalanceOn] = useState(false);
  const balance = useMemo(
    () => (mixerMode === "studio" && styleBalanceOn ? styleBalanceLevels(activeBrick?.name?.en) : null),
    [mixerMode, styleBalanceOn, activeBrick?.name?.en],
  );
  const instrumentVolumes = balance ?? mixerLevels[mixerMode];
  const styleBalance = mixerMode === "studio"
    ? { on: styleBalanceOn, toggle: () => setStyleBalanceOn((on) => !on) }
    : null;

  // Pre-T3 callers: the document their selection fills (see above). A
  // missing rhythm plays as [0], as it always has.
  const selectionTimeline = useMemo(
    () =>
      timeline
        ? null
        : timelineFromSelection({
            brick: activeBrick,
            drums: activeDrums,
            melody: activeMelody,
            progression: activeProgression,
            rhythm: activeRhythm || [0],
          }),
    [timeline, activeBrick, activeDrums, activeMelody, activeProgression, activeRhythm],
  );

  const timelineRef = useRef(timeline || selectionTimeline);
  const chainRef = useRef(chain);
  // VMU-220: the window of the chain last published (setChainPosition).
  const lastSegmentRef = useRef(/** @type {number|null} */ (null));
  const rootRef = useRef(currentRootValue);
  const appModeRef = useRef(appMode);
  const brickRef = useRef(activeBrick);
  const octaveRef = useRef(chordOctaveOffset);
  // VMU-209 — the loop's chord voice follows the chosen instrument and the
  // chosen guitar position, read at call time like the others, so the
  // long-lived `repeat` sees the latest choice.
  const instrumentRef = useRef(playbackInstrument);
  const guitarRootStringRef = useRef(selectedRootStringGuitar);
  // The loop's own progress, kept in refs (not local effect variables) so
  // `repeat` below can be registered directly from togglePlayback instead of
  // from an effect (VMU-163-fix2, decision 2 — see that function).
  const stepCounterRef = useRef(0);
  // VMU-129: index (in the document) of the chord last published via
  // setCurrentPlayingChord, so the state update (and the Draw-scheduled
  // callback it costs) only fires when the chord changes, not every step.
  const lastPublishedChordIndexRef = useRef(null);
  // The transport repeat id `playMusic` hands back, so Stop (and the unmount
  // safety net below) can clear exactly this registration.
  const repeatIdRef = useRef(null);
  // Read at call time inside `repeat` (registered once per Play, potentially
  // long-lived) rather than closed over directly, so a later render's new
  // `setCurrentlyPlayingNotes` identity is still the one used — the old
  // effect achieved the same by re-registering on that dependency changing;
  // this hook no longer re-registers on every render.
  const setCurrentlyPlayingNotesRef = useRef(setCurrentlyPlayingNotes);

  timelineRef.current = timeline || selectionTimeline;
  chainRef.current = chain;
  rootRef.current = currentRootValue;
  appModeRef.current = appMode;
  brickRef.current = activeBrick;
  octaveRef.current = chordOctaveOffset;
  setCurrentlyPlayingNotesRef.current = setCurrentlyPlayingNotes;
  instrumentRef.current = playbackInstrument;
  guitarRootStringRef.current = selectedRootStringGuitar;

  const handleInstrumentVolumeChange = (instrument, value) => {
    const val = Number(value);
    // The active mode's setting only (VMU-171). A slider moved while the
    // style balance is on keeps what is shown, and turns the balance off.
    setMixerLevels((prev) => ({ ...prev, [mixerMode]: { ...(balance ?? prev[mixerMode]), [instrument]: val } }));
    if (mixerMode === "studio") setStyleBalanceOn(false);
  };

  // T2 / VMU-153, decision 3: the mixer nodes play at the levels the mixer
  // displays — always, not only once a slider has moved. This effect is the
  // one place the displayed levels reach `AudioEngine.instrumentVols`: at
  // mount (the nodes are built at 0 dB, AudioEngine.js), after every slider
  // move, when the mode changes (VMU-171: the other mode's levels, with the
  // slider's ramp), and after anything else that ever sets the levels.
  //
  // At mount it runs before the audio context is unlocked; Tone schedules
  // the value on the context's own timeline, which then starts from it. The
  // first application is a set, not the slider's 50 ms ramp: a ramp
  // scheduled on a context that has not started yet would still be running
  // under the first notes of the first Play. Only the levels that changed
  // since the last application are sent.
  const appliedLevelsRef = useRef(/** @type {Record<string, number>} */ ({}));
  useEffect(() => {
    const applied = appliedLevelsRef.current;
    for (const [instrument, db] of Object.entries(instrumentVolumes)) {
      if (applied[instrument] === db) continue;
      setInstrumentVolume(instrument, db, instrument in applied ? undefined : 0);
      applied[instrument] = db;
    }
  }, [instrumentVolumes]);

  useEffect(() => {
    Tone.Destination.volume.rampTo(masterVolume, 0.05);
  }, [masterVolume]);

  /**
   * The Studio's playback loop callback. Registered on the transport by
   * `togglePlayback` below, not by an effect (VMU-163-fix2, decision 2): it
   * must be scheduled — anchored at tick 0 — *before* the transport
   * (re)starts, in the same synchronous call, so step 0 of the music sounds
   * at tick 0 instead of at the next 16th-note boundary. The pre-fix version
   * lived inside a `useEffect` keyed on `isPlaying`, so the registration
   * happened one render *after* `Tone.Transport.start()` — measured 9.6 ms
   * late in the running app, which is what put the music's own grid out of
   * phase with the metronome's (VMU-163-fix2 brief, sequence 1).
   */
  const repeat = (time) => {
    // VMU-223: the swing moves the odd steps. What the screen lights follows
    // the same moment the sound does (core/groove.js, read off the document
    // the loop plays, like the events), so the cell lights when its hit
    // sounds. No groove: `shownAt` is `time`, as it always was.
    // VMU-220: with a chain, the counter runs over the whole chain and the
    // window that covers it says which document plays, at which of its steps
    // (core/sections.js segmentAt). Without one, the document and the step
    // are the loop's, as they always were.
    const plan = chainRef.current;
    // VMU-159: the Dictionary does not wrap the counter (it has no chain, so
    // it would wrap at the one loop's length and lose the chain's phase): on
    // the way back to the Studio the counter is brought back into the loop,
    // or the chain, here. Without a detour it is always already inside.
    if (appModeRef.current !== "dictionary") {
      stepCounterRef.current %= plan && plan.totalSteps > 0 ? plan.totalSteps : loopSteps(timelineRef.current);
    }
    const at = plan ? segmentAt(plan, stepCounterRef.current) : null;
    const doc = at ? at.segment.doc : timelineRef.current;
    const localStep = at ? at.localStep : stepCounterRef.current;
    const bpm = getTransportState().bpm;
    const shownAt = time + stepOffsetSeconds(grooveOfDoc(doc), localStep, bpm);
    // The step is captured, not read from the ref when the Draw fires: the
    // swing delays the light, and by then (lookAhead 0.1 s) the loop may
    // already have moved the counter on to the next step.
    // VMU-159: the Dictionary's grid has 16 cells; the counter keeps the
    // loop's position (it is the Studio's phase), so the grid reads it % 16.
    const litStep = appModeRef.current === "dictionary" ? localStep % 16 : localStep;
    // VMU-266: every screen update the Draw fires from here on (the lit step,
    // the chain's position, the chord, the notes, their clearing) is a React
    // transition. Rendered urgently, the page takes 60 to 90 ms at 3840x2160
    // (dev build) on the thread that also runs this callback: the step that
    // follows (due 25 ms later, `lookAhead` 0.1 s) waited for it, and the first
    // two steps of a Play had 13 to 25 ms of margin. A transition is rendered
    // in slices, between which the callback runs (the second step's margin
    // was 45 to 86 ms with this alone). It is the same render, started at the
    // same moment; it ends a few milliseconds later.
    Tone.Draw.schedule(() => startTransition(() => setCurrentStep(litStep)), shownAt);
    const segmentIndex = at ? at.segment.index : null;
    if (segmentIndex !== lastSegmentRef.current) {
      lastSegmentRef.current = segmentIndex;
      const position = at
        ? { index: at.segment.index, entry: at.segment.entry, section: at.segment.section, repetition: at.segment.repetition, repeats: at.segment.repeats }
        : null;
      Tone.Draw.schedule(() => startTransition(() => setChainPosition(position)), shownAt);
    }

    try {
      // VMU-159: the Dictionary plays nothing here and does not touch the
      // counter: the `finally` below advances it once per sixteenth in every
      // mode, so a Dictionary detour keeps the Studio loop in phase.
      if (appModeRef.current === "dictionary") return;

      const octaveOffset = octaveRef.current;
      const stepCounter = localStep;

      // --- The chord of the moment (VMU-129) ---
      // The same chord stepEvents plays below (dispatch.js resolveChordAt,
      // core/timeline.js chordAt), published — once per chord, not per
      // step — so the instruments can follow the chord actually playing
      // instead of the last clicked one. Shown the way the app shows a
      // chord (describeChord), with the pitches the chord row plays.
      const playing = resolveChordAt(doc, stepCounter, octaveOffset);
      // A chain's windows each count their chords from 0: the window is part
      // of which chord this is.
      const playingIndex = playing ? (at ? `${at.segment.index}:${playing.index}` : playing.index) : null;
      if (playingIndex !== lastPublishedChordIndexRef.current) {
        lastPublishedChordIndexRef.current = playingIndex;
        const forDisplay = playing
          ? { ...describeChord(doc.key, playing.chord), absolutePitches: playing.absolutePitches }
          : null;
        Tone.Draw.schedule(() => startTransition(() => setCurrentPlayingChord(forDisplay)), shownAt);
      }

      // --- What plays on this step: drums, chord, melodic tracks ---
      // Decided by stepEvents (dispatch.js), the same function the MIDI
      // export and the audio harness read; this loop only plays it.
      const events = stepEvents(doc, stepCounter, { octaveOffset, rootValue: rootRef.current });

      // --- The chord's voice (VMU-209) ---
      // Guitar chosen: the chord plays the grip the guitar neck draws for the
      // chord covering THIS step (not the published currentPlayingChord, which
      // lags the scheduling-ahead by one chord on a chord change). The grip is
      // core/guitarGrip's — the same getGuitarFingering + shapeCellsFromFingering
      // the neck uses — so the cell the neck lights is the note the guitar
      // sounds. Piano and bass keep the chord on the piano (the bass's loop
      // voice stays its bass line).
      const chordInstrument = instrumentRef.current === "guitar" ? "guitar" : "piano";
      const guitarNotes = chordInstrument === "guitar" && playing
        ? guitarGripCells({
            rootPc: playing.chord.rootPc,
            chordType: playing.chord.type,
            rootString: guitarRootStringRef.current,
            tuning: brickRef.current?.guitarStrings || TUNINGS.GUITAR_STANDARD,
          })
        : null;
      const frameNotes = playStepEvents(STUDIO_SYNTHS, events, time, {
        chordInstrument,
        guitarNotes,
        // VMU-223: each hit at its own moment (swing + humanisation).
        offsetSeconds: (event) => offsetSeconds(event, bpm),
      });

      if (frameNotes.length > 0) {
        const publish = setCurrentlyPlayingNotesRef.current;
        Tone.Draw.schedule(() => startTransition(() => publish(frameNotes)), shownAt);
        Tone.Draw.schedule(() => {
          // VMU-207 hold: never blank a note that has just replaced another
          // (the same rule VMU-203 gave the arpeggio, useStudioPlayback.js).
          // The clear fires only while THIS step's notes are still the ones
          // shown, so a clear scheduled after the next step's light cannot
          // erase it — whichever fires first, the next step's light wins.
          startTransition(() => publish((prev) => (prev === frameNotes ? [] : prev)));
        }, shownAt + 0.15);
      }
    } catch (err) {
      console.error("Error in useSequencer repeat loop:", err);
    } finally {
      // The document's window: 64 steps at 4 measures, 128 at 8.
      // VMU-220: a chain's whole length (the sum of its windows).
      const total = chainRef.current && chainRef.current.totalSteps > 0 ? chainRef.current.totalSteps : loopSteps(timelineRef.current);
      stepCounterRef.current = appModeRef.current === "dictionary" ? stepCounterRef.current + 1 : (stepCounterRef.current + 1) % total;
    }
  };

  // Safety net, not the source of truth (same pattern as useMetronome.js's
  // own unmount cleanup): if whatever renders this hook unmounts while
  // playing, do not leave a dangling schedule behind. Harmless no-op when
  // nothing is scheduled.
  useEffect(() => {
    return () => {
      if (repeatIdRef.current !== null) {
        stopMusic((transport) => {
          transport.clear(repeatIdRef.current);
          repeatIdRef.current = null;
        });
      }
    };
  }, []);

  // VMU-130 — « hear the measure » of a cell written by hand (the « Mélodie »
  // row's note picker). Nothing is added to the transport: while the loop is
  // stopped, the measure is played ONCE on the very synths and events the loop
  // plays (stepEvents -> playStepEvents). Each step is handed to the synths a
  // little ahead of its time by a timer, so a new preview — or Play — cancels
  // the steps not handed over yet instead of piling a second measure on them.
  const previewTimersRef = useRef(/** @type {ReturnType<typeof setTimeout>[]} */ ([]));
  const cancelPreview = () => {
    previewTimersRef.current.forEach((id) => clearTimeout(id));
    previewTimersRef.current = [];
  };
  useEffect(() => cancelPreview, []);

  /**
   * Plays one melody note at once on the « Mélodie » row's voice.
   *
   * @param {number} midi
   */
  const previewMelodyNote = (midi) => {
    try {
      playMelodyNote(midiToNoteName(midi), "8n", Tone.now(), 0.9);
    } catch (err) {
      console.error("Error in melody preview:", err);
    }
  };

  /**
   * Plays the measure of `doc` that starts at `firstStep`, once, `delay`
   * seconds from now. Refused (false) while the loop plays: the loop is
   * already playing that measure.
   *
   * @param {import("../core/timeline").TimelineDoc} doc
   * @param {number} firstStep
   * @param {{ delay?: number }} [options]
   * @returns {boolean}
   */
  const previewMeasure = (doc, firstStep, { delay = 0 } = {}) => {
    cancelPreview();
    if (getTransportState().musicPlaying) return false;
    const bpm = getTransportState().bpm;
    const stepSeconds = 60 / bpm / 4;
    // How far ahead of its time a step is handed to the synths (seconds).
    const handAhead = 0.1;
    const start = Tone.now() + 0.05 + delay;
    const octaveOffset = octaveRef.current;
    const rootValue = rootRef.current;
    for (let i = 0; i < STEPS_PER_MEASURE; i++) {
      const step = firstStep + i;
      const at = start + i * stepSeconds;
      const wait = Math.max(0, (at - Tone.now() - handAhead) * 1000);
      previewTimersRef.current.push(
        setTimeout(() => {
          try {
            const events = stepEvents(doc, step, { octaveOffset, rootValue });
            const guitar = instrumentRef.current === "guitar";
            const playing = guitar ? resolveChordAt(doc, step, octaveOffset) : null;
            const guitarNotes = playing
              ? guitarGripCells({
                  rootPc: playing.chord.rootPc,
                  chordType: playing.chord.type,
                  rootString: guitarRootStringRef.current,
                  tuning: brickRef.current?.guitarStrings || TUNINGS.GUITAR_STANDARD,
                })
              : null;
            playStepEvents(STUDIO_SYNTHS, events, Math.max(at, Tone.now()), {
              chordInstrument: guitar ? "guitar" : "piano",
              guitarNotes,
              offsetSeconds: (event) => offsetSeconds(event, bpm),
            });
          } catch (err) {
            console.error("Error in measure preview:", err);
          }
        }, wait),
      );
    }
    return true;
  };

  const togglePlayback = async () => {
    // VMU-130: Play (or Stop) ends a measure preview still sounding.
    cancelPreview();
    if (!isAudioReady) {
      // Unlocks the context and sets its lookAhead (transportOwner.js, the
      // only writer of either since T2, decision 2).
      await unlockAudio();
      // Set initial volume directly (no rampTo needed: audio context just started, no audible click risk)
      Tone.Destination.volume.value = masterVolume;
      // The tempo is already on the transport (setTempo writes it at once);
      // re-applied through the same owner after the unlock, as this first
      // Play always did, so nothing depends on a write made while the
      // context was still suspended.
      setTempo(getTransportState().bpm);
      initPianoSampler(() => setIsPianoReady(true));
      initGuitarSampler();
      if (appMode === "studio" && brickRef.current) {
         applyGenrePreset(brickRef.current._group);
      }
      setIsAudioReady(true);
    }

    // Read from the owner now, not from this render's `isPlaying`: two clicks
    // made before the first `await` above resolved share one render, so a
    // captured value made both of them Play and left one step repeat
    // registered forever (TransportStateAgreement.test.jsx, race case).
    if (getTransportState().musicPlaying) {
      // transportOwner.stopMusic (VMU-163-fix2, decision 4) stops the
      // transport itself only if the metronome is not keeping it alive
      // (VMU-056) — this used to be an unconditional `Tone.Transport.stop()`,
      // which is exactly what silenced a metronome the button still showed
      // as "on" (VMU-163-fix2 brief, sequence 3).
      stopMusic((transport) => {
        if (repeatIdRef.current !== null) {
          transport.clear(repeatIdRef.current);
          repeatIdRef.current = null;
        }
      });
      setCurrentStep(-1);
      stepCounterRef.current = 0;
      lastPublishedChordIndexRef.current = null;
      lastSegmentRef.current = null;
      setChainPosition(null);
      // At rest, useMusicEngine falls back to clickedChord on its own
      // (isPlaying is false) — this reset is hygiene, not a behavior gate.
      setCurrentPlayingChord(null);
      try {
        bassSynth.triggerRelease();
        releaseMelody();
        const piano = getPianoSynth();
        if (piano?.releaseAll) piano.releaseAll();
        const guitar = getGuitarSynth();
        if (guitar?.releaseAll) guitar.releaseAll();
      } catch (e) {
        // synth may not be initialized yet
      }
    } else {
      stepCounterRef.current = 0;
      lastPublishedChordIndexRef.current = null;
      lastSegmentRef.current = null;
      // transportOwner.playMusic (VMU-163-fix2, decisions 1+2) resets the
      // transport to tick 0, then — synchronously, before it (re)starts —
      // registers this loop's own repeat with an explicit start of `0`, so
      // step 0 sounds at tick 0 on the same grid the metronome uses.
      // VMU-266: the lazy voices this loop uses are built here, not inside
      // the first step's callback.
      warmVoicesFor(chainRef.current ? chainRef.current.segments.map((segment) => segment.doc) : [timelineRef.current]);
      playMusic((transport) => {
        repeatIdRef.current = transport.scheduleRepeat(repeat, "16n", 0);
      });
    }
  };

  /**
   * Sets the transport tempo.
   *
   * Takes a number. It used to take a change event and read `e.target.value`,
   * and the two call sites disagreed: SequencerPanel passed the number — so
   * every BPM touch on the phone and tablet layouts threw "Cannot read
   * properties of undefined (reading 'value')" and the slider snapped back —
   * while Sidebar wrapped its number in a fake `{target:{value}}` to satisfy a
   * signature it did not need. A number is what both callers actually had.
   *
   * Goes through the transport owner (T2, decision 1), which writes the
   * transport and the displayed value in one call; non-numbers are ignored
   * there.
   *
   * @param {number} bpm
   */
  const handleBpmChange = (bpm) => {
    setTempo(bpm);
  };

  return {
    isAudioReady,
    setIsAudioReady,
    isPlaying,
    masterVolume,
    setMasterVolume,
    currentBpm,
    // Kept under its old name for AppDesktop's style change (the style
    // imposes its tempo); it is the owner's setTempo, not a React setter.
    setCurrentBpm: setTempo,
    instrumentVolumes,
    handleInstrumentVolumeChange,
    styleBalance,
    currentStep,
    togglePlayback,
    handleBpmChange,
    isPianoReady,
    currentPlayingChord,
    chainPosition,
    // VMU-130: the « Mélodie » row's note picker hears a note and its measure.
    previewMelodyNote,
    previewMeasure
  };
}
