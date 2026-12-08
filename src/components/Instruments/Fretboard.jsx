import React from "react";
import "./Fretboard.css";
import { getAbsoluteNoteValue } from "../../core/theory";
import { computeFretMetadata, resolveStringStatus } from "../../core/fretboardUtils";
import { useFretboard } from "../../hooks/useFretboard";
import { useMediaQuery, useLandscapeMode } from "../../hooks/useMediaQuery";
import { verticalFretPitchCss, INLAY_FRET_DOTS } from "./verticalNeckGeometry";

// Fixed string height — used for barre indicator and status row positioning.
// Do NOT compute from window dimensions (no SSR safety, breaks on resize).
const STRING_HEIGHT = 36;

/**
 * @param {object} props
 * @param {"guitar"|"bass"} [props.instrument]
 * @param {"horizontal"|"vertical"} [props.orientation] - S1 prototype
 *   (`?prototype=a`) only. Default "horizontal": the app never passes it, and
 *   the horizontal render is unchanged. "vertical" turns the geometry, never
 *   the text: nut at the top, frets downwards at a pitch that shrinks towards
 *   the body (verticalNeckGeometry.js), low strings on the left, every fret
 *   0..numFrets shown, a dot between the two middle strings on the frets a
 *   real neck marks (3, 5, 7, 9, 12 twice, 15, 17, 19, 21).
 */
