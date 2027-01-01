// @ts-check
import React, { useState, useEffect, useMemo, useCallback } from "react";
import "./App.css";
import "./styles/modern-theme.css";


import DictionaryPanel from "./components/Panels/DictionaryPanel";
import StudioPanel from "./components/Panels/StudioPanel";
import ControlPanel from "./components/Panels/ControlPanel";
import PlaybackPanel from "./components/Panels/PlaybackPanel";
import CompositionPanel from "./components/Intelligence/CompositionPanel";
import Modal from "./components/Common/Modal";
import ConfirmDialog from "./components/Common/ConfirmDialog";
import { useSequencer } from "./audio/useSequencer";
import { useStudioMode } from "./hooks/useStudioMode";
import { emptyChance } from "./core/chance";
import { useDictionaryMode } from "./hooks/useDictionaryMode";
import { usePlaybackHandlers } from "./hooks/usePlaybackHandlers";
import { useMetronome } from "./hooks/useMetronome";
import { useMusicEngine } from "./hooks/useMusicEngine";
import useDebugExport from "./hooks/useDebugExport";
import AboutModal from "./components/Modals/AboutModal";
import TheoryModal from "./components/Modals/TheoryModal";
import HelpModal from "./components/Modals/HelpModal";
import { log } from "./utils/debug";
import { savePersisted } from "./utils/persistedState";
import { useAppContext } from "./context/AppContext";
import { translations } from "./i18n/translations";
import {
  applyGenrePreset,
  masterAnalyser,
} from "./audio/AudioEngine";
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { isArrangementActive } from "./core/sections";
import { td3SheetOfDocument } from "./audio/td3SheetDoc";
import { MELODY_ROW_ID } from "./core/melodyRow";
import { BRICKS } from "./core/bricks";
import { hearWrittenCell } from "./audio/melodyPreview";

// A′ (VMU-135): layout with vertical instruments. Since VMU-191 it is the only
// page, at every width (src/layout.js decides its phone / tablet / desktop
// variant). Lazy, so its chunk loads behind AppRouter's Suspense.
const PrototypeA = React.lazy(() => import("./prototype/PrototypeA"));

