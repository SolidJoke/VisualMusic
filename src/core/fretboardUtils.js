/**
 * Pure logic for the Fretboard component.
 * Decouples computation from the React view.
 */

import { NOTES } from "./theory";
import { FINGER_LABELS } from "./fingeringLogic";
import { logPlayingMismatch } from "./debugScale";
import { TUNINGS } from "./tunings";
import { getRoleForDegreeLabel, getChordIntervalLabel } from "./harmonyEngine";
import { placeNearShape } from "./loopNotePlace";
import { labelModeOf, degreeLabel, resolveNoteLabel, LABEL_MODE_FINGERS } from "./labelRule";

/**
 * Calculates the width of each fret in a logarithmic progression (Rule of 18).
 * @param {number} numFrets 
 * @returns {number[]} array of relative widths
 */
export function getFretWidths(numFrets) {
  const widths = [];
  let L = 100;
  const R = 17.817;
  for (let i = 1; i <= numFrets; i++) {
    let w = L / R;
    widths.push(w);
    L -= w;
  }
  return widths;
}

/**
 * Calculates the absolute horizontal position (0-100) of a fret line.
 * @param {number} fret 
 * @param {number[]} widths 
 * @returns {number} position in relative units
 */
export function getFretX(fret, widths) {
  if (fret <= 0) return 0;
  let x = 40; // Base offset for nut (approximate or based on grid)
  // In our CSS grid, the first column is 40px fixed-ish.
  // This is tricky because the grid uses 'fr' units.
  // For pixel-accurate barre markers, we might need a different approach.
  // But for now, let's provide a consistent logic.
  return x + widths.slice(0, fret).reduce((a, b) => a + b, 0);
}

/**
 * Computes all metadata for a single fret on a single string.
 */
function resolveActiveState({ activeNotes, dictType, fingering }, noteValue, absoluteValue, isDictionaryMode) {
  const activeNote = activeNotes.find((n) => {
    const isScale = dictType && dictType.includes('scale');
    const isChord = dictType && dictType.includes('chord');

    if (isDictionaryMode) {
      if (isScale) {
        return (n.value % 12) === (noteValue % 12);
      }
      if (isChord && !fingering?.fingeringMap) {
        return (n.value % 12) === (noteValue % 12);
      }
    }
    
    // Strict absolute matching
    if (n.absoluteValue !== undefined && n.absoluteValue === absoluteValue) return true;
    return false;
  });
  return { isActive: !!activeNote, activeNote };
}

function resolvePlayingState({ currentlyPlayingNotes, singlePlayContext, shapeCells, tuning, numFrets }, stringIndex, fret, absoluteValue, instrument) {
  let isPlaying = false;
  let isPlayingOutside = false;
  let isPlayingMelody = false;
  const hasInstrumentCoordinates = currentlyPlayingNotes.some(
    n => typeof n === 'object' && n !== null && n.instrument === instrument
  );

  for (const n of currentlyPlayingNotes) {
    if (typeof n === 'object' && n !== null) {
      // VMU-264: the « Mélodie » row's note (tagged "melody") is lit on any
      // neck that can sound it, at the ONE cell placeNearShape names, with its
      // own mark (isPlayingMelody) — never the chord's fill nor the bass's
      // ring. A pitch the neck cannot play (the bass neck, an octave 5 note)
      // or a neck with no shape drawn lights nothing.
      if (n.instrument === 'melody') {
        const place = placeNearShape({ pitch: n.absoluteValue, shapeCells, tuning, numFrets });
        if (place && place.stringIndex === stringIndex && place.fret === fret) isPlayingMelody = true;
        continue;
      }
      // VMU-200: the Studio loop's melodic notes are tagged with the bass and
      // ask to be placed near the chord shape the neck draws. The oracle
      // (core/loopNotePlace.js) names the ONE cell: a cell of the shape is
      // the ordinary playing look, any other cell a ring (isPlayingOutside).
      // An unresolvable note (no shape, or no playable cell) falls through to
      // the tagged-no-place rule below — today's "every place" behaviour.
      if (n.nearShape && n.instrument === instrument) {
        const place = placeNearShape({ pitch: n.absoluteValue, shapeCells, tuning, numFrets });
        if (place) {
          if (place.stringIndex === stringIndex && place.fret === fret) {
            if (place.inShape) isPlaying = true;
            else isPlayingOutside = true;
          }
          continue;
        }
      }
      if (n.absoluteValue === absoluteValue && n.stringIndex === stringIndex && n.fret === fret) {
        if (!n.instrument || n.instrument === instrument) {
          isPlaying = true;
          break;
        }
      }
      // VMU-180: a pitch tagged with this neck's instrument but with no place
      // (a single note played by the guitar: its realization has none) lights
      // every place of that pitch on this neck, as the bare pitch did, without
      // being a bare pitch the piano would flash as its own.
      if (n.absoluteValue === absoluteValue && n.instrument === instrument && n.stringIndex === undefined && n.fret === undefined) {
        isPlaying = true;
        break;
      }
    } else if (n === absoluteValue && !hasInstrumentCoordinates) {
      isPlaying = true;
      break;
    }
  }

  if (isPlaying && singlePlayContext?.instrument === instrument) {
    isPlaying = singlePlayContext.stringIndex === stringIndex && singlePlayContext.fret === fret;
  }
  return { isPlaying, isPlayingOutside, isPlayingMelody };
}

