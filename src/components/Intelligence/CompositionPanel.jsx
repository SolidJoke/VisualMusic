import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { EuclideanCircle } from "./EuclideanCircle";
import { PhasingVisualizer } from "./PhasingVisualizer";
import PolyrhythmAlgebraPanel from "./PolyrhythmAlgebraPanel";
import { balanceWordFor } from "./balanceWord";
import SectionTitle from "./SectionTitle";
import HelpButton from "./HelpButton";
import ExportTargetPanel from "./ExportTargetPanel";
import { translations } from "../../i18n/translations";

import {
  generateEuclideanRhythm,
  EUCLIDEAN_PRESETS,
  isSelfComplementary,
  generateIsorhythm,
  forcedRealignment,
  isBalanced,
  generateBalancedRhythm,
  lcm,
  rotate,
} from "../../core/compositionEngine";
import { MAX_STEPS } from "../../core/timeline";
import { PHASING_EVERY_CHOICES, driftCopy, driftOffsetAtStep } from "../../core/phasingDrift";
import { loopLengthForCycle } from "../../core/loopWindow";
import { DEGREES, degreePitch } from "../../audio/degreePitch";
import "./CompositionPanel.css";

/* Grey stacked rhythms are told apart by their stroke, never by track colours. */
const VOICE_DASH = ["", "10 6", "2 6", "12 5 2 5", "18 6"];

/* The track colour tokens, addressed statically so the CSS-variable scan can
   see each --seq-* name (a dynamic template would read as an undefined
   "--seq-"). */
const SEQ_TOKEN = {
  Kick: "var(--seq-kick)",
  Snare: "var(--seq-snare)",
  Hat: "var(--seq-hat)",
  Bass: "var(--seq-bass)",
  Melody: "var(--seq-melody)",
  Chords: "var(--seq-chords)",
};

/* VMU-258: the destinations that play pitches (the degree pills are live). */
const PITCHED_TARGETS = ["Bass", "Melody"];

/* A small circle showing the preset's pattern (the "mini-cercle"). */
function MiniCircle({ n, k, size = 22 }) {
  const c = size / 2;
  const r = size / 2 - 3;
  const pat = useMemo(() => generateEuclideanRhythm(n, k, 0).pattern, [n, k]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="mini-circle">
      <circle cx={c} cy={c} r={r} className="mini-ring" />
      {pat.map((v, i) =>
        v ? (
          <circle
            key={i}
            cx={c + r * Math.sin((2 * Math.PI * i) / n)}
            cy={c - r * Math.cos((2 * Math.PI * i) / n)}
            r={2.6}
            className="mini-hit"
          />
        ) : null
      )}
    </svg>
  );
}

/**
 * CompositionPanel Component — variant B, "la phrase" (VMU-195-B).
 * The three sliders become one sentence whose numbers are set with − / +;
 * the circle becomes a wheel under a fixed marker; the preset dropdown becomes
 * "Essayer :" pills; the composer tools become four recipes; the footer says
 * "↺ Rythme du style · Envoyer maintenant · ● en direct sur …".
 */
