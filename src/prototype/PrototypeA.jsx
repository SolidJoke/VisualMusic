import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import MasterMeter from "./MasterMeter";
import "./PrototypeA.css";
import "./aPrimeType.css";
import PianoKeyboard from "../components/Instruments/PianoKeyboard";
import Fretboard from "../components/Instruments/Fretboard";
import SequencerPanel from "../components/Panels/SequencerPanel";
import ExportMidi from "../components/Panels/ExportMidi";
import TheoryLegend from "../components/Panels/TheoryLegend";
import AudioVisualizer from "../components/Visualizer/AudioVisualizer";
import { HeaderActions } from "../components/Layout/AppHeader";
import { MusicEngineProvider } from "../context/MusicEngineContext";
import { PlaybackProvider } from "../context/PlaybackContext";
import { generateChordsFromNNS, formatPitchRange, midiToDisplayName, NOTES } from "../core/theory";
import { keyChordPills } from "../core/keyChoice";
import { realizationRange } from "../core/realization";
import { placementLabel, stepPlacement } from "../components/Instruments/placementLabel";
import { verticalFretShare } from "../components/Instruments/verticalNeckGeometry";
import { chooseKeySize, chooseKeyboardOctaves, chooseFretWindow } from "../core/instrumentWindow";
import { PHONE_PIANO_OCTAVES, PHONE_PIANO_KEY_MIN, PHONE_BLACK_RATIO, scrollToReveal } from "../core/pianoWindow";
import { usePianoWindow } from "../hooks/usePianoWindow";
import { translations } from "../i18n/translations";
import { DESKTOP_QUERY, useLayoutVariant, useStageLandscape, canOfferFullscreen } from "../layout";
import { toggleFullscreen } from "../fullscreen";
import FullscreenInvite from "./FullscreenInvite";
import StartHint from "./StartHint";
import { useStartHint } from "../hooks/useStartHint";
import WordHelp from "../components/Common/WordHelp";

// VMU-031 lot 5: the phone and the tablet share one stage page — ONE instrument
// on the stage, the centre (every tool) in a PhoneDrawer. The phone's is a bottom
// sheet (a column when held sideways), the tablet's a column that is always open.
// What only the phone does (short tab labels, « Plein écran ») reads `phone`.
// VMU-256: the variant is live (useLayoutVariant) — read inside the component.
import { useBpmEditor } from "../hooks/useBpmEditor";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { S1_SCENARIOS, S1_LABEL_MODES, S1_EXTRA_STATES } from "./s1Scenarios.js";
import InstrumentHead from "./InstrumentHead";
import TargetNotesControl from "./TargetNotesControl";
import PositionPanel from "./PositionPanel";
import PositionRail from "./PositionRail";
import { positionPanelView } from "../components/Instruments/positionPanel";
import SelectionRow from "./SelectionRow";
import ChordsForNote from "./ChordsForNote";
import { dictFamily } from "../core/selectionOptions";
import TryBar from "./TryBar";
import MathDock from "./MathDock";
import PhoneDrawer from "./PhoneDrawer";
import PhoneSettings from "./PhoneSettings";
import ChordLane from "./ChordLane";
import SectionRow from "./SectionRow";
import KeptVersions from "./KeptVersions";
import LayerLocks from "./LayerLocks";

/**
 * S1 prototype — layout A′ at 3840px (VMU-135 / 035, VMU-155).
 *
 * A measuring bench, not the final screen: reached only through
 * `?prototype=a` (AppDesktop.jsx), linked nowhere in the interface. It
 * renders the REAL components over the REAL app state AppDesktop already
 * holds (dictionary selection, Studio timeline, label settings):
 *
 *   header (title, the two mode tabs, the label modes, the drawer button) ·
 *   centre (transport, current sequencer, legend) · vertical piano ·
 *   vertical guitar · vertical bass · assistant as a drawer laid over the
 *   instruments (the Studio / Dictionary panel of the "Studio & Harmonie"
 *   popup), never over the centre column.
 *
 * URL parameters (read once, applied through the app's own setters, so the
 * probe and Gabriel reach a scenario the same way):
 *   scenario = cmaj | gsm7 | cmajscale | apenta  (the four S1 scenarios)
 *   labels   = eu | us | fingers                 (label modes the app has)
 *   state    = an S1_EXTRA_STATES id (L1a: octave +3, Studio octave +2,
 *              harmonic mode); the Studio one waits for a first click on
 *              the page before its chord sounds (browser audio rule)
 *   drawer   = open
 *   bench    = 1  (L1a-fix1) draws the scenario and L1a-state buttons. They
 *              are the S1 probe's fixtures — they put the page in a fixed
 *              state and do not follow what the user selects in Dictionary
 *              or Studio — so without it the page shows none. The label-mode
 *              buttons are NOT fixtures: a real function, in the header
 *              whatever the URL says. The parameters above work with or
 *              without bench.
 *
 * S1-15 (L1a, "toute note active a sa touche ou sa pastille"): each
 * instrument column carries what the engine asks it to show —
 * data-s1-notes on the piano (absolute pitches of its own realization, INST-A1),
 * data-s1-positions on a neck ("string:fret" of the fingering it is handed)
 * — so the probe checks the drawing against the engine, not against itself.
 *
 * A′-ACCÈS (Gabriel, 2026-10-06: "il manque toujours des features comme le
 * volume"): every function of the classic design is reachable here, in a
 * PROVISIONAL place, through the classic components themselves —
 *   header: the classic HeaderActions (Guide, Theory, language, About; the
 *     Debug export in the development build only), without its note-name
 *     toggle, which "Sur les notes" already is;
 *   transport: the tempo typed on a click (hooks/useBpmEditor.js, the
 *     sidebar badge's own logic), the master volume on the setter the
 *     "Instruments & Audio" window uses (VMU-025: a reader, not a new
 *     writer), the "Math & Rythmes" and "Instruments & Audio" buttons, which
 *     open the classic Modal windows AppDesktop builds once for both pages;
 *   the audio visualizer as a 60px band under the transport;
 *   Escape closes the drawer, unless a window is open over it (Escape then
 *     closes the window only).
 * Every interactive element carries its parity-registry name (data-fn,
 * src/prototype/aPrimeAccess.js), and every label comes from translations.js
 * (protoA, VMU-182) — the French table when `txt` has none (the unit tests).
 * The dock and zone B come later: not built here.
 *
 * L1b-1b — the column heads (InstrumentHead.jsx, 100px, two rows): the
 * instrument's name chooses the instrument that sounds, in both modes; ▶ plays
 * it (Dictionary only, playInstrument(id)); under them the instrument's own
 * setting. The piano's ‹ Octave ›: in the Dictionary the common octave, which
 * on this page sets the piano alone (AppDesktop passes pianoOwnsOctave: the
 * necks' default position no longer follows it, C-06 cut), its label the
 * piano's range. In the Studio (VMU-186, Gabriel's option B) the piano head has
 * no setting: the "Octave de base" of the Studio window - which also moves the
 * loop's chords and the MIDI export - is "Octave des accords" in the selection
 * row (SelectionRow.jsx), its label the base octave's C, its tooltip saying
 * those effects. The necks' ‹ Position ›: INST-B1's list (placementLabel.js, the
 * classic PositionSelector's words and cycle), shown when the fingering is
 * (showFingering); in the Studio the shape shown, read-only (the Studio does
 * not read the index). L1b-1c: that label is a button (the panel below) once
 * there is something to show. The captions ("aigus ↑", the neck's) are the columns'
 * tooltip and accessible name.
 *
 * VMU-185 — the direct selectors (SelectionRow.jsx): a second row of the
 * transport block, under the tempo / metronome / volume row, holds the Studio's
 * style menu, or the Dictionary's family, root note and chord / scale type.
 * Gabriel (2026-10-10): the Assistant drawer hides the necks, and he changes
 * style, note or structure "sans quitter le clavier ou les manches". The lists
 * and the family rule are src/core/selectionOptions.js's, shared with the
 * drawer's panels; the state and setters are the drawer's.
 */

/** The parity registry's name for each label-mode button (S1_LABEL_MODES ids). */
const LABEL_MODE_FN = {
  eu: "nav.noms-notes-eu",
  us: "nav.noms-notes-us",
  fingers: "nav.etiquettes-doigts",
  degrees: "nav.degres",
};

/**
 * C-104 (Step 3b) — does A′ show its THREE instrument columns? Live: it follows
 * a resize, on DESKTOP_QUERY (2560px, src/layout.js). From 1648 to 2559 the page
 * shows the single chosen column instead (layout.js A_PRIME_MIN_WIDTH is the
 * page's own threshold, not this one). Without window.matchMedia (SSR, or a
 * test that removed it) the answer is true — all three columns — the same
 * answer useBreakpoint gives; hooks/useMediaQuery.js itself calls matchMedia
 * unguarded, so it is not reused here.
 */
