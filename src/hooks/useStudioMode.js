// @ts-check
import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { BRICKS } from "../core/bricks";
import { MELODY_ROW_ID, melodyRowTrack } from "../core/melodyRow";
import { isWrittenRow, writtenRow } from "../core/melodyWrite";
import { continuePhrase } from "../core/phraseContinue";
import { loadPersisted, brickIndexOf } from "../utils/persistedState";
import { createHistory, record, undo as undoHistory, redo as redoHistory, canUndo as historyCanUndo, canRedo as historyCanRedo } from "../core/history";
import { effectiveRoot, keyedBrick as keyedBrickOf } from "../core/keyChoice";
import { chordsLength, progressionFromDoc } from "../core/progressionEdit";
import { proposeProgression } from "../core/progressionPropose";
import {
  addChainEntry,
  addSection,
  cycleRepeats,
  expandChain,
  initialArrangement,
  isArrangementActive,
  moveChainEntry,
  mutedTracks,
  removeChainEntry,
  removeSection,
  sectionChords,
  selectSection,
  soloTrack,
  toggleMute,
  withMutedTracks,
} from "../core/sections";
import { sameState } from "../core/history";
import {
  buildHeldDocument,
  changeStyle,
  clearEdits as clearEditsOf,
  heldHasVariationB,
  heldSelection,
  isLayerLocked,
  layersToLose,
  layerSources,
  NO_HELD,
  NO_LOCKS,
  melodyLine,
  releaseLayer,
  sourceAt,
  toggleLock as toggleLockOf,
  withMelodyLine,
  withoutLayer,
  withSectionLines,
} from "../core/heldLayers";
import { LAYERS } from "../core/layers";
import { emptyKept, findKept, isKeptFull, keepVersion, removeKept } from "../core/keptVersions";
import { withFamily } from "../core/bassline";
import { DEFAULT_CIRCLE, isMelodyActive } from "../core/melody";
import { cycleChance, isNeutral, setDensity, withSeed } from "../core/chance";
import { newSeed } from "../core/random";
import { clampAmount, doublePattern, isVaryActive, isVaryTrack, rotatePattern, tracksPatch, VARY_DEFAULT } from "../core/vary";
import { clampHumanize, clampSwing } from "../core/groove";
import { withArpeggioSettings } from "../core/generate/studio";
import { variationOf } from "../core/generate/generators";
import {
  createStageCache,
  freezeGenerator,
  hasModifications,
  initialGeneratorSettings,
  playedDocument,
  updateGeneratorSettings,
} from "../core/generate/studio";