function resolveVoicingMask({ fingering, currentlyPlayingNotes, showFingering, appMode }, stringIndex, fret, absoluteValue, instrument, isActiveIn, isPlayingIn) {
  let isActive = isActiveIn;
  let isPlaying = isPlayingIn;
  let actualFingering = null;
  let isOutOfBox = false;

  if (fingering?.scaleFrets) {
    const inPosition = fingering.scaleFrets.some(sf => sf.stringIndex === stringIndex && sf.fret === fret);
    if (isActive && !inPosition) {
      isActive = false;  // masquage total, pas juste grisé
    }
    if (isPlaying && !inPosition) {
      const isSpecificallyTargeted = currentlyPlayingNotes.some(n =>
        typeof n === 'object' && n !== null && n.stringIndex === stringIndex && n.fret === fret
      );
      if (!isSpecificallyTargeted) {
        logPlayingMismatch(stringIndex, fret, absoluteValue, currentlyPlayingNotes);
        isPlaying = false;
      }
    }
  } else {
    const fingeringMap = fingering?.fingeringMap || fingering;
    actualFingering = fingeringMap?.[stringIndex];
    
    const isVoicingMaskActive = (instrument === "guitar" || instrument === "bass") && 
      (showFingering || appMode === "dictionary") && 
      fingering && 
      (fingeringMap && Object.keys(fingeringMap).length > 0);

    if (isVoicingMaskActive) {
      let isPartOfVoicing = false;
      if (actualFingering) {
        if (actualFingering.status === 'open' && fret === 0) {
          isPartOfVoicing = true;
        } else if (actualFingering.status === 'played' && actualFingering.fret === fret) {
          isPartOfVoicing = true;
        } else if (actualFingering.status === 'muted') {
          isPartOfVoicing = false;
        } else {
          let finger = actualFingering[fret];
          if (finger === undefined && actualFingering.fret === fret) finger = actualFingering.finger;
          isPartOfVoicing = finger !== undefined && finger !== 'X';
        }
      }
      isActive = isPartOfVoicing;
      
      if (isPlaying && !isPartOfVoicing) {
        const isSpecificallyTargeted = currentlyPlayingNotes.some(n => 
          typeof n === 'object' && n !== null && n.stringIndex === stringIndex && n.fret === fret
        );
        if (!isSpecificallyTargeted) isPlaying = false;
      }
    }
  }
  return { isActive, isPlaying, actualFingering, isOutOfBox };
}