export default function CompositionPanel({
  setSuggestedBassTrack,
  setCustomRhythm,
  setCustomDrums,
  // VMU-258: the « Mélodie » row's writer (useStudioMode customMelody). Absent
  // (a caller without the row) = the « Mélodie » destination writes nothing.
  setCustomMelody,
  // VMU-225: told the circle (one turn: its hits, its length) whenever it
  // changes — the melody proposal's « du cercle » rhythm. Absent = nobody asks.
  onCircle,
  currentStep = -1,
  txt: txtProp = {},
  hideTitle = false,
  isPlaying = false,
  togglePlayback,
  // VMU-213 (part 2): a DOM node to render "Pour aller plus loin" into (A′'s
  // recipes column). When set, the section is portaled there and open by
  // default; when absent (the classic Modal and every existing test), nothing
  // changes: the section stays inline, folded by default.
  advancedContainer = null,
  // VMU-214: called after a send so the sequencers show the whole loop.
  onSendView,
}) {
  // A language that lacks a word falls back on the English table.
  const txt = { ...translations.en.comp, ...txtProp };

  // 1. Math State — unchanged: the recipes (gradual shift, melody, bar fit,
  // layering) stay folded, their state lives here so folding never switches
  // one off.
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [subdivisions, setSubdivisions] = useState(16);
  const [pulses, setPulses] = useState(5);
  const [rotation, setRotation] = useState(0);
  const [showComplement, setShowComplement] = useState(true);
  const [showPhasing, setShowPhasing] = useState(false);
  const [phasingOffset, setPhasingOffset] = useState(0);
  // VMU-211: the copy slips one case every N turns (0 = Off, the fixed copy).
  const [phasingEvery, setPhasingEvery] = useState(0);
  const [phasingCopyTarget, setPhasingCopyTarget] = useState("Snare");
  const [showIsorhythm, setShowIsorhythm] = useState(false);
  // VMU-257: the melody's notes are degrees of the chord they fall on.
  const [isorhythmDegrees, setIsorhythmDegrees] = useState([1, 3, 5, 7]);
  const [degreePickerOpen, setDegreePickerOpen] = useState(false);
  const [showRealignment, setShowRealignment] = useState(false);
  const [realignmentBoundary, setRealignmentBoundary] = useState(16);
  const [selectedPreset, setSelectedPreset] = useState("");
  const [showPolyrhythm, setShowPolyrhythm] = useState(false);
  const [polyOps, setPolyOps] = useState([
    { k: 3, offset: 0, op: '+' },
    { k: 4, offset: 0, op: '+' },
  ]);

  // 2. Export Destination State
  const [exportTarget, setExportTarget] = useState("Kick");
  const [showExportSuccess, setShowExportSuccess] = useState(false);
  // VMU-258: « Une mélodie qui tourne » defaults to the « Mélodie » row. When
  // turning it on moves the phrase off a drum or the chords, the destination
  // it left is kept here, and given back when the recipe is turned off.
  const isoLeftTarget = useRef(/** @type {string|null} */ (null));
  const pitched = PITCHED_TARGETS.includes(exportTarget);

  // Keep pulses and rotation bound to subdivisions.
  useEffect(() => {
    if (pulses > subdivisions) {
      setPulses(subdivisions);
    }
    if (rotation >= subdivisions) {
      setRotation(0);
    }
  }, [subdivisions]);

  // VMU-213 (part 2): portaled into the A′ recipes column, the recipes are open
  // by default (the toggle stays so they can be folded). The container arrives
  // a render after the mount (a callback ref into the parent's state), so the
  // effect opens them once it is there.
  useEffect(() => {
    if (advancedContainer) setAdvancedOpen(true);
  }, [advancedContainer]);

  // The phrase's − / + : one number each, clamped, and a manual change leaves
  // the "Essayer" pills (back to "mon rythme").
  const stepN = (delta) => {
    setSelectedPreset("");
    setSubdivisions(Math.max(2, Math.min(32, subdivisions + delta)));
  };
  const stepK = (delta) => {
    setSelectedPreset("");
    setPulses(Math.max(1, Math.min(subdivisions, pulses + delta)));
  };
  const stepR = (delta) => {
    setSelectedPreset("");
    setRotation(Math.max(0, Math.min(subdivisions - 1, rotation + delta)));
  };

  // Handle Preset selection (the "Essayer :" pills).
  const handlePresetChange = (presetKey) => {
    setSelectedPreset(presetKey);
    if (presetKey && EUCLIDEAN_PRESETS[presetKey]) {
      const { n, k, r } = EUCLIDEAN_PRESETS[presetKey];
      setSubdivisions(n);
      setPulses(k);
      setRotation(r || 0);
    }
  };

  // Generate pattern dynamically
  const rhythmResult = useMemo(() => {
    return generateEuclideanRhythm(subdivisions, pulses, rotation);
  }, [subdivisions, pulses, rotation]);

  const { pattern, indices } = rhythmResult;

  // VMU-225: the circle as the melody proposal reads it (the Studio keeps the
  // same object while the circle does not change).
  useEffect(() => {
    onCircle?.({ activeSteps: indices, cycleLength: subdivisions });
  }, [onCircle, indices, subdivisions]);

  const isorhythmResult = useMemo(() => {
    if (!showIsorhythm) return null;
    return generateIsorhythm(pattern, isorhythmDegrees);
  }, [showIsorhythm, pattern, isorhythmDegrees]);

  const realignedPattern = useMemo(() => {
    if (!showRealignment) return null;
    return forcedRealignment(pattern, realignmentBoundary);
  }, [showRealignment, pattern, realignmentBoundary]);

  const polyrhythmResult = useMemo(() => {
    if (!showPolyrhythm) return null;
    return generateBalancedRhythm(subdivisions, polyOps);
  }, [showPolyrhythm, subdivisions, polyOps]);

  const balanceInfo = useMemo(() => {
    if (!showPolyrhythm || !polyrhythmResult) return null;
    return isBalanced(polyrhythmResult.pattern);
  }, [showPolyrhythm, polyrhythmResult]);

  const balanceWord = useMemo(() => {
    if (!balanceInfo) return null;
    return balanceWordFor(balanceInfo.offset, {
      even: txt.balanceEven,
      almost: txt.balanceAlmost,
      tilted: txt.balanceTilted,
    });
  }, [balanceInfo, txt]);

  // The active mode's whole cycle, in steps: what handleExport sends and what
  // the loop window is derived from (VMU-214). Without a mode, the phrase's own
  // circle (one measure) is the cycle.
  const currentCycleLength = useMemo(() => {
    if (showIsorhythm && isorhythmResult) return isorhythmResult.sequence.length;
    if (showRealignment && realignedPattern) return realignedPattern.length;
    if (showPolyrhythm && polyrhythmResult) return polyrhythmResult.pattern.length;
    return subdivisions;
  }, [showIsorhythm, isorhythmResult, showRealignment, realignedPattern, showPolyrhythm, polyrhythmResult, subdivisions]);

  // The melody laid on the rhythm returns to its start after this many turns
  // of the rhythm: LCM(hits, notes) / hits.
  const isoTurns = useMemo(() => {
    if (!isorhythmResult || isorhythmResult.pulses === 0) return 1;
    return lcm(isorhythmResult.pulses, isorhythmResult.colorLength) / isorhythmResult.pulses;
  }, [isorhythmResult]);

  // The wheel always shows the ACTIVE mode's whole pattern.
  const displayPattern = useMemo(() => {
    if (showPolyrhythm && polyrhythmResult) return polyrhythmResult.pattern;
    if (showRealignment && realignedPattern) return realignedPattern;
    return pattern;
  }, [showPolyrhythm, polyrhythmResult, showRealignment, realignedPattern, pattern]);

  // VMU-211: the copy, laid out in advance on its whole cycle. It is what
  // handleExport sends AND what the wheel and the grid read (one source).
  const phasingCopy = useMemo(
    () => (showPhasing ? driftCopy(pattern, phasingOffset, phasingEvery) : null),
    [showPhasing, pattern, phasingOffset, phasingEvery],
  );
  // The copy's offset at the loop step now playing (the start offset when idle).
  const copyOffset = phasingCopy
    ? driftOffsetAtStep(
        { subdivisions, start: phasingOffset, every: phasingEvery, cycleLength: phasingCopy.cycleLength },
        currentStep,
      )
    : phasingOffset;

  const extraPolygons = useMemo(() => {
    if (showPhasing) {
      // The wheel draws the copy as a grey, dashed shape: what is heard.
      const copyHits = rotate(pattern, copyOffset).flatMap((val, idx) => (val === 1 ? [idx] : []));
      return [{ indices: copyHits, dash: "10 6" }];
    }
    if (!showPolyrhythm || !polyrhythmResult) return [];
    return polyrhythmResult.polygons.map((poly, idx) => ({
      indices: poly.indices,
      dash: poly.op === '-' ? '2 6' : VOICE_DASH[idx % VOICE_DASH.length],
    }));
  }, [showPhasing, pattern, copyOffset, showPolyrhythm, polyrhythmResult]);

  const targetToken = SEQ_TOKEN[exportTarget] || SEQ_TOKEN.Kick;

  const activeStep = currentStep;

  const isSelfComp = useMemo(() => {
    return isSelfComplementary(pattern);
  }, [pattern]);

  // The phrase's instrument ("joués par"): when it moves onto the copy's drum,
  // the copy moves to the default rule's drum (Snare, or Kick when the phrase
  // is on Snare), so the two voices never share one drum.
  const handleExportTargetChange = (e) => {
    const next = e.target.value;
    setExportTarget(next);
    if (phasingCopyTarget === next) {
      setPhasingCopyTarget(next === "Snare" ? "Kick" : "Snare");
    }
  };

  // The copy's drum ("la copie jouée par"): the old drum returns to the style's
  // rhythm; the new one receives the copy (handleExport follows, via the live
  // export signature).
  const handleCopyTargetChange = (e) => {
    const next = e.target.value;
    if (next !== phasingCopyTarget) {
      setCustomDrums((prev) => {
        const drums = prev ? { ...prev } : {};
        delete drums[phasingCopyTarget];
        return drums;
      });
      setPhasingCopyTarget(next);
    }
  };

  // Export to Sequencer Action (now called automatically). VMU-208: the circle
  // is exported WHOLE with its cycle length.
  const handleExport = () => {
    let activeStepsToExport = [];
    let pitchStepsToExport = {};
    const cycleLength = currentCycleLength;

    if (showIsorhythm && isorhythmResult) {
      isorhythmResult.sequence.forEach((note, idx) => {
        if (note) {
          activeStepsToExport.push(idx);
          pitchStepsToExport[idx] = degreePitch(note);
        }
      });
    } else if (showRealignment && realignedPattern) {
      realignedPattern.forEach((val, idx) => {
        if (val === 1) {
          activeStepsToExport.push(idx);
          pitchStepsToExport[idx] = "R";
        }
      });
    } else if (showPolyrhythm && polyrhythmResult) {
      polyrhythmResult.pattern.forEach((val, idx) => {
        if (val === 1) {
          activeStepsToExport.push(idx);
          pitchStepsToExport[idx] = "R";
        }
      });
    } else {
      activeStepsToExport = indices;
      activeStepsToExport.forEach((step) => {
        pitchStepsToExport[step] = "R";
      });
    }

    // VMU-195-E: the phasing copy sounds on its own drum (owner's decision
    // 2026-11-05) — the same loop shifted by the offset, the second voice the
    // visualizer draws.
    // VMU-211: with "Glisse toute seule" the copy is its whole drift (see
    // core/phasingDrift.js); Off gives the fixed copy, one circle long.
    const phasingCopySteps = phasingCopy ? phasingCopy.activeSteps : null;
    const phasingCopyCycle = phasingCopy ? phasingCopy.cycleLength : subdivisions;

    if (exportTarget === "Melody") {
      // VMU-258: the « Mélodie » row plays degrees of the chord; a plain hit
      // (no recipe's pitch) is the chord's root, degree 1.
      const melodyPitches = {};
      for (const [step, pitch] of Object.entries(pitchStepsToExport)) {
        melodyPitches[step] = pitch === "R" ? degreePitch(1) : pitch;
      }
      setCustomMelody?.({
        name: "Melody",
        activeSteps: activeStepsToExport,
        pitchSteps: melodyPitches,
        cycleLength,
      });
    } else if (exportTarget === "Bass") {
      setSuggestedBassTrack({
        name: "Bass",
        activeSteps: activeStepsToExport,
        pitchSteps: pitchStepsToExport,
        cycleLength,
        // VMU-257: the isorhythm's degrees are the notes; no leading tone is forced on the line.
        ...(showIsorhythm && isorhythmResult ? { leadingTone: false } : {}),
      });
    } else if (exportTarget === "Chords") {
      setCustomRhythm({ activeSteps: activeStepsToExport, cycleLength });
    } else {
      setCustomDrums(prev => {
        const drums = prev ? { ...prev } : {};
        drums[exportTarget] = { activeSteps: activeStepsToExport, cycleLength };
        if (phasingCopySteps) {
          drums[phasingCopyTarget] = { activeSteps: phasingCopySteps, cycleLength: phasingCopyCycle };
        }
        return drums;
      });
    }

    // The copy is a drum, so it still plays on its own drum when the phrase is
    // on the bass or the chords.
    if (phasingCopySteps && (exportTarget === "Bass" || exportTarget === "Melody" || exportTarget === "Chords")) {
      setCustomDrums(prev => {
        const drums = prev ? { ...prev } : {};
        drums[phasingCopyTarget] = { activeSteps: phasingCopySteps, cycleLength: phasingCopyCycle };
        return drums;
      });
    }

    setShowExportSuccess(true);
    // VMU-214: a send re-applies the sequencer view (whole loop, page 1).
    onSendView?.();
    setTimeout(() => setShowExportSuccess(false), 2000);
  };

  // Live export: follow the panel once the user has changed something (VMU-113).
  const exportSignature = JSON.stringify([
    exportTarget,
    pattern,
    showIsorhythm && isorhythmResult ? isorhythmResult.sequence : null,
    showRealignment && realignedPattern ? realignedPattern : null,
    showPolyrhythm && polyrhythmResult ? polyrhythmResult.pattern : null,
    showPhasing,
    phasingOffset,
    phasingEvery,
    phasingCopyTarget,
  ]);
  const openingSignature = useRef(exportSignature);
  const liveExportArmed = useRef(false);

  useEffect(() => {
    if (!liveExportArmed.current) {
      if (exportSignature === openingSignature.current) return;
      liveExportArmed.current = true;
    }
    handleExport();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportSignature]);

  const handleClearOverrides = () => {
    setSuggestedBassTrack(null);
    setCustomRhythm(null);
    setCustomDrums(null);
    setCustomMelody?.(null);
  };

  const anyMode = showPhasing || showIsorhythm || showRealignment || showPolyrhythm;

  // The four recipes, in order, with their one-line explanation.
  const RECIPES = [
    { id: "phasing", title: txt.recipePhase, say: txt.recipePhaseSay },
    { id: "iso", title: txt.recipeIso, say: txt.recipeIsoSay },
    { id: "mesh", title: txt.recipeMesh, say: txt.recipeMeshSay },
    { id: "poly", title: txt.recipePoly, say: txt.recipePolySay },
  ];

  const modeActive = { phasing: showPhasing, iso: showIsorhythm, mesh: showRealignment, poly: showPolyrhythm };

  // One recipe at a time (owner's decision, 2026-11-05): turning any recipe on
  // turns every other recipe off; turning one off leaves none on. The former
  // coexistences (poly with phasing / iso) stay as a possible future recipe,
  // VMU-210. handleExport's precedence can stay: it no longer meets two modes.
  const setMode = (id, on) => {
    const phasingWasOn = showPhasing;
    const isoWasOn = showIsorhythm;
    // VMU-258: « Une mélodie qui tourne » opens on the « Mélodie » row, so its
    // degree pills are live at once; a pitched destination already chosen
    // (the bass, the melody) is kept. Turned off, it gives the phrase back to
    // where it was and takes its line out of the row (the row returns empty),
    // the way turning phasing off takes its copy away.
    if (on && id === "iso" && !isoWasOn && !PITCHED_TARGETS.includes(exportTarget)) {
      isoLeftTarget.current = exportTarget;
      setExportTarget("Melody");
    } else if (isoWasOn && !(on && id === "iso") && isoLeftTarget.current) {
      if (exportTarget === "Melody") {
        setExportTarget(isoLeftTarget.current);
        setCustomMelody?.(null);
      }
      isoLeftTarget.current = null;
    }
    setShowPhasing(on && id === "phasing");
    setShowIsorhythm(on && id === "iso");
    setShowRealignment(on && id === "mesh");
    setShowPolyrhythm(on && id === "poly");
    // Turning phasing off (its own button, or another recipe taking its place)
    // removes the copy: its drum returns to the style's rhythm.
    if (phasingWasOn && !(on && id === "phasing")) {
      setCustomDrums(prev => {
        const drums = prev ? { ...prev } : {};
        delete drums[phasingCopyTarget];
        return drums;
      });
    }
  };

  const toggleMode = (id) => setMode(id, !modeActive[id]);

  // A − / + pair (44 × 44, Assistant gradient) around a value; the label's
  // help sentence rides as a tooltip.
  const Stepper = ({ id, label, help, value, min, max, onStep }) => (
    <span className="stp-grp" role="group" aria-label={label} title={help}>
      <button
        type="button"
        className="sbtn"
        data-testid={`comp-${id}-minus`}
        aria-label={`${label} −`}
        disabled={value <= min}
        onClick={() => onStep(-1)}
      >−</button>
      <span className="stp-val" data-testid={`comp-${id}-value`}>{value}</span>
      <button
        type="button"
        className="sbtn"
        data-testid={`comp-${id}-plus`}
        aria-label={`${label} +`}
        disabled={value >= max}
        onClick={() => onStep(1)}
      >+</button>
    </span>
  );

  // A slider with its plain-word title (kept for the recipes).
  const renderSlider = ({ id, label, min, max, value, onChange }) => (
    <div className="slider-group">
      <div className="section-head">
        <label className="slider-title" htmlFor={`comp-${id}`}>{label}</label>
        <span className="lcd-value">{value}</span>
      </div>
      <input
        id={`comp-${id}`}
        data-testid={`comp-slider-${id}`}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={onChange}
        className="retro-slider"
        style={/** @type {any} */ ({ "--value": `${max > min ? ((value - min) / (max - min)) * 100 : 0}%` })}
      />
    </div>
  );

  // "Pour aller plus loin" — the composers' tools. VMU-213 (part 2): when A′
  // hands a container (the recipes column), this whole section is portaled
  // there and open by default; without one (the classic Modal and every
  // existing test) it stays inline, folded by default.
  const advancedSection = (
        <div className="panel-section advanced-section">
          <SectionTitle id="advanced" name={txt.advanced} Tag="div" className="advanced-title" title={txt.helpAdvanced} help={txt.helpAdvanced} helpLabel={txt.help}>
            <button
              type="button"
              className="retro-btn advanced-toggle"
              data-testid="comp-advanced-toggle"
              aria-expanded={advancedOpen}
              aria-controls="comp-advanced"
              onClick={() => setAdvancedOpen((v) => !v)}
            >
              <span aria-hidden="true">{advancedOpen ? "▾" : "▸"}</span> {txt.advanced}
              {anyMode && !advancedOpen && (
                <span className="advanced-on" data-testid="comp-advanced-active"> {txt.advancedOn}</span>
              )}
            </button>
          </SectionTitle>

          {advancedOpen && (
            <div id="comp-advanced" data-testid="comp-advanced" className="advanced-body">
              <div className="recipes">
                {RECIPES.map(({ id, title, say }) => (
                  <button
                    key={id}
                    type="button"
                    className="recipe-btn"
                    data-testid={`comp-mode-${id}`}
                    aria-pressed={modeActive[id]}
                    onClick={() => toggleMode(id)}
                  >
                    <span className="recipe-text">
                      <b>{title}</b>
                      <small>{say}</small>
                    </span>
                  </button>
                ))}
              </div>

              {/* VMU-214: the cycle is longer than the loop's 8 measures. */}
              {currentCycleLength > MAX_STEPS && (
                <p className="cycle-cut-note" data-testid="comp-cycle-cut" role="status">
                  {typeof txt.cycleCut === "string"
                    ? txt.cycleCut.replace("{cycle}", currentCycleLength).replace("{loop}", MAX_STEPS)
                    : txt.cycleCut}
                </p>
              )}

              {showPhasing && (
                <div className="mode-panel phasing-section" data-testid="comp-phasing-section">
                  <p className="mode-say">{txt.recipePhaseSay}</p>
                  {renderSlider({ id: "shift", label: txt.phasingShift, min: 0, max: subdivisions - 1, value: phasingOffset, onChange: (e) => setPhasingOffset(parseInt(e.target.value, 10)) })}
                  <div className="retro-input-container">
                    <label className="input-label" htmlFor="comp-phasing-copy-target">{txt.phasingCopyTargetLabel}</label>
                    <select
                      id="comp-phasing-copy-target"
                      data-testid="comp-phasing-copy-target"
                      aria-label={txt.phasingCopyTargetLabel}
                      value={phasingCopyTarget}
                      onChange={handleCopyTargetChange}
                      className="retro-select"
                    >
                      {["Kick", "Snare", "Hat"]
                        .filter((drum) => drum !== exportTarget)
                        .map((drum) => (
                          <option key={drum} value={drum}>
                            {{ Kick: txt.kick, Snare: txt.snare, Hat: txt.hat }[drum]}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="retro-input-container">
                    <label className="input-label" htmlFor="comp-phasing-every">{txt.phasingEveryLabel}</label>
                    <select
                      id="comp-phasing-every"
                      data-testid="comp-phasing-every"
                      aria-label={txt.phasingEveryLabel}
                      title={txt.phasingEveryHelp}
                      value={phasingEvery}
                      onChange={(e) => setPhasingEvery(parseInt(e.target.value, 10))}
                      className="retro-select"
                    >
                      {PHASING_EVERY_CHOICES.map((n) => (
                        <option key={n} value={n}>
                          {n === 0 ? txt.phasingEveryOff : n === 1 ? txt.phasingEveryOne : txt.phasingEveryMany.replace("{n}", n)}
                        </option>
                      ))}
                    </select>
                    <p className="mode-hint" data-testid="comp-phasing-every-help">{txt.phasingEveryHelp}</p>
                  </div>
                  {phasingCopy?.cut && (
                    <p className="cycle-cut-note" data-testid="comp-phasing-cut" role="status">
                      {txt.phasingCut
                        .replace("{loop}", phasingCopy.cycleLength)
                        .replace("{measures}", loopLengthForCycle(phasingCopy.cycleLength).lengthMeasures)}
                    </p>
                  )}
                  <PhasingVisualizer
                    pattern={pattern}
                    currentOffset={copyOffset}
                    currentStep={activeStep}
                    txt={txt}
                  />
                </div>
              )}

              {showIsorhythm && (
                <div className="mode-panel isorhythm-section" data-testid="comp-iso-section">
                  <p className="mode-say">
                    {isorhythmResult
                      ? `${isorhythmResult.colorLength} ${txt.isoNotesOver} ${isorhythmResult.pulses} ${txt.hitsUnit} : ${txt.isoReturnsAfter} ${isoTurns} ${isoTurns > 1 ? txt.isoTurnsMany : txt.isoTurnsOne}.`
                      : ""}
                  </p>
                  <div className="iso-degrees" data-testid="comp-iso-degrees">
                    <span className="input-label" id="comp-iso-degrees-label">{txt.pitchSeq}</span>
                    <div
                      className={`iso-degree-row ${pitched ? "" : "is-disabled"}`}
                      role="group"
                      aria-labelledby="comp-iso-degrees-label"
                    >
                      {isorhythmDegrees.map((degree, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="iso-degree-pill"
                          data-testid="comp-iso-degree"
                          data-degree={degree}
                          disabled={!pitched}
                          aria-label={`${txt.isoRemoveDegree} ${degree}`}
                          title={txt.isoRemoveDegree}
                          onClick={() => {
                            if (isorhythmDegrees.length > 1) {
                              setIsorhythmDegrees((prev) => prev.filter((_, i) => i !== idx));
                            }
                          }}
                        >
                          {degree}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="iso-degree-pill iso-degree-add"
                        data-testid="comp-iso-add"
                        disabled={!pitched}
                        aria-expanded={degreePickerOpen}
                        aria-label={txt.isoAddDegree}
                        title={txt.isoAddDegree}
                        onClick={() => setDegreePickerOpen((open) => !open)}
                      >
                        +
                      </button>
                    </div>
                    {degreePickerOpen && pitched && (
                      <div className="iso-degree-row iso-degree-picker" role="group" aria-label={txt.isoAddDegree} data-testid="comp-iso-picker">
                        {DEGREES.map((degree) => (
                          <button
                            key={degree}
                            type="button"
                            className="iso-degree-pill"
                            data-testid="comp-iso-pick"
                            data-degree={degree}
                            onClick={() => {
                              setIsorhythmDegrees((prev) => [...prev, degree]);
                              setDegreePickerOpen(false);
                            }}
                          >
                            {degree}
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="mode-hint" data-testid="comp-iso-hint">
                      {pitched
                        ? txt.isoDegreeHint
                        : exportTarget === "Chords" ? txt.isoNotForChords : txt.isoNotForDrum}
                    </p>
                  </div>
                </div>
              )}

              {showRealignment && (
                <div className="mode-panel realignment-section" data-testid="comp-realign-section">
                  <p className="mode-say">{txt.recipeMeshSay}</p>
                  <div className="slider-group">
                    <div className="section-head">
                      <label className="slider-title" htmlFor="comp-bound">{txt.metricBound}</label>
                      <span className="lcd-value">{realignmentBoundary} {txt.steps}</span>
                    </div>
                    <input
                      id="comp-bound"
                      data-testid="comp-slider-bound"
                      type="range"
                      min="8"
                      max="64"
                      value={realignmentBoundary}
                      onChange={(e) => setRealignmentBoundary(parseInt(e.target.value, 10))}
                      className="retro-slider"
                      style={/** @type {any} */ ({ "--value": `${((realignmentBoundary - 8) / 56) * 100}%` })}
                    />
                  </div>

                  {realignedPattern && (
                    <div className="realignment-display">
                      <div className="binary-grid">
                        {realignedPattern.map((val, idx) => {
                          const isActiveStep = activeStep >= 0 && (idx === activeStep % realignmentBoundary);
                          let ledClass = "grid-led";
                          if (val === 1) ledClass += " led-active";
                          if (isActiveStep) ledClass += " led-cursor-active";

                          return (
                            <div key={idx} className="grid-cell">
                              <div className={ledClass}></div>
                              <span className="grid-index">{idx + 1}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <PolyrhythmAlgebraPanel
                showPolyrhythm={showPolyrhythm}
                txt={txt}
                balanceInfo={balanceInfo}
                polyOps={polyOps}
                setPolyOps={setPolyOps}
                subdivisions={subdivisions}
                polyrhythmResult={polyrhythmResult}
                activeStep={activeStep}
              />
            </div>
          )}
        </div>
  );

  return (
    <div className="composition-panel panel" id="composition-panel">
      {!hideTitle && (
        <div className="panel-header">
          <div className="panel-led-indicator pulse-slow"></div>
          <h3 data-testid="comp-title">{txt.title}</h3>
          <div className="eurorack-screw top-left"></div>
          <div className="eurorack-screw top-right"></div>
        </div>
      )}

      <div className="panel-body phrase-body">
        {/* The phrase: "5 coups sur 16 cases, départ décalé de 0, joués par …". */}
        <div className="panel-section phrase-section">
          <div className="phrase-sentence" data-testid="comp-phrase">
            <Stepper id="k" label={txt.pulses} help={txt.helpPulses} value={pulses} min={1} max={subdivisions} onStep={stepK} />
            <span className="phrase-word">{txt.hitsUnit}</span>
            <HelpButton id="pulses" name={txt.pulses} help={txt.helpPulses} helpLabel={txt.help} />
            <span className="phrase-word">{txt.phraseOver}</span>
            <Stepper id="n" label={txt.subdivisions} help={txt.helpSubdivisions} value={subdivisions} min={2} max={32} onStep={stepN} />
            <span className="phrase-word">{txt.phraseSteps}</span>
            <span className="phrase-unit">
              <HelpButton id="subdivisions" name={txt.subdivisions} help={txt.helpSubdivisions} helpLabel={txt.help} />
              <span className="phrase-word">,</span>
            </span>
            <span className="phrase-word">{txt.phraseStart}</span>
            <Stepper id="r" label={txt.rotation} help={txt.helpRotation} value={rotation} min={0} max={subdivisions - 1} onStep={stepR} />
            <span className="phrase-unit">
              <HelpButton id="rotation" name={txt.rotation} help={txt.helpRotation} helpLabel={txt.help} />
              <span className="phrase-word">,</span>
            </span>
            <span className="phrase-word">{txt.phrasePlayedBy}</span>
            <select
              id="comp-target"
              data-testid="comp-target"
              value={exportTarget}
              onChange={handleExportTargetChange}
              className="retro-select phrase-target"
              aria-label={txt.phrasePlayedBy}
            >
              <option value="Kick">{txt.kick}</option>
              <option value="Snare">{txt.snare}</option>
              <option value="Hat">{txt.hat}</option>
              <option value="Bass">{txt.bass}</option>
              <option value="Melody">{txt.melodyOut}</option>
              <option value="Chords">{txt.chordsOut}</option>
            </select>
          </div>
        </div>

        {/* The wheel under a fixed marker, its strip, the empty-cases toggle. */}
        <div className="panel-section viz-section">
          <SectionTitle id="circle" name={txt.circle} Tag="span" title={txt.helpCircle} help={txt.helpCircle} helpLabel={txt.help}>
            {txt.circle}
          </SectionTitle>
          <div className="circle-container">
            <EuclideanCircle
              pattern={displayPattern}
              n={displayPattern.length}
              currentStep={activeStep}
              showEmpty={showComplement && !showPolyrhythm}
              color={targetToken}
              extraPolygons={extraPolygons}
              balanceInfo={showPolyrhythm ? balanceInfo : null}
              balanceWord={showPolyrhythm ? balanceWord : null}
              sur={txt.sur}
              hitsUnit={txt.hitsUnit}
            />
          </div>

          <div className="wheel-foot">
            <button
              type="button"
              className="retro-btn empty-toggle"
              data-testid="comp-show-empty"
              aria-pressed={showComplement}
              onClick={() => setShowComplement((v) => !v)}
            >
              {showComplement ? (txt.hideComp || txt.showComp) : txt.showComp}
            </button>
            <span className="badge-sym" data-testid="comp-symmetry">
              {!showPolyrhythm && isSelfComp ? txt.symSame : !showPolyrhythm ? `${txt.symmetry} ${txt.asym}` : ""}
            </span>
          </div>

          <div
            className="euclidean-strip"
            data-testid="comp-grid"
            style={{ gridTemplateColumns: `repeat(${displayPattern.length}, 1fr)` }}
          >
            {displayPattern.map((val, idx) => {
              const isCurrent = activeStep >= 0 && idx === ((activeStep % displayPattern.length) + displayPattern.length) % displayPattern.length;
              return (
                <i
                  key={idx}
                  className={`strip-cell${val ? ' hit' : ''}${isCurrent ? ' now' : ''}`}
                  style={val ? { '--c': targetToken } : undefined}
                />
              );
            })}
          </div>
        </div>

        {/* "Essayer :" — the world rhythms, and "mon rythme" when none is pressed. */}
        <div className="panel-section try-section">
          <SectionTitle id="presets" name={txt.tryLabel} Tag="span" title={txt.helpPresets} help={txt.helpPresets} helpLabel={txt.help}>
            {txt.tryLabel}
          </SectionTitle>
          <div className="trychips">
            <button
              type="button"
              className="trychip"
              data-testid="comp-preset-my"
              aria-pressed={selectedPreset === ""}
              title={txt.customGeo}
              onClick={() => handlePresetChange("")}
            >
              {txt.customGeo}
            </button>
            {Object.entries(EUCLIDEAN_PRESETS).map(([key, value]) => {
              const origin = txt.origins?.[key] || value.genre;
              return (
                <button
                  key={key}
                  type="button"
                  className="trychip"
                  data-testid={`comp-preset-${key}`}
                  aria-pressed={selectedPreset === key}
                  title={`${origin} — E(${value.k},${value.n})`}
                  onClick={() => handlePresetChange(key)}
                >
                  <MiniCircle n={value.n} k={value.k} />
                  {value.label}
                </button>
              );
            })}
          </div>
        </div>

        {advancedContainer ? createPortal(advancedSection, advancedContainer) : advancedSection}

        {/* Footer: "● en direct sur …", "Envoyer maintenant", listen, reset. */}
        <ExportTargetPanel
          txt={txt}
          exportTarget={exportTarget}
          showExportSuccess={showExportSuccess}
          handleExport={handleExport}
          handleClearOverrides={handleClearOverrides}
          isPlaying={isPlaying}
          togglePlayback={togglePlayback}
        />
      </div>

      {!hideTitle && (
        <>
          <div className="eurorack-screw bottom-left"></div>
          <div className="eurorack-screw bottom-right"></div>
        </>
      )}
    </div>
  );
}