export function useStudioMode() {
  // VMU-050: the style the last visit left, found by its stable name (never by
  // an index, which moves when the list does); unknown or absent = the first.
  const [currentBrickIndex, setBrickIndexRaw] = useState(() => {
    const index = brickIndexOf(loadPersisted().brickId);
    return index >= 0 ? index : 0;
  });
  const [displayMode, setDisplayMode] = useState("chord");
  const [clickedChord, setClickedChord] = useState(null);
  const [currentTheme, setCurrentTheme] = useState("A");
  const [currentAbsoluteNotes, setCurrentAbsoluteNotes] = useState([]);
  const [currentlyPlayingNotes, setCurrentlyPlayingNotes] = useState([]);
  const [chordOctaveOffset, setChordOctaveOffset] = useState(() => loadPersisted().chordOctaveOffset ?? 0); // -3..+3 (offset relative to C4)
  const [contextualScaleAbsoluteValues, setContextualScaleAbsoluteValues] = useState([]);
  const [lastClickedContext, setLastClickedContext] = useState(null);
  const [singlePlayContext, setSinglePlayContext] = useState(null);

  const [suggestedBassTrack, setSuggestedBassTrack] = useState(null);
  const [customProgression, setCustomProgression] = useState(null);
  const [customRhythm, setCustomRhythm] = useState(null);
  const [customDrums, setCustomDrums] = useState(null);
  // VMU-258: the pattern Math & Rythmes sends to the « Mélodie » row (null = the empty row).
  // VMU-229: or the lines of a held proposal, one per variation (core/heldLayers.js).
  const [customMelody, setCustomMelody] = useState(/** @type {any} */ (null));
  // VMU-229 — the locks (core/heldLayers.js): the user's own choices per layer,
  // and the layers that come from another style than the one on screen.
  const [locks, setLocks] = useState(NO_LOCKS);
  const [held, setHeld] = useState(NO_HELD);
  // VMU-225: Math & Rythmes' current circle (one turn: its hits and its
  // length), the melody proposal's « du cercle » rhythm. Reported by the
  // panel (CompositionPanel `onCircle`); E(5,16) until it is. Not an edit: it
  // is what the dock shows.
  const [panelCircle, setPanelCircle] = useState(/** @type {{ activeSteps: number[], cycleLength: number }} */ (DEFAULT_CIRCLE));
  // VMU-229: the circle a restored loop was heard with (null: the panel's). A
  // recall or an undo cannot turn the panel's wheel, so the melody reads this
  // one until the wheel is moved, or a melody is asked for anew.
  const [restoredCircle, setRestoredCircle] = useState(/** @type {{ activeSteps: number[], cycleLength: number }|null} */ (null));
  /** The circle the melody reads. */
  const mathCircle = restoredCircle ?? panelCircle;
  const panelCircleRef = useRef(panelCircle);
  const setMathCircle = useCallback((/** @type {{ activeSteps: number[], cycleLength: number }} */ circle) => {
    if (!circle || !(circle.cycleLength > 0)) return;
    // The same circle keeps its identity: the melody stage is not recomputed.
    const previous = panelCircleRef.current;
    if (previous.cycleLength === circle.cycleLength && previous.activeSteps.join() === circle.activeSteps.join()) return;
    const next = { activeSteps: [...circle.activeSteps], cycleLength: circle.cycleLength };
    panelCircleRef.current = next;
    setPanelCircle(next);
    setRestoredCircle(null);
  }, []);

  // VMU-234: the settings of every generator of the Studio, ONE state keyed by
  // generator id (core/generate/studio.js; the ordered registry is
  // core/generate/registry.js): the edited progression (VMU-127), the chance
  // and the Studio's seed (VMU-221), the key (VMU-219), the swing and the
  // humanisation (VMU-223). One state, so the history captures it in one
  // piece. A first visit draws its seed once; it is state (the history holds
  // it, the grid shows it), never read again from a clock. Not kept across a
  // reload.
  const [generators, setGenerators] = useState(() => initialGeneratorSettings());
  /** Moves one generator's settings — the one door a new generator's controls need. */
  const updateGenerator = useCallback(
    (/** @type {string} */ id, /** @type {(own: any) => any} */ update) => setGenerators((s) => updateGeneratorSettings(s, id, update)),
    [],
  );

  // VMU-127: the progression edited chord by chord, one list per variation
  // (core/progressionEdit.js), null when neither is edited.
  /** @type {import("../core/progressionEdit").CustomChords|null} */
  const customChords = generators.progression;

  // VMU-220 — sections A to D and their chain (core/sections.js). The ACTIVE
  // section's chords are `generators.progression` (above), so everything that
  // edits or plays one loop is unchanged; the arrangement holds the others'.
  // In the history's snapshot, beside the generators.
  const [arrangement, setArrangement] = useState(initialArrangement);
  // A Quick Start replaces the progression of both variations: it is the new
  // starting point of an edit, so it drops the edits made on the old one. The
  // page's own resets (a style change) go through it too.
  // VMU-220: the sections' chords are edits of the old progression too: the
  // arrangement goes back to one section A, played once (same batch, one step).
  const setCustomProgressionAndDropEdits = useCallback(
    (progression) => {
      setCustomProgression(progression);
      updateGenerator("progression", () => null);
      setArrangement((a) => (isArrangementActive(a) ? initialArrangement() : a));
    },
    [updateGenerator],
  );

  // VMU-221: a chance per cell, a density per track and the seed of the draw.
  /** @type {import("../core/chance").ChanceSettings} */
  const chance = generators.chance;
  const cycleCellChance = useCallback((trackId, step) => updateGenerator("chance", (c) => cycleChance(c, trackId, step)), [updateGenerator]);
  const setTrackDensity = useCallback((trackId, percent) => updateGenerator("chance", (c) => setDensity(c, trackId, percent)), [updateGenerator]);
  const newChanceVersion = useCallback(() => updateGenerator("chance", (c) => withSeed(c, newSeed())), [updateGenerator]);

  // VMU-223: the swing (50-75 %) and the humanisation (0-100 %), two settings
  // of PLAY, not edits of the style: a change of style keeps them, "hear the
  // original" keeps them, and they are not in `hasEdits`. They are in the
  // history (↶ ↷), and the humanisation draws from the same seed as the chance.
  const { swing, humanize } = generators.groove;
  const setSwing = useCallback(
    (value) => updateGenerator("groove", (g) => (clampSwing(value) === g.swing ? g : { ...g, swing: clampSwing(value) })),
    [updateGenerator],
  );
  const setHumanize = useCallback(
    (value) => updateGenerator("groove", (g) => (clampHumanize(value) === g.humanize ? g : { ...g, humanize: clampHumanize(value) })),
    [updateGenerator],
  );

  // VMU-274: « Enchaînés », a setting of PLAY like the two above.
  const chained = generators.chained;
  const toggleChained = useCallback(() => {
    updateGenerator("chained", (on) => !on);
    // What was clicked was voiced the other way.
    setClickedChord(null);
    setCurrentAbsoluteNotes([]);
  }, [updateGenerator]);

  // VMU-224: the arpeggio. Off, the chord row is the loop's own again: what
  // the grid set on the arpeggio's notes (chances, density, Varier on that row
  // alone) goes with it, in the same step of the history.
  /** @type {import("../core/arpeggio").ArpeggioSettings} */
  const arpeggio = generators.arpeggio;
  const setArpeggio = useCallback(
    (/** @type {Partial<import("../core/arpeggio").ArpeggioSettings>} */ change) =>
      setGenerators((settings) => withArpeggioSettings(settings, change)),
    [],
  );
  /**
   * A chord rhythm sent by the page (the rhythm selector, Math & Rythmes): the
   * last action wins, as on the « Mélodie » row — the arpeggio goes off.
   */
  const sendRhythm = useCallback((/** @type {any} */ rhythm) => {
    setCustomRhythm(rhythm);
    if (rhythm) setArpeggio({ on: false });
  }, [setArpeggio]);

  const activeBrick = useMemo(() => BRICKS.at(Number(currentBrickIndex)), [currentBrickIndex]);

  // VMU-219: the loop's key. `keyChoice` is the user's tonic (0-11) or null, in
  // which case the style's own is followed — also after a style change; a
  // chosen one is kept across style changes. Not kept across a reload.
  // `keyRoot` is the effective tonic: the one value playback, the
  // instruments, the DAW helper, the copied progression and the exported
  // file's name all read (core/keyChoice.js).
  const keyChoice = generators.transpose;
  const keyRoot = effectiveRoot(activeBrick.rootValue, keyChoice);
  // The style's brick in the effective key: what the panels and the
  // instruments read. `activeBrick` itself stays the style's own, with its own
  // identity, because the page clears the user's edits when it changes.
  // VMU-229: held chords keep their own scale, on the loop's tonic
  // (`heldScaleKey`, below the "hear the original" state it depends on).
  const setKeyRoot = useCallback(
    (root) => {
      const next = effectiveRoot(activeBrick.rootValue, root);
      // The style's own tonic is no choice: a later style's tonic is followed.
      updateGenerator("transpose", () => (next === activeBrick.rootValue ? null : next));
      // What was clicked was voiced in the old key.
      setClickedChord(null);
      setCurrentAbsoluteNotes([]);
    },
    [activeBrick, updateGenerator],
  );

  const overrides = useMemo(
    () => ({ customDrums, customRhythm, customProgression, suggestedBassTrack, customMelody }),
    [customDrums, customRhythm, customProgression, suggestedBassTrack, customMelody],
  );

  // VMU-227 — undo / redo over what the user decides: the style, the
  // variation, the four overrides and (VMU-234) the generators' settings in
  // one piece (core/history.js holds the rules; this is the wiring). A change
  // of style clears the overrides, as the page's effect always did; it does
  // so HERE too, in the same batch, so that the style and the loss of the
  // edits are ONE step — undone together, not through a state that never
  // existed. The page's effect stays (it also clears on a mode change and at
  // mount) and finds nothing left to clear.
  // VMU-229: with a proposed melody « du cercle », the circle is part of what
  // is heard, so it is in the snapshot (null when nothing reads it).
  const heardCircle = isMelodyActive(generators.melody) && generators.melody.rhythm === "circle" ? mathCircle : null;
  const snapshot = useMemo(
    () => ({
      brickIndex: Number(currentBrickIndex),
      theme: currentTheme,
      customDrums,
      customRhythm,
      customProgression,
      suggestedBassTrack,
      customMelody,
      generators,
      arrangement,
      circle: heardCircle,
      // VMU-229: a lock is a step, and comes back with the loop it was set on.
      locks,
      held,
    }),
    [currentBrickIndex, currentTheme, customDrums, customRhythm, customProgression, suggestedBassTrack, customMelody, generators, arrangement, heardCircle, locks, held],
  );
  // The history is state (what the buttons show); the ref beside it is what
  // the handlers read, written where the state is (never during a render).
  const [history, setHistory] = useState(() => createHistory(snapshot));
  const snapshotRef = useRef(snapshot);
  const historyRef = useRef(history);
  // VMU-223: a slider drag changes a setting at every pixel, and each value
  // would be a step of the history (the limit is 50). While a gesture is
  // held, the history waits; it records once, when the gesture ends — one
  // step, whatever generator the gesture moves.
  const gestureRef = useRef(false);
  useEffect(() => {
    snapshotRef.current = snapshot;
    if (gestureRef.current) return;
    const next = record(historyRef.current, snapshot);
    if (next === historyRef.current) return;
    historyRef.current = next;
    setHistory(next);
  }, [snapshot]);
  const beginGesture = useCallback(() => {
    gestureRef.current = true;
  }, []);
  const endGesture = useCallback(() => {
    if (!gestureRef.current) return;
    gestureRef.current = false;
    const next = record(historyRef.current, snapshotRef.current);
    if (next === historyRef.current) return;
    historyRef.current = next;
    setHistory(next);
  }, []);

  // Set when the change of style already says what becomes of the edits (a
  // restore, or VMU-229 `changeStyle`): the page's "style changed" effect must
  // then leave them, once.
  const restoredStyleRef = useRef(false);
  const consumeRestoredStyle = useCallback(() => {
    const was = restoredStyleRef.current;
    restoredStyleRef.current = false;
    return was;
  }, []);

  /** Sets the whole loop but its variation and its circle, in ONE batch: one step of the history. */
  const applyState = useCallback((/** @type {import("../core/heldLayers").StudioState} */ target) => {
    if (target.brickIndex !== snapshotRef.current.brickIndex) restoredStyleRef.current = true;
    setBrickIndexRaw(target.brickIndex);
    setCustomDrums(target.customDrums);
    setCustomRhythm(target.customRhythm);
    setCustomProgression(target.customProgression);
    setSuggestedBassTrack(target.suggestedBassTrack);
    // VMU-258: a snapshot of before the row existed has no key: the empty row.
    setCustomMelody(target.customMelody ?? null);
    setGenerators(target.generators);
    setArrangement(target.arrangement);
    setLocks(target.locks ?? NO_LOCKS);
    setHeld(target.held ?? NO_HELD);
  }, []);

  // VMU-229: a change of style keeps the locked layers; the overrides, the
  // edited chords, the chances and the sections of the others go, in the same
  // step (core/heldLayers.js `changeStyle`).
  const setCurrentBrickIndex = useCallback(
    (next) => {
      if (Number(next) !== snapshotRef.current.brickIndex) applyState(changeStyle(snapshotRef.current, Number(next)));
    },
    [applyState],
  );
  /** A click on a layer's switch. */
  const toggleLock = useCallback(
    (/** @type {import("../core/layers").Layer} */ layer) => applyState(toggleLockOf(snapshotRef.current, layer)),
    [applyState],
  );
  /** « Rythme du style » (Math & Rythmes): the rows it writes are the current style's again, held ones included. */
  const resetRows = useCallback(() => {
    let next = snapshotRef.current;
    for (const layer of /** @type {import("../core/layers").Layer[]} */ (["drums", "bass", "melody"])) next = releaseLayer(next, layer);
    applyState({ ...next, customDrums: null, customRhythm: null, suggestedBassTrack: null, customMelody: null });
  }, [applyState]);
  /** A change of mode: the edits and the held layers go. */
  const clearEdits = useCallback(() => applyState(clearEditsOf(snapshotRef.current)), [applyState]);

  const restore = useCallback(
    (target) => {
      applyState(target);
      setCurrentTheme(target.theme);
      setRestoredCircle(target.circle ?? null);
      // What was clicked was voiced in the loop of before.
      setClickedChord(null);
      setCurrentAbsoluteNotes([]);
    },
    [applyState],
  );
  const undo = useCallback(() => {
    const next = undoHistory(historyRef.current);
    if (next === historyRef.current) return;
    historyRef.current = next;
    restore(next.present);
    setHistory(next);
  }, [restore]);
  const redo = useCallback(() => {
    const next = redoHistory(historyRef.current);
    if (next === historyRef.current) return;
    historyRef.current = next;
    restore(next.present);
    setHistory(next);
  }, [restore]);
  const canUndo = historyCanUndo(history);
  const canRedo = historyCanRedo(history);

  // VMU-229 — « Garder cette version » (core/keptVersions.js). A version is
  // the history's snapshot, the tempo heard and the chord octave. The tempo is
  // not this hook's: the page hands it in. Kept for the visit only (no reload),
  // and outside the history: a recall is one step because `restore` is one batch.
  const [kept, setKept] = useState(emptyKept);
  const versionState = useCallback((tempo) => ({ snapshot, tempo, chordOctaveOffset }), [snapshot, chordOctaveOffset]);
  const keepCurrentVersion = useCallback((/** @type {number} */ tempo) => setKept((k) => keepVersion(k, versionState(tempo))), [versionState]);
  const removeKeptVersion = useCallback((/** @type {number} */ number) => setKept((k) => removeKept(k, number)), []);
  const currentKeptNumber = useCallback((/** @type {number} */ tempo) => findKept(kept, versionState(tempo))?.number ?? null, [kept, versionState]);
  // A recall that changes the style runs the page's "style changed" effect,
  // which sets the style's tempo: it takes this one instead, once.
  const recalledTempoRef = useRef(/** @type {number|null} */ (null));
  const consumeRecalledTempo = useCallback(() => {
    const tempo = recalledTempoRef.current;
    recalledTempoRef.current = null;
    return tempo;
  }, []);
  /** Puts version `number` back; returns its tempo for the page to set, or null. */
  const recallVersion = useCallback(
    (/** @type {number} */ number) => {
      const version = kept.versions.find((v) => v.number === number);
      if (!version) return null;
      const { snapshot: target, tempo, chordOctaveOffset: octave } = version.state;
      if (target.brickIndex !== snapshotRef.current.brickIndex) recalledTempoRef.current = tempo;
      restore(target);
      setChordOctaveOffset(octave);
      return tempo;
    },
    [kept, restore],
  );

  // VMU-227 — hold to hear the original: while true, what plays and what the
  // page shows is the style's own fill (no override, no "edit" generator), in
  // the same key and groove. Not a state of the loop (no history step): a
  // hand held on a button. VMU-234: offered on THE one "has edits" rule.
  const [listenOriginal, setListenOriginal] = useState(false);
  // VMU-220: more than one section, or a chain other than « A ×1 », is an edit.
  // VMU-250: a muted track in any section is one too.
  // VMU-229: a layer from another style is not this style's either.
  const hasHeld = LAYERS.some((layer) => held[layer] !== undefined);
  const hasEdits =
    hasHeld || hasModifications(overrides, generators) || isArrangementActive(arrangement) || arrangement.sections.some((section) => (section.muted?.length ?? 0) > 0);
  const isHearingOriginal = listenOriginal && hasEdits;
  const heldScaleKey = isHearingOriginal ? activeBrick.scaleKey : BRICKS.at(layerSources(currentBrickIndex, held).chords).scaleKey;
  const keyedBrick = useMemo(() => {
    const keyed = keyedBrickOf(activeBrick, keyRoot);
    return heldScaleKey === keyed.scaleKey ? keyed : { ...keyed, scaleKey: heldScaleKey };
  }, [activeBrick, keyRoot, heldScaleKey]);

  // VMU-127: the edited progression of the variation that plays, if any.
  const editedChords = customChords?.[variationOf(currentTheme)] ?? null;

  // VMU-214: the loop grows to hold the longest active cycle (Math & Rythmes
  // whole-circle overrides), never shorter than today's 4 measures, never past
  // the document's 8. An edited progression sets its own window instead
  // (progressionEdit.js editedLoopLength: the chords' length or the cycle's).
  // (core/heldLayers.js sourceAt, with the source document below.)

  // VMU-214: a send re-applies the sequencer view (whole loop, page 1). The
  // counter, not the value, is what the piano rolls watch: the same view twice
  // in a row must still re-apply, and the user's own density choice must hold
  // between sends.
  const [viewRequest, setViewRequest] = useState(0);
  const requestSequencerView = useCallback(() => setViewRequest((n) => n + 1), []);

  // What the panels show and edit: the style's tracks and progression, the
  // overrides above applied (core/timeline.js studioSelection — the rules
  // this memo used to hold).
  // VMU-127: an edited progression is what the panels show as the
  // progression (its degrees, in order — the drawer's chord buttons).
  const activeTracks = useMemo(() => {
    const selection = heldSelection(Number(currentBrickIndex), currentTheme, overrides, held);
    return editedChords ? { ...selection, progression: editedChords.map((chord) => chord.nns) } : selection;
  }, [currentBrickIndex, currentTheme, overrides, held, editedChords]);

  // T3: what plays — the timeline document the same style, theme and
  // overrides fill. The playback loop, the MIDI export, the piano rolls and
  // the DAW helper read it. Its window is the longest active cycle's, derived
  // above (VMU-214); the document already holds all 8 measures.
  // The SOURCE of the chain: the style with its overrides, in its own key.
  // VMU-229: each held layer from its own style; `sourceFor` gives the same for
  // another variation or section (the held melody may have its own line there).
  const sourceFor = useCallback(
    (/** @type {string} */ theme, /** @type {string} */ section) => sourceAt({ brickIndex: Number(currentBrickIndex), held, overrides }, theme, section),
    [currentBrickIndex, held, overrides],
  );
  const activeSection = arrangement.active;
  const { doc: source, cycleSteps } = useMemo(() => sourceFor(currentTheme, activeSection), [sourceFor, currentTheme, activeSection]);
  // VMU-227: the style alone — its own window, no override. The key and the
  // groove still apply (the chain's "play" generators); the tempo is not the
  // document's.
  const original = useMemo(
    () => (isHearingOriginal ? buildHeldDocument({ brickIndex: Number(currentBrickIndex), theme: currentTheme }) : null),
    [isHearingOriginal, currentBrickIndex, currentTheme],
  );

  // VMU-234 — the generators of the registry, in its order, on the source:
  // ONE computation of the document that plays, is drawn and is exported, and
  // ONE list of marks (the hits a generator removed, for the grid). Each
  // stage is memoised in a cache (its input, its settings, what it reads), so
  // an identity holds when nothing it depends on moved, as the separate memos
  // of before did. Two caches: the original and the edited chains do not
  // evict each other. Each is one Map for the hook's life (a lazy state, never
  // set); the result is the same with or without it.
  const [editedCache] = useState(createStageCache);
  const [originalCache] = useState(createStageCache);
  const styleRoot = activeBrick.rootValue;
  const played = useMemo(
    () =>
      isHearingOriginal
        ? playedDocument(original, generators, { theme: currentTheme, styleRoot, cycleSteps, circle: mathCircle }, { hearOriginal: true, cache: originalCache })
        : playedDocument(source, generators, { theme: currentTheme, styleRoot, cycleSteps, circle: mathCircle }, { cache: editedCache }),
    [isHearingOriginal, original, source, generators, currentTheme, styleRoot, cycleSteps, mathCircle, originalCache, editedCache],
  );
  const timeline = played.doc;
  const chanceDropped = played.dropped;
  // VMU-222: the cells Varier changed (track id -> absolute steps), for the grid.
  const variedSteps = played.modified;

  // VMU-228 — the document a variation plays, for the MIDI export: the
  // variation that plays IS `timeline` (what the page shows and the loop
  // plays); the other one goes through the very same chain — the style's other
  // variation, the same overrides, window and generators — and nowhere else.
  // `hasVariationB`: a style without a B plays the same under both, so there is
  // nothing to export as B.
  // VMU-250: the active section's muted tracks are silent in what it plays and
  // exports (the rows stay, their cells are empty). `timeline` stays whole: it
  // is what the grid shows and edits.
  const activeMuted = mutedTracks(arrangement, arrangement.active);
  const documentFor = useCallback(
    (variation) => {
      const theme = variationOf(variation);
      const playing = theme === variationOf(currentTheme);
      if (playing && !isHearingOriginal) return withMutedTracks(timeline, activeMuted);
      const start = playing ? { doc: source, cycleSteps } : sourceFor(theme, activeSection);
      return withMutedTracks(
        playedDocument(start.doc, generators, { theme, styleRoot, cycleSteps: start.cycleSteps, circle: mathCircle }, { cache: editedCache }).doc,
        activeMuted,
      );
    },
    [currentTheme, isHearingOriginal, timeline, activeMuted, source, sourceFor, activeSection, generators, styleRoot, cycleSteps, mathCircle, editedCache],
  );
  // What the loop plays when there is no chain: `timeline` without the muted
  // tracks. Held to hear the original, the mask is off like every edit.
  const playTimeline = useMemo(
    () => (isHearingOriginal ? timeline : withMutedTracks(timeline, activeMuted)),
    [isHearingOriginal, timeline, activeMuted],
  );
  const hasVariationB = heldHasVariationB(Number(currentBrickIndex), held, customMelody);

  // VMU-127 — one editing gesture: `operation` (a progressionEdit.js
  // operation, partially applied) maps the edited list of the variation that
  // plays to the next one. A first gesture starts from what plays (the
  // style's chords, a Quick Start's, the repeats of the window — the source,
  // since no edit of this variation is laid on it yet), so it changes only
  // what it is about. A refused gesture changes nothing — no edit, no
  // history step.
  const editChords = useCallback(
    (operation) => {
      const variation = variationOf(currentTheme);
      const start = customChords?.[variation] ?? progressionFromDoc(source);
      const next = operation(start);
      if (!Array.isArray(next) || next.length === 0 || sameState(next, start)) return;
      updateGenerator("progression", (previous) => ({ ...(previous || {}), [variation]: next }));
    },
    [currentTheme, customChords, source, updateGenerator],
  );

  // VMU-222 — Varier, Décaler, Doubler, Figer. Varier is a generator (its
  // settings are in `generators.vary`); the three others write overrides, the
  // cells the user edits, in ONE batch with the settings they change, so each
  // is one step of the history.
  /** @type {import("../core/vary").VarySettings} */
  const vary = generators.vary;
  const setVaryAmount = useCallback(
    (/** @type {number} */ value) => updateGenerator("vary", (v) => (clampAmount(value) === v.amount ? v : { ...v, amount: clampAmount(value) })),
    [updateGenerator],
  );
  /** Switches Varier on at its low default, or off. */
  const toggleVary = useCallback(
    () => updateGenerator("vary", (v) => ({ ...v, amount: isVaryActive(v) ? 0 : VARY_DEFAULT })),
    [updateGenerator],
  );
  const setVaryTrack = useCallback(
    (/** @type {string|null} */ id) => updateGenerator("vary", (v) => (v.track === id ? v : { ...v, track: id })),
    [updateGenerator],
  );
  const applyOverridePatch = useCallback((/** @type {import("../core/vary").OverridePatch} */ patch) => {
    if (patch.customDrums) setCustomDrums((previous) => ({ ...(previous || {}), ...patch.customDrums }));
    if (patch.suggestedBassTrack) setSuggestedBassTrack(patch.suggestedBassTrack);
    if (patch.customRhythm) setCustomRhythm(patch.customRhythm);
    // VMU-225: Figer of the melody proposal writes the row's own cells.
    if (/** @type {any} */ (patch).customMelody) setCustomMelody(/** @type {any} */ (patch).customMelody);
  }, []);
  const shiftTrack = useCallback(
    (/** @type {number} */ steps) => applyOverridePatch(tracksPatch(source, vary.track, (pattern) => rotatePattern(pattern, steps))),
    [applyOverridePatch, source, vary.track],
  );
  const doubleTrack = useCallback(
    () => applyOverridePatch(tracksPatch(source, vary.track, doublePattern)),
    [applyOverridePatch, source, vary.track],
  );
  const freezeVary = useCallback(() => {
    const frozen = freezeGenerator(source, generators, "vary", { theme: currentTheme, styleRoot, cycleSteps, circle: mathCircle });
    if (!frozen) return;
    applyOverridePatch(frozen.overrides);
    setGenerators(frozen.settings);
  }, [applyOverridePatch, source, generators, currentTheme, styleRoot, cycleSteps, mathCircle]);
  // VMU-244b: « Basse électro » — the generated bassline (core/bassline.js).
  /** @type {import("../core/bassline").BasslineSettings} */
  const bassline = generators.bassline;
  /** Moves the bassline's settings by a patch (or a function of them); the same settings when nothing changes. */
  const setBassline = useCallback(
    (/** @type {Partial<import("../core/bassline").BasslineSettings>|((b: import("../core/bassline").BasslineSettings) => import("../core/bassline").BasslineSettings)} */ change) =>
      updateGenerator("bassline", (b) => {
        const next = typeof change === "function" ? change(b) : { ...b, ...change };
        return Object.keys(next).every((key) => next[key] === b[key]) ? b : next;
      }),
    [updateGenerator],
  );
  const chooseBasslineFamily = useCallback(
    (/** @type {import("../core/bassline").BasslineFamily|null} */ family) => updateGenerator("bassline", (b) => withFamily(b, family)),
    [updateGenerator],
  );
  /** Figer: the line becomes the bass override (editable cell by cell), in one undo step. */
  const freezeBassline = useCallback(() => {
    const frozen = freezeGenerator(source, generators, "bassline", { theme: currentTheme, styleRoot, cycleSteps, circle: mathCircle });
    if (!frozen || !frozen.overrides.suggestedBassTrack) return;
    applyOverridePatch(frozen.overrides);
    setGenerators(frozen.settings);
  }, [applyOverridePatch, source, generators, currentTheme, styleRoot, cycleSteps, mathCircle]);
  // VMU-225 — « Proposer »: the melody proposal (core/melody.js) on the
  // « Mélodie » row. The row has two writers, the proposal and Math & Rythmes
  // (`customMelody`); the LAST action wins, visibly, never a mix: turning the
  // proposal on (or « Une autre version ») clears what Math & Rythmes sent,
  // and Math & Rythmes sending a line to the row turns the proposal off —
  // each in ONE batch, one history step.
  /** @type {import("../core/melody").MelodySettings} */
  const melody = generators.melody;
  /** Moves the proposal's settings by a patch; the same settings when nothing changes. */
  const setMelody = useCallback(
    (/** @type {Partial<import("../core/melody").MelodySettings>} */ change) => {
      // « Rythme : du cercle » chosen now: the circle the panel shows.
      if (change.rhythm && change.rhythm !== generators.melody.rhythm) setRestoredCircle(null);
      updateGenerator("melody", (m) => {
        const next = { ...m, ...change };
        return Object.keys(next).every((key) => next[key] === m[key]) ? m : next;
      });
    },
    [generators.melody.rhythm, updateGenerator],
  );
  /** The row emptied of its written line. VMU-229: a line held from another style is that line; a new one is this style's. */
  const dropMelodyLine = useCallback(() => {
    setCustomMelody(null);
    setHeld((h) => withoutLayer(h, "melody"));
  }, []);
  /** « Proposer »: the proposal on (or off), Math & Rythmes' line cleared when it goes on. */
  const toggleMelody = useCallback(() => {
    const on = !isMelodyActive(generators.melody);
    if (on) {
      dropMelodyLine();
      setRestoredCircle(null);
    }
    updateGenerator("melody", (m) => ({ ...m, on }));
  }, [generators.melody, updateGenerator, dropMelodyLine]);
  /** « Une autre version »: a new seed, the proposal on. */
  const newMelodyVersion = useCallback(() => {
    dropMelodyLine();
    if (!isMelodyActive(generators.melody)) setRestoredCircle(null);
    updateGenerator("melody", (m) => ({ ...m, on: true, seed: newSeed() }));
  }, [generators.melody, updateGenerator, dropMelodyLine]);
  /** Figer: the line becomes the row's own cells (`customMelody`), the proposal off, in one undo step. */
  const freezeMelody = useCallback(() => {
    const frozen = freezeGenerator(source, generators, "melody", { theme: currentTheme, styleRoot, cycleSteps, circle: mathCircle });
    if (!frozen || !(/** @type {any} */ (frozen.overrides).customMelody)) return;
    applyOverridePatch(frozen.overrides);
    setGenerators(frozen.settings);
  }, [applyOverridePatch, source, generators, currentTheme, styleRoot, cycleSteps, mathCircle]);
  // VMU-130 — writing the row by hand, one note per cell (core/melodyWrite.js).
  // The row as it stands is frozen first — the proposal's line (as « Figer »
  // does, the proposal then off) or Math & Rythmes' line, one window long —
  // and that one cell changed: ONE batch, one undo step, never a mix. A later
  // « Proposer », « Une autre version » or Math & Rythmes' send replaces the
  // written line (the last action wins), undoable the same way.
  // The row as a hand edit reads it: the proposal's line frozen (as « Figer »
  // does), else the row as it was fed. `commit` writes the next pattern, and
  // switches the frozen proposal off, in ONE batch.
  const melodyRowToEdit = useCallback(() => {
    const frozen = isMelodyActive(generators.melody)
      ? freezeGenerator(source, generators, "melody", { theme: currentTheme, styleRoot, cycleSteps, circle: mathCircle })
      : null;
    const frozenLine = /** @type {any} */ (frozen?.overrides)?.customMelody ?? null;
    const track = frozenLine ? melodyRowTrack(frozenLine) : source.tracks.find((t) => t.id === MELODY_ROW_ID);
    return {
      track,
      frozenLine,
      commit: (/** @type {any} */ next) => {
        // VMU-229: a held melody has a line per variation: the one that plays changes.
        setCustomMelody(withMelodyLine(customMelody, currentTheme, activeSection, next));
        if (frozen) setGenerators(frozen.settings);
      },
    };
  }, [generators, source, currentTheme, activeSection, styleRoot, cycleSteps, mathCircle, customMelody]);
  /**
   * Writes `pitch` (`deg:N@o`) on `step` of the « Mélodie » row, or empties
   * the cell (null). Says what the edit froze: "proposal" (the proposal's
   * line), "line" (a line the row was fed), "none" (the row was already
   * hand-written or empty), or null when nothing changed.
   *
   * @param {number} step
   * @param {string|null} pitch
   * @returns {"proposal"|"line"|"none"|null}
   */
  const writeMelodyCell = useCallback(
    (step, pitch) => {
      const { track, frozenLine, commit } = melodyRowToEdit();
      if (!track) return null;
      const next = writtenRow(timeline, track, step, pitch);
      if (!next) return null;
      const line = melodyLine(customMelody, currentTheme, activeSection);
      commit(next);
      if (frozenLine) return "proposal";
      return line && !isWrittenRow(line) ? "line" : "none";
    },
    [melodyRowToEdit, currentTheme, activeSection, timeline, customMelody],
  );
  // VMU-284 — « Continuer ma phrase » (core/phraseContinue.js): the same row,
  // the same freeze, one undo step. `preview` says what would be written.
  const previewContinuation = useCallback(
    (/** @type {{ phraseBars: number, ways?: any[] }} */ options) => {
      const { track } = melodyRowToEdit();
      return track ? continuePhrase(timeline, track, options) : null;
    },
    [melodyRowToEdit, timeline],
  );
  const continueMelody = useCallback(
    (/** @type {{ phraseBars: number, ways?: any[] }} */ options) => {
      const { track, commit } = melodyRowToEdit();
      if (!track) return;
      const result = continuePhrase(timeline, track, options);
      if (result.pattern && !result.written) commit(result.pattern);
    },
    [melodyRowToEdit, timeline],
  );
  /** Math & Rythmes' writer of the row: a line sent there turns the proposal off. */
  const sendMelody = useCallback(
    (/** @type {any} */ pattern) => {
      dropMelodyLine();
      setCustomMelody(pattern);
      if (pattern) updateGenerator("melody", (m) => (m.on ? { ...m, on: false } : m));
    },
    [updateGenerator, dropMelodyLine],
  );

  // VMU-224: the arpeggiated chord row varies too; it is marked on the played
  // document, not on the source.
  const varyTracks = useMemo(
    () => (arpeggio.on ? timeline : source).tracks.filter(isVaryTrack).map((track) => ({ id: track.id, name: track.name })),
    [arpeggio.on, timeline, source],
  );

  // VMU-220 — the chain, expanded into the windows it plays (core/sections.js
  // expandChain): each section's document goes through the very chain of
  // generators the one loop goes through, with that section's chords as the
  // progression's settings. The active section under the variation that plays
  // IS `timeline` (same object): displayed = played = exported.
  const sectionDocument = useCallback(
    (/** @type {string} */ id, /** @type {"A"|"B"} */ variation) => {
      if (id === arrangement.active) return documentFor(variation);
      const theme = variation;
      const start = sourceFor(theme, id);
      const settings = { ...generators, progression: sectionChords(arrangement, generators.progression, id) };
      return playedDocument(start.doc, settings, { theme, styleRoot, cycleSteps: start.cycleSteps, circle: mathCircle }).doc;
    },
    [arrangement, documentFor, sourceFor, generators, styleRoot, mathCircle],
  );
  /** The chain a variation plays, null when it is the one loop (one section, once). */
  const chainFor = useCallback(
    (/** @type {"A"|"B"} */ variation) =>
      isArrangementActive(arrangement) ? expandChain(arrangement, (id) => sectionDocument(id, variation)) : null,
    [arrangement, sectionDocument],
  );
  // What the transport plays. Held to hear the original: the style alone, one
  // loop (the sections are edits).
  const chain = useMemo(
    () => (isHearingOriginal ? null : chainFor(variationOf(currentTheme))),
    [isHearingOriginal, chainFor, currentTheme],
  );

  /**
   * One gesture on the sections: `operation(arrangement, progression)` returns
   * both (core/sections.js); they are set in ONE batch — one history step. A
   * refused gesture (the same arrangement back) changes nothing.
   */
  const arrangeSections = useCallback(
    (/** @type {(a: import("../core/sections").Arrangement, p: any) => { arrangement: import("../core/sections").Arrangement, progression: any }} */ operation) => {
      const result = operation(arrangement, generators.progression);
      if (result.arrangement === arrangement) return;
      setArrangement(result.arrangement);
      updateGenerator("progression", () => result.progression);
      // VMU-229: a section just added or copied starts with the held melody of the active one.
      if (result.arrangement.sections.length > arrangement.sections.length) {
        setCustomMelody((/** @type {any} */ m) => withSectionLines(m, arrangement.active, result.arrangement.active));
      }
    },
    [arrangement, generators.progression, updateGenerator],
  );
  /** A gesture on the chain only (order, repeats): the progression stays. */
  const arrangeChain = useCallback(
    (/** @type {(a: import("../core/sections").Arrangement) => import("../core/sections").Arrangement} */ operation) =>
      setArrangement((a) => operation(a)),
    [],
  );
  const sectionApi = useMemo(() => {
    const variation = variationOf(currentTheme);
    // A new section starts from a proposal (core/progressionPropose.js, a new
    // seed each press) of the active section's length, so it sounds different
    // at once; "Dupliquer" copies the active one instead.
    // VMU-258: about one draw in a hundred proposed the active section's very
    // chords (on Pop, 1 · 5 · 6- · 4 is a likely proposal) — a new section that
    // did not sound different, and a flaky test. The next seeds are drawn until
    // the proposal differs (a handful of tries at most; the last one is kept if
    // every one matched, which a key's pool of chords never allows).
    const proposeNew = () => {
      const length = editedChords ? chordsLength(editedChords) : source.lengthMeasures;
      const active = JSON.stringify((editedChords ?? progressionFromDoc(source)).map(({ nns, durationSteps }) => [nns, durationSteps]));
      const first = newSeed();
      let proposal = proposeProgression({ key: source.key, length, seed: first });
      for (let i = 1; i < 16 && JSON.stringify(proposal.map(({ nns, durationSteps }) => [nns, durationSteps])) === active; i++) {
        proposal = proposeProgression({ key: source.key, length, seed: (first + i) >>> 0 });
      }
      return { [variation]: proposal };
    };
    return {
      arrangement,
      select: (/** @type {string} */ id) => arrangeSections((a, p) => selectSection(a, p, id)),
      add: () => arrangeSections((a, p) => addSection(a, p, proposeNew())),
      duplicate: () => arrangeSections((a, p) => addSection(a, p, p)),
      remove: (/** @type {string} */ id) => arrangeSections((a, p) => removeSection(a, p, id)),
      addToChain: (/** @type {string} */ id) => arrangeChain((a) => addChainEntry(a, id)),
      removeFromChain: (/** @type {number} */ index) => arrangeChain((a) => removeChainEntry(a, index)),
      moveInChain: (/** @type {number} */ index, /** @type {number} */ delta) => arrangeChain((a) => moveChainEntry(a, index, delta)),
      cycleRepeats: (/** @type {number} */ index) => arrangeChain((a) => cycleRepeats(a, index)),
      // VMU-250: mute / solo a row in the ACTIVE section (one history step).
      mutedIds: activeMuted,
      toggleMute: (/** @type {string} */ trackId) => arrangeChain((a) => toggleMute(a, a.active, trackId)),
      solo: (/** @type {string} */ trackId) => arrangeChain((a) => soloTrack(a, a.active, trackId, source.tracks.map((track) => track.id))),
    };
  }, [arrangement, arrangeSections, arrangeChain, currentTheme, editedChords, source, activeMuted]);

  // VMU-229 — what the switches show, and what a change of style would lose.
  const layerLocks = useMemo(
    () =>
      LAYERS.map((layer) => ({
        layer,
        locked: isLayerLocked(snapshot, layer),
        /** The style it comes from, when it is not the one on screen. */
        from: held[layer] === undefined ? null : BRICKS.at(/** @type {number} */ (held[layer])).name,
      })),
    [snapshot, held],
  );
  const lostLayers = useMemo(() => layersToLose(snapshot), [snapshot]);

  return {
    layerLocks, toggleLock, lostLayers, hasHeld, clearEdits, resetRows,
    arrangement, sections: sectionApi, chain, chainFor,
    bassline, setBassline, chooseBasslineFamily, freezeBassline,
    melody, setMelody, toggleMelody, newMelodyVersion, freezeMelody, mathCircle, setMathCircle,
    writeMelodyCell, previewContinuation, continueMelody,
    vary, variedSteps, varyTracks, setVaryAmount, toggleVary, setVaryTrack, shiftTrack, doubleTrack, freezeVary,
    currentBrickIndex, setCurrentBrickIndex,
    displayMode, setDisplayMode,
    clickedChord, setClickedChord,
    currentTheme, setCurrentTheme,
    currentAbsoluteNotes, setCurrentAbsoluteNotes,
    currentlyPlayingNotes, setCurrentlyPlayingNotes,
    chordOctaveOffset, setChordOctaveOffset,
    contextualScaleAbsoluteValues, setContextualScaleAbsoluteValues,
    lastClickedContext, setLastClickedContext,
    singlePlayContext, setSinglePlayContext,
    suggestedBassTrack, setSuggestedBassTrack,
    customProgression, setCustomProgression: setCustomProgressionAndDropEdits,
    customRhythm, setCustomRhythm: sendRhythm,
    arpeggio, setArpeggio,
    customDrums, setCustomDrums,
    customMelody, setCustomMelody: sendMelody,
    customChords, editedChords, editChords,
    chance, chanceDropped, cycleCellChance, setTrackDensity, newChanceVersion,
    chanceActive: !isNeutral(chance),
    swing, setSwing, humanize, setHumanize,
    chained, toggleChained,
    beginGrooveGesture: beginGesture, endGrooveGesture: endGesture,
    generators, updateGenerator, beginGesture, endGesture,
    activeBrick,
    keyRoot, setKeyRoot,
    keyedBrick,
    activeTracks,
    timeline, playTimeline,
    documentFor, hasVariationB,
    viewRequest,
    requestSequencerView,
    undo, redo, canUndo, canRedo, consumeRestoredStyle,
    keptVersions: kept.versions, keptFull: isKeptFull(kept),
    keepCurrentVersion, removeKeptVersion, recallVersion, currentKeptNumber, consumeRecalledTempo,
    listenOriginal, setListenOriginal, isHearingOriginal,
    hasEdits,
  };
}