function resolveScaleAnchorMask({ scaleAnchor }, fret, instrument, isActiveIn, isScaleMode) {
  let isActive = isActiveIn;
  let isOutOfBoxFromAnchor = false;
  if (isScaleMode && scaleAnchor && (instrument === "guitar" || instrument === "bass")) {
    const isWithinBox = fret >= scaleAnchor.fret - 1 && fret <= scaleAnchor.fret + 4;
    if (!isWithinBox) {
      isActive = false;          // masquage total hors box
      isOutOfBoxFromAnchor = true;
    }
  }
  return { isActive, isOutOfBoxFromAnchor };
}

function resolveRoleAndLabel(params, stringIndex, fret, noteValue, absoluteValue, isActive, isPlaying, activeNote, isScaleMode, noteInfo, actualFingering, isOutOfBox) {
  const { contextualScaleAbsoluteValues, activePath, rootValue, targetValues = [], showFingerNumbers, showDegrees, notation } = params;
  let roleClass = "";
  let orderToDisplay = null;
  let isSubtle = isOutOfBox || false;
  let isTargetNote = false;

  const hasContextualScale = contextualScaleAbsoluteValues?.length > 0;
  const hasPath = activePath?.length > 0;

  if (hasContextualScale) {
    const ctxNote = contextualScaleAbsoluteValues.find(n => n.absoluteValue === absoluteValue);
    if (ctxNote) {
      if (hasPath && isScaleMode) {
        const inPath = activePath.find(p => p.stringIndex === stringIndex && p.fret === fret);
        if (inPath) orderToDisplay = ctxNote.order;
      } else {
        orderToDisplay = ctxNote.order;
      }
    }
  } else if (isScaleMode) {
    if (isActive) {
      const interval = (noteValue - rootValue + 12) % 12;
      if (interval === 0) orderToDisplay = "1";
    }
  } else if (isActive && activeNote?.order) {
    orderToDisplay = activeNote.order;
  }

  if (isActive || isPlaying) {
    if (targetValues.includes(noteValue)) {
      roleClass = "role-target";
      isTargetNote = true;
    } else if (orderToDisplay) {
      // Degree label ("1", "b3", "3", "5"...) -> role, single rule (VMU-146)
      roleClass = `role-${getRoleForDegreeLabel(orderToDisplay)}`;
    } else if (!isScaleMode) {
      // VMU-160: no order was found — e.g. a guitar/bass fingering fretted
      // in a register the theoretical realization never named, so its
      // absolute pitch never matched an activeNote above (resolveActiveState
      // only falls back to a pitch-class match for a chord WITHOUT a
      // fingering; with one, every note here goes through strict absolute
      // matching). Read the degree from the raw interval with the SAME rule
      // the "order found" branch above uses (getChordIntervalLabel +
      // getRoleForDegreeLabel), instead of the separate root/third/fifth-
      // only check this used to fall back to — that check had no notion of
      // a seventh or a ninth, so it read any of them as "role-scale" while
      // a peer that DID find an order read "role-extension" for the exact
      // same degree (Sol#m7's b7, this ticket).
      const interval = (noteValue - rootValue + 12) % 12;
      const label = getChordIntervalLabel(-1, interval);
      roleClass = `role-${getRoleForDegreeLabel(label)}`;
    } else {
      // Scale mode, non-root degree: unchanged — a scale note that isn't
      // the root/third/fifth interval stays "role-scale" (the hollow scale
      // dot), not the chord "role-extension" violet. Out of VMU-160's scope
      // (display only, "rien d'autre... ni la mise en page").
      const interval = (noteValue - rootValue + 12) % 12;
      if (interval === 0) roleClass = "role-root";
      else if (interval === 3 || interval === 4) roleClass = "role-third";
      else if (interval === 7) roleClass = "role-fifth";
      else roleClass = isActive ? "role-scale" : "role-extension";
    }
  }

  // VMU-155: ONE label rule (core/labelRule.js). Names mode: the note name,
  // never a degree (a chord tone used to read "1"/"3"/"5" here by itself, a
  // scale's root "1"). Degrees mode: the degree only. Finger numbers (1-4) only
  // when showFingerNumbers is on and the chord has one for this cell — a state
  // separate from showFingering, which keeps gating the voicing mask above and
  // the position selector (InstrumentView.jsx) exactly as before; without a
  // finger the cell reads its note name.
  const mode = labelModeOf({ showDegrees, showFingerNumbers });
  let finger = null;
  if (mode === LABEL_MODE_FINGERS && !isScaleMode && actualFingering) {
    let fingerNum = null;
    if (actualFingering.status === 'played' && actualFingering.fret === fret) {
      fingerNum = actualFingering.finger;
    } else if (actualFingering[fret] !== undefined) {
      fingerNum = actualFingering[fret];
    }
    if (fingerNum) finger = FINGER_LABELS.numeric[fingerNum] ?? fingerNum;
  }
  const degree = degreeLabel({
    semitone: noteValue - rootValue,
    isScale: isScaleMode,
    order: activeNote?.order,
  });
  const label = resolveNoteLabel({ mode, notation, noteInfo, degree, finger });

  return { roleClass, orderToDisplay, isSubtle, isTargetNote, label };
}

