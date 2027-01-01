import React, { useState } from 'react';
import { styleOptions } from '../../core/selectionOptions';
import {
  SCALES,
  DIMINISHED_CHORD_TYPES,
  MINOR_CHORD_TYPES,
  generateChordsFromNNS,
  resolveNnsToChordType,
  toRoman,
  getNextChordSuggestions,
} from '../../core/theory';
import { calculatePlayabilityScore } from '../../core/harmonyEngine';
import { useAppContext } from '../../context/AppContext';
import StudioInfoBlock from './StudioInfoBlock';
import LcdScreen from '../Common/LcdScreen';
import CustomSelect from '../Common/CustomSelect';
import { log } from '../../utils/debug';
import extendedTheoryData from '../../core/extendedTheoryData.json';
import InfoTooltip from '../Common/InfoTooltip';
import StyleSounds from './StyleSounds';
import TargetNotesSelector from '../Common/TargetNotesSelector';
import { isQuickStartLoaded, quickStartPatterns, quickStartProgression } from '../../core/quickStart';
import { insertChordAfter, totalSteps } from '../../core/progressionEdit';
import { MAX_STEPS, STEPS_PER_MEASURE } from '../../core/timeline';
import { reasonText } from '../../utils/reasonText';

/** The row's chords as one string: has the row changed since a touch? */
const rowKey = (chords) => chords.map((chord) => chord.nns).join(' ');

