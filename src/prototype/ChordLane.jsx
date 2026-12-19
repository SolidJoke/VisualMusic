// @ts-check
import React, { useEffect, useRef, useState } from "react";
import KeyChordsRow from "./KeyChordsRow";
import { keyChordPills } from "../core/keyChoice";
import { chordsInWindow, describeChord, loopSteps, STEPS_PER_MEASURE, TIMELINE_LENGTHS, MAX_STEPS } from "../core/timeline";
import { generateChordsFromNNS, getNextChordSuggestions, toRoman } from "../core/theory";
import {
  chordsLength,
  insertChordAfter,
  isRepeat,
  playingChordIndex,
  progressionFromDoc,
  removeChord,
  replaceChord,
  resizeChords,
  setChordDuration,
  totalSteps,
} from "../core/progressionEdit";
import { cadenceKinds, chordVariants, proposeProgression, strengthenCadence } from "../core/progressionPropose";
import { newSeed } from "../core/random";

/** How long the "undo" reminder stays after a proposal, a variant or a stronger arrival (F10). */
export const UNDO_REMINDER_MS = 5000;
// Draws a Proposer press may spend to leave the list in place (a 1-measure loop has few).
const PROPOSE_REDRAWS = 8;

/** @param {any[]|null|undefined} a @param {any[]|null|undefined} b */
const sameList = (a, b) => Boolean(a && b) && JSON.stringify(a) === JSON.stringify(b);

/**
 * VMU-127 (lot 1) — the chord row at the head of the Studio's timeline: the
 * progression the loop plays, one box per chord, its width its duration (a
 * whole measure, or half of one). Touching a chord opens a small choice under
 * the row: the 7 chords of the key (VMU-219's pills) to replace it, "insert
 * after", "remove", "1 measure / ½ measure", and the next chords the theory
 * suggests, each placed after it in one touch. Above the row, the loop's
 * length: 1, 2, 4 or 8 measures.
 *
 * What it draws is the timeline document itself (useStudioMode's `timeline`):
 * the chords that start inside the window (core/timeline.js chordsInWindow),
 * and during playback the one covering the step that plays (chordAt) — the
 * very chord dispatch.js sounds and the MIDI export writes. It never computes
 * a chord of its own.
 *
 * Every edit goes through `editChords(operation)` with an operation of
 * core/progressionEdit.js; the first one copies what plays (useStudioMode).
 * Repeats — the copies a window adds after the edited chords — are drawn
 * dimmed and are not buttons: their source is the chord to touch.
 *
 * The row is ONE line: 4 measures a page (2 on a phone), the canvas validated
 * on 2026-09-21 (VMU-082, "4 mesures par page en 4K"); an 8-measure loop has
 * two pages, and during playback the row shows the page that plays. A chord
 * across a page's end is drawn on both. The help and the choice open over the
 * sequencers, not in the flow: at 3840 x 2045 the Studio fitted the window
 * with about 6px to spare, and the row's one line is all it may add (the A′
 * sequencer's spacing is tightened by as much, SequencerPanel `tight`).
 *
 * VMU-127 (lot 2, F10/F11 of the design study): "Proposer" next to the length
 * draws a whole progression (core/progressionPropose.js, a new seed each
 * press), "Emprunts" lets chords from outside the key in (off by default);
 * the choice of a chord gains a "Variante" line (relative, mediant), and the
 * choice of the LAST chord a "Renforcer l'arrivée" line (2-4 chips). Each has
 * a ▶ to hear it first; each applies through `editChords` (one step of the
 * history) and leaves an "Annuler" reminder for 5 s, no modal.
 *
 * Parity registry: composer.progression (the row and its choice),
 * composer.progression-proposer (Proposer and Emprunts) and
 * composer.progression-longueur (the length); the controls of the choice exist
 * only once a chord is touched and are not registered one by one, as the pills
 * of composer.accords-tonalite are not.
 *
 * @param {Object} props
 * @param {Record<string, any>} props.T the page's own words (txt.protoA)
 * @param {import("../core/timeline").TimelineDoc} props.timeline what plays
 * @param {number} props.currentStep the step playback is on (-1 or stale when stopped)
 * @param {boolean} props.isPlaying
 * @param {import("../core/progressionEdit").EditedChord[]|null} props.editedChords
 *   the edited list of the variation that plays, null before a first edit
 * @param {(operation: (list: import("../core/progressionEdit").EditedChord[]) => import("../core/progressionEdit").EditedChord[]) => void} props.editChords
 * @param {string} props.notation "eu" | "us"
 * @param {(chord: any, index: number) => void} [props.onHear] plays and shows a
 *   chord (the page's handleChordClick)
 * @param {number} [props.measuresPerLine] measures a page: 4, or 2 on a phone
 * @param {() => void} [props.onUndo] undoes the Studio's last edit (VMU-227 history)
 */