/**
 * Resolves the single "is this string played, muted, or open" status for one
 * string of the current fingering — the one rule both Fretboard.jsx's
 * status row and computeFretMetadata below read, for guitar and bass alike
 * (VMU-154 decision #1: no second, component-local reading of the same
 * data).
 *
 * `fingering` here is the useMusicEngine "V2" shape (`toV2()`, useMusicEngine.js):
 * `{ [stringIndex]: { fret, status: 'muted'|'open'|'played', finger? } }`.
 * Guitar and bass populate it differently — guitar marks an open string
 * with `status: 'open'`; bass never does (its raw shapes have no open-string
 * marker), so an open bass string surfaces as `status: 'played', fret: 0`.
 * Both mean the same thing to a player, so `fret === 0` is treated as open
 * regardless of which literal status string produced it. Legacy branches
 * below (X/O keys, numeric fret keys) are kept for any raw V1 map that
 * reaches this function directly, pre-toV2.
 */
export function resolveStringStatus(fingering, stringIndex) {
  const actualFingeringMap = fingering?.fingeringMap || (fingering && !fingering.isScaleBox ? fingering : null);
  if (!actualFingeringMap) return null;
  const stringData = actualFingeringMap[stringIndex];
  if (!stringData) return null;

  if (stringData.status === 'muted') return 'muted';
  if (stringData.status === 'open') return 'open';
  if (stringData.status === 'played') return stringData.fret === 0 ? 'open' : 'played';
  if (stringData.status) return stringData.status;
  if (stringData['X'] === true || stringData.finger === 'X') return 'muted';
  if (stringData[0] === 'O' || stringData.finger === 'O') return 'open';
  if (Object.keys(stringData).some(k => !isNaN(parseInt(k, 10)))) return 'played';
  return null;
}

/**
 * Computes all metadata for a single fret on a single string.
 */
export function computeFretMetadata(params) {
  const { stringIndex, fret, openStringAbsValue, dictType, instrument } = params;
  const absoluteValue = openStringAbsValue + fret;
  const noteValue = absoluteValue % 12;
  const noteInfo = NOTES[noteValue] || { us: '?', eu: '?', value: noteValue };
  
  const isDictionaryMode = params.appMode === "dictionary";
  const isScaleMode = dictType?.includes("scale");

  // 1. Basic active state
  const { isActive: initialIsActive, activeNote } = resolveActiveState(params, noteValue, absoluteValue, isDictionaryMode);

  // 2. Playing state
  const { isPlaying: initialIsPlaying, isPlayingOutside, isPlayingMelody } = resolvePlayingState(params, stringIndex, fret, absoluteValue, instrument);

  // 3. Voicing Masking
  const voicingRes = resolveVoicingMask(params, stringIndex, fret, absoluteValue, instrument, initialIsActive, initialIsPlaying);
  let isActive = voicingRes.isActive;
  let isPlaying = voicingRes.isPlaying;
  const actualFingering = voicingRes.actualFingering;

  // 3.5 Scale Anchor Masking
  const anchorRes = resolveScaleAnchorMask(params, fret, instrument, isActive, isScaleMode);
  isActive = anchorRes.isActive;
  const isOutOfBox = voicingRes.isOutOfBox || anchorRes.isOutOfBoxFromAnchor;

  // 4. Role & Labels
  const roleRes = resolveRoleAndLabel(params, stringIndex, fret, noteValue, absoluteValue, isActive, isPlaying, activeNote, isScaleMode, noteInfo, actualFingering, isOutOfBox);

  return {
    absoluteValue,
    noteValue,
    noteName: noteInfo[params.notation],
    isActive,
    isPlaying,
    isPlayingOutside,
    isPlayingMelody,
    isSubtle: roleRes.isSubtle,
    roleClass: roleRes.roleClass,
    label: roleRes.label,
    isTargetNote: roleRes.isTargetNote,
    noteInfo,
    stringStatus: resolveStringStatus(params.fingering, stringIndex)
  };
}