function AppDesktop() {
  const { lang, txt, notation, state, dispatch } = useAppContext();
  const {
    appMode,
    showAbout,
    showTheory,
    showFingering,
    showFingerNumbers,
    showDegrees,
    playbackInstrument,
    playbackInstrumentByMode,
    collapsedSections,
    targetNotesPreset,
    useShellVoicings
  } = state;

  const setAppMode = useCallback((newMode) => {
    log("app", `Switching appMode to ${newMode}`);
    dispatch({ type: 'SET_APP_MODE', payload: newMode });
  }, [dispatch]);
  
  useEffect(() => {
    document.body.className = 'theme-modern';
  }, []);

  const setLang = useCallback((newLang) => dispatch({ type: 'SET_LANG', payload: newLang }), [dispatch]);
  // VMU-134: the wrapper this comment used to say didn't exist. The US/EU
  // toggle moved out of DictionaryPanel (which dispatched SET_NOTATION
  // directly) and into HeaderActions, shared by the header and the phone
  // drawer — so it now needs a stable callback like every other headerProps
  // entry, rather than a raw dispatch passed down.
  const setNotation = useCallback((val) => dispatch({ type: 'SET_NOTATION', payload: val }), [dispatch]);
  const setShowAbout = useCallback((val) => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'showAbout', value: val } }), [dispatch]);
  const setShowTheory = useCallback((val) => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'showTheory', value: val } }), [dispatch]);
  const setShowFingering = useCallback((val) => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'showFingering', value: val } }), [dispatch]);
  const setShowDegrees = useCallback((val) => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'showDegrees', value: val } }), [dispatch]);
  const setShowFingerNumbers = useCallback((val) => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'showFingerNumbers', value: val } }), [dispatch]);
  const setPlaybackInstrument = useCallback((val) => dispatch({ type: 'SET_PLAYBACK_INSTRUMENT', payload: val }), [dispatch]);
  // VMU-112: replaces setLayoutMode/setActiveTab. Folding is independent of
  // which instrument is played — this never touches playbackInstrument.
  // Memoized: passed to InstrumentView (memoized), stable ref avoids unnecessary re-renders
  const toggleSection = useCallback(
    (section) => dispatch({
      type: 'SET_UI_VALUE',
      payload: {
        key: 'collapsedSections',
        value: { ...collapsedSections, [section]: !collapsedSections[section] },
      },
    }),
    [dispatch, collapsedSections]
  );
  const setUseShellVoicings = useCallback((val) => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'useShellVoicings', value: val } }), [dispatch]);
  const setTargetNotesPreset = useCallback((val) => dispatch({ type: 'SET_UI_VALUE', payload: { key: 'targetNotesPreset', value: val } }), [dispatch]);


  const {
    currentBrickIndex, setCurrentBrickIndex,
    displayMode, setDisplayMode,
    clickedChord, setClickedChord,
    currentTheme, setCurrentTheme,
    currentAbsoluteNotes, setCurrentAbsoluteNotes,
    currentlyPlayingNotes, setCurrentlyPlayingNotes,
    chordOctaveOffset, setChordOctaveOffset,
    chained, toggleChained,
    arpeggio, setArpeggio,
    contextualScaleAbsoluteValues, setContextualScaleAbsoluteValues,
    lastClickedContext, setLastClickedContext,
    singlePlayContext, setSinglePlayContext,
    suggestedBassTrack, setSuggestedBassTrack,
    customProgression, setCustomProgression,
    customRhythm, setCustomRhythm,
    customDrums, setCustomDrums,
    // VMU-258: the pattern sent to the « Mélodie » row.
    customMelody, setCustomMelody,
    // VMU-127: the progression edited chord by chord (one list per variation),
    // the list of the variation that plays, and the one editing entry point.
    customChords, editedChords, editChords,
    // VMU-221: the chance per cell, the density per track and the seed.
    chance: chanceSettings, chanceDropped, chanceActive, cycleCellChance, setTrackDensity, newChanceVersion, isHearingOriginal,
    // VMU-223: the swing and the humanisation (core/groove.js).
    swing, setSwing, humanize, setHumanize, beginGrooveGesture, endGrooveGesture,
    // VMU-222: Varier, Décaler, Doubler, Figer.
    // VMU-244b: « Basse électro », the generated bassline and its Figer.
    bassline: basslineSettings, setBassline, chooseBasslineFamily, freezeBassline,
    // VMU-225: « Proposer une mélodie » and Math & Rythmes' circle it may follow.
    melody: melodySettings, setMelody, toggleMelody, newMelodyVersion, freezeMelody, mathCircle, setMathCircle,
    // VMU-130: the « Mélodie » row written by hand, one note per cell.
    writeMelodyCell,
    previewContinuation,
    continueMelody,
    vary: varySettings, variedSteps, varyTracks, setVaryAmount, toggleVary, setVaryTrack, shiftTrack, doubleTrack, freezeVary, beginGesture, endGesture,
    // VMU-219: `styleBrick` is the style itself (its identity is what the
    // "style changed" effect below watches); `activeBrick` is that style in
    // the loop's effective key, which every reader below uses.
    activeBrick: styleBrick,
    keyedBrick: activeBrick,
    keyRoot, setKeyRoot,
    activeTracks,
    timeline, playTimeline,
    // VMU-228: the document each variation plays, for the MIDI export.
    documentFor, hasVariationB,
    viewRequest,
    requestSequencerView,
    // VMU-227: undo / redo, and the held "hear the original".
    undo, redo, canUndo, canRedo, consumeRestoredStyle,
    // VMU-229: « Garder cette version ».
    // VMU-229: the locks per layer, and the layers held from another style.
    layerLocks, toggleLock, lostLayers, hasHeld, clearEdits, resetRows,
    keptVersions, keptFull, keepCurrentVersion, removeKeptVersion, recallVersion, currentKeptNumber, consumeRecalledTempo,
    setListenOriginal, listenOriginal,
    // VMU-220: sections A-D, their chain, and the chain the transport plays.
    arrangement, sections, chain, chainFor
  } = useStudioMode();

  // VMU-221: what the sequencer shows and writes of the chances. While the
  // original is held, it shows the style alone: no chance, no density, no
  // removed hit (the document is the style's own).
  const chanceApi = useMemo(
    () => ({
      settings: isHearingOriginal ? emptyChance(chanceSettings.seed) : chanceSettings,
      dropped: chanceDropped,
      active: chanceActive,
      onCycle: cycleCellChance,
      onDensity: setTrackDensity,
      onNewVersion: newChanceVersion,
    }),
    [isHearingOriginal, chanceSettings, chanceDropped, chanceActive, cycleCellChance, setTrackDensity, newChanceVersion],
  );

  // VMU-223: the two settings the sequencer shows and writes. They are kept
  // while the original is held (they are settings of play, not edits).
  const grooveApi = useMemo(
    () => ({ swing, humanize, onSwing: setSwing, onHumanize: setHumanize, onBegin: beginGrooveGesture, onEnd: endGrooveGesture }),
    [swing, humanize, setSwing, setHumanize, beginGrooveGesture, endGrooveGesture],
  );

  // VMU-222: the loop tools the sequencer shows and writes. Varier is an "edit":
  // while the original is held the document is the style's own and carries no
  // mark (variedSteps is empty then).
  const varyApi = useMemo(
    () => ({
      amount: varySettings.amount,
      track: varySettings.track,
      tracks: varyTracks,
      steps: variedSteps,
      onAmount: setVaryAmount,
      onToggle: toggleVary,
      onTrack: setVaryTrack,
      onShift: shiftTrack,
      onDouble: doubleTrack,
      onFreeze: freezeVary,
      onBegin: beginGesture,
      onEnd: endGesture,
    }),
    [varySettings, varyTracks, variedSteps, setVaryAmount, toggleVary, setVaryTrack, shiftTrack, doubleTrack, freezeVary, beginGesture, endGesture],
  );

  // VMU-244b: what the melodic sequencer's « Basse électro » shows and writes.
  const basslineApi = useMemo(
    () => ({
      settings: basslineSettings,
      onChange: setBassline,
      onFamily: chooseBasslineFamily,
      onFreeze: freezeBassline,
      onBegin: beginGesture,
      onEnd: endGesture,
      // VMU-245: the TD-3 sheet of the bass the transport plays, from the very
      // events the bass MIDI file writes (same variation, window and chain).
      sheet: () => {
        const variation = currentTheme === "B" ? "B" : "A";
        return td3SheetOfDocument(documentFor(variation), { measures: timeline.lengthMeasures, chain: chainFor(variation) });
      },
    }),
    [basslineSettings, setBassline, chooseBasslineFamily, freezeBassline, beginGesture, endGesture, documentFor, chainFor, currentTheme, timeline.lengthMeasures],
  );

  // VMU-225: what the melodic sequencer's « Proposer une mélodie » shows and writes.
  const melodyApi = useMemo(
    () => ({
      settings: melodySettings,
      circle: mathCircle,
      onChange: setMelody,
      onToggle: toggleMelody,
      onNewVersion: newMelodyVersion,
      onFreeze: freezeMelody,
      // VMU-284: « Continuer ma phrase ».
      continuation: { preview: previewContinuation, apply: continueMelody },
    }),
    [melodySettings, mathCircle, setMelody, toggleMelody, newMelodyVersion, freezeMelody, previewContinuation, continueMelody],
  );

  // VMU-228: what the one "Exporter MIDI" panel reads (ExportMidi.jsx): the
  // document of each variation (the one that plays is `timeline` itself), the
  // loop's window and the chord octave. Both pages use it (A′ in its transport,
  // the classic page in its sequencer).
  const exportMidi = useMemo(
    () => ({
      documentFor,
      // VMU-220: with sections chained, each file holds the whole chain.
      chainFor,
      hasVariationB,
      playing: currentTheme === "B" ? "B" : "A",
      windowMeasures: timeline.lengthMeasures,
      octaveOffset: chordOctaveOffset,
    }),
    [documentFor, chainFor, hasVariationB, currentTheme, timeline.lengthMeasures, chordOctaveOffset],
  );

  // VMU-126: changing the style or the mode clears what the user built on top
  // of the style (the effect below). When there is something to lose, the
  // change is REQUESTED here and a confirmation opens first; the raw setters
  // stay for the page's own programmatic changes (A' scenarios, URL states).
  // The edits are what that change would lose: the five overrides of
  // useStudioMode, the edited chords, the chances and the sections; the clicked chord and
  // the notes are a selection, not an edit, and clear without a question.
  // VMU-229: a change of style keeps the locked layers: it asks only when a
  // modified layer is not locked. A change of mode loses the held layers too.
  const hasEdits = Boolean(customProgression || customRhythm || customDrums || suggestedBassTrack || customMelody || customChords || chanceActive || isArrangementActive(arrangement) || hasHeld);
  const [pendingChange, setPendingChange] = useState(null); // { kind: "style" | "mode", value }

  const requestBrickIndex = useCallback((next) => {
    const index = Number(next);
    if (pendingChange || index === Number(currentBrickIndex)) return;
    if (lostLayers.length === 0) {
      setCurrentBrickIndex(index);
      return;
    }
    setPendingChange({ kind: "style", value: index });
  }, [pendingChange, currentBrickIndex, lostLayers, setCurrentBrickIndex]);

  const requestAppMode = useCallback((next) => {
    if (pendingChange || next === appMode) return;
    if (!hasEdits) {
      setAppMode(next);
      return;
    }
    setPendingChange({ kind: "mode", value: next });
  }, [pendingChange, appMode, hasEdits, setAppMode]);

  const keepEdits = useCallback(() => setPendingChange(null), []);
  const applyPendingChange = useCallback(() => {
    if (!pendingChange) return;
    const { kind, value } = pendingChange;
    setPendingChange(null);
    if (kind === "style") setCurrentBrickIndex(value);
    else setAppMode(value);
  }, [pendingChange, setCurrentBrickIndex, setAppMode]);

  const [showMathModal, setShowMathModal] = useState(false);
  const [showAudioModal, setShowAudioModal] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  // The progression the Studio panel's chord buttons show. What plays is the
  // timeline document (T3), handed to the loop and the sequencer panel.
  const { progression: activeProgression } = activeTracks;

  const {
    dictRoot, setDictRoot,
    dictType, setDictType,
    fretboardZone, setFretboardZone,
    selectedRootStringGuitar, setSelectedRootStringGuitar,
    selectedRootStringBass, setSelectedRootStringBass,
    harmonicMode, setHarmonicMode,
    placementByInstrument, setPlacementIndex,
    startPitchByInstrument, setStartPitch,
    scaleAnchor, setScaleAnchor,
    dictOctave, setDictOctave,
    activeNotes: dictActiveNotes
  } = useDictionaryMode({
    // L1b-1b: the octave is the piano's own setting (its column head): it no
    // longer picks nor clears the necks' positions.
    pianoOwnsOctave: true
  });

  // --- Sequencer (Playback engine) ---
  // Called before useMusicEngine: VMU-129 needs the sequencer's isPlaying
  // and currentPlayingChord as *inputs* to the music engine (so instruments
  // can follow the chord actually playing), so the engine's own output
  // can no longer be the source of the sequencer's currentRootValue input.
  // That input only ever fed a fallback register for a non-bass melody
  // track (no such track exists in any style today) — unrelated to which
  // chord of the progression is playing — so it is derived here the same
  // way useMusicEngine used to derive it, without waiting on the engine.
  const {
    isAudioReady,
    setIsAudioReady,
    isPlaying,
    masterVolume,
    setMasterVolume,
    currentBpm,
    setCurrentBpm,
    instrumentVolumes,
    handleInstrumentVolumeChange,
    styleBalance,
    currentStep,
    togglePlayback,
    handleBpmChange,
    currentPlayingChord,
    chainPosition,
    previewMelodyNote,
    previewMeasure
  } = useSequencer({
    appMode,
    activeBrick,
    // VMU-250: the loop plays the active section without its muted tracks.
    timeline: appMode === "studio" ? playTimeline : timeline,
    currentRootValue: clickedChord ? clickedChord.rootNote.value : activeBrick.rootValue,
    setCurrentlyPlayingNotes,
    chordOctaveOffset,
    playbackInstrument,
    selectedRootStringGuitar,
    // VMU-220: the Studio plays the chain of sections (null: the one loop).
    chain: appMode === "studio" ? chain : null,
  });

  // --- Music Engine (Harmonics & Fingering) ---
  const musicState = useMusicEngine({
    appMode,
    activeBrick,
    clickedChord,
    isPlaying,
    currentPlayingChord,
    currentAbsoluteNotes,
    chordOctaveOffset,
    displayMode,
    selectedRootStringGuitar,
    selectedRootStringBass,
    placementByInstrument,
    startPitchByInstrument,
    dictRoot,
    dictType,
    dictActiveNotes,
    dictOctave,
    notation,
    playbackInstrument,
    targetNotesPreset,
    // L1b-1b: see useDictionaryMode above.
    pianoOwnsOctave: true
  });

  const {
    activeNotes,
    fretboardActiveNotes,
    currentRootValue,
    targetValuesByInstrument,
    guitarFingering,
    bassFingering,
    placementsByInstrument,
    startPitchesByInstrument,
    startPitchByInstrument: effectiveStartPitchByInstrument,
    inversionText: rawInversion,
    isGuitarOutOfRange,
    isBassOutOfRange,
    realizationsByInstrument
  } = musicState;

  const inversionText = useMemo(() => {
    if (!rawInversion) return "";
    if (rawInversion === 'root')    return txt.invRoot    || 'Fondamental';
    if (rawInversion === 'first')   return txt.invFirst   || '1er renversement';
    if (rawInversion === 'second')  return txt.invSecond  || '2e renversement';
    return "";
  }, [rawInversion, txt]);

  const {
    handleChordClick,
    playDictionaryAudio,
    playInstrument,
    autoPlayNote,
    ensureAudioReady
  } = usePlaybackHandlers({
    isAudioReady,
    setIsAudioReady,
    masterVolume,
    currentBpm,
    activeNotes,
    realizationsByInstrument,
    appMode,
    setCurrentAbsoluteNotes,
    setCurrentlyPlayingNotes,
    setContextualScaleAbsoluteValues,
    lastClickedContext,
    setLastClickedContext,
    setSinglePlayContext,
    dictRoot,
    dictType,
    playbackInstrument,
    setPlaybackInstrument,
    guitarFingering,
    bassFingering,
    activeBrick,
    setClickedChord,
    chordOctaveOffset,
    // VMU-274: a chord clicked at a place of the loop sounds as the loop plays it.
    loopDoc: timeline,
    selectedRootStringGuitar,
    selectedRootStringBass,
    setScaleAnchor,
    scaleAnchor,
    dictOctave,
    useShellVoicings
  });

  // VMU-130 — the « Mélodie » row written by hand: a choice writes the cell
  // (useStudioMode, one undo step) and is heard at once — the note on the
  // melody voice, then, with the loop stopped, its measure once
  // (audio/melodyPreview.js). Silent when the row is muted in the section.
  const melodyMuted = Boolean(sections?.mutedIds?.includes(MELODY_ROW_ID));
  const hearMelodyCell = useCallback(
    (/** @type {number} */ step, /** @type {string|null|undefined} */ pitch) =>
      hearWrittenCell({
        doc: playTimeline,
        step,
        pitch,
        muted: melodyMuted,
        octaveOffset: chordOctaveOffset,
        ensureAudioReady,
        playNote: previewMelodyNote,
        playMeasure: previewMeasure,
      }),
    [melodyMuted, ensureAudioReady, playTimeline, chordOctaveOffset, previewMelodyNote, previewMeasure],
  );
  const melodyApiWithWrite = useMemo(
    () => ({
      ...melodyApi,
      write: {
        onChoose: (/** @type {number} */ step, /** @type {string|null} */ pitch) => {
          const froze = writeMelodyCell(step, pitch);
          if (pitch !== null) hearMelodyCell(step, pitch).catch((err) => console.error("melody preview:", err));
          return froze;
        },
        onHear: (/** @type {number} */ step) => {
          hearMelodyCell(step, undefined).catch((err) => console.error("melody preview:", err));
        },
      },
    }),
    [melodyApi, writeMelodyCell, hearMelodyCell],
  );

  // VMU-229: the kept versions, as the row under the chords shows them. A recall
  // asks nothing: ↶ is the way back.
  const keptApi = useMemo(
    () => ({
      versions: keptVersions.map(({ number, state: version }) => ({ number, styleName: BRICKS[version.snapshot.brickIndex].name })),
      current: currentKeptNumber(currentBpm),
      full: keptFull,
      onKeep: () => keepCurrentVersion(currentBpm),
      onRecall: (/** @type {number} */ number) => {
        const tempo = recallVersion(number);
        if (tempo !== null) setCurrentBpm(tempo);
      },
      onRemove: removeKeptVersion,
    }),
    [keptVersions, currentKeptNumber, currentBpm, keptFull, keepCurrentVersion, recallVersion, setCurrentBpm, removeKeptVersion],
  );

  // VMU-229: the switches of the layers a change of style keeps.
  const locksApi = useMemo(() => ({ layers: layerLocks, onToggle: toggleLock }), [layerLocks, toggleLock]);

  // --- Metronome (VMU-056) ---
  // Own on/off state; own scheduling lives in audio/metronome.js. Whether an
  // extinction is allowed to cut the transport is transportOwner.js's call
  // now (VMU-163-fix2, decision 4) — it already knows isPlaying because
  // useSequencer.js's togglePlayback reports Play/Stop to it directly, so
  // this hook no longer needs isPlaying threaded through it.
  const { metronomeOn, toggleMetronome } = useMetronome({
    ensureAudioReady,
  });

  const { exportDebugSnapshot } = useDebugExport({
    appContextState: state,
    musicEngineState: {
      dictRoot,
      dictType,
      activeNotes,
      currentlyPlayingNotes,
      guitarFingering,
      bassFingering,
    },
    sequencerState: {
      isAudioReady,
      isPlaying,
      masterVolume,
      currentBpm,
      instrumentVolumes,
    },
    errors: [],
  });

  useEffect(() => {
    if (appMode === "studio") {
      // F1 (VMU-149, spec C9): --theme-primary / --theme-bg are no longer
      // written inline here — the style's tint is not applied (a future
      // --style-tint token could reintroduce it, out of F1's scope).
      // The style imposes its tempo: one call, to the transport owner's
      // setTempo (T2 / VMU-025), which sets the transport and what the
      // badge shows together.
      // VMU-229: a recalled version brings its own tempo.
      if (setCurrentBpm) {
        setCurrentBpm(consumeRecalledTempo() ?? styleBrick.bpm);
      }
      applyGenrePreset(styleBrick._group);
    }
    setClickedChord(null);
    setCurrentAbsoluteNotes([]);
    // VMU-227 / VMU-229: a change of style (chosen, undone, recalled) has already
    // said what becomes of the edits: only a change of mode clears them here.
    if (consumeRestoredStyle()) return;
    clearEdits();
  }, [consumeRestoredStyle, consumeRecalledTempo, currentBrickIndex, appMode, styleBrick, setCurrentBpm, setClickedChord, setCurrentAbsoluteNotes, clearEdits]);

  // VMU-050: what the next visit reopens on, written once, together, when one
  // of the kept values changes (persistedState.js says which and why). Not the
  // tempo, the volume, the metronome nor the edits: slice 2.
  const brickId = styleBrick ? styleBrick.name.en : undefined;
  useEffect(() => {
    savePersisted({
      appMode, lang, notation, showDegrees, playbackInstrumentByMode, brickId, chordOctaveOffset, dictRoot, dictType, dictOctave,
    });
  }, [appMode, lang, notation, showDegrees, playbackInstrumentByMode, brickId, chordOctaveOffset, dictRoot, dictType, dictOctave]);

  // Handlers implemented via usePlaybackHandlers

  // Track mouse for Liquid Glass effect
  useEffect(() => {
    const handleMouseMove = (e) => {
      const x = (e.clientX / window.innerWidth) * 100;
      const y = (e.clientY / window.innerHeight) * 100;
      document.documentElement.style.setProperty('--mouse-x', `${x}%`);
      document.documentElement.style.setProperty('--mouse-y', `${y}%`);
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  useKeyboardShortcuts({ appMode, togglePlayback, setAppMode: requestAppMode, undo, redo });

  const playbackContextValue = useMemo(() => ({
    currentStep,
    isPlaying,
    currentBpm,
    togglePlayback,
    handleBpmChange
  }), [currentStep, isPlaying, currentBpm, togglePlayback, handleBpmChange]);

  // Shared by the header row and, on a phone, by the drawer that replaces it.
  const headerProps = {
    txt, lang, setLang,
    setShowHelp, setShowAbout, setShowTheory, exportDebugSnapshot,
    notation, setNotation
  };

  const musicEngineContextValue = useMemo(() => ({
    masterAnalyser,
    collapsedSections,
    toggleSection,
    appMode,
    displayMode,
    timeline,
    exportMidi,
    viewRequest,
    activeBrick,
    chordOctaveOffset,
    dictType,
    currentRootValue,
    targetValuesByInstrument,
    activeNotes,
    fretboardActiveNotes,
    autoPlayNote,
    currentlyPlayingNotes,
    isPlaying,
    contextualScaleAbsoluteValues,
    showFingering,
    showFingerNumbers,
    clickedChord,
    selectedRootStringGuitar,
    setSelectedRootStringGuitar,
    selectedRootStringBass,
    setSelectedRootStringBass,
    guitarFingering,
    bassFingering,
    fretboardZone,
    lastClickedContext,
    singlePlayContext,
    // INST-B1: each neck's positions (nut -> body), the chosen one, its setter.
    placementsByInstrument,
    placementByInstrument,
    setPlacementIndex,
    // VMU-202: each neck's start pitch (a scale's octave) — the reachable
    // octaves, the one actually in use, and the setter (useDictionaryMode).
    startPitchesByInstrument,
    startPitchByInstrument: effectiveStartPitchByInstrument,
    setStartPitch,
    scaleAnchor,
    setScaleAnchor,
    isGuitarOutOfRange,
    isBassOutOfRange,
    // VMU-101: the instrument bar in InstrumentView reads and sets the
    // played instrument, plays it, and shows each instrument's register.
    // INST-A2: `playInstrument(id)` plays one instrument now and makes it the
    // big play button's — what the tiles, and next the prototype's column
    // heads, call. `playDictionaryAudio` stays the big play button's.
    playbackInstrument,
    setPlaybackInstrument,
    playDictionaryAudio,
    playInstrument,
    realizationsByInstrument,
    notation
  }), [
    collapsedSections,
    toggleSection,
    appMode,
    displayMode,
    timeline,
    exportMidi,
    viewRequest,
    activeBrick,
    chordOctaveOffset,
    dictType,
    currentRootValue,
    targetValuesByInstrument,
    activeNotes,
    fretboardActiveNotes,
    autoPlayNote,
    currentlyPlayingNotes,
    isPlaying,
    contextualScaleAbsoluteValues,
    showFingering,
    showFingerNumbers,
    clickedChord,
    selectedRootStringGuitar,
    setSelectedRootStringGuitar,
    selectedRootStringBass,
    setSelectedRootStringBass,
    guitarFingering,
    bassFingering,
    fretboardZone,
    lastClickedContext,
    singlePlayContext,
    placementsByInstrument,
    placementByInstrument,
    setPlacementIndex,
    startPitchesByInstrument,
    effectiveStartPitchByInstrument,
    setStartPitch,
    scaleAnchor,
    setScaleAnchor,
    isGuitarOutOfRange,
    isBassOutOfRange,
    playbackInstrument,
    setPlaybackInstrument,
    playDictionaryAudio,
    playInstrument,
    realizationsByInstrument,
    notation
  ]);

  // The "Studio & Harmonie" popup's content — also the S1 prototype's drawer,
  // so both show the very same panel over the very same state.
  const studioHarmonyPanel = appMode === "studio" ? (
    <StudioPanel
      currentBrickIndex={currentBrickIndex}
      setCurrentBrickIndex={requestBrickIndex}
      activeBrick={activeBrick}
      currentTheme={currentTheme}
      setCurrentTheme={setCurrentTheme}
      chordOctaveOffset={chordOctaveOffset}
      setChordOctaveOffset={setChordOctaveOffset}
      setCurrentAbsoluteNotes={setCurrentAbsoluteNotes}
      activeProgression={activeProgression}
      clickedChord={clickedChord}
      setClickedChord={setClickedChord}
      handleChordClick={handleChordClick}
      inversionText={inversionText}
      suggestedBassTrack={suggestedBassTrack}
      setSuggestedBassTrack={setSuggestedBassTrack}
      setCustomProgression={setCustomProgression}
      editChords={editChords}
      customRhythm={customRhythm}
      setCustomRhythm={setCustomRhythm}
      targetNotesPreset={targetNotesPreset}
      setTargetNotesPreset={setTargetNotesPreset}
      omitTargetNotes
      omitDirect
    />
  ) : (
    <DictionaryPanel
      dictRoot={dictRoot}
      setDictRoot={setDictRoot}
      dictType={dictType}
      setDictType={setDictType}
      playDictionaryAudio={playDictionaryAudio}
      isPlaying={isPlaying}
      guitarFingering={guitarFingering}
      bassFingering={bassFingering}
      harmonicMode={harmonicMode}
      setHarmonicMode={setHarmonicMode}
      dictOctave={dictOctave}
      setDictOctave={setDictOctave}
      placementsByInstrument={placementsByInstrument}
      placementByInstrument={placementByInstrument}
      setPlacementIndex={setPlacementIndex}
      targetNotesPreset={targetNotesPreset}
      setTargetNotesPreset={setTargetNotesPreset}
      omitTargetNotes
      omitDirect
    />
  );

  // The classic windows, built once and rendered by both pages (A′-ACCÈS):
  // the A′ prototype opens the very same Modal, with the very same content,
  // over the very same state — not a copy of it. Opened from the classic
  // sidebar's buttons or from A′'s transport and header.
  const mathRhythmsModal = (
    <Modal isOpen={showMathModal} onClose={() => setShowMathModal(false)} title={txt.mathRhythms || "📐 Math & Rythmes"} columns wide>
      {appMode !== "dictionary" ? (
        <CompositionPanel
          setSuggestedBassTrack={setSuggestedBassTrack}
          setCustomRhythm={setCustomRhythm}
          setCustomDrums={setCustomDrums}
          setCustomMelody={setCustomMelody}
          onResetRows={resetRows}
          onCircle={setMathCircle}
          currentStep={currentStep}
          txt={txt.comp}
          hideTitle
          isPlaying={isPlaying}
          togglePlayback={togglePlayback}
          onSendView={requestSequencerView}
        />
      ) : (
        <div style={{ color: "var(--text-secondary)", fontSize: "0.9rem", padding: "20px", textAlign: "center" }}>
          {txt.dictNoRhythmWarning || "⚠️ Le mode Dictionnaire n'utilise pas le séquenceur rythmique."}
        </div>
      )}
    </Modal>
  );

  const instrumentsAudioModal = (
    <Modal isOpen={showAudioModal} onClose={() => setShowAudioModal(false)} title="🎛️ Instruments & Audio" columns>
      <ControlPanel
        showFingering={showFingering}
        setShowFingering={setShowFingering}
        showFingerNumbers={showFingerNumbers}
        setShowFingerNumbers={setShowFingerNumbers}
        playbackInstrument={playbackInstrument}
        setPlaybackInstrument={setPlaybackInstrument}
        appMode={appMode}
        useShellVoicings={useShellVoicings}
        setUseShellVoicings={setUseShellVoicings}
        omitDirect
      />
      <PlaybackPanel
        appMode={appMode}
        isPlaying={isPlaying}
        masterVolume={masterVolume}
        setMasterVolume={setMasterVolume}
        currentBpm={currentBpm}
        instrumentVolumes={instrumentVolumes}
        handleInstrumentVolumeChange={handleInstrumentVolumeChange}
        styleBalance={styleBalance}
        displayMode={displayMode}
        setDisplayMode={setDisplayMode}
        fretboardZone={fretboardZone}
        setFretboardZone={setFretboardZone}
        txt={txt}
        omitDirect
      />
    </Modal>
  );

  // VMU-126: the question, built once and rendered by both pages. Texts come
  // from the A' table (protoA) - the French stands in when a language lacks one.
  const confirmText = (txt.protoA && txt.protoA.confirmKeep) ? txt.protoA : translations.fr.protoA;
  const confirmDialog = pendingChange ? (
    <ConfirmDialog
      title={pendingChange.kind === "style" ? confirmText.confirmStyleTitle : confirmText.confirmModeTitle}
      body={pendingChange.kind === "style" ? confirmText.confirmStyleBody.replace("{layers}", lostLayers.map((layer) => confirmText.locksLayers[layer]).join(", ")) : confirmText.confirmModeBody}
      keepLabel={confirmText.confirmKeep}
      confirmLabel={pendingChange.kind === "style" ? confirmText.confirmStyleAction : confirmText.confirmModeAction}
      onKeep={keepEdits}
      onConfirm={applyPendingChange}
    />
  ) : null;

  const helpModal = <HelpModal isOpen={showHelp} onClose={() => setShowHelp(false)} />;
  const aboutModal = <AboutModal isOpen={showAbout} onClose={() => setShowAbout(false)} />;
  const theoryModal = <TheoryModal isOpen={showTheory} onClose={() => setShowTheory(false)} txt={txt} />;

  return (
    <PrototypeA
      // A′-ACCÈS: the header's Guide / Theory / language / About (the
      // classic HeaderActions), the two tool windows, the master volume on
      // the setter the Audio window uses (VMU-025: no new writer).
      headerProps={headerProps}
      modals={
        <>
          {helpModal}
          {aboutModal}
          {theoryModal}
          {mathRhythmsModal}
          {instrumentsAudioModal}
          {confirmDialog}
        </>
      }
      modalOpen={showMathModal || showAudioModal || showHelp || Boolean(showAbout) || Boolean(showTheory) || Boolean(pendingChange)}
      onOpenMath={() => setShowMathModal(true)}
      onOpenAudio={() => setShowAudioModal(true)}
      // VMU-195 C: the Math dock reuses the same writers as the classic
      // window (the dock renders the SAME CompositionPanel).
      setSuggestedBassTrack={setSuggestedBassTrack}
      setCustomRhythm={setCustomRhythm}
      setCustomDrums={setCustomDrums}
      setCustomMelody={setCustomMelody}
      masterVolume={masterVolume}
      setMasterVolume={setMasterVolume}
      txt={txt}
      // VMU-185: the direct selectors read the language and set the Studio's
      // style through the same state and setter as the drawer's StudioPanel.
      lang={lang}
      currentBrickIndex={currentBrickIndex}
      setCurrentBrickIndex={requestBrickIndex}
      // VMU-219: the loop's key, next to the style.
      keyRoot={keyRoot}
      setKeyRoot={setKeyRoot}
      undo={undo}
      redo={redo}
      canUndo={canUndo}
      canRedo={canRedo}
      hasEdits={hasEdits}
      holdingOriginal={listenOriginal}
      setListenOriginal={setListenOriginal}
      notation={notation}
      setNotation={setNotation}
      appMode={appMode}
      setAppMode={setAppMode}
      // VMU-126: the header tabs ask first when there are edits to lose;
      // setAppMode stays raw for the scenarios and L1a states (they set a
      // whole state and must never open a question).
      onRequestAppMode={requestAppMode}
      isPlaying={isPlaying}
      togglePlayback={togglePlayback}
      playDictionaryAudio={playDictionaryAudio}
      currentBpm={currentBpm}
      handleBpmChange={handleBpmChange}
      metronomeOn={metronomeOn}
      toggleMetronome={toggleMetronome}
      showFingerNumbers={showFingerNumbers}
      setShowFingerNumbers={setShowFingerNumbers}
      showDegrees={showDegrees}
      setShowDegrees={setShowDegrees}
      dictRoot={dictRoot}
      dictType={dictType}
      setDictRoot={setDictRoot}
      setDictType={setDictType}
      timeline={timeline}
      // VMU-228: the one MIDI export (its button is in the transport).
      exportMidi={exportMidi}
      kept={keptApi}
      locks={locksApi}
      onResetRows={resetRows}
      // VMU-127: the chord row's edits (useStudioMode).
      editedChords={editedChords}
      editChords={editChords}
      // VMU-220: the section row and the chain row, and where the chain plays.
      sections={sections}
      chain={chain}
      chainPosition={chainPosition}
      chance={chanceApi}
      groove={grooveApi}
      vary={varyApi}
      bassline={basslineApi}
      melody={melodyApiWithWrite}
      onMathCircle={setMathCircle}
      viewRequest={viewRequest}
      onSendView={requestSequencerView}
      currentStep={currentStep}
      activeBrick={activeBrick}
      chordOctaveOffset={chordOctaveOffset}
      chained={chained}
      toggleChained={toggleChained}
      arpeggio={arpeggio}
      setArpeggio={setArpeggio}
      musicEngineContextValue={musicEngineContextValue}
      playbackContextValue={playbackContextValue}
      drawerPanel={studioHarmonyPanel}
      targetNotesPreset={targetNotesPreset}
      setTargetNotesPreset={setTargetNotesPreset}
      // L1a states (octave +3, Studio octave +2, harmonic mode): the same
      // setters the drawer's Dictionary and Studio panels use.
      dictOctave={dictOctave}
      setDictOctave={setDictOctave}
      harmonicMode={harmonicMode}
      setHarmonicMode={setHarmonicMode}
      setChordOctaveOffset={setChordOctaveOffset}
      // L1b-1b: the piano head's ‹ Octave › in the Studio is the "Octave de
      // base" of the Studio window, with that window's own two calls (the
      // offset, then the clicked chord's notes cleared: the next chord is
      // voiced at the new octave).
      setCurrentAbsoluteNotes={setCurrentAbsoluteNotes}
      activeProgression={activeProgression}
      clickedChord={clickedChord}
      handleChordClick={handleChordClick}
    />
  );
}

export default AppDesktop;