function useThreeColumns() {
  const supported = typeof window !== "undefined" && typeof window.matchMedia === "function";
  const [matches, setMatches] = useState(() => (supported ? window.matchMedia(DESKTOP_QUERY).matches : true));
  useEffect(() => {
    if (!supported) return undefined;
    const mql = window.matchMedia(DESKTOP_QUERY);
    const onChange = (e) => setMatches(e.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [supported]);
  return supported ? matches : true;
}

function readParams() {
  if (typeof window === "undefined") return {};
  const p = new URLSearchParams(window.location.search);
  return {
    scenario: p.get("scenario"),
    labels: p.get("labels"),
    state: p.get("state"),
    drawer: p.get("drawer"),
    bench: p.get("bench") === "1",
  };
}

/** "string:fret" of every sounding position of a fingering (chord grip or scale box). */
function fingeringPositions(fingering) {
  if (!fingering) return "";
  if (Array.isArray(fingering.scaleFrets)) {
    return fingering.scaleFrets.map((p) => `${p.stringIndex}:${p.fret}`).join(" ");
  }
  const map = fingering.fingeringMap || {};
  return Object.entries(map)
    .filter(([, s]) => s && (s.status === "played" || s.status === "open") && Number.isFinite(Number(s.fret)))
    .map(([stringIndex, s]) => `${stringIndex}:${s.fret}`)
    .join(" ");
}

/** The frets (>= 1) a fingering occupies — what a neck actually draws. */
function fingeringFrets(fingering) {
  if (!fingering) return [];
  if (Array.isArray(fingering.scaleFrets)) {
    return fingering.scaleFrets.map((p) => Number(p.fret)).filter((f) => Number.isFinite(f) && f > 0);
  }
  const map = fingering.fingeringMap || {};
  return Object.entries(map)
    .filter(([, s]) => s && (s.status === "played" || s.status === "open") && Number.isFinite(Number(s.fret)))
    .map(([, s]) => Number(s.fret))
    .filter((f) => f > 0);
}

/** VMU-031 lot 4: a fret's average width on the sideways neck (Fretboard.css reads the same 50). */
const PHONE_LANDSCAPE_FRET_PITCH = 50;

export default function PrototypeA({
  txt,
  notation,
  setNotation,
  appMode,
  setAppMode,
  // VMU-126: the header tabs go through this when given (it asks before edits
  // are lost); applyScenario keeps the raw setAppMode above.
  onRequestAppMode,
  isPlaying,
  togglePlayback,
  playDictionaryAudio,
  currentBpm,
  handleBpmChange,
  metronomeOn,
  toggleMetronome,
  showFingerNumbers,
  setShowFingerNumbers,
  showDegrees = false,
  setShowDegrees = () => {},
  dictRoot,
  dictType,
  setDictRoot,
  setDictType,
  timeline,
  // VMU-127: the edited progression of the variation that plays, and the one
  // editing entry point (useStudioMode). Absent (the unit tests): no chord row.
  editedChords = null,
  kept = null,
  locks = null,
  onResetRows,
  editChords,
  // VMU-220: sections A-D and their chain (useStudioMode), the chain the
  // transport plays and where it is (useSequencer). Absent: no section row.
  sections = null,
  chain = null,
  chainPosition = null,
  currentStep,
  activeBrick,
  chordOctaveOffset,
  chained = false,
  toggleChained,
  arpeggio,
  setArpeggio,
  viewRequest = 0,
  onSendView,
  musicEngineContextValue,
  playbackContextValue,
  drawerPanel,
  // VMU-260: « Notes à viser », out of the drawer (the same state and setter the drawer's panels had).
  targetNotesPreset = "off",
  setTargetNotesPreset,
  // L1a states (S1_EXTRA_STATES): the same setters the drawer's panels use.
  dictOctave = 0,
  setDictOctave,
  harmonicMode = false,
  setHarmonicMode,
  setChordOctaveOffset,
  setCurrentAbsoluteNotes,
  activeProgression,
  clickedChord,
  handleChordClick,
  // A′-ACCÈS (see the header comment).
  headerProps,
  modals = null,
  modalOpen = false,
  onOpenMath,
  onOpenAudio,
  // VMU-195 C: the Math dock reuses the classic window's three writers — the
  // dock renders the SAME CompositionPanel, never a copy of its state.
  setSuggestedBassTrack,
  setCustomRhythm,
  setCustomDrums,
  // VMU-258: the « Mélodie » row's writer, for the same dock.
  setCustomMelody,
  masterVolume = -12,
  setMasterVolume,
  // VMU-185: the direct selectors (SelectionRow.jsx) - the page's language and
  // the Studio's style, on the same state and setters the drawer's panels use.
  lang = "fr",
  currentBrickIndex,
  setCurrentBrickIndex,
  // VMU-219: the loop's effective key (useStudioMode's keyRoot) and its setter.
  keyRoot,
  setKeyRoot,
  // VMU-227: undo / redo of the Studio's edits and the held "hear the original"
  // (useStudioMode). Absent (the unit tests): the bar is not drawn.
  undo,
  redo,
  canUndo = false,
  canRedo = false,
  hasEdits = false,
  holdingOriginal = false,
  setListenOriginal,
  // VMU-221: the chance per cell / density per track (useStudioMode), Studio
  // only. Absent (the unit tests): no chance controls.
  chance = null,
  // VMU-223: the swing and the humanisation (useStudioMode); absent = no controls.
  groove = null,
  // VMU-222: Varier, Décaler, Doubler, Figer (useStudioMode); absent = no tools.
  vary = null,
  // VMU-244b: « Basse électro » (useStudioMode); absent = no generator.
  bassline = null,
  // VMU-225: « Proposer une mélodie » (useStudioMode's melody proposal).
  melody = null,
  // VMU-225: Math & Rythmes reports its circle (the proposal's « du cercle »).
  onMathCircle,
  // VMU-228: what the one "Exporter MIDI" panel reads (AppDesktop's exportMidi);
  // absent (the unit tests): no export button.
  exportMidi = null,
}) {
  // Every label of the page (VMU-182). The French table stands in when the
  // caller hands no translations (the unit tests render with txt={}).
  const T = txt && txt.protoA ? txt.protoA : translations.fr.protoA;
  const [drawerOpen, setDrawerOpen] = useState(() => readParams().drawer === "open");
  // C-109 (phone) — the bottom sheet's height, remembered PER MODE (Studio /
  // Dictionary) in React state. The sheet owns the history stack (PhoneDrawer);
  // the stage's own press folds it through the imperative `fold()`.
  const [phoneDrawerHeights, setPhoneDrawerHeights] = useState({ studio: "folded", dictionary: "folded" });
  const phoneDrawerHeight = phoneDrawerHeights[appMode] || "folded";
  const phoneDrawerRef = useRef(null);
  const setPhoneDrawerHeight = (next) => {
    setPhoneDrawerHeights((heights) => (heights[appMode] === next ? heights : { ...heights, [appMode]: next }));
  };
  // VMU-031 lot 3: the header's "Aide et réglages" raises the sheet to full and
  // brings the settings (language, labels, guide...) into view.
  const phoneSettingsRef = useRef(null);
  // VMU-262 lot 2: the sheet has two views in the Studio (phone, tablet): the loop's tools
  // and Math & Rythmes. Both stay mounted (one state, one DOM); the other one is `hidden`.
  // The settings are in the loop view, so asking for them brings that view back first.
  const [drawerView, setDrawerView] = useState("loop");
  const [settingsRequest, setSettingsRequest] = useState(0);
  const openPhoneSettings = () => {
    setDrawerView("loop");
    phoneDrawerRef.current?.expand("full");
    setSettingsRequest((n) => n + 1);
  };
  useEffect(() => {
    if (settingsRequest === 0 || phoneDrawerHeight !== "full" || drawerView !== "loop") return;
    phoneSettingsRef.current?.reveal();
  }, [settingsRequest, phoneDrawerHeight, drawerView]);
  // VMU-031 lot 5: on the tablet the column is always open, so « Aide et réglages »
  // only brings the settings section into view.
  const [revealRequest, setRevealRequest] = useState(0);
  useEffect(() => {
    if (revealRequest === 0 || drawerView !== "loop") return;
    phoneSettingsRef.current?.reveal();
  }, [revealRequest, drawerView]);
  const revealSettings = () => {
    setDrawerView("loop");
    setRevealRequest((n) => n + 1);
  };
  const foldPhoneDrawer = () => {
    if (phoneDrawerHeight !== "folded") phoneDrawerRef.current?.fold();
  };
  const bpmEditor = useBpmEditor({ currentBpm, onCommit: handleBpmChange });

  // C-106 (Step 3b, part 2) — below 2560px the header is compact: the mode tabs
  // take the width of their text, and the Guide / Theory / language / About
  // (and Debug, in the development build) move into one "Aide et réglages"
  // menu. The panel renders the SAME HeaderActions, so every control keeps its
  // data-fn and each name exists once in the page. Escape closes it and gives
  // the focus back; a press outside it (the language's list is portaled to the
  // body, so a press inside .custom-select-body counts as inside) closes it; a
  // Guide / Theory / About click closes it and leaves the window it opened.
  const [helpOpen, setHelpOpen] = useState(false);
  const helpRef = useRef(null);
  const helpButtonRef = useRef(null);
  const helpPanelId = useId();
  useEffect(() => {
    if (!helpOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      setHelpOpen(false);
      if (helpButtonRef.current) helpButtonRef.current.focus();
    };
    const onPointerDown = (e) => {
      const target = e.target;
      if (helpRef.current && helpRef.current.contains(target)) return;
      // The language CustomSelect portals its option list to document.body.
      if (target instanceof Element && target.closest(".custom-select-body")) return;
      setHelpOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [helpOpen]);
  // The three controls that open a window close the menu first; the language
  // change leaves it open (CustomSelect's onChange is not one of these fns).
  const onHelpPanelClick = (e) => {
    const el = e.target instanceof Element ? e.target.closest("[data-fn]") : null;
    const name = el && el.getAttribute("data-fn");
    if (name === "aide.guide" || name === "aide.theorie" || name === "aide.a-propos") setHelpOpen(false);
  };

  // C-103 (Step 3a) — measure the room the instruments have: the window's
  // height minus the instruments' top and a 40px bottom margin.
  // C-108b: the measure reads the body of the FIRST instrument column — its
  // piano keyboard, or the neck it shows once another instrument is chosen —
  // so a page opened on the guitar or the bass is sized like one opened on the
  // piano. Below 2560px the column is `position: sticky; top: 0` (C-108): once
  // stuck, its rect.top AND its offsetTop report the stuck position (0 at any
  // scroll), never the natural one. The measure therefore puts the column back
  // at its grid position for the synchronous read (`position: static`) and
  // takes the DOCUMENT position, `rect.top + scrollY`; restored before paint,
  // this is exactly the top the column has at the page's top. Re-measured on
  // resize, on a mode change and on an instrument change; none of those depends
  // on the key size, so this cannot loop. In jsdom there is no layout (the
  // body's box is 0px tall), so the measure stays 0 and the fit below keeps the
  // full instruments.
  const protoRef = useRef(null);
  const [availableHeight, setAvailableHeight] = useState(0);
  // VMU-031 lot 2 (phone): the height the stage leaves the keyboard, from the
  // top of its body to the bottom of the stage (the stage scrolls inside
  // itself; the window's own height is not the room, the folded sheet takes
  // the bottom 150px). 0 where nothing is measured (jsdom, other pages).
  const [phoneRoom, setPhoneRoom] = useState(0);
  // VMU-031 lot 4: the phone held sideways — follows the orientation live (no
  // reload); false everywhere but on the phone page. In landscape the stage is
  // the instrument's LENGTH along x (phoneRoom is then its width, not its height).
  const { phone: IS_PHONE, tablet: IS_TABLET } = useLayoutVariant();
  const STAGE_PAGE = IS_PHONE || IS_TABLET;
  // VMU-262 lot 2: the Studio's sheet offers two views; the Dictionary has no band.
  const hasDrawerViews = STAGE_PAGE && appMode === "studio";
  const rhythmShown = hasDrawerViews && drawerView === "rhythm";
  const IS_4K = useMediaQuery("(min-width: 3840px)");
  const landscape = useStageLandscape();
  // A view button on the upright phone also brings the sheet up: « Rythme » to full (the
  // band is tall), « Boucle » to half. The column (tablet, sideways) is always open.
  const selectDrawerView = (id) => {
    setDrawerView(id);
    if (!IS_TABLET && !landscape && phoneDrawerHeight === "folded") phoneDrawerRef.current?.expand(id === "rhythm" ? "full" : "half");
  };
  // « Plein écran » (Android only): the element-fullscreen API exists, the phone
  // layout is on, and the platform is not iOS. Follows the document's state.
  const fullscreenOffered = canOfferFullscreen({
    phone: IS_PHONE,
    doc: typeof document === "undefined" ? null : document,
    nav: typeof navigator === "undefined" ? null : navigator,
  });
  const [isFullscreen, setIsFullscreen] = useState(() => typeof document !== "undefined" && Boolean(document.fullscreenElement));
  useEffect(() => {
    if (!fullscreenOffered) return undefined;
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [fullscreenOffered]);
  // Read here (not next to the column rendering below) because the measure
  // must know the chosen instrument as soon as the page mounts.
  const chosenInstrument = musicEngineContextValue?.playbackInstrument || "piano";
  useLayoutEffect(() => {
    const measure = () => {
      const root = protoRef.current;
      const column = root?.querySelector(".proto-a__instrument");
      const body = column?.querySelector(".piano-wrapper--vertical, .proto-a__neck");
      if (!column || !body) {
        setAvailableHeight(0);
        setPhoneRoom(0);
        return;
      }
      const previousPosition = column.style.position;
      column.style.position = "static";
      const rect = body.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      column.style.position = previousPosition;
      if (rect.height <= 0) {
        setAvailableHeight(0);
        setPhoneRoom(0);
        return;
      }
      setAvailableHeight(Math.max(0, window.innerHeight - top - 40));
      const stage = STAGE_PAGE ? root.querySelector(".proto-a__stage") : null;
      if (stage && landscape) {
        // The instrument runs along x: the room is the stage's content width.
        const style = getComputedStyle(stage);
        const pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
        setPhoneRoom(Math.max(0, stage.clientWidth - pad));
      } else if (stage) {
        // The body's offset inside the stage's scrollable content, whatever the
        // stage's scroll position now.
        const offset = rect.top - stage.getBoundingClientRect().top + stage.scrollTop;
        setPhoneRoom(Math.max(0, stage.clientHeight - offset));
      }
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
    // VMU-262 lot 2: the « Rythme » view may widen the tablet's column, which changes the stage's width.
  }, [appMode, chosenInstrument, landscape, STAGE_PAGE, drawerView]);

  // Escape closes the drawer, like the classic windows — but not when it
  // belongs to something on top of it: a window open over the drawer (it
  // closes alone, Modal.jsx / HelpModal.jsx / useEscapeKey.js), an open list
  // (CustomSelect closes it alone), a field being typed in (the tempo field
  // cancels). Listened to on `window` in the capture phase: it runs before
  // any of those, while the page still shows what Escape was pressed on.
  useEffect(() => {
    if (!drawerOpen || modalOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      const target = e.target;
      const typing = "textarea, select, [contenteditable='true'], input[type='number'], input[type='text'], input:not([type])";
      if (target && typeof target.closest === "function" && target.closest(typing)) return;
      if (document.querySelector(".custom-select-container.is-open")) return;
      // VMU-151: an open tooltip (InfoTooltip) takes the key first.
      if (document.querySelector('.info-tooltip-trigger[aria-expanded="true"]')) return;
      // VMU-284: the open melody panel takes the key from inside (MelodyLane.jsx).
      if (target?.closest?.(".melody-lane") && document.getElementById("melody-lane-panel")) return;
      setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [drawerOpen, modalOpen]);

  // The probe's fixture buttons: read once, like the other URL parameters.
  const [bench] = useState(() => readParams().bench);
  // A Studio state's chord is clicked once the base octave it needs is in
  // place: handleChordClick reads the octave of the render it comes from.
  const pendingChordRef = useRef(null);
  const [chordRequest, setChordRequest] = useState(0);

  // The Studio's chord buttons (StudioPanel.jsx) are built the same way.
  const progressionChords = useMemo(
    () => (activeBrick ? generateChordsFromNNS(activeBrick.rootValue, activeBrick.scaleKey, activeProgression || []) : []),
    [activeBrick, activeProgression]
  );

  // A scenario is a whole Dictionary state: octave 0 and harmonic mode off
  // unless an L1a state asks otherwise.
  const applyScenario = (s, { octave = 0, harmonic = false } = {}) => {
    setAppMode("dictionary");
    setDictRoot(s.dictRoot);
    setDictType(s.dictType);
    if (setDictOctave) setDictOctave(octave);
    if (setHarmonicMode) setHarmonicMode(harmonic);
  };
  const applyLabels = (m) => {
    // VMU-155: "Degrés" has no notation of its own: the one chosen stays.
    if (m.notation) setNotation(m.notation);
    setShowFingerNumbers(m.fingers);
    setShowDegrees(Boolean(m.degrees));
  };
  const applyExtraState = (x) => {
    if (x.studio) {
      setAppMode("studio");
      if (setHarmonicMode) setHarmonicMode(false);
      if (setChordOctaveOffset) setChordOctaveOffset(x.studio.chordOctaveOffset);
      pendingChordRef.current = x.studio;
      setChordRequest((n) => n + 1);
      return;
    }
    const s = S1_SCENARIOS.find((sc) => sc.id === x.scenario);
    if (s) applyScenario(s, { octave: x.dictOctave ?? 0, harmonic: Boolean(x.harmonic) });
  };

  // Once, on arrival: the URL's scenario (or L1a state) and label mode.
  useEffect(() => {
    const { scenario, labels, state } = readParams();
    const s = S1_SCENARIOS.find((x) => x.id === scenario);
    if (s) applyScenario(s);
    const x = S1_EXTRA_STATES.find((e) => e.id === state);
    if (x) applyExtraState(x);
    const m = S1_LABEL_MODES.find((x) => x.id === labels);
    if (m) applyLabels(m);
    // Deliberately once: later changes come from the page's own buttons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The pending Studio chord, once the mode and the base octave it needs are
  // the ones this render closed over.
  useEffect(() => {
    const pending = pendingChordRef.current;
    if (!pending || appMode !== "studio" || chordOctaveOffset !== pending.chordOctaveOffset) return;
    const chord = progressionChords[pending.chordIndex];
    pendingChordRef.current = null;
    if (chord && handleChordClick) handleChordClick(chord, pending.chordIndex);
  }, [chordRequest, appMode, chordOctaveOffset, progressionChords, handleChordClick]);

  const currentScenario =
    appMode === "dictionary" ? S1_SCENARIOS.find((s) => s.dictRoot === Number(dictRoot) && s.dictType === dictType) : null;
  const currentLabels = S1_LABEL_MODES.find((m) =>
    showDegrees ? m.degrees : !m.degrees && m.notation === notation && m.fingers === Boolean(showFingerNumbers));
  const isExtraStateActive = (x) => {
    if (x.studio) {
      const chord = progressionChords[x.studio.chordIndex];
      return (
        appMode === "studio" &&
        chordOctaveOffset === x.studio.chordOctaveOffset &&
        Boolean(chord && clickedChord && clickedChord.nns === chord.nns)
      );
    }
    return (
      currentScenario?.id === x.scenario &&
      Number(dictOctave) === (x.dictOctave ?? 0) &&
      Boolean(harmonicMode) === Boolean(x.harmonic)
    );
  };

  // S1-15: what the engine hands each instrument (see the header comment).
  // INST-A1: the piano's own realization, the one the keyboard draws — not
  // `activeNotes` (the chosen instrument's), which made the probe compare the
  // keyboard with the guitar's grip whenever the guitar was chosen.
  const s1Notes = (musicEngineContextValue?.realizationsByInstrument?.piano || [])
    .filter((n) => Number.isFinite(n?.absoluteValue))
    .map((n) => n.absoluteValue)
    .join(" ");
  const s1GuitarPositions = fingeringPositions(musicEngineContextValue?.guitarFingering);
  const s1BassPositions = fingeringPositions(musicEngineContextValue?.bassFingering);

  // VMU-205: « Où commencer ? », Studio only, until the first playback. Under ▶:
  // on the phone and tablet right after the button (their transport wraps, and
  // there the folded phone sheet still shows it), on the wide pages under the
  // transport's first line.
  const startHintState = useStartHint(isPlaying, STAGE_PAGE ? `${appMode} ${phoneDrawerHeight} ${drawerView}` : appMode);
  const startHint = appMode === "studio" ? (
    <StartHint
      T={T}
      state={startHintState}
      onOpenGuide={headerProps?.setShowHelp ? () => headerProps.setShowHelp(true) : null}
    />
  ) : null;

  const handlePlay = () => {
    if (appMode === "dictionary" && playDictionaryAudio) playDictionaryAudio();
    else if (togglePlayback) togglePlayback();
  };

  // ─── L1b-1b: the column heads (see the header comment) ───────────────────
  // C-103 (Step 3a): memoized so `instrumentFit`'s [availableHeight, engine]
  // deps are stable (the raw `|| {}` made a fresh object every render when the
  // context value is not yet there, re-running the memo needlessly).
  const engine = useMemo(() => musicEngineContextValue || {}, [musicEngineContextValue]);

  // C-104 (Step 3b): three columns at 2560px and wider, ONE (the chosen
  // instrument) from 1648 to 2559 — live, it follows a resize. Read before the
  // fit below: C-105 lets the single-column page shrink the key.
  const threeColumns = useThreeColumns();
  // C-109 (phone): one instrument on the stage whatever the live query says,
  // and the compact key rule (the octave count is the next lot's business).
  const singleColumn = STAGE_PAGE || !threeColumns;

  // C-103 (Step 3a) — how many octaves and frets fit in the measured height,
  // and which fret window each neck shows. Every size is read from the page's
  // own CSS (--proto-key-full, --hit-min, --proto-piano-chrome, --proto-keys,
  // --fbv-head, --fbv-fret, --fbv-n) so no number is written twice; the
  // fallbacks are the same values, used only where the CSS cannot be read
  // (jsdom, which measures 0 and keeps the full instruments anyway). The three
  // pure rules live in core/instrumentWindow.js and receive all of these as
  // parameters.
  const instrumentFit = useMemo(() => {
    const root = protoRef.current;
    const readPx = (css, name, fallback) => {
      const n = parseFloat(css.getPropertyValue(name));
      return Number.isFinite(n) ? n : fallback;
    };
    const cs = root ? getComputedStyle(root) : { getPropertyValue: () => "" };
    // C-105: the CSS default is read from --proto-key-full, never from
    // --proto-key — the single column writes the shrunk key there:
    //   key = min(full, max(--hit-min, floor((available - chrome) / 15)))
    // so the keyboard keeps 2 octaves; the whole page then uses that key.
    const fullKeyPx = readPx(cs, "--proto-key-full", 61);
    const minKeyPx = readPx(cs, "--hit-min", 44);
    const chromePx = readPx(cs, "--proto-piano-chrome", 18);
    const keyPx = singleColumn
      ? chooseKeySize(availableHeight > 0 ? availableHeight : Infinity, {
          fullKeyPx,
          minKeyPx,
          chromePx,
          targetOctaves: 2,
        })
      : fullKeyPx;
    const fullKeys = parseInt(cs.getPropertyValue("--proto-keys"), 10) || 29;
    const maxOctaves = Math.max(1, Math.round((fullKeys - 1) / 7));
    const fullKeyboardHeight = fullKeys * keyPx + chromePx;
    const neckEl = root?.querySelector(".fretboard-container--vertical");
    const ncs = neckEl ? getComputedStyle(neckEl) : cs;
    const fixedRows = 2 * readPx(ncs, "--fbv-head", 36) + readPx(ncs, "--fbv-fret", 70);
    const numFrets = parseInt(ncs.getPropertyValue("--fbv-n"), 10) || 22;
    const fullRowsHeight = fullKeyboardHeight - fixedRows;

    const keyboard = chooseKeyboardOctaves(availableHeight > 0 ? availableHeight : Infinity, { keyPx, chromePx, maxOctaves });

    // VMU-031 lot 2 (phone): the piano's own key, apart from the page's. The
    // necks keep sizing themselves from `keyPx` / `keyboard` above (lot 1,
    // untouched); the piano always shows PHONE_PIANO_OCTAVES octaves, its key the
    // one that makes them fit the stage, never under PHONE_PIANO_KEY_MIN (the
    // 44px floor is for the 768..2559px pages). When even that does not fit,
    // the stage scrolls.
    // VMU-031 lot 4: held sideways, the same rule over the stage's WIDTH (the
    // keyboard has no chrome along x).
    const phonePianoKey = STAGE_PAGE
      ? chooseKeySize(phoneRoom > 0 ? phoneRoom : Infinity, {
          fullKeyPx,
          minKeyPx: PHONE_PIANO_KEY_MIN,
          chromePx: landscape ? 0 : chromePx,
          targetOctaves: PHONE_PIANO_OCTAVES,
        })
      : null;

    const windowFor = (id) => {
      const fingering = id === "guitar" ? engine.guitarFingering : engine.bassFingering;
      const activeFrets = fingeringFrets(fingering);
      const notes = (engine.realizationsByInstrument?.[id] || []).filter((n) => Number.isFinite(n?.fret) && n.fret > 0);
      const rootPc = (((engine.currentRootValue ?? 0) % 12) + 12) % 12;
      const rootFrets = notes
        .filter((n) => (((n.value ?? n.absoluteValue ?? 0) % 12 + 12) % 12) === rootPc)
        .map((n) => n.fret);
      const anchorFret = rootFrets.length ? Math.min(...rootFrets) : (activeFrets.length ? Math.min(...activeFrets) : 1);
      // Landscape: the neck is as long as the stage is wide (the frets across,
      // PHONE_LANDSCAPE_FRET_PITCH px each on average, as Fretboard.css's
      // --fbv-h); the window keeps the frets that fit in that length.
      return chooseFretWindow(activeFrets, {
        keyboardHeight: landscape && phoneRoom > 0 ? phoneRoom : keyboard.height,
        fixedRows,
        fullRowsHeight: landscape ? numFrets * PHONE_LANDSCAPE_FRET_PITCH : fullRowsHeight,
        numFrets, share: verticalFretShare, anchorFret,
      });
    };

    return { keyboard, keyPx, phonePianoKey, guitar: windowFor("guitar"), bass: windowFor("bass") };
  }, [availableHeight, phoneRoom, engine, singleColumn, landscape, STAGE_PAGE]);

  // VMU-031 lot 2 (phone): the piano's window — the two octaves that hold the
  // active notes (the piano's own realization, as the keyboard reads it), moved
  // by the ‹ › of the head until the notes change. Called on every page (hooks
  // cannot be conditional); only the phone passes the result to the keyboard.
  const pianoPitches = useMemo(
    () => (engine.realizationsByInstrument?.piano || []).map((n) => n?.absoluteValue).filter(Number.isFinite),
    [engine.realizationsByInstrument],
  );
  const pianoWin = usePianoWindow(
    pianoPitches,
    (((engine.currentRootValue ?? 0) % 12) + 12) % 12,
    { lowestOctave: 2, octaveCount: 7, windowOctaves: PHONE_PIANO_OCTAVES },
  );

  // Bring the lit keys into the stage. Two octaves at the minimum key can be
  // taller than a short phone's stage, which then scrolls: the window holds the
  // notes, this keeps them on screen. Runs when the notes or the window change
  // (not on a scroll), moves only if a lit key is out of view.
  useLayoutEffect(() => {
    if (!STAGE_PAGE) return;
    const stage = protoRef.current?.querySelector(".proto-a__stage");
    // phoneRoom 0 = not measured yet: the key is still its unfitted default and
    // the scroll it would compute is for a keyboard that is about to shrink.
    if (!stage || stage.clientHeight <= 0 || phoneRoom <= 0) return;
    const lit = [...stage.querySelectorAll('.piano-wrapper--vertical .piano-key[class*="role-"]')];
    if (lit.length === 0) return;
    const rects = lit.map((k) => k.getBoundingClientRect());
    const view = stage.getBoundingClientRect();
    const delta = scrollToReveal(
      { top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) },
      { top: view.top, bottom: view.bottom },
    );
    if (delta !== 0) stage.scrollTop += delta;
  }, [pianoWin.notesKey, pianoWin.startOctave, instrumentFit.phonePianoKey, phoneRoom, chosenInstrument, appMode, STAGE_PAGE]);
  const isDictionary = appMode === "dictionary";
  // The classic words of a position (voicingOf, shapeLabel, positionDefault...)
  // live in the page's main table; the French one when `txt` has none.
  const TX = txt && txt.protoA ? txt : translations.fr;
  const OCTAVE_MIN = -3;
  const OCTAVE_MAX = 3;
  const octave = Number(isDictionary ? dictOctave : chordOctaveOffset) || 0;
  const setOctave = (value) => {
    const v = Math.max(OCTAVE_MIN, Math.min(OCTAVE_MAX, value));
    if (isDictionary) {
      if (setDictOctave) setDictOctave(v);
      return;
    }
    // The Studio window's "Octave de base", with its own two calls
    // (StudioPanel.jsx): the offset — read by the loop (useSequencer) and the
    // MIDI export (SequencerPanel) — then the clicked chord's notes cleared, so
    // that the next chord is voiced at the new octave.
    if (setChordOctaveOffset) setChordOctaveOffset(v);
    if (setCurrentAbsoluteNotes) setCurrentAbsoluteNotes([]);
  };
  const octavePrev = { fn: "jouer.octave-piano-prec", label: T.octaveDown, disabled: octave <= OCTAVE_MIN, onClick: () => setOctave(octave - 1) };
  const octaveNext = { fn: "jouer.octave-piano-suiv", label: T.octaveUp, disabled: octave >= OCTAVE_MAX, onClick: () => setOctave(octave + 1) };
  // Dictionary: the piano head keeps its ‹ Octave › and its range. Studio
  // (VMU-186, Gabriel's option B): the same pair, with the same calls and the
  // same registry names, moves to the selection row as "Octave des accords" -
  // its value also shifts the loop's chords and the MIDI export, which the
  // piano head does not say - and the piano head keeps its name, with no setting.
  const pianoSetting = isDictionary
    ? {
        groupLabel: T.octaveGroup,
        label: formatPitchRange(realizationRange(engine.realizationsByInstrument?.piano), notation),
        prev: octavePrev,
        next: octaveNext,
      }
    : null;
  const chordOctaveSetting = isDictionary
    ? null
    : { groupLabel: T.chordOctaveGroup, help: T.chordOctaveHelp, label: midiToDisplayName(60 + 12 * octave, notation), prev: octavePrev, next: octaveNext };
  // VMU-219 - the loop's key, in the selection row next to the style: ‹ Ré ›, one
  // semitone a step, round the octave. The state and its rule are useStudioMode's
  // (keyRoot, setKeyRoot): this only names it and steps it.
  const keyKnown = !isDictionary && Number.isInteger(keyRoot) && Boolean(setKeyRoot);
  const keyNote = keyKnown ? NOTES[((keyRoot % 12) + 12) % 12] : null;
  const stepKey = (delta) => setKeyRoot((keyRoot + delta + 12) % 12);
  const keySetting = keyKnown
    ? {
        groupLabel: T.keyGroupLabel,
        help: T.keyHelp,
        label: notation === "us" ? keyNote.us : keyNote.eu,
        prev: { fn: "composer.tonalite-prec", label: T.keyDown, onClick: () => stepKey(-1) },
        next: { fn: "composer.tonalite-suiv", label: T.keyUp, onClick: () => stepKey(1) },
      }
    : null;
  // The seven chords of that key, in the style's mode. A touch is a chord click of
  // the Studio's own (handleChordClick), with no place in the loop: it is heard in
  // root position, shows the chord and does not touch the loop.
  const keyChords =
    keyKnown && activeBrick && handleChordClick
      ? {
          T,
          pills: keyChordPills(keyRoot, activeBrick.scaleKey),
          notation,
          onTouch: (pill) => handleChordClick(pill.chord),
          resetKey: `${keyRoot}-${activeBrick.scaleKey}`,
        }
      : null;
  const isScaleMode = isDictionary && typeof dictType === "string" && dictType.includes("scale");
  // L1b-1c: the position panel, opened from the neck's label - the classic
  // PositionSelector's controls on the same state and setters (shared rules:
  // components/Instruments/positionPanel.js), and, with the fingering shown,
  // under the same conditions: the Dictionary, or the Studio once a chord is
  // clicked. The instrument's range is the classic tile's (formatPitchRange).
  const panelFor = (id, index) => {
    if (!isDictionary && !clickedChord) return null;
    const isGuitar = id === "guitar";
    const selectedRootString = isGuitar ? engine.selectedRootStringGuitar : engine.selectedRootStringBass;
    const setSelectedRootString = isGuitar ? engine.setSelectedRootStringGuitar : engine.setSelectedRootStringBass;
    const view = positionPanelView({
      instrumentType: id,
      rootVal: engine.currentRootValue,
      notation,
      isScaleMode,
      scaleAnchor: engine.scaleAnchor ?? null,
      // The Studio does not read the position index, so it earns no reset there.
      placementIndex: isDictionary ? index : null,
      fingering: isGuitar ? engine.guitarFingering : engine.bassFingering,
      // The classic tile shows it in the Dictionary only: in the Studio every instrument
      // holds the chord's theoretical notes, not what its neck plays.
      range: isDictionary ? formatPitchRange(realizationRange(engine.realizationsByInstrument?.[id]), notation) : "",
      startPitches: engine.startPitchesByInstrument?.[id] ?? [],
      startPitch: engine.startPitchByInstrument?.[id] ?? null,
    });
    if (!view.hasContent) return null;
    const alertText = view.alert === "outOfRange" ? TX.warningOutOfRange : view.alert === "difficultStretch" ? TX.warningDifficultStretch : null;
    return {
      fn: `jouer.position-panneau-${id}`,
      title: T.positionPanel,
      alert: alertText ? { kind: view.alert, text: alertText } : null,
      content: (
        <PositionPanel
          id={id}
          view={view}
          T={T}
          txt={TX}
          selectedRootString={selectedRootString ?? null}
          placementIndex={index}
          setSelectedRootString={(idx) => setSelectedRootString && setSelectedRootString(idx)}
          setPlacementIndex={(i) => engine.setPlacementIndex && engine.setPlacementIndex(id, i)}
          setScaleAnchor={(anchor) => engine.setScaleAnchor && engine.setScaleAnchor(anchor)}
        />
      ),
    };
  };
  const neckSetting = (id) => {
    if (!engine.showFingering) return null;
    const placements = engine.placementsByInstrument?.[id] ?? [];
    const index = engine.placementByInstrument?.[id]?.index ?? null;
    if (!isDictionary) {
      // The Studio shows the clicked (or playing) chord's default shape and
      // does not read the index: its label, without arrows; empty before any chord.
      return { groupLabel: T.positionGroup, label: placements.length ? placementLabel({ placements, placementIndex: null, isScaleMode: false, txt: TX }) : "", panel: panelFor(id, index) };
    }
    const go = (direction) => {
      const nextIndex = stepPlacement(placements, index, direction);
      if (nextIndex !== undefined && engine.setPlacementIndex) engine.setPlacementIndex(id, nextIndex);
    };
    return {
      groupLabel: T.positionGroup,
      label: placementLabel({ placements, placementIndex: index, isScaleMode, txt: TX }),
      prev: { fn: `jouer.position-${id}-prec`, label: T.positionPrev, disabled: placements.length === 0, onClick: () => go(-1) },
      next: { fn: `jouer.position-${id}-suiv`, label: T.positionNext, disabled: placements.length === 0, onClick: () => go(1) },
      panel: panelFor(id, index),
    };
  };
  // `chosenInstrument` is read next to the measure (C-108b), before this point.
  const selectInstrument = (id) => engine.setPlaybackInstrument && engine.setPlaybackInstrument(id);
  // The single column's row 1: the three names as one segmented control, each
  // keeping its head toggle's registry name (InstrumentHead's `choices`).
  const instrumentChoices = [
    { id: "piano", name: T.piano, selected: chosenInstrument === "piano", onSelect: () => selectInstrument("piano") },
    { id: "guitar", name: T.guitar, selected: chosenInstrument === "guitar", onSelect: () => selectInstrument("guitar") },
    { id: "bass", name: T.bass, selected: chosenInstrument === "bass", onSelect: () => selectInstrument("bass") },
  ];
  // VMU-260: « Notes à viser » is one button, in the head of the lead instrument —
  // the piano's at three columns, the chosen one's otherwise; the phone has it
  // in the sheet instead (inline, below the selection row).
  // A single note has no target notes (VMU-123 decision #3): the button stays, off.
  const hasTargetNotes = Boolean(setTargetNotesPreset);
  const targetNotesIdle = isDictionary && dictFamily(dictType) === "note";
  const targetLead = singleColumn ? chosenInstrument : "piano";
  const head = (id, name, setting, choices = null, windowNav = null) => (
    <InstrumentHead
      id={id}
      name={name}
      chooseTitle={T.chooseInstrument}
      selected={chosenInstrument === id}
      onSelect={() => selectInstrument(id)}
      choices={choices}
      play={isDictionary ? { label: `${T.play} — ${name}`, onPlay: () => engine.playInstrument && engine.playInstrument(id) } : null}
      setting={setting}
      windowNav={windowNav}
      targetControl={
        hasTargetNotes && !IS_PHONE && id === (instrumentView[targetLead] ? targetLead : "piano") ? (
          <TargetNotesControl preset={targetNotesPreset} onChange={setTargetNotesPreset} idle={targetNotesIdle} />
        ) : null
      }
    />
  );

  // VMU-202 (slice 3) — the position rail beside each vertical neck, only for a
  // scale (chords, notes and the Studio have no rail). It reads the same
  // placements the arrows step through, and the same setters; its start-octave
  // button carries the registry name the slice-2 panel select used to hold
  // (jouer.position-depart-<id>), so the parity list keeps its data-fn.
  const railFor = (id) => {
    if (!isScaleMode) return null;
    const placements = engine.placementsByInstrument?.[id] ?? [];
    if (!placements.some((p) => p?.rail)) return null;
    // The chosen index the rail marks (8px + gradient thread, active tab) is
    // the placement the neck actually shows: the chosen one, or the default
    // when none is chosen (placementIndex null). The neck never shows nothing.
    const chosen = engine.placementByInstrument?.[id]?.index ?? null;
    const chosenIndex = chosen ?? placements.find((p) => p.isDefault)?.index ?? null;
    return (
      <PositionRail
        id={id}
        placements={placements}
        startPitches={engine.startPitchesByInstrument?.[id] ?? []}
        startPitch={engine.startPitchByInstrument?.[id] ?? null}
        chosenIndex={chosenIndex}
        notation={notation}
        dictType={dictType}
        currentlyPlayingNotes={engine.currentlyPlayingNotes ?? []}
        onSelectPosition={(index) => engine.setPlacementIndex && engine.setPlacementIndex(id, index)}
        onSelectStartPitch={(pitch) => engine.setStartPitch && engine.setStartPitch(id, pitch)}
        strings={id === "bass" ? 4 : 6}
        across={STAGE_PAGE && landscape}
        fretWindow={instrumentFit[id]}
        T={T}
      />
    );
  };

  // The neck column with its rail (or without): the 98px rail margin and column
  // growth exist only when the rail is rendered (a scale), so a chord, a note
  // or the Studio keep the full centre column (S1-11).
  const neckFor = (id) => {
    const rail = railFor(id);
    return (
      <div className={`proto-a__neck${rail ? " proto-a__neck--rail" : ""}`}>
        {rail}
        <Fretboard instrument={id} orientation="vertical" across={STAGE_PAGE && landscape} fretWindow={instrumentFit[id]} />
      </div>
    );
  };

  // C-104 — one instrument column, its content unchanged: same data-s1, same
  // data-fn, same head and body. The single-column page renders only the chosen
  // instrument's; at 2560px and wider the three are the same elements as before.
  const instrumentView = {
    piano: {
      fn: "jouer.piano",
      name: T.piano,
      caption: T.pianoCaption,
      attrs: { "data-s1-notes": s1Notes },
      setting: pianoSetting,
      body: STAGE_PAGE ? (
        <PianoKeyboard orientation="vertical" across={landscape} windowOctaves={PHONE_PIANO_OCTAVES} windowStart={pianoWin.startOctave} />
      ) : (
        <PianoKeyboard orientation="vertical" windowOctaves={instrumentFit.keyboard.octaves} />
      ),
    },
    guitar: {
      fn: "jouer.guitare",
      name: T.guitar,
      caption: T.neckCaption,
      attrs: { "data-s1-positions": s1GuitarPositions },
      setting: neckSetting("guitar"),
      body: neckFor("guitar"),
    },
    bass: {
      fn: "jouer.basse",
      name: T.bass,
      caption: T.neckCaption,
      attrs: { "data-s1-positions": s1BassPositions },
      setting: neckSetting("bass"),
      body: neckFor("bass"),
    },
  };
  // VMU-031 lot 2: the phone's piano head carries ‹ › for the octaves shown.
  const pianoWindowNav = STAGE_PAGE
    ? {
        groupLabel: T.pianoWindowGroup,
        prev: { fn: "jouer.piano-fenetre-prec", label: T.pianoWindowPrev, disabled: !pianoWin.canPrev, onClick: () => pianoWin.shift(-1) },
        next: { fn: "jouer.piano-fenetre-suiv", label: T.pianoWindowNext, disabled: !pianoWin.canNext, onClick: () => pianoWin.shift(1) },
      }
    : null;
  const instrumentColumn = (id, choices = null) => {
    const v = instrumentView[id];
    return (
      <section
        key={id}
        className="proto-a__instrument"
        data-s1={id}
        {...v.attrs}
        data-fn={v.fn}
        aria-label={`${v.name} — ${v.caption}`}
        title={v.caption}
      >
        {head(id, v.name, v.setting, choices, id === "piano" ? pianoWindowNav : null)}
        {v.body}
      </section>
    );
  };
  // A playback instrument this page does not draw (never set by its setters)
  // falls back to the piano, so the single column is always one of the three.
  const singleInstrument = instrumentView[chosenInstrument] ? chosenInstrument : "piano";

  // The sequencer, rendered once: it sits alone in the Dictionary's centre
  // column, and inside the Studio's layout grid (with the dock under it and
  // the recipes column to its right).
  // VMU-220: the chord row and the grids show the section being edited; while
  // the chain plays ANOTHER section, they do not follow the playhead (its step
  // is that section's), and the section row rings what plays instead.
  const showsPlaying = !chainPosition || !sections || chainPosition.section === sections.arrangement.active;
  const shownStep = showsPlaying ? currentStep : -1;
  const sequencer = (
    <section className="proto-a__sequencer" data-s1="sequencer" data-fn="composer.grilles" hidden={rhythmShown}>
      {appMode === "studio" && editChords && sections && (
        <SectionRow
          T={T}
          sections={sections}
          chain={chain}
          timeline={timeline}
          chainPosition={chainPosition}
          isPlaying={isPlaying}
        />
      )}
      {/* VMU-127: the progression, chord by chord, at the head of the
          timeline (Studio only): what plays, editable (ChordLane.jsx). */}
      {appMode === "studio" && editChords && (
        <ChordLane
          borrowHelp={<WordHelp word="borrow" txt={TX} />}
          T={T}
          timeline={timeline}
          currentStep={shownStep}
          isPlaying={isPlaying && showsPlaying}
          editedChords={editedChords}
          editChords={editChords}
          notation={notation}
          onHear={handleChordClick}
          onUndo={undo}
          measuresPerLine={STAGE_PAGE ? 2 : 4}
        />
      )}
      {/* VMU-229: what a change of style keeps, then the versions put aside, under the chord row (Studio only). */}
      {appMode === "studio" && kept && (
        <div className="proto-a__loop-row">
          {locks && <LayerLocks T={T} help={<WordHelp word="locks" txt={TX} />} lang={lang} phone={IS_PHONE} locks={locks} />}
          <KeptVersions T={T} help={<WordHelp word="versions" txt={TX} />} lang={lang} kept={kept} />
        </div>
      )}
      <SequencerPanel
        timeline={timeline}
        currentStep={shownStep}
        currentBpm={currentBpm}
        activeBrick={activeBrick}
        viewRequest={viewRequest}
        // VMU-127: with the chord row above it, its spacing gives the row's height back.
        tight={appMode === "studio" && Boolean(editChords)}
        chance={appMode === "studio" ? chance : null}
        groove={appMode === "studio" ? groove : null}
        vary={appMode === "studio" ? vary : null}
        bassline={appMode === "studio" ? bassline : null}
        melody={appMode === "studio" ? melody : null}
        // VMU-250: M / S in each row act on the section being edited.
        mute={appMode === "studio" && sections
          ? { T, section: sections.arrangement.active, muted: sections.mutedIds, onMute: sections.toggleMute, onSolo: sections.solo }
          : null}
        // VMU-258: on the wide page (>= 1648px) the DAW helper starts folded,
        // the room the « Mélodie » row takes; one click opens it.
        dawFoldable={!STAGE_PAGE}
        // VMU-262: from 3840px the Math & Rythmes band stands beside the grids, so the
        // height it took under them goes back to the helper: open at the start.
        dawOpenAtStart={IS_4K}
        // VMU-261: on the upright phone a « Mélodie » cell opens its note picker as
        // a bottom sheet of the drawer (sideways, the picker stays a popover).
        melodySheet={IS_PHONE && !landscape}
      />
    </section>
  );

  // The label modes: one control, three segments (header on the page, the
  // drawer's settings on the phone).
  const labelModesNode = (
    <div className="proto-a__segmented">
      <span className="proto-a__with-help">
        <span className="proto-a__muted" aria-hidden="true">{T.labelsCaption}</span>
        <WordHelp word="labels" txt={TX} />
      </span>
      <div className="proto-a__segments" role="group" aria-label={T.labelsCaption}>
        {S1_LABEL_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`proto-a__segment ${currentLabels?.id === m.id ? "is-active" : ""}`}
            aria-pressed={currentLabels?.id === m.id}
            data-labels={m.id}
            data-fn={LABEL_MODE_FN[m.id]}
            onClick={() => applyLabels(m)}
          >
            {T.labelModes[m.id]}
          </button>
        ))}
      </div>
    </div>
  );

  // VMU-184: put forward (mauve -> black gradient, tokens.css) until the
  // Assistant melts into the dock. On the phone the button is in the drawer.
  const assistantButton = (
    <button
      type="button"
      className={`proto-a__btn proto-a__assistant ${drawerOpen ? "is-active" : ""}`}
      aria-pressed={drawerOpen}
      data-testid="proto-drawer-toggle"
      data-fn="nav.studio-harmonie"
      onClick={() => setDrawerOpen((o) => !o)}
    >
      {T.assistant} · {appMode === "dictionary" ? T.dictionary : T.studioHarmony}
    </button>
  );

  // VMU-031 lot 4: « Plein écran », Android only (see fullscreenOffered). Sideways
  // it sits in the header (the room is there); upright it is in the drawer's
  // settings: one button, one data-fn, wherever it is drawn.
  const fullscreenButton = fullscreenOffered ? (
    <button
      type="button"
      className="proto-a__btn proto-a__fullscreen"
      data-fn="nav.plein-ecran"
      onClick={() => toggleFullscreen(document)}
    >
      {isFullscreen ? T.fullscreenExit : T.fullscreen}
    </button>
  ) : null;

  return (
    <MusicEngineProvider value={musicEngineContextValue}>
      <PlaybackProvider value={playbackContextValue}>
        {/* C-105: below 2560px the key shrinks to keep 2 octaves; at 2560+
            --proto-key keeps its CSS value (the full key), so no inline style. */}
        <div
          className={`proto-a${singleColumn ? " proto-a--compact" : ""}${IS_PHONE ? " proto-a--phone" : ""}${IS_TABLET ? " proto-a--tablet" : ""}${STAGE_PAGE && landscape ? " proto-a--landscape" : ""}`}
          data-phone-orientation={STAGE_PAGE ? (landscape ? "landscape" : "portrait") : undefined}
          data-layout-variant={IS_PHONE ? "phone" : IS_TABLET ? "tablet" : undefined}
          data-drawer-view={hasDrawerViews ? drawerView : undefined}
          data-prototype="a"
          ref={protoRef}
          style={singleColumn ? { "--proto-key": `${instrumentFit.keyPx}px`, ...(STAGE_PAGE ? { "--phone-piano-key": `${instrumentFit.phonePianoKey}px`, "--phone-black-ratio": PHONE_BLACK_RATIO, "--phone-fret-pitch": `${PHONE_LANDSCAPE_FRET_PITCH}px` } : null) } : undefined}
          data-fit-key={instrumentFit.keyPx}
          data-fit-octaves={instrumentFit.keyboard.octaves}
          data-fit-keys={instrumentFit.keyboard.keys}
          data-phone-piano-key={STAGE_PAGE ? instrumentFit.phonePianoKey : undefined}
          data-phone-piano-window={STAGE_PAGE ? pianoWin.startOctave : undefined}
        >
          {/* VMU-256: the full-screen invitation (self-hiding; fixed, no layout) */}
          <FullscreenInvite T={T} />
          <header className="proto-a__header">
            {/* VMU-255: the page's only level-1 heading. Visually hidden (the
                screen-reader-only pattern, see .visually-hidden in PrototypeA.css):
                the visible title stays the div below, so nothing moves. */}
            <h1 className="visually-hidden">{T.title}</h1>
            <div className="proto-a__title">{T.title}</div>
            {/* The mode switch (it was the left rail): two tabs, right after the title. */}
            <nav className="proto-a__tabs" aria-label={T.modesAria}>
              <button
                type="button"
                className={`proto-a__tab ${appMode === "studio" ? "is-active" : ""}`}
                aria-label={T.tabStudioAria}
                aria-pressed={appMode === "studio"}
                data-fn="nav.mode-studio"
                onClick={() => (onRequestAppMode || setAppMode)("studio")}
              >
                {IS_PHONE ? T.tabStudioShort : T.tabStudio}
              </button>
              <button
                type="button"
                className={`proto-a__tab ${appMode === "dictionary" ? "is-active" : ""}`}
                aria-label={T.tabDictionaryAria}
                aria-pressed={appMode === "dictionary"}
                data-fn="nav.mode-dictionnaire"
                onClick={() => (onRequestAppMode || setAppMode)("dictionary")}
              >
                {IS_PHONE ? T.tabDictionaryShort : T.tabDictionary}
              </button>
            </nav>
            <div className="proto-a__spacer" />
            {/* The label modes: a real function (the note names / finger numbers
                shown on the keyboard and the necks), whatever the URL says. One
                control, three segments; their texts follow the language
                (VMU-182), S1_LABEL_MODES only gives what each one sets. On the
                phone the control lives in the drawer's settings (VMU-031 lot 3). */}
            {!STAGE_PAGE && labelModesNode}
            {/* A′-ACCÈS: Guide, Theory, language, About — the classic header's
                own controls (HeaderActions), without its note-name toggle:
                "Sur les notes" above is that function here.
                C-106: at 2560px and wider they stay in the header, unchanged.
                Below, the header is compact and they live in one "Aide et
                réglages" menu, its button in their place (L1b-1). */}
            {headerProps && !singleColumn && (
              <div className="proto-a__header-actions">
                <HeaderActions {...headerProps} showNotation={false} />
              </div>
            )}
            {headerProps && singleColumn && STAGE_PAGE && (
              <div className="proto-a__help">
                <button
                  type="button"
                  className="proto-a__btn proto-a__help-btn"
                  data-fn="nav.aide-reglages"
                  onClick={IS_TABLET ? revealSettings : openPhoneSettings}
                >
                  {T.helpSettings}
                </button>
              </div>
            )}
            {IS_PHONE && landscape && fullscreenButton}
            {headerProps && singleColumn && !STAGE_PAGE && (
              <div className="proto-a__help" ref={helpRef}>
                <button
                  ref={helpButtonRef}
                  type="button"
                  className={`proto-a__btn proto-a__help-btn ${helpOpen ? "is-active" : ""}`}
                  data-fn="nav.aide-reglages"
                  aria-expanded={helpOpen}
                  aria-controls={helpOpen ? helpPanelId : undefined}
                  onClick={() => setHelpOpen((o) => !o)}
                >
                  {T.helpSettings}
                </button>
                {helpOpen && (
                  <div
                    id={helpPanelId}
                    className="proto-a__header-actions proto-a__help-panel"
                    onClick={onHelpPanelClick}
                  >
                    <HeaderActions {...headerProps} showNotation={false} />
                  </div>
                )}
              </div>
            )}
            {!STAGE_PAGE && assistantButton}
          </header>

          {/* C-109: the centre is rendered ONCE, then placed either in the
              grid (768 px and wider, unchanged) or inside the phone's bottom
              sheet. The IIFE keeps one JSX source for both, so every data-fn
              exists exactly once whichever layout is on. */}
          {(() => {
            const centre = (
            <main className="proto-a__center" data-s1="center">
              <section className="proto-a__panel proto-a__transport" data-s1="transport" hidden={rhythmShown}>
                <button type="button" className={`proto-a__btn proto-a__btn--primary ${isPlaying ? "is-playing" : ""}`} data-fn="jouer.lecture" onClick={handlePlay}>
                  {isPlaying ? T.stop : appMode === "dictionary" ? T.listen : T.playProgression}
                </button>
                {STAGE_PAGE && startHint}
                {appMode !== "dictionary" && undo && redo && setListenOriginal && (
                  <TryBar
                    T={T}
                    canUndo={canUndo}
                    canRedo={canRedo}
                    onUndo={undo}
                    onRedo={redo}
                    hasEdits={hasEdits}
                    holding={holdingOriginal}
                    onHold={setListenOriginal}
                  />
                )}
                {/* Tempo: - n + (steps of 1), and a click on n types it (VMU-181,
                    the sidebar badge's logic: hooks/useBpmEditor.js). */}
                <div className="proto-a__tempo" role="group" aria-label={T.tempo} data-fn="jouer.tempo">
                  <span className="proto-a__muted" aria-hidden="true">{T.tempo}</span>
                  <button
                    type="button"
                    className="proto-a__btn proto-a__btn--square"
                    aria-label={T.tempoDown}
                    data-fn="jouer.tempo-moins"
                    onClick={() => handleBpmChange(Math.max(60, currentBpm - 1))}
                  >
                    −
                  </button>
                  {bpmEditor.editing ? (
                    <input
                      className="proto-a__bpm proto-a__bpm-input"
                      aria-label={T.tempoInput}
                      data-fn="jouer.tempo-saisie"
                      {...bpmEditor.inputProps}
                    />
                  ) : (
                    <button
                      type="button"
                      className="proto-a__bpm"
                      title={T.tempoEdit}
                      data-fn="jouer.tempo-saisie"
                      onClick={bpmEditor.start}
                    >
                      {currentBpm}
                    </button>
                  )}
                  <button
                    type="button"
                    className="proto-a__btn proto-a__btn--square"
                    aria-label={T.tempoUp}
                    data-fn="jouer.tempo-plus"
                    onClick={() => handleBpmChange(Math.min(200, currentBpm + 1))}
                  >
                    +
                  </button>
                  <span className="proto-a__muted">{T.bpmUnit}</span>
                </div>
                <button type="button" className="proto-a__btn" aria-pressed={metronomeOn} data-fn="jouer.metronome" onClick={toggleMetronome}>
                  {metronomeOn ? T.metronomeOn : T.metronomeOff}
                </button>
                {/* Master volume (-40..0 dB): the "Instruments & Audio" window's
                    own state and setter (VMU-025: a second reader, no writer of
                    its own — MasterVolumeSingleWriter.test.js). */}
                <label className="proto-a__volume">
                  <span className="proto-a__muted">{T.volume}</span>
                  <input
                    type="range"
                    min="-40"
                    max="0"
                    step="1"
                    className="proto-a__volume-slider"
                    value={Number(masterVolume)}
                    aria-label={T.volume}
                    data-fn="son.volume-general"
                    style={{ "--value": `${((Number(masterVolume) + 40) / 40) * 100}%` }}
                    onChange={(e) => setMasterVolume && setMasterVolume(Number(e.target.value))}
                  />
                  <output className="proto-a__volume-value">
                    {Number(masterVolume)} {T.db}
                  </output>
                </label>
                {/* VMU-239: the master level, a side tap on the output. */}
                <MasterMeter
                  isPlaying={isPlaying}
                  labels={{ label: T.meterLabel, ok: T.meterOk, hot: T.meterHot, clip: T.meterClip, silent: T.meterSilent, db: T.db }}
                />
                <div className="proto-a__spacer" />
                {/* VMU-213 (part 2): "Math & Rythmes" is always there in the
                    Studio (the dock under the sequencer), so its transport
                    button stays in the Dictionary only, where it still opens
                    the classic Modal with its warning (AppDesktop's
                    mathRhythmsModal). */}
                {isDictionary && (
                  <button
                    type="button"
                    className="proto-a__btn"
                    data-fn="composer.math-ouvrir"
                    onClick={onOpenMath}
                  >
                    {T.mathRhythms}
                  </button>
                )}
                <button type="button" className="proto-a__btn" data-fn="son.ouvrir" onClick={onOpenAudio}>
                  {T.instrumentsAudio}
                </button>
                {/* VMU-228: the ONE MIDI export, with the transport (tempo,
                    key and style are read here too). It replaces the three
                    buttons of the sequencers: tracks, variation and length
                    are chosen in its panel. Studio only: the Dictionary has
                    no loop to export. */}
                {!isDictionary && exportMidi && (
                  <ExportMidi
                    help={<WordHelp word="midi" txt={TX} />}
                    T={TX.exportMidi ?? translations.fr.exportMidi}
                    lang={lang}
                    bpm={currentBpm}
                    styleName={activeBrick?.name?.[lang] || activeBrick?.name?.en || ""}
                    className="proto-a__btn"
                    {...exportMidi}
                  />
                )}
                {!STAGE_PAGE && startHint}
                {/* VMU-185: a second row of this same block - the Studio's style,
                    the Dictionary's family, root note and type - so that they
                    change without opening the Assistant drawer (which hides the
                    necks). The top row above is untouched. */}
                <SelectionRow
                  T={T}
                  txt={TX}
                  lang={lang}
                  notation={notation}
                  isDictionary={isDictionary}
                  currentBrickIndex={currentBrickIndex}
                  setCurrentBrickIndex={setCurrentBrickIndex}
                  dictRoot={dictRoot}
                  setDictRoot={setDictRoot}
                  dictType={dictType}
                  setDictType={setDictType}
                  chordOctave={chordOctaveSetting}
                  chaining={!isDictionary && toggleChained ? { on: chained, toggle: toggleChained } : null}
                  arpeggio={!isDictionary && setArpeggio ? { settings: arpeggio, onChange: setArpeggio } : null}
                  keySetting={keySetting}
                  keyChords={keyChords}
                />
                {IS_PHONE && hasTargetNotes && (
                  <TargetNotesControl variant="inline" preset={targetNotesPreset} onChange={setTargetNotesPreset} idle={targetNotesIdle} />
                )}
              </section>

              {/* VMU-124: a single note selected -> the chords that contain it. A
                  section of its own under the transport block (the selection row
                  stays one line, S1-23). Pressing a chord selects it, exactly as
                  the root and type menus do. */}
              {isDictionary && dictFamily(dictType) === "note" && (
                <section className="proto-a__chords-for-note-section" data-s1="chords-for-note">
                  <ChordsForNote
                    T={T}
                    notation={notation}
                    note={Number(dictRoot)}
                    onSelect={(root, type) => {
                      setDictRoot(root);
                      setDictType(type);
                    }}
                  />
                </section>
              )}

              {/* The audio visualizer, a 60px band under the transport: the
                  centre column's content ends far above the keyboard's bottom,
                  so it adds no page height (S1-12, measured by S1-20). */}
              {/* VMU-031 lot 3 (design decision 6): hidden on the phone — an empty
                  60px band was ~300px lost on Gabriel's phone. */}
              {!STAGE_PAGE && (
                <section className="proto-a__visualizer" data-s1="visualizer" data-fn="son.visualiseur" aria-label={T.visualizer}>
                  <AudioVisualizer analyser={musicEngineContextValue?.masterAnalyser} height="60px" />
                </section>
              )}

              {/* The probe's fixtures (bench=1 only): see the header comment.
                  Test fixtures (registry: NON APPLICABLE), in French, removed
                  with the bench (L1f). */}
              {bench && (
                <section className="proto-a__panel proto-a__controls" data-s1="scenarios" data-fn="proto.scenarios" hidden={rhythmShown}>
                  <span className="proto-a__muted">Scénarios S1</span>
                  {S1_SCENARIOS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`proto-a__btn ${currentScenario?.id === s.id ? "is-active" : ""}`}
                      data-scenario={s.id}
                      onClick={() => applyScenario(s)}
                    >
                      {s.label}
                    </button>
                  ))}
                </section>
              )}

              {bench && (
                <section className="proto-a__panel proto-a__controls" data-s1="states" data-fn="proto.etats" hidden={rhythmShown}>
                  <span className="proto-a__muted">États L1a</span>
                  {S1_EXTRA_STATES.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      className={`proto-a__btn ${isExtraStateActive(x) ? "is-active" : ""}`}
                      data-state={x.id}
                      onClick={() => applyExtraState(x)}
                    >
                      {x.label}
                    </button>
                  ))}
                </section>
              )}

              {appMode === "studio" ? (
                <div className="proto-a__studio">
                  {sequencer}
                  {/* VMU-213 (part 2): the dock is always there — no transport
                      button, no ✕, no Escape closes it. VMU-262: ONE band,
                      the recipes are pills inside it (no column of their own). */}
                  <MathDock
                    title={T.mathRhythms}
                    setSuggestedBassTrack={setSuggestedBassTrack}
                    setCustomRhythm={setCustomRhythm}
                    setCustomDrums={setCustomDrums}
                    setCustomMelody={setCustomMelody}
                    onResetRows={onResetRows}
                    onCircle={onMathCircle}
                    currentStep={currentStep}
                    txt={txt && txt.comp ? txt.comp : undefined}
                    isPlaying={isPlaying}
                    togglePlayback={togglePlayback}
                    onSendView={onSendView}
                    hidden={hasDrawerViews && !rhythmShown}
                  />
                </div>
              ) : (
                sequencer
              )}

              <section className="proto-a__legend" data-s1="legend" data-fn="nav.legende" hidden={rhythmShown}>
                <TheoryLegend />
              </section>

              {STAGE_PAGE && (
                <div className="proto-a__keep" hidden={rhythmShown}>
                  <PhoneSettings
                    ref={phoneSettingsRef}
                    T={T}
                    lang={lang}
                    setLang={headerProps?.setLang}
                    headerProps={headerProps}
                    labelModes={labelModesNode}
                    assistant={assistantButton}
                    fullscreen={landscape ? null : fullscreenButton}
                  />
                </div>
              )}
            </main>
            );

            // C-109 (phone): one instrument on the stage, the centre in the
            // bottom sheet. 768 px and wider: the grid exactly as before.
            return STAGE_PAGE ? (
              <>
                <div className="proto-a__stage" data-s1="stage" onClick={foldPhoneDrawer}>
                  {instrumentColumn(singleInstrument, instrumentChoices)}
                </div>
                <PhoneDrawer
                  ref={phoneDrawerRef}
                  column={IS_TABLET}
                  height={phoneDrawerHeight}
                  onHeightChange={setPhoneDrawerHeight}
                  label={T.drawer}
                  handleLabel={T.drawerHandle}
                  views={
                    hasDrawerViews
                      ? {
                          label: T.drawerViews,
                          value: drawerView,
                          onSelect: selectDrawerView,
                          items: [
                            { id: "loop", label: T.viewLoop },
                            { id: "rhythm", label: T.viewRhythm },
                          ],
                        }
                      : null
                  }
                >
                  {centre}
                </PhoneDrawer>
              </>
            ) : (
              <div className={`proto-a__grid${singleColumn ? " proto-a__grid--single" : ""}`}>
                {centre}
                {/* L1b-1b: the captions left the heads for the columns' tooltip
                    and accessible name; the heads carry the name, ▶ and the setting.
                    C-104: from 1648 to 2559px, ONE column — the chosen instrument,
                    its head's row 1 a segmented control; at 2560+, the three. */}
                {threeColumns ? (
                  <>
                    {instrumentColumn("piano")}
                    {instrumentColumn("guitar")}
                    {instrumentColumn("bass")}
                  </>
                ) : (
                  instrumentColumn(singleInstrument, instrumentChoices)
                )}
              </div>
            );
          })()}

          {drawerOpen && (
            <aside className="proto-a__drawer" data-s1="drawer" aria-label={T.drawerAria}>
              <div className="proto-a__drawer-head">
                <span className="proto-a__inst-title">
                  {appMode === "dictionary" ? T.dictionary : T.studioHarmony}
                </span>
                <div className="proto-a__spacer" />
                <button type="button" className="proto-a__btn" data-fn="nav.fermer-fenetres" onClick={() => setDrawerOpen(false)}>
                  {T.close}
                </button>
              </div>
              <div className="proto-a__drawer-body">{drawerPanel}</div>
            </aside>
          )}

          {/* The classic windows (AppDesktop builds them once for both pages). */}
          {modals}
        </div>
      </PlaybackProvider>
    </MusicEngineProvider>
  );
}