export default function ChordLane({ T, timeline, currentStep, isPlaying, editedChords, editChords, notation, onHear, onUndo, measuresPerLine = 4 }) {
  const [selected, setSelected] = useState(/** @type {number|null} */ (null));
  const [helpOpen, setHelpOpen] = useState(false);
  const [page, setPage] = useState(0);
  // F10: chords from outside the key in the proposals and the variants. Off by
  // default — a proposed default, not yet confirmed by Gabriel.
  const [borrow, setBorrow] = useState(false);
  // The last proposal / variant / stronger arrival, while its reminder shows.
  const [applied, setApplied] = useState(/** @type {{ list: any[], message: string }|null} */ (null));
  const previewTimers = useRef(/** @type {ReturnType<typeof setTimeout>[]} */ ([]));
  useEffect(() => {
    if (!applied) return undefined;
    const timer = setTimeout(() => setApplied(null), UNDO_REMINDER_MS);
    return () => clearTimeout(timer);
  }, [applied]);
  useEffect(() => {
    const timers = previewTimers;
    return () => timers.current.forEach(clearTimeout);
  }, []);
  const pageSteps = Math.min(timeline?.lengthMeasures ?? 4, measuresPerLine) * STEPS_PER_MEASURE;
  const pageCount = timeline ? Math.ceil(loopSteps(timeline) / pageSteps) : 1;
  if (!timeline || !timeline.key) return null;
  // During playback the row shows the page that plays, as the piano rolls do;
  // stopped, the page the user chose.
  const following = isPlaying && Number.isInteger(currentStep) && currentStep >= 0;
  const shownPage = following ? Math.floor(currentStep / pageSteps) % pageCount : Math.min(page, pageCount - 1);

  const key = timeline.key;
  const windowSteps = loopSteps(timeline);
  const spans = chordsInWindow(timeline).map((span) => ({ ...span, endStep: Math.min(span.endStep, windowSteps) }));
  // The list the next edit starts from: the edit, or a copy of what plays.
  const list = editedChords ?? progressionFromDoc(timeline);
  const nameOf = (/** @type {any} */ shown) => (notation === "us" ? shown.chordNameUS : shown.chordNameEU);
  const shownAt = spans.map(({ chord }) => describeChord(key, chord));
  const playingIndex = isPlaying ? playingChordIndex(timeline, currentStep) : null;
  const pills = keyChordPills(key.rootValue, key.scaleKey);
  const phrases = T.keyChordPhrases?.[pills.mode] || [];

  // The page shown: 4 measures (2 on a phone); a chord across a page's end is
  // drawn on both pages, each piece its own.
  const from = shownPage * pageSteps;
  const pieces = spans
    .map((span, index) => ({ index, start: Math.max(span.startStep, from), end: Math.min(span.endStep, from + pageSteps), span }))
    .filter((piece) => piece.end > piece.start);

  const isSelectable = (/** @type {number} */ index) => index < list.length && !isRepeat(editedChords, index);
  const choice = selected !== null && isSelectable(selected) ? selected : null;
  const fits = (/** @type {number} */ steps) => totalSteps(list) + steps <= MAX_STEPS;
  const chordsLen = editedChords ? chordsLength(editedChords) : timeline.lengthMeasures;
  // The window holds repeats: say why, and how to make them editable.
  const loopLonger = Boolean(editedChords) && windowSteps > totalSteps(/** @type {any[]} */ (editedChords));
  const loopNote = T.chordLoopLonger.replace("{n}", String(timeline.lengthMeasures));

  const hear = (/** @type {string} */ nns) => {
    if (!onHear) return;
    const [chord] = generateChordsFromNNS(key.rootValue, key.scaleKey, [nns]);
    if (chord) onHear(chord, 0);
  };
  // ▶: the chords one after the other, as a short phrase.
  const hearSequence = (/** @type {string[]} */ nnsList) => {
    previewTimers.current.forEach(clearTimeout);
    previewTimers.current = nnsList.map((nns, i) => setTimeout(() => hear(nns), i * 650));
  };
  const chordName = (/** @type {string} */ nns) => {
    const [chord] = generateChordsFromNNS(key.rootValue, key.scaleKey, [nns]);
    return chord ? (notation === "us" ? chord.chordNameUS : chord.chordNameEU) : nns;
  };
  // One gesture of F10/F11: the new list, one step of the history, the reminder.
  const applyList = (/** @type {any[]} */ next, /** @type {string} */ message) => {
    if (!next || sameList(next, list)) return;
    editChords(() => next);
    setSelected(null);
    setApplied({ list: next, message });
  };
  // A press always gives a different progression: a draw equal to the list in
  // place (about 1 seed in 80 on 4 measures) would change nothing visible.
  const proposeNew = () => {
    let next = proposeProgression({ key, length: chordsLen, seed: newSeed(), borrow });
    for (let tries = 1; tries < PROPOSE_REDRAWS && sameList(next, list); tries++) {
      next = proposeProgression({ key, length: chordsLen, seed: newSeed(), borrow });
    }
    return next;
  };
  const reminder = applied && sameList(editedChords, applied.list) ? applied : null;
  const lastIndex = list.length - 1;
  const cadences =
    choice === lastIndex
      ? cadenceKinds(list, key).map((kind) => {
          const next = strengthenCadence(list, key, kind);
          let from = 0;
          while (from < list.length && sameList([next[from]], [list[from]])) from++;
          const changed = next.slice(from);
          // What the chip names: the new chords (secondary: the one added before the last).
          const added = kind === "secondary" ? [next[next.length - 2]] : changed;
          return {
            kind,
            next,
            label: T.cadence[kind].label.replace("{target}", chordName(list[lastIndex].nns)),
            why: T.cadence[kind].why,
            names: added.map((c) => chordName(c.nns)),
            // Heard as it will play: the changed chords, then the arrival (the loop's first chord).
            phrase: [...changed.map((c) => c.nns), list[0].nns],
          };
        })
      : [];
  const variants =
    choice !== null
      ? chordVariants(list[choice].nns, key, { borrow }).map((v) => ({
          ...v,
          name: chordName(v.nns),
          roman: toRoman(v.nns),
          why: v.kind === "mediant" ? T.variantWhy.mediant : v.type === "chord_minor" ? T.variantWhy.relativeFromMajor : T.variantWhy.relativeFromMinor,
        }))
      : [];
  const durationLabel = (/** @type {number} */ steps) => (steps >= STEPS_PER_MEASURE ? T.chordDurationWhole : T.chordDurationHalf);

  return (
    <section className="proto-a__chords" data-s1="chord-lane" data-fn="composer.progression" aria-label={T.chordLaneAria} data-playing-index={playingIndex ?? ""} data-playing-name={playingIndex !== null && shownAt[playingIndex] ? nameOf(shownAt[playingIndex]) : ""}>
      <div className="proto-a__chords-bar">
        <span className="proto-a__inst-title">{T.chordLaneTitle}</span>
        <button
          type="button"
          className={`proto-a__btn proto-a__btn--square ${helpOpen ? "is-active" : ""}`}
          aria-expanded={helpOpen}
          aria-label={T.chordLaneHelpButton}
          title={T.chordLaneHelpButton}
          data-fn="composer.progression-aide"
          onClick={() => setHelpOpen((open) => !open)}
        >
          ?
        </button>
        <div className="proto-a__chords-boxes" style={{ gridTemplateColumns: `repeat(${pageSteps / 8}, minmax(0, 1fr))` }}>
          {pieces.map(({ index, start, end, span }) => {
            const shown = shownAt[index];
            const column = `${(start - from) / 8 + 1} / span ${(end - start) / 8}`;
            const playing = playingIndex === index;
            const attrs = {
              "data-chord-index": index,
              "data-start-step": span.startStep,
              "data-end-step": span.endStep,
              "data-chord-name": nameOf(shown),
              // What the box stands for, for the probes: the root and the type
              // its name is drawn from (timeline.js describeChord).
              "data-chord-root": span.chord.rootPc,
              "data-chord-type": span.chord.type,
            };
            const label = (
              <>
                <span className="proto-a__chord-name">{nameOf(shown)}</span>
                <span className="proto-a__chord-roman">{toRoman(shown.nns)}</span>
              </>
            );
            if (!isSelectable(index)) {
              return (
                <div key={`${index}-${start}`} className={`proto-a__chord is-repeat ${playing ? "is-playing" : ""}`} style={{ gridColumn: column }} title={T.chordRepeatHint} {...attrs}>
                  {label}
                </div>
              );
            }
            return (
              <button
                key={`${index}-${start}`}
                type="button"
                className={`proto-a__chord ${choice === index ? "is-active" : ""} ${playing ? "is-playing" : ""}`}
                style={{ gridColumn: column }}
                aria-pressed={choice === index}
                aria-label={`${T.chordPickerTitle.replace("{n}", String(index + 1))} : ${nameOf(shown)}, ${durationLabel(span.endStep - span.startStep)}`}
                onClick={() => {
                  setApplied(null);
                  setSelected(choice === index ? null : index);
                  if (choice !== index && onHear) onHear(shown, index);
                }}
                {...attrs}
              >
                {label}
              </button>
            );
          })}
        </div>
        {loopLonger && (
          <button
            type="button"
            className="proto-a__btn proto-a__btn--square"
            data-testid="chord-loop-note"
            aria-label={loopNote}
            title={loopNote}
            onClick={() => setHelpOpen(true)}
          >
            ↻
          </button>
        )}
        {pageCount > 1 && (
          <div className="proto-a__segments" role="group" aria-label={T.chordPagesGroup} data-testid="chord-pages">
            {Array.from({ length: pageCount }, (_, p) => (
              <button
                key={p}
                type="button"
                className={`proto-a__segment ${shownPage === p ? "is-active" : ""}`}
                aria-pressed={shownPage === p}
                aria-label={T.chordPage.replace("{n}", String(p + 1)).replace("{from}", String(p * (pageSteps / STEPS_PER_MEASURE) + 1)).replace("{to}", String((p + 1) * (pageSteps / STEPS_PER_MEASURE)))}
                data-page={p}
                onClick={() => setPage(p)}
              >
                {p + 1}
              </button>
            ))}
          </div>
        )}
        <div className="proto-a__chords-propose" role="group" aria-label={T.proposeGroup} data-fn="composer.progression-proposer">
          <button
            type="button"
            className="proto-a__btn"
            data-testid="chord-propose"
            title={T.proposeHint}
            onClick={() => applyList(proposeNew(), T.proposeDone)}
          >
            {T.proposeButton}
          </button>
          <div className="proto-a__segments">
            <button
              type="button"
              className={`proto-a__segment ${borrow ? "is-active" : ""}`}
              aria-pressed={borrow}
              data-testid="chord-borrow"
              title={T.borrowHint}
              onClick={() => setBorrow((b) => !b)}
            >
              {T.borrowToggle}
            </button>
          </div>
        </div>
        <div className="proto-a__chords-length" role="group" aria-label={T.chordLengthGroup} title={T.chordLengthHelp} data-fn="composer.progression-longueur">
          <span className="proto-a__muted">{T.chordLengthGroup}</span>
          <div className="proto-a__segments">
            {TIMELINE_LENGTHS.map((n) => (
              <button
                key={n}
                type="button"
                className={`proto-a__segment ${chordsLen === n ? "is-active" : ""}`}
                aria-pressed={chordsLen === n}
                aria-label={`${n} ${n > 1 ? T.chordMeasures : T.chordMeasure}`}
                data-length={n}
                onClick={() => {
                  setSelected(null);
                  editChords((l) => resizeChords(l, n));
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <span className="proto-a__muted">{T.chordMeasures}</span>
        </div>
      </div>
      {/* The help and the choice open OVER what follows (absolute, under
          the bar): the row keeps its one line, the page its height. */}
      {helpOpen && (
        <div className="proto-a__chords-pop proto-a__chords-help" role="note">
          <p>{T.chordLaneHelp}</p>
          {loopLonger && <p>{loopNote}</p>}
          <button type="button" className="proto-a__btn" onClick={() => setHelpOpen(false)}>
            {T.close}
          </button>
        </div>
      )}

      {reminder && choice === null && !helpOpen && (
        <div className="proto-a__chords-pop proto-a__chords-reminder" role="status" data-testid="chord-undo-reminder">
          <span className="proto-a__muted">{reminder.message}</span>
          <div className="proto-a__chord-chips">
            {reminder.list.map((chord, i) => (
              <span key={i} className={`proto-a__chord-chip ${chord.durationSteps < STEPS_PER_MEASURE ? "is-half" : ""}`}>
                {chordName(chord.nns)}
              </span>
            ))}
          </div>
          <div className="proto-a__spacer" />
          {onUndo && (
            <button
              type="button"
              className="proto-a__btn"
              data-testid="chord-undo"
              onClick={() => {
                onUndo();
                setApplied(null);
              }}
            >
              {T.undoAction}
            </button>
          )}
        </div>
      )}

      {choice !== null && (
        <ChordChoice
          T={T}
          index={choice}
          list={list}
          name={nameOf(shownAt[choice])}
          roman={toRoman(shownAt[choice].nns)}
          nns={shownAt[choice].nns}
          pills={pills}
          phrases={phrases}
          notation={notation}
          fits={fits}
          keyRoot={key.rootValue}
          scaleKey={key.scaleKey}
          onReplace={(nns) => {
            editChords((l) => replaceChord(l, choice, nns));
            hear(nns);
          }}
          onInsertAfter={(nns) => {
            const steps = fits(STEPS_PER_MEASURE) ? STEPS_PER_MEASURE : STEPS_PER_MEASURE / 2;
            editChords((l) => insertChordAfter(l, choice, nns, steps));
            setSelected(choice + 1);
            hear(nns);
          }}
          onRemove={() => {
            editChords((l) => removeChord(l, choice));
            setSelected(null);
          }}
          onDuration={(steps) => editChords((l) => setChordDuration(l, choice, steps))}
          onClose={() => setSelected(null)}
          variants={variants}
          onHearOne={hear}
          onVariant={(nns) => {
            applyList(replaceChord(list, choice, nns), T.variantDone);
            hear(nns);
          }}
          cadences={cadences}
          onHearSequence={hearSequence}
          onCadence={(next) => applyList(next, T.cadenceDone)}
        />
      )}
    </section>
  );
}

/**
 * The French reasons theory.js's getNextChordSuggestions gives, mapped to the
 * page's own words (it is read, not changed, by this ticket).
 *
 * @param {Record<string, any>} T
 * @param {string} reason
 */
function reasonText(T, reason) {
  const R = T.chordReasons || {};
  if (reason.startsWith("Enchaînement diatonique")) return R.diatonic ?? reason;
  const aim = /^Transformation en dominante pour viser (.+)$/.exec(reason);
  if (aim) return (R.dominantFor ?? reason).replace("{target}", aim[1]);
  if (reason.startsWith("Mouvement vers la dominante")) return R.toDominant ?? reason;
  if (reason.startsWith("Mouvement vers la relative mineure")) return R.toRelative ?? reason;
  if (reason.startsWith("Résolution naturelle")) return R.secondary ?? reason;
  return reason;
}

/**
 * The choice under the row, for the touched chord.
 *
 * @param {Object} props
 * @param {Record<string, any>} props.T
 * @param {number} props.index
 * @param {import("../core/progressionEdit").EditedChord[]} props.list
 * @param {string} props.name
 * @param {string} props.roman
 * @param {string} props.nns
 * @param {any[] & { mode: "major"|"minor" }} props.pills
 * @param {string[]} props.phrases
 * @param {string} props.notation
 * @param {(steps: number) => boolean} props.fits
 * @param {number} props.keyRoot
 * @param {string} props.scaleKey
 * @param {(nns: string) => void} props.onReplace
 * @param {(nns: string) => void} props.onInsertAfter
 * @param {() => void} props.onRemove
 * @param {(steps: number) => void} props.onDuration
 * @param {() => void} props.onClose
 * @param {{ nns: string, kind: string, name: string, roman: string, why: string }[]} props.variants F10's relative and mediant
 * @param {(nns: string) => void} props.onHearOne
 * @param {(nns: string) => void} props.onVariant
 * @param {{ kind: string, next: any[], label: string, why: string, names: string[], phrase: string[] }[]} props.cadences
 *   F11's kinds that apply (the last chord only)
 * @param {(nnsList: string[]) => void} props.onHearSequence
 * @param {(next: any[]) => void} props.onCadence
 */
function ChordChoice({ T, index, list, name, roman, nns, pills, phrases, notation, fits, keyRoot, scaleKey, onReplace, onInsertAfter, onRemove, onDuration, onClose, variants, onHearOne, onVariant, cadences, onHearSequence, onCadence }) {
  const current = list[index];
  const half = STEPS_PER_MEASURE / 2;
  const suggestions = getNextChordSuggestions(nns)
    .map((/** @type {{ chord: string, reason: string }} */ s) => {
      const [chord] = generateChordsFromNNS(keyRoot, scaleKey, [s.chord]);
      if (!chord) return null;
      const pill = pills.find((p) => p.chord.rootNote?.value === chord.rootNote?.value && p.nns === chord.nns);
      return {
        nns: chord.nns,
        roman: toRoman(s.chord),
        name: notation === "us" ? chord.chordNameUS : chord.chordNameEU,
        // A chord of the key says what it does in plain words (the pills'
        // phrases); another one keeps the theory's reason.
        why: pill ? phrases[pill.degree - 1] ?? reasonText(T, s.reason) : reasonText(T, s.reason),
      };
    })
    .filter(Boolean);

  return (
    <div className="proto-a__chords-pop proto-a__chord-choice" data-testid="chord-choice" aria-label={`${T.chordPickerTitle.replace("{n}", String(index + 1))} : ${name}`}>
      <div className="proto-a__chord-choice-head">
        <span className="proto-a__inst-title">
          {T.chordPickerTitle.replace("{n}", String(index + 1))} : {name} ({roman})
        </span>
        <div className="proto-a__spacer" />
        <button type="button" className="proto-a__btn" data-fn="composer.progression-fermer" onClick={onClose}>
          {T.close}
        </button>
      </div>
      <KeyChordsRow
        T={{ ...T, keyChordsLabel: T.chordReplaceLabel, keyChordsAria: T.chordReplaceAria, keyChordHint: T.chordReplaceHint }}
        pills={pills}
        notation={notation}
        onTouch={(pill) => onReplace(pill.nns)}
        fn="composer.progression-remplacer"
        testId="chord-replace"
        s1="chord-replace"
      />
      <div className="proto-a__chord-actions">
        <button
          type="button"
          className="proto-a__btn"
          data-fn="composer.progression-inserer"
          disabled={!fits(half)}
          title={fits(half) ? T.chordInsertHint : T.chordFull}
          onClick={() => onInsertAfter(current.nns)}
        >
          {T.chordInsertAfter}
        </button>
        <button type="button" className="proto-a__btn" data-fn="composer.progression-retirer" disabled={list.length <= 1} onClick={onRemove}>
          {T.chordRemove}
        </button>
        <div className="proto-a__chords-length" role="group" aria-label={T.chordDurationGroup} data-fn="composer.progression-duree">
          <span className="proto-a__muted">{T.chordDurationGroup}</span>
          <div className="proto-a__segments">
            {[STEPS_PER_MEASURE, half].map((steps) => (
              <button
                key={steps}
                type="button"
                className={`proto-a__segment ${current.durationSteps === steps ? "is-active" : ""}`}
                aria-pressed={current.durationSteps === steps}
                data-duration={steps}
                disabled={current.durationSteps !== steps && !fits(steps - current.durationSteps)}
                onClick={() => onDuration(steps)}
              >
                {steps === STEPS_PER_MEASURE ? T.chordDurationWhole : T.chordDurationHalf}
              </button>
            ))}
          </div>
        </div>
      </div>
      {variants.length > 0 && (
        <div className="proto-a__chord-suggestions" role="group" aria-label={T.variantLabel} data-testid="chord-variants">
          <span className="proto-a__muted">{T.variantLabel}</span>
          {variants.map((v) => (
            <div key={v.nns} className="proto-a__chord-offer" data-variant={v.nns} data-variant-kind={v.kind}>
              <button type="button" className="proto-a__btn proto-a__btn--square" aria-label={T.previewAria.replace("{name}", v.name)} title={T.previewAria.replace("{name}", v.name)} onClick={() => onHearOne(v.nns)}>
                ▶
              </button>
              <button type="button" className="proto-a__btn proto-a__chord-suggestion" aria-label={`${T.variantReplace} : ${v.name} (${v.roman}), ${v.why}`} onClick={() => onVariant(v.nns)}>
                <span className="proto-a__chord-name">
                  {v.name} <span className="proto-a__chord-roman">{v.roman}</span>
                </span>
                <span className="proto-a__chord-why">{v.why}</span>
                <span className="proto-a__chord-place">{T.variantReplace}</span>
              </button>
            </div>
          ))}
        </div>
      )}
      {cadences.length > 0 && (
        <div className="proto-a__chord-suggestions" role="group" aria-label={T.cadenceLabel} data-testid="chord-cadences">
          <span className="proto-a__muted">{T.cadenceLabel}</span>
          {cadences.map((c) => (
            <div key={c.kind} className="proto-a__chord-offer" data-cadence={c.kind}>
              <button type="button" className="proto-a__btn proto-a__btn--square" aria-label={T.previewAria.replace("{name}", c.label)} title={T.previewAria.replace("{name}", c.label)} onClick={() => onHearSequence(c.phrase)}>
                ▶
              </button>
              <button type="button" className="proto-a__btn proto-a__chord-suggestion" aria-label={`${c.label} : ${c.names.join(" | ")}, ${c.why}`} onClick={() => onCadence(c.next)}>
                <span className="proto-a__chord-name">
                  {c.label} <span className="proto-a__chord-roman">{c.names.join(" | ")}</span>
                </span>
                <span className="proto-a__chord-why">{c.why}</span>
                <span className="proto-a__chord-place">{T.cadenceApply}</span>
              </button>
            </div>
          ))}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className="proto-a__chord-suggestions" role="group" aria-label={T.chordSuggestionsLabel} data-fn="composer.progression-suggestions">
          <span className="proto-a__muted">{T.chordSuggestionsLabel}</span>
          {suggestions.map((s) => s && (
            <button
              key={s.nns}
              type="button"
              className="proto-a__btn proto-a__chord-suggestion"
              data-suggestion={s.nns}
              disabled={!fits(half)}
              aria-label={`${T.chordPlaceAfter} : ${s.name} (${s.roman}), ${s.why}`}
              onClick={() => onInsertAfter(s.nns)}
            >
              <span className="proto-a__chord-name">
                {s.name} <span className="proto-a__chord-roman">{s.roman}</span>
              </span>
              <span className="proto-a__chord-why">{s.why}</span>
              <span className="proto-a__chord-place">{T.chordPlaceAfter}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