// ─── Fonctions extraites de Fretboard.jsx (refactoring A.1.3) ────────────────

/**
 * Déduit l'accordage actif en fonction de l'instrument et du brick actif.
 * @param {string} instrument - "guitar" | "bass"
 * @param {object|null} activeBrick - brick actif du contexte musical
 * @returns {string[]} tableau de noms de corde (accordage), graves d'abord
 */
export function getStringTuning(instrument, activeBrick) {
  if (instrument === "bass") {
    return activeBrick?.bassStrings || TUNINGS.BASS_STANDARD;
  }
  return activeBrick?.guitarStrings || TUNINGS.GUITAR_STANDARD;
}

/**
 * Génère la valeur CSS `grid-template-columns` logarithmique pour le fretboard.
 * La première colonne est fixe (corde à vide), les suivantes suivent la règle de 18.
 * @param {number[]} fretWidths - tableau de largeurs relatives (issu de getFretWidths)
 * @returns {string} valeur CSS `grid-template-columns`
 */
export function getFretboardGridTemplate(fretWidths) {
  const cols = ["minmax(40px, 0.5fr)"];
  fretWidths.forEach(w => cols.push(`${w.toFixed(4)}fr`));
  return cols.join(" ");
}

/**
 * Détecte les données de barré à partir d'un fingeringMap.
 * Supporte le format V2 ({ fret, finger, status }) et le format Legacy ({ [fret]: finger }).
 * N'est actif que pour les types dictionnaire non-gamme.
 * @param {object|null} fingeringMap - map de doigté par corde
 * @param {string|null} dictType - type de dictionnaire courant
 * @returns {Array<{fret: number, minVisual: number, maxVisual: number}>}
 */
export function extractBarreData(fingeringMap, dictType) {
  if (!fingeringMap || dictType?.includes('scale')) return [];

  const fretFingerOneVisual = {};

  Object.entries(fingeringMap).forEach(([strIdxStr, stringData]) => {
    const visualIdx = parseInt(strIdxStr, 10);
    if (!stringData) return;

    // Format V2 : { fret, finger, status }
    if (stringData.status === 'played' && stringData.finger === 1) {
      const fret = stringData.fret;
      if (fret > 0) {
        if (!fretFingerOneVisual[fret]) fretFingerOneVisual[fret] = [];
        fretFingerOneVisual[fret].push(visualIdx);
      }
    }
    // Format Legacy : { [fret]: finger }
    else if (typeof stringData === 'object' && !stringData.status) {
      Object.entries(stringData).forEach(([fretStr, finger]) => {
        const fret = parseInt(fretStr, 10);
        if (!isNaN(fret) && fret > 0 && finger === 1) {
          if (!fretFingerOneVisual[fret]) fretFingerOneVisual[fret] = [];
          fretFingerOneVisual[fret].push(visualIdx);
        }
      });
    }
  });

  return Object.entries(fretFingerOneVisual)
    .filter(([_, indices]) => indices.length >= 2)
    .map(([fret, indices]) => ({
      fret: parseInt(fret, 10),
      minVisual: Math.min(...indices),
      maxVisual: Math.max(...indices),
    }));
}