const StudioPanel = ({
  currentBrickIndex,
  setCurrentBrickIndex,
  activeBrick,
  currentTheme,
  setCurrentTheme,
  chordOctaveOffset,
  setChordOctaveOffset,
  setCurrentAbsoluteNotes,
  activeProgression,
  clickedChord,
  setClickedChord,
  handleChordClick,
  inversionText,
  suggestedBassTrack,
  setSuggestedBassTrack,
  setCustomProgression,
  // VMU-127: the Studio's one editing entry point (useStudioMode): a
  // suggested next chord is put after the clicked one in one touch.
  editChords,
  customRhythm,
  setCustomRhythm,
  targetNotesPreset,
  setTargetNotesPreset,
  // VMU-216: A′ reaches the style and the base octave directly (the selection
  // row, SelectionRow.jsx), so its drawer omits the two duplicates here. The
  // classic page still shows them (default false).
  omitDirect = false,
  omitTargetNotes = false
}) => {
  const RHYTHM_PATTERNS = [
    { id: 'default', name: 'Original', steps: null },
    { id: 'straight', name: 'Straight 4/4', steps: [0] },
    { id: 'sync1', name: 'Syncopated 1', steps: [0, 2] },
    { id: 'sync2', name: 'Syncopated 2', steps: [0, 1, 2] },
    { id: 'skank', name: 'Reggae Skank', steps: [2] },
    { id: 'jazz', name: 'Jazz Comp', steps: [0, 3] },
  ];

  const { lang, txt, notation } = useAppContext();
  // Expanded by default. This panel is rendered inside a modal the user has
  // just opened on purpose; opening it collapsed hid ~1180px of content
  // behind a second click on every screen narrower than 4K.
  const [isCollapsed, setIsCollapsed] = useState(false);
  // VMU-161: how a Quick Start reads in the style. Off: the chords of the
  // style's scale. On: the same, with the chord on the 5 made a dominant.
  // Not kept across a reload (that is VMU-050).
  const [classicCadence, setClassicCadence] = useState(false);
  // VMU-127: which of this panel's progression buttons was clicked last, so a
  // suggestion goes right after THAT chord of the progression.
  const [clickedIndex, setClickedIndex] = useState(null);
  // VMU-270: the chord last touched in the row, its place and the row it was
  // touched in. The II-V-I ends on two I chords: the place says which is lit.
  const [touched, setTouched] = useState(null);

  if (!activeBrick) return null;

  // VMU-127: put a suggested chord after the clicked chord — after its place
  // in the progression when it was clicked here, else at the end (a chord
  // clicked elsewhere, e.g. the key's pills, has no place in it). One measure,
  // or half of one when the loop has no room for a whole one.
  const placeAfter = (suggested) => {
    const [chord] = generateChordsFromNNS(activeBrick.rootValue, activeBrick.scaleKey, [suggested]);
    if (!chord || !editChords) return;
    const inProgression = clickedIndex !== null && (activeProgression || [])[clickedIndex] !== undefined && clickedChord?.nns === currentChords[clickedIndex]?.nns;
    editChords((list) => {
      const at = inProgression ? clickedIndex : list.length - 1;
      const steps = totalSteps(list) + STEPS_PER_MEASURE <= MAX_STEPS ? STEPS_PER_MEASURE : STEPS_PER_MEASURE / 2;
      const next = insertChordAfter(list, at, chord.nns, steps);
      // The touched chord keeps its place in the row the insertion makes.
      if (inProgression && next !== list) {
        setTouched((prev) => prev && { ...prev, row: rowKey(next) });
      }
      return next;
    });
    if (inProgression) setClickedIndex(clickedIndex + 1);
  };

  // A loaded progression leaves no place lit, even when it reads the same.
  const forgetPlace = () => setTouched((prev) => prev && { ...prev, row: null });

  const styleKey = { rootValue: activeBrick.rootValue, scaleKey: activeBrick.scaleKey };
  const quickStarts = quickStartPatterns(extendedTheoryData.axiomRules.progressions);
  const loadQuickStart = (quickStart) => {
    log("studio", `Loading quick progression: ${quickStart.name}`);
    forgetPlace();
    setCustomProgression(quickStartProgression(quickStart, styleKey, { classicCadence }));
  };
  // Changing the option re-reads the Quick Start that is loaded, if one is.
  const chooseCadence = (next) => {
    if (next === classicCadence) return;
    const loaded = quickStarts.find((quickStart) =>
      isQuickStartLoaded(activeProgression || [], quickStart, styleKey, { classicCadence }),
    );
    setClassicCadence(next);
    if (!loaded) return;
    forgetPlace();
    setCustomProgression(quickStartProgression(loaded, styleKey, { classicCadence: next }));
  };

  const handleSuggestBass = () => {
    import('../../core/bassEngine').then(({ suggestBassPattern }) => {
      const chords = generateChordsFromNNS(
        activeBrick.rootValue,
        activeBrick.scaleKey,
        activeProgression
      );
      const newPattern = suggestBassPattern(activeBrick.name.en, chords);
      setSuggestedBassTrack(newPattern);
    });
  };

  // VMU-170: the quality line is the chord type's, read by theory.js's one
  // rule — not by looking for an "m" in the symbol, which found the one in
  // "maj7". The families are theory.js's: the "m" chords (m7b5 among them) and
  // the diminished ones; every other type has a major third.
  const getChordQuality = (nns) => {
    const type = resolveNnsToChordType(nns);
    if (DIMINISHED_CHORD_TYPES.includes(type)) return txt.chordQualDim || 'Dim.';
    if (MINOR_CHORD_TYPES.includes(type)) return txt.chordQualMin || 'Min.';
    return txt.chordQualMaj || 'Maj.';
  };

  const currentChords = activeBrick ? generateChordsFromNNS(
    activeBrick.rootValue,
    activeBrick.scaleKey,
    activeProgression
  ) : [];

  // A touch from the row lights its place only, and nothing once the row has
  // changed. A chord touched elsewhere (the key's pills) has no place in the
  // row: every chord of its degree is lit.
  const fromRow = touched !== null && clickedChord === touched.chord;
  const isLit = (c, i) =>
    fromRow
      ? i === touched.index && rowKey(currentChords) === touched.row
      : Boolean(clickedChord && clickedChord.nns === c.nns);

  // The loop ends on the tonic: a tip, not a fault.
  const lastChord = currentChords[currentChords.length - 1];
  const endsOnTonic = currentChords.length >= 3 && Boolean(lastChord.role?.startsWith("Tonic"));

  const playability = calculatePlayabilityScore(currentChords);
  // VMU-162 (spec F1 §6): calculatePlayabilityScore returns a `level`
  // ('ok'|'warn'|'hard') instead of a color — this is the one color->state
  // mapping this ticket touches in this file. The rest of the file's
  // hard-coded colors (F1b) are a separate emplacement, untouched here.
  const playabilityColor = {
    ok: 'var(--color-success)',
    warn: 'var(--color-warning)',
    hard: 'var(--color-error)',
  }[playability.level] || 'var(--color-success)';

  return (
    <div
      className={`glass-panel panel ${isCollapsed ? 'panel--collapsed' : ''}`}
      data-testid="studio-panel"
    >
      <div className="panel__header" onClick={() => setIsCollapsed(!isCollapsed)}>
        <span className="panel__title">Studio</span>
        <span className="panel__toggle">{isCollapsed ? '▼' : '▲'}</span>
      </div>
      {!isCollapsed && (
        <div className="panel__content">
      <div style={{ marginTop: "15px" }}>
        <StudioInfoBlock txt={txt} lang={lang} />

        {!omitDirect && (
        <div style={{ margin: "15px 0", position: "relative", zIndex: 30 }}>
          <LcdScreen title={txt.styleSelection}>
            <CustomSelect
              value={currentBrickIndex}
              onChange={(val) => setCurrentBrickIndex(Number(val))}
              options={styleOptions(lang)}
              data-testid="studio-style"
            />
          </LcdScreen>
        </div>
        )}

        <div style={{ marginTop: "15px", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "10px" }}>
          <span className="info-badge" style={{ background: 'var(--surface-2)', border: '1px solid var(--border-default)' }}>
            🎵 {SCALES[activeBrick.scaleKey]?.modeKey || activeBrick.scaleKey}
          </span>
          <span className="info-badge" style={{ background: 'var(--surface-2)', border: '1px solid var(--border-default)' }}>
            🎸 {activeBrick.tuning || "Standard"}
          </span>
        </div>

        {activeBrick.effects?.[lang] && (
          <div className="effects-text" style={{ color: 'var(--led-cyan)', opacity: 0.8 }}>
            💡 {activeBrick.effects[lang]}
          </div>
        )}
        {activeBrick.inspiration?.[lang] && (
          <div style={{ color: 'var(--text-muted)', fontSize: '13px', marginTop: '6px', fontStyle: 'italic', paddingLeft: '12px' }}>
            {activeBrick.inspiration[lang]}
          </div>
        )}
        {activeBrick.examples?.[lang] && (
          <div
            style={{
              color: "var(--text-secondary)",
              fontSize: "13px",
              marginTop: "5px",
              fontStyle: "italic",
              textAlign: "left",
              paddingLeft: "12px",
            }}
          >
            🎧 {activeBrick.examples[lang]}
          </div>
        )}
        {/* VMU-173: what to look for in the DAW, closed by default. */}
        <StyleSounds styleName={activeBrick.name?.en} lang={lang} txt={txt} />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "15px",
            marginTop: "25px",
            paddingTop: "15px",
            borderTop: "1px solid var(--lg-border)"
          }}
        >
          <div style={{ marginBottom: "12px" }}>
            <span
              style={{
                color: "var(--text-secondary)",
                marginRight: "10px",
                fontSize: "14px",
              }}
            >
              {txt.theme}
            </span>
            <div style={{ display: "flex", gap: "10px", justifyContent: "center", marginBottom: "15px" }}>
              <button
                onClick={() => setCurrentTheme("A")}
                className={`btn-premium ${currentTheme === "A" ? " active" : ""}`}
                style={{ flex: 1, padding: "8px 12px" }}
              >
                {txt.varA}
              </button>
              <button
                onClick={() => setCurrentTheme("B")}
                className={`btn-premium ${currentTheme === "B" ? " active" : ""}`}
                style={{ flex: 1, padding: "8px 12px" }}
              >
                {txt.varB}
              </button>
            </div>
          </div>
          
          <div style={{ marginTop: "10px", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <button
              onClick={handleSuggestBass}
              className={`btn-premium ${suggestedBassTrack ? " active" : ""}`}
              style={{ flex: 1, padding: "8px 12px", fontSize: "0.85rem" }}
              title={txt.suggestBassTip || "Generate a bass line for this genre"}
            >
              {suggestedBassTrack ? "🎸 Bass OK" : `✨ ${txt.suggestBass || "Suggest Bass"}`}
            </button>
            <InfoTooltip text={txt.tooltip?.magicBass} />
          </div>

        <div style={{ textAlign: "center", marginTop: "20px" }}>
           <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
             <span style={{ color: "var(--text-tertiary)", fontSize: "12px", textTransform: "uppercase", letterSpacing: "1px" }}>Quick Start Progressions</span>
             <InfoTooltip text={txt.tooltip?.quickProgressions} />
           </div>
           <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px", marginTop: "10px" }}>
             {quickStarts.map(p => (
               <button
                 key={p.id}
                 onClick={() => loadQuickStart(p)}
                 className={`btn-premium${isQuickStartLoaded(activeProgression || [], p, styleKey, { classicCadence }) ? " active" : ""}`}
                 style={{ fontSize: "0.7rem", padding: "4px 8px", borderRadius: "12px" }}
                 title={p.degrees.join(" - ")}
               >
                 {txt.quickStart?.names?.[p.id] ?? p.name}
               </button>
             ))}
             <button
               onClick={() => {
                forgetPlace();
                setCustomProgression(null);
              }}
               className="btn-premium"
               style={{ fontSize: "0.7rem", padding: "4px 8px", borderRadius: "12px", opacity: 0.6 }}
             >
               ↺ Reset
             </button>
           </div>
           <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", gap: "8px", marginTop: "10px" }}>
             {[
               [false, txt.quickStart?.styleChords || "Style chords"],
               [true, txt.quickStart?.classicCadence || "Classic cadence (the 5 pulls toward the 1)"],
             ].map(([value, label]) => (
               <button
                 key={String(value)}
                 onClick={() => chooseCadence(value)}
                 aria-pressed={classicCadence === value}
                 className={`btn-premium${classicCadence === value ? " active" : ""}`}
                 style={{ fontSize: "0.7rem", padding: "4px 8px", borderRadius: "12px" }}
               >
                 {label}
               </button>
             ))}
             <InfoTooltip text={txt.quickStart?.tooltip} />
           </div>
        </div>

        {!omitDirect && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            justifyContent: "center",
            position: "relative",
            zIndex: 20
          }}
        >
          <span
            style={{
              color: "var(--text-secondary)",
              fontSize: "14px",
              fontWeight: "bold",
            }}
          >
            {txt.octaveBase}
          </span>
          <CustomSelect
            value={chordOctaveOffset}
            onChange={(val) => {
              setChordOctaveOffset(Number(val));
              setCurrentAbsoluteNotes([]);
            }}
            options={[
              { value: -3, label: "-3 Oct." },
              { value: -2, label: "-2 Oct." },
              { value: -1, label: "-1 Oct." },
              { value: 0, label: "C4" },
              { value: 1, label: "+1 Oct." },
              { value: 2, label: "+2 Oct." },
              { value: 3, label: "+3 Oct." },
            ]}
            theme="modern"
            data-testid="studio-octave"
          />
        </div>
        )}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            justifyContent: "center",
            position: "relative",
            zIndex: 15
          }}
        >
          <span
            style={{
              color: "var(--text-secondary)",
              fontSize: "14px",
              fontWeight: "bold",
            }}
          >
            {"🥁 Rhythm"}
          </span>
          <CustomSelect
            value={RHYTHM_PATTERNS.find(p => JSON.stringify(p.steps) === JSON.stringify(customRhythm))?.id || 'default'}
            onChange={(val) => {
              const pattern = RHYTHM_PATTERNS.find(p => p.id === val);
              setCustomRhythm(pattern?.steps || null);
            }}
            options={RHYTHM_PATTERNS.map(p => ({ value: p.id, label: p.name }))}
            theme="modern"
          />
        </div>
      </div>
      </div>

      <div
        className="glass-panel"
        style={{
          marginTop: "20px",
          padding: "20px",
          boxSizing: "border-box",
          position: "relative",
          zIndex: 10,
        }}
      >
        <strong>{txt.magicProg} </strong> <br />
        <br />
        <div className="magic-progression-container" style={{ position: "relative", zIndex: 5 }}>

          {currentChords.map((c, i) => {
            const isSelected = isLit(c, i);
            const chordText = notation === "us" ? c.chordNameUS : c.chordNameEU;

            return (
              <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", position: "relative" }}>
                {/* DEGREE ANALYSIS (G.2.1) */}
                <span style={{ fontSize: "14px", color: "var(--text-secondary)", fontWeight: "bold", marginBottom: "2px" }}>
                  {toRoman(c.nns)}
                </span>
                <button
                  onClick={() => {
                    log("studio", `Selecting magic chord ${c.chordNameUS}`, c);
                    setClickedIndex(i);
                    setTouched({ index: i, chord: c, row: rowKey(currentChords) });
                    handleChordClick(c, i);
                  }}
                  title={c.role}
                  className={`btn-premium ${isSelected ? " active" : ""}`}
                  style={{
                    flexShrink: 0,
                  }}
                >
                  {chordText}
                </button>
                <span style={{
                  fontSize: "10px",
                  color: isSelected ? "var(--theme-primary)" : "var(--text-muted)",
                  fontStyle: "italic",
                  letterSpacing: "0.03em",
                  transition: "color 0.2s",
                }}>
                  {getChordQuality(c.nns)}
                </span>
              </div>
            );
          })}
        </div>
        {endsOnTonic && (
          <p className="magic-progression-tip" data-testid="loop-tip">
            {txt.studioLoopTip}
          </p>
        )}
        {clickedChord && (
          <div style={{ marginTop: "15px", display: "flex", flexDirection: "column", gap: "10px", alignItems: "center" }}>
            <button
              onClick={() => {
                setClickedChord(null);
                setCurrentAbsoluteNotes([]);
              }}
              className="btn-premium"
            >
              {txt.backRoot}
            </button>
            
            {/* Chord Suggestions (G.3.4) */}
            {(() => {
              const suggestions = getNextChordSuggestions(clickedChord.nns);
              if (suggestions.length === 0) return null;
              
              return (
                <div 
                  className="dict-panel__emotion-card" 
                  style={{ fontSize: "12px", width: "100%", textAlign: "center" }}
                >
                  <div style={{ color: "var(--color-warning)", fontWeight: "bold", marginBottom: "8px" }}>💡 {txt.protoA?.chordSuggestionsLabel}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {suggestions.map((s, idx) => (
                      <div key={idx} style={{ background: "var(--surface-2)", padding: "4px", borderRadius: "4px" }}>
                        <strong>{toRoman(s.chord)}</strong> <br/>
                        <span style={{ fontSize: "10px", color: "var(--text-secondary)" }}>{reasonText(txt.protoA || {}, s.reason)}</span>
                        {/* VMU-127: one touch puts the suggestion after the clicked chord. */}
                        {editChords && (
                          <button
                            type="button"
                            className="btn-premium"
                            data-testid="suggestion-place-after"
                            data-suggestion={s.chord}
                            onClick={() => placeAfter(s.chord)}
                            style={{ display: "block", margin: "4px auto 0", minHeight: "var(--hit-min)", fontSize: "12px", padding: "4px 12px" }}
                          >
                            {txt.protoA?.chordPlaceAfter || "Mettre après"}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
        {/* VMU-123 — rendered unconditionally (not gated on clickedChord):
            with no chord clicked, the targets fall back to the mode's
            characteristic note, so the selector already has an effect. */}
        {!omitTargetNotes && (
          <div style={{ marginTop: "15px" }}>
            <TargetNotesSelector preset={targetNotesPreset} onChange={setTargetNotesPreset} />
          </div>
        )}
        {inversionText && (
          <div
            style={{
              marginTop: "15px",
              fontSize: "14px",
              color: "var(--text-secondary)",
              fontStyle: "italic",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            🎹 {inversionText}
            <InfoTooltip text={txt.tooltip?.inversions} />
          </div>
        )}

        {/* Playability Score Gauge (G.4.3) */}
        {currentChords.length > 0 && (
          <div style={{
            marginTop: "25px",
            padding: "15px",
            background: "rgba(0,0,0,0.4)",
            borderRadius: "12px",
            border: `1px solid ${playabilityColor}`,
            textAlign: "center"
          }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", color: "#ccc", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "8px" }}>
              🎯 {txt.playabilityScore || "Score de Jouabilité"}
              <InfoTooltip text={txt.tooltip?.playabilityScore} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "15px", justifyContent: "center" }}>
              <div style={{
                fontSize: "24px",
                fontWeight: "bold",
                color: playabilityColor,
                textShadow: `0 0 10px ${playabilityColor}`
              }}>
                {playability.score}/100
              </div>
              <div style={{ fontSize: "14px", color: playabilityColor }}>
                {playability.label}
              </div>
            </div>

            <div style={{
              width: "100%",
              height: "6px",
              background: "rgba(255,255,255,0.1)",
              borderRadius: "3px",
              marginTop: "10px",
              overflow: "hidden"
            }}>
              <div style={{
                width: `${playability.score}%`,
                height: "100%",
                background: playabilityColor,
                transition: "width 0.5s ease-in-out"
              }} />
            </div>

            {playability.details.length > 0 && (
              <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "4px" }}>
                {playability.details.map((detail, idx) => (
                  <div key={idx} style={{ fontSize: "11px", color: "#aaa" }}>
                    • {detail}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
        </div>
      )}
    </div>
  );
};

export default StudioPanel;
