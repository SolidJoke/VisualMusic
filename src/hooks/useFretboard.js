// @ts-check
import { useMemo } from "react";
import { useMusicEngineContext } from "../context/MusicEngineContext";
import { useAppContext } from "../context/AppContext";
import { calcActivePath } from "../core/fretboardLogic";
import { shapeCellsFromFingering } from "../core/loopNotePlace";
import {
  getFretWidths,
  getFretboardGridTemplate,
  getStringTuning,
  extractBarreData,
} from "../core/fretboardUtils";

// D.1.2 — numFrets : 22 frets for both instruments (VMU-202, 2026-11-02:
// the bass gets 22 frets "like the guitar")
const getNumFrets = () => 22;

/**
 * Hook d'orchestration du Fretboard.
 *
 * Lit le contexte musical, appelle les fonctions pures avec les bonnes dépendances,
 * et expose une interface stable et mémoïsée au composant Fretboard.jsx.
 *
 * @param {string} instrument - "guitar" | "bass"
 * @returns Tout ce que Fretboard.jsx consomme : geometrie du manche, notes
 * actives, doigte, et les entrees transmises telles quelles a
 * computeFretMetadata. Le type n'est volontairement pas ecrit a la main — il
 * listait 11 champs sur les 24 reellement renvoyes, et une liste de cette
 * taille derive. TypeScript l'infere exactement depuis l'objet retourne.
 */
export function useFretboard(instrument) {
  const numFrets = getNumFrets();
  const {
    realizationsByInstrument,
    fretboardActiveNotes,
    currentRootValue: rootValue = 0,
    targetValuesByInstrument = {},
    fretboardZone = "all",
    autoPlayNote: onNoteClick,
    currentlyPlayingNotes = [],
    contextualScaleAbsoluteValues = [],
    dictType: rawDictType = null,
    lastClickedContext = null,
    singlePlayContext = null,
    showFingering = false,
    showFingerNumbers = false,
    guitarFingering,
    bassFingering,
    scaleAnchor = null,
    isGuitarOutOfRange,
    isBassOutOfRange,
    appMode = "studio",
    // VMU-203 — whether the STUDIO loop is running (the sequencer's transport
    // state, useSequencer.js), not `currentlyPlayingNotes` (empty between two
    // notes). The neck dims its shape only while this is true AND we are in
    // the Studio; in the Dictionary the transport never plays (its ▶ plays
    // through playDictionaryAudio), and a loop left running across a mode
    // switch must not dim the Dictionary's necks.
    isPlaying = false,
    activeBrick,
  } = useMusicEngineContext();

  const { notation, state: appState } = useAppContext();
  // VMU-155: the global label mode's "degrees" flag (core/labelRule.js).
  const showDegrees = Boolean(appState?.showDegrees);

  // ── Dérivations simples (pas de useMemo — calculs synchrones négligeables) ──
  // INST-A1 — this neck reads ITS OWN realization, whichever instrument is
  // chosen. It read `activeNotes`, the chosen instrument's: the cells were
  // already its own (the fingering mask decides them), but its labels (degree
  // or note name), part of its roles and the horizontal neck's automatic window
  // came from the other instrument — with the guitar chosen, the bass moved to
  // the guitar's frets (VMU-160's root cause). `fretboardActiveNotes` (Studio,
  // a chord clicked or playing) still comes first; in the Studio the three
  // realizations are the same theory, so the fallback is unchanged there.
  const activeNotes = fretboardActiveNotes || (realizationsByInstrument?.[instrument] ?? []);
  const fingering = instrument === "bass" ? bassFingering : guitarFingering;
  const isOutOfRange = instrument === "bass" ? isBassOutOfRange : isGuitarOutOfRange;
  const dictType = appMode === "dictionary" ? rawDictType : null;
  // VMU-203 — the spotlight dims the neck only while the Studio's loop is
  // actually running. Gated on appMode so a loop left running across a mode
  // switch to the Dictionary does not dim its necks (the Dictionary's ▶ never
  // starts the transport; useSequencer.js owns isPlaying).
  const isLoopRunning = appMode === "studio" && isPlaying;
  // VMU-123 decision #4 — the bass never shows a target note. The engine
  // (useMusicEngine's targetValuesByInstrument) already returns [] for
  // "bass"; this re-asserts it here rather than trusting a single source,
  // because a Fretboard rendered for "bass" must never show role-target
  // even if some future caller feeds this hook a context built by hand.
  const targetValues = instrument === "bass" ? [] : (targetValuesByInstrument[instrument] || []);

  // ── Accordage (useMemo car dépend de activeBrick qui peut être un objet stable) ──
  const stringTuning = useMemo(
    () => getStringTuning(instrument, activeBrick),
    [instrument, activeBrick]
  );

  // ── Cordes (ordre visuel : inversé pour l'affichage de haut en bas) ──
  const strings = useMemo(
    () => stringTuning.slice().reverse(),
    [stringTuning]
  );

  // VMU-200 — the cells this neck draws for the current shape, in the neck's
  // own string indexing (the same `strings` order Fretboard renders and
  // fingeringLogic builds). It is what placeNearShape measures against; empty
  // for a scale box or no fingering.
  const shapeCells = useMemo(
    () => shapeCellsFromFingering(fingering, strings),
    [fingering, strings]
  );

  // ── Largeurs des cases (22 frets pour les deux instruments) ──
  const fretWidths = useMemo(() => getFretWidths(numFrets), [numFrets]);

  // ── Template CSS (dépend des largeurs, lui-même stable) ──
  const fretboardGridTemplate = useMemo(
    () => getFretboardGridTemplate(fretWidths),
    [fretWidths]
  );

  // ── Chemin actif (gamme/mode en mode dictionnaire) ──
  const activePath = useMemo(
    () =>
      calcActivePath({
        contextualScaleAbsoluteValues,
        dictType,
        lastClickedContext,
        instrument,
        strings,
        numFrets,
      }),
    [contextualScaleAbsoluteValues, dictType, lastClickedContext, instrument, strings, numFrets]
  );

  // ── Données de barré ──
  const barreData = useMemo(() => {
    const actualMap = fingering?.fingeringMap || fingering;
    return extractBarreData(actualMap, dictType);
  }, [fingering, dictType]);

  return {
    // Données de rendu du manche
    strings,
    fretWidths,
    fretboardGridTemplate,
    activePath,
    barreData,
    numFrets,

    // Données de note / contexte
    activeNotes,
    fingering,
    shapeCells,
    isOutOfRange,
    dictType,
    notation,
    isLoopRunning,

    // Props transmises telles quelles au composant (pour computeFretMetadata)
    rootValue,
    targetValues,
    fretboardZone,
    onNoteClick,
    currentlyPlayingNotes,
    contextualScaleAbsoluteValues,
    lastClickedContext,
    singlePlayContext,
    showFingering,
    showFingerNumbers,
    showDegrees,
    scaleAnchor,
    appMode,
  };
}