function Fretboard({
  instrument = "guitar",
  orientation = "horizontal",
  // VMU-031 lot 4 (phone in landscape): with orientation="vertical", lay the
  // same neck ALONG x — nut at the left, frets going right, high string on top.
  // Same cells, same window, same data-fn; only the grid is turned. Text stays
  // horizontal.
  across = false,
  // C-103 (Step 3a): the fret window the page chose (core/instrumentWindow.js
  // chooseFretWindow). { firstFret, lastFret } over 1..numFrets; the open-string
  // row (fret 0) is always drawn above the nut. Absent (or not two finite
  // numbers) the full neck 0..numFrets is drawn, as before this ticket.
  fretWindow = null,
}) {
  const {
    strings,
    fretboardGridTemplate,
    activePath,
    barreData,
    numFrets,
    activeNotes,
    fingering,
    shapeCells,
    isOutOfRange,
    dictType,
    notation,
    rootValue,
    targetValues,
    fretboardZone,
    onNoteClick,
    currentlyPlayingNotes,
    contextualScaleAbsoluteValues,
    singlePlayContext,
    showFingering,
    showFingerNumbers,
    showDegrees,
    scaleAnchor,
    appMode,
    isLoopRunning,
  } = useFretboard(instrument);

  const isMobile = useMediaQuery('(max-width: 767px)');
  const isLandscape = useLandscapeMode();
  const is4K = useMediaQuery('(min-width: 3840px)');

  // On 4K show the full neck (original behaviour).
  // On all other screens: 5 frets = one standard hand position,
  // always proportional regardless of container width.
  const visibleFretCount = is4K ? numFrets : 5;

  const [fretOffset, setFretOffset] = React.useState(0);
  const scrubberRef = React.useRef(null);

  const activeNotePositions = React.useMemo(() => {
    if (!activeNotes) return [];
    return activeNotes
      .filter(n => n.fret > 0)
      .map(n => n.fret);
  }, [activeNotes]);

  const handleScrubberDrag = React.useCallback((e) => {
    e.preventDefault();
    const scrubber = scrubberRef.current;
    if (!scrubber) return;
    const rect = scrubber.getBoundingClientRect();

    const onMove = (moveEvent) => {
      const clientX = moveEvent.touches ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetFret = Math.round(relX * numFrets - visibleFretCount / 2);
      const clamped = Math.max(0, Math.min(numFrets - visibleFretCount, targetFret));
      setFretOffset(clamped);
    };

    const onEnd = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('mouseup', onEnd);
      document.removeEventListener('touchend', onEnd);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchend', onEnd);
  }, [numFrets, visibleFretCount]);

  // Auto-positionnement
  React.useEffect(() => {
    if (!activeNotes || activeNotes.length === 0) return;

    const activeFrets = activeNotes
      .filter(n => n.fret > 0)
      .map(n => n.fret);

    if (activeFrets.length === 0) {
      setFretOffset(0);
      return;
    }

    const minActiveFret = Math.min(...activeFrets);
    const maxActiveFret = Math.max(...activeFrets);

    // Snap to the nearest hand-position page (multiples of visibleFretCount).
    // This keeps the fret numbers aligned to natural guitar positions.
    const centerFret = Math.floor((minActiveFret + maxActiveFret) / 2);
    const positionPage = Math.max(0, Math.floor((centerFret - 1) / visibleFretCount));
    const idealOffset = positionPage * visibleFretCount;
    const maxOffset = Math.max(0, numFrets - visibleFretCount);

    setFretOffset(Math.min(idealOffset, maxOffset));
  }, [activeNotes, visibleFretCount, numFrets]);

  // Jump a full hand position (visibleFretCount = 5) at a time.
  const handlePrev = () => setFretOffset(o => Math.max(0, o - visibleFretCount));
  const handleNext = () => setFretOffset(o => Math.min(numFrets - visibleFretCount, o + visibleFretCount));

  const firstVisibleFret = fretOffset + 1; // fret 0 is handled separately
  const lastVisibleFret = fretOffset + visibleFretCount;
  const maxOffset = Math.max(0, numFrets - visibleFretCount);
  const canGoPrev = fretOffset > 0;
  const canGoNext = fretOffset < maxOffset;

  // On 4K: use the full computed grid template (original proportional fr values).
  // On all other screens: generate a uniform grid with equal 1fr columns for each
  // visible fret. This guarantees proportional fret widths regardless of container size.
  const activeGridTemplate = is4K
    ? fretboardGridTemplate
    : `minmax(40px, 0.5fr) ${Array(visibleFretCount).fill('1fr').join(' ')}`;

  const renderDots = () => {
    const fretsWithDots = [3, 5, 7, 9, 12, 15, 17, 19, 21];
    return (
      <div className="fret-dots-layer">
        {/* Open string dot placeholder */}
        <div className="dot-fret-cell open-string"></div>
        {Array.from({ length: visibleFretCount }).map((_, i) => {
          const fret = firstVisibleFret + i;
          return (
          <div
            key={`dot-fret-${fret}`}
            className={`dot-fret-cell`}
          >
            {fretsWithDots.includes(fret) && (
              fret === 12 ? (
                <div className="double-dot-container">
                  <div className="fretboard-dot"></div>
                  <div className="fretboard-dot"></div>
                </div>
              ) : <div className="fretboard-dot"></div>
            )}
          </div>
        )})}
      </div>
    );
  };

  const renderStatusRow = () => {
    // BUG-08 fix: position:absolute overlay instead of grid child.
    // .fretboard is position:relative, not display:grid — gridColumn/gridRow were ignored,
    // causing the status div to push content down and misalign O/X markers.
    const actualMap = fingering?.fingeringMap || fingering;
    if (!actualMap) return null;

    // VMU-154: this used to read stringData.status/fret directly here — a
    // second, component-local reading of the same data fretboardUtils'
    // resolveStringStatus already computes for computeFretMetadata below.
    // The two disagreed for guitar's open chords (this one never recognised
    // status: 'open', only 'played' + fret === 0), which is exactly why the
    // guitar's own X/O row could go blank while resolveStringStatus's answer
    // (used elsewhere) was already correct. One rule now, for both.

    return (
      <div
        className="fretboard-status-row"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "minmax(40px, 0.5fr)", // matches first grid column
          height: "100%",
          display: "flex",
          flexDirection: "column",
          pointerEvents: "none",
          zIndex: 5,
        }}
      >
        {strings.map((_, stringIndex) => {
          const resolvedStatus = resolveStringStatus(fingering, stringIndex);
          let status = "";
          let statusClass = "";
          if (resolvedStatus === 'muted') { status = "X"; statusClass = "is-muted"; }
          else if (resolvedStatus === 'open') { status = "O"; statusClass = "is-open"; }
          else if (resolvedStatus === 'muffled') { status = "M"; statusClass = "is-muffled"; }
          // resolvedStatus === 'played' (fretted, non-open): nothing — brief decision #2.

          return (
            <div
              key={`status-symbol-${stringIndex}`}
              className={`string-status-symbol ${statusClass}`}
              style={{ height: STRING_HEIGHT }}
            >
              {status}
            </div>
          );
        })}
      </div>
    );
  };

  const renderBarres = () => {
    if (barreData.length === 0) return null;

    // Enforce single-fret barre: take only the first one found
    const b = barreData[0];

    // Only render barre if it's within the visible viewport
    if (b.fret < firstVisibleFret || b.fret > lastVisibleFret) return null;

    // Calculate relative grid column (0.5fr is col 1, fret firstVisibleFret is col 2, etc.)
    const relativeGridCol = b.fret - firstVisibleFret + 2;

    return (
      <div
        key={`barre-wrapper-${b.fret}`}
        style={{
          gridColumn: relativeGridCol,
          gridRow: "1 / -1",
          position: "relative",
          pointerEvents: "none",
          zIndex: 1.5,
          height: "100%"
        }}
      >
        <div
          className="fretboard-barre-indicator"
          style={{
            marginTop: `${b.minVisual * STRING_HEIGHT + STRING_HEIGHT * 0.15}px`,
            height: `${(b.maxVisual - b.minVisual) * STRING_HEIGHT + STRING_HEIGHT * 0.7}px`,
          }}
        />
      </div>
    );
  };

  if (orientation === "vertical") {
    // Columns left to right = low string to high string. `strings` is in
    // display order for the horizontal neck (high string first), and every
    // fingering map is keyed by that index: keep the index, reverse the order.
    // Across (landscape): the strings are ROWS, high string first, as listed.
    const columns = across
      ? strings.map((raw, stringIndex) => ({ raw, stringIndex }))
      : strings.map((raw, stringIndex) => ({ raw, stringIndex })).reverse();
    const place = (col) => (across ? { gridRow: col + 2 } : { gridColumn: col + 2 });
    const outOfRange = fingering?.isOutOfRange || isOutOfRange;
    const barre = barreData[0];
    // C-103 (Step 3a): the fret rows this neck draws — fret 0 (the open-string
    // row) plus the window's frets, in order. Each row keeps its full-neck
    // height (verticalFretPitchCss below uses `numFrets`, unchanged), so the
    // drawing of a fret never shrinks; the neck simply shows fewer of them.
    const windowFirst = Number.isFinite(fretWindow?.firstFret) ? Math.max(1, fretWindow.firstFret) : 1;
    const windowLast = Number.isFinite(fretWindow?.lastFret) ? Math.min(numFrets, fretWindow.lastFret) : numFrets;
    const frets = [0];
    for (let f = windowFirst; f <= windowLast; f++) frets.push(f);

    const metaFor = (stringIndex, fret, openStringAbsValue) =>
      computeFretMetadata({
        stringIndex, fret, openStringAbsValue, activeNotes,
        currentlyPlayingNotes, contextualScaleAbsoluteValues,
        activePath, dictType, fingering, instrument,
        rootValue, targetValues, showFingering, showFingerNumbers, showDegrees,
        singlePlayContext, notation, scaleAnchor, appMode,
        shapeCells, tuning: strings, numFrets
      });

    return (
      <div
        className={`fretboard-container fretboard-container--vertical${across ? " fretboard-container--across" : ""} instrument-${instrument} ${outOfRange ? "is-out-of-range" : ""} ${isLoopRunning ? "is-running" : ""}`}
        data-orientation={across ? "horizontal" : "vertical"}
        data-fret-window={`${windowFirst}-${windowLast}`}
        style={{ "--fbv-strings": columns.length, "--fbv-n": numFrets }}
        title={fingering?.isOutOfRange ? "⚠️ Accord hors tessiture instrument" : ""}
      >
        <div className={`fretboard-vertical ${outOfRange ? "fretboard--out-of-range" : ""}`}>
          {outOfRange && <div className="range-warning">🚫 Out of Range</div>}

          {/* Open-string names, then the X / O / M status row. */}
          <div className="fbv-row fbv-row--head">
            <div className="fbv-gutter" />
            {columns.map(({ raw, stringIndex }, col) => (
              <div key={`name-${stringIndex}`} className="fbv-cell" data-string-index={stringIndex} style={place(col)}>
                <span className="open-string-name">
                  {metaFor(stringIndex, 0, getAbsoluteNoteValue(raw)).noteName}
                </span>
              </div>
            ))}
          </div>
          <div className="fbv-row fbv-row--head">
            <div className="fbv-gutter" />
            {columns.map(({ stringIndex }, col) => {
              const resolvedStatus = resolveStringStatus(fingering, stringIndex);
              let status = "";
              let statusClass = "";
              if (resolvedStatus === "muted") { status = "X"; statusClass = "is-muted"; }
              else if (resolvedStatus === "open") { status = "O"; statusClass = "is-open"; }
              else if (resolvedStatus === "muffled") { status = "M"; statusClass = "is-muffled"; }
              return (
                <div key={`status-${stringIndex}`} className="fbv-cell" style={place(col)}>
                  {status && <span className={`string-status-symbol ${statusClass}`}>{status}</span>}
                </div>
              );
            })}
          </div>

          {frets.map((fret) => {
            const inZone = fretboardZone === "all" ||
              (fretboardZone === "open" && fret <= 4) ||
              (fretboardZone === "mid" && fret >= 5 && fret <= 9) ||
              (fretboardZone === "high" && fret >= 10 && fret <= 14);
            const hasBarre = barre && barre.fret === fret;
            const dotCount = INLAY_FRET_DOTS[fret] || 0;
            return (
              <div
                key={`fret-row-${fret}`}
                className={`fbv-row fbv-fret-row ${fret === 0 ? "fbv-row--open" : ""}`}
                data-fret={fret}
                // The one position function: this row's height, its share of
                // the neck's rows height (the page makes the neck as long as the
                // keyboard). Everything in the row (pastilles, number, markers)
                // is laid out inside it. Fret 0 (the open-string row, above the
                // nut) keeps --fbv-fret.
                style={fret > 0 ? { "--fbv-pitch": verticalFretPitchCss(fret, numFrets) } : undefined}
              >
                <div className="fbv-gutter">
                  <span className={`fbv-fret-number ${dotCount ? "is-inlay" : ""}`}>{fret}</span>
                </div>
                {/* Markers come before the cells: the pastilles paint over them. */}
                {Array.from({ length: dotCount }, (_, i) => (
                  <div
                    key={`inlay-${fret}-${i}`}
                    className="fbv-inlay"
                    data-fret-marker={fret}
                    aria-hidden="true"
                    // A single dot is centred between the two middle strings. The
                    // two on fret 12 are spread over the width like a real neck:
                    // one string either side of that centre (guitar: between
                    // strings 2-3 and 4-5, bass: 1-2 and 3-4), in strings.
                    style={dotCount === 2 ? { "--fbv-inlay-shift": i === 0 ? -1 : 1 } : undefined}
                  />
                ))}
                {hasBarre && (
                  <div
                    className="fretboard-barre-indicator fbv-barre"
                    style={across
                      ? { gridRow: `${barre.minVisual + 2} / ${barre.maxVisual + 3}` }
                      : {
                        // Grid lines: gutter is line 1..2, column c spans c+2..c+3.
                        gridColumn: `${columns.length - 1 - barre.maxVisual + 2} / ${columns.length - 1 - barre.minVisual + 3}`,
                      }}
                  />
                )}
                {columns.map(({ raw, stringIndex }, col) => {
                  const meta = metaFor(stringIndex, fret, getAbsoluteNoteValue(raw));
                  const showMarker = meta.isActive || meta.isPlaying || meta.isPlayingOutside || meta.isPlayingMelody;
                  return (
                    <div
                      key={`cell-${stringIndex}-${fret}`}
                      className={`fbv-cell fret ${fret === 0 ? "open-string" : ""}`}
                      data-string-index={stringIndex}
                      data-abs={meta.absoluteValue}
                      style={place(col)}
                      onClick={() => onNoteClick && onNoteClick(`${meta.noteInfo.us}${Math.floor(meta.absoluteValue / 12) - 1}`, {
                        instrument, stringIndex, fret
                      })}
                    >
                      <div
                        className="string-line fbv-string-line"
                        style={{ [across ? "height" : "width"]: `${(instrument === "bass" ? 5 : 4) - (across ? columns.length - 1 - col : col) * 0.5}px` }}
                      />
                      {showMarker && (
                        <div
                          className={`note-marker ${meta.roleClass} ${meta.isPlaying ? "is-playing" : ""} ${meta.isPlayingOutside ? "is-playing-outside" : ""} ${meta.isPlayingMelody ? "is-playing-melody" : ""} ${meta.isTargetNote ? "is-target-note" : ""} ${meta.isSubtle ? "subtle-marker" : ""} ${showFingering ? "is-fingering" : ""} ${fret === 0 ? "open-marker" : ""} ${inZone ? "" : "is-out-of-zone"}`}
                          title={`${meta.noteInfo.us} / ${meta.noteInfo.eu}`}
                        >
                          {meta.label}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fretboard-container instrument-${instrument} ${(fingering?.isOutOfRange || isOutOfRange) ? "is-out-of-range" : ""} ${isLoopRunning ? "is-running" : ""}`}
      style={{ "--fretboard-grid": activeGridTemplate }}
      title={fingering?.isOutOfRange ? "⚠️ Accord hors tessiture instrument" : ""}
    >
      <h3 style={{ color: "var(--text-secondary)", marginBottom: "10px" }}>
        {instrument === "bass" ? "🎸 Basse (4 cordes)" : "🎸 Guitare (6 cordes)"}
      </h3>
      <div className="fretboard-wrapper">
        {numFrets > visibleFretCount && (
          <div className="fretboard-navigator">
            <button
              className="fret-nav-btn"
              onClick={handlePrev}
              disabled={!canGoPrev}
              aria-label="Frettes précédentes"
            >
              ‹
            </button>
            <span className="fret-range-label">Frettes {firstVisibleFret}–{lastVisibleFret}</span>
            <button
              className="fret-nav-btn"
              onClick={handleNext}
              disabled={!canGoNext}
              aria-label="Frettes suivantes"
            >
              ›
            </button>
            {/* Dots position indicator */}
            <div className="fret-position-dots">
              {Array.from({ length: Math.ceil(numFrets / visibleFretCount) }).map((_, i) => (
                <span
                  key={i}
                  className={`fret-dot ${i === Math.floor(fretOffset / visibleFretCount) ? 'active' : ''}`}
                />
              ))}
            </div>
          </div>
        )}
      <div className={`fretboard ${(fingering?.isOutOfRange || isOutOfRange) ? "fretboard--out-of-range" : ""}`}>
        { (fingering?.isOutOfRange || isOutOfRange) && <div className="range-warning">🚫 Out of Range</div> }
        {renderStatusRow()}
        {renderDots()}
        {renderBarres()}
        <div className="strings-layer">
          {strings.map((rawStringData, stringIndex) => {
            const openStringAbsValue = getAbsoluteNoteValue(rawStringData);
            return (
              <div
                key={`string-${stringIndex}`}
                className="string-row"
                style={{ display: "grid", gridTemplateColumns: activeGridTemplate }}
              >
                {/* Always render fret 0 (open string) */}
                {(() => {
                  const fret = 0;
                  const meta = computeFretMetadata({
                    stringIndex, fret, openStringAbsValue, activeNotes,
                    currentlyPlayingNotes, contextualScaleAbsoluteValues,
                    activePath, dictType, fingering, instrument,
                    rootValue, targetValues, showFingering, showFingerNumbers, showDegrees,
                    singlePlayContext, notation, scaleAnchor, appMode,
                    shapeCells, tuning: strings, numFrets
                  });
                  return (
                    <div
                      key={`fret-${fret}`}
                      className={`fret open-string`}
                      onClick={() => onNoteClick && onNoteClick(`${meta.noteInfo.us}${Math.floor(meta.absoluteValue / 12) - 1}`, {
                        instrument, stringIndex, fret
                      })}
                      style={{ cursor: "pointer" }}
                    >
                      <div className="string-line"></div>
                      <div className="open-string-label-container">
                           <span className="open-string-name">{meta.noteName}</span>

                           {/* Note Marker for Open Strings */}
                           {((meta.isActive && fret === 0) || meta.isPlaying || meta.isPlayingOutside || meta.isPlayingMelody) && (
                             <span className={`note-marker ${meta.roleClass} ${meta.isPlaying ? "is-playing" : ""} ${meta.isPlayingOutside ? "is-playing-outside" : ""} ${meta.isPlayingMelody ? "is-playing-melody" : ""} ${meta.isTargetNote ? "is-target-note" : ""} open-marker`}>
                               {meta.label}
                             </span>
                           )}
                      </div>
                    </div>
                  );
                })()}
                {/* Render visible frets */}
                {Array.from({ length: visibleFretCount }).map((_, i) => {
                  const fret = firstVisibleFret + i;
                  const meta = computeFretMetadata({
                    stringIndex, fret, openStringAbsValue, activeNotes,
                    currentlyPlayingNotes, contextualScaleAbsoluteValues,
                    activePath, dictType, fingering, instrument,
                    rootValue, targetValues, showFingering, showFingerNumbers, showDegrees,
                    singlePlayContext, notation, scaleAnchor, appMode,
                    shapeCells, tuning: strings, numFrets
                  });

                  const inZone = fretboardZone === "all" ||
                    (fretboardZone === "open" && fret <= 4) ||
                    (fretboardZone === "mid" && fret >= 5 && fret <= 9) ||
                    (fretboardZone === "high" && fret >= 10 && fret <= 14);

                  return (
                    <div
                      key={`fret-${fret}`}
                      className={`fret`}
                      onClick={() => onNoteClick && onNoteClick(`${meta.noteInfo.us}${Math.floor(meta.absoluteValue / 12) - 1}`, {
                        instrument, stringIndex, fret
                      })}
                      style={{ cursor: "pointer" }}
                    >
                      <div className="string-line"></div>
                      {(meta.isActive || meta.isPlaying || meta.isPlayingOutside || meta.isPlayingMelody) && (
                        <div
                          className={`note-marker ${meta.roleClass} ${meta.isPlaying ? "is-playing" : ""} ${meta.isPlayingOutside ? "is-playing-outside" : ""} ${meta.isPlayingMelody ? "is-playing-melody" : ""} ${meta.isTargetNote ? "is-target-note" : ""} ${meta.isSubtle ? "subtle-marker" : ""} ${showFingering ? "is-fingering" : ""} ${inZone ? "" : "is-out-of-zone"}`}
                          title={`${meta.noteInfo.us} / ${meta.noteInfo.eu}`}
                        >
                          {meta.label}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      </div>
      {!is4K && (
        <div
          className="fretboard-scrubber"
          ref={scrubberRef}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = (e.clientX - rect.left) / rect.width;
            const targetFret = Math.round(relX * numFrets - visibleFretCount / 2);
            setFretOffset(Math.max(0, Math.min(numFrets - visibleFretCount, targetFret)));
          }}
        >
          {/* Cyan dots = positions of active notes */}
          {activeNotePositions.map((fret, i) => (
            <div
              key={i}
              className="scrubber-note"
              style={{ left: `${(fret / numFrets) * 100}%` }}
            />
          ))}
          {/* Thumb rectangle = visible viewport */}
          <div
            className="scrubber-thumb"
            style={{
              left: `${(fretOffset / numFrets) * 100}%`,
              width: `${(visibleFretCount / numFrets) * 100}%`,
            }}
            onMouseDown={handleScrubberDrag}
            onTouchStart={handleScrubberDrag}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

export default React.memo(Fretboard);
