// @ts-check
import React, { useLayoutEffect, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { WRITE_OCTAVES, cellDegree, noteName, writtenPitch } from "../../core/melodyWrite";
import "./MelodyCellPicker.css";

/** Room kept between the picker and the window's edges, and the cell. */
const MARGIN = 8;
const GAP = 6;

/** The parity registry's name of the pastilles' groups (the notes outside the key, rare, have none). */
const GROUP_FN = { chord: "composer.melodie-notes-accord", key: "composer.melodie-notes-tonalite" };

/** "+1", "0", "−1": the octave of the line, signed. */
const signed = (/** @type {number} */ n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/**
 * VMU-130 (step C) — the note picker of a « Mélodie » cell: a small popover
 * anchored to the cell, with the notes that can go there under the cell's
 * chord (core/melodyWrite.js cellChoices) as pastilles labelled by degree and
 * note name — filled for the chord's notes, dotted for the key's other notes
 * (and, on a chord borrowed from outside the key, plain for a note in
 * neither) —, « Silence » to empty the cell, the octave of the line ↓ / ↑,
 * and « ▶ Écouter la mesure ». One note per cell: a choice replaces the
 * cell's note and leaves the picker open, to try another.
 *
 * Keyboard: the arrows move between the pastilles and « Silence », Enter
 * chooses, Escape closes; focus then returns to the cell.
 *
 * Drawn over the page (a portal into A′'s root, `position: fixed`), clamped
 * to the window: it never adds height to the Studio.
 *
 * VMU-261, `sheet` (the upright phone, 390 px): not a popover by the cell but a
 * bottom sheet anchored to the screen's foot, a part of the phone's drawer (the
 * portal goes into it: no window over the instrument). The cell stays visible
 * above it: the drawer's body scrolls the cell clear of the sheet when it opens.
 *
 * @param {Object} props
 * @param {any} props.T the labels (translations `melodyWrite`)
 * @param {number} props.step the cell, absolute
 * @param {import("../../core/timeline").TimelineCell|null} props.cell what it holds
 * @param {import("../../core/melodyWrite").CellChoices|null} props.choices
 * @param {string} props.chordName the chord over the cell, in the page's notation
 * @param {number[]} [props.targets] VMU-260: the pitch classes « Notes à viser » marks on that chord (none with « Aucune »)
 * @param {string} props.notation "eu" | "us"
 * @param {HTMLElement} props.anchor the cell
 * @param {boolean} [props.sheet] the upright phone: a bottom sheet of the screen
 * @param {boolean} props.playing the loop plays (the bar is heard in turn)
 * @param {boolean} props.muted the row is muted in the section
 * @param {"proposal"|"line"|null} props.notice what the last choice froze
 * @param {(pitch: string|null) => void} props.onChoose
 * @param {() => void} props.onHear
 * @param {(returnFocus: boolean) => void} props.onClose
 */
export default function MelodyCellPicker({ T, step, cell, choices, chordName, targets = [], notation, anchor, sheet = false, playing, muted, notice, onChoose, onHear, onClose }) {
  const current = cellDegree(cell);
  const [octave, setOctave] = useState(current?.octave ?? 0);
  const rootRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const [place, setPlace] = useState(/** @type {{ left: number, top: number, maxHeight: number }|null} */ (null));
  const n = step + 1;

  // Under the cell, or over it when the window has no room below; always inside the window.
  // The sheet has no place to find: it sits at the screen's foot. It only keeps the
  // cell in view above it, by moving the drawer's body (never the page).
  useLayoutEffect(() => {
    const measure = () => {
      const box = rootRef.current;
      if (!box || !anchor.isConnected) return;
      if (sheet) {
        const scroller = /** @type {HTMLElement|null} */ (anchor.closest(".phone-drawer__body"));
        if (scroller) {
          const cellRect = anchor.getBoundingClientRect();
          const clearTop = window.innerHeight - box.offsetHeight - GAP;
          const roomTop = scroller.getBoundingClientRect().top + GAP;
          // Down to the sheet's top edge, never so far that the cell leaves the body's top.
          const delta = Math.min(cellRect.bottom - clearTop, cellRect.top - roomTop);
          if (delta > 0) scroller.scrollTop += delta;
        }
        setPlace({ left: 0, top: 0, maxHeight: 0 });
        return;
      }
      const cellRect = anchor.getBoundingClientRect();
      const width = box.offsetWidth;
      const height = box.scrollHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const left = Math.max(MARGIN, Math.min(cellRect.left, vw - width - MARGIN));
      let top = cellRect.bottom + GAP;
      if (top + height > vh - MARGIN) {
        const above = cellRect.top - GAP - height;
        top = above >= MARGIN ? above : Math.max(MARGIN, vh - height - MARGIN);
      }
      setPlace({ left, top, maxHeight: vh - 2 * MARGIN });
    };
    measure();
    window.addEventListener("resize", measure);
    if (!sheet) window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [anchor, sheet]);

  // Focus: the chosen pastille, else the first one, else « Fermer » — once,
  // when the picker is placed (hidden until then, it cannot take the focus);
  // a choice afterwards keeps the focus where it is.
  const focusedRef = useRef(false);
  useEffect(() => {
    const box = rootRef.current;
    if (!box || !place || focusedRef.current) return;
    focusedRef.current = true;
    const target = box.querySelector('[data-kind][aria-pressed="true"]') || box.querySelector("[data-kind]") || box.querySelector("[data-pick-close]");
    /** @type {HTMLElement|null} */ (target)?.focus();
  }, [place]);

  // A press outside (but on the cell itself, which toggles) closes it, the focus left where it went.
  useEffect(() => {
    const outside = (/** @type {PointerEvent} */ e) => {
      const target = /** @type {Node} */ (e.target);
      if (rootRef.current?.contains(target) || anchor.contains(target)) return;
      onClose(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [anchor, onClose]);

  const onKeyDown = (/** @type {React.KeyboardEvent} */ e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
      return;
    }
    const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1, Home: -Infinity, End: Infinity };
    if (!(e.key in keys)) return;
    const items = /** @type {HTMLElement[]} */ ([...(rootRef.current?.querySelectorAll("[data-pick]") ?? [])]);
    if (items.length === 0) return;
    e.preventDefault();
    const at = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    const delta = keys[e.key];
    const next = delta === -Infinity ? 0 : delta === Infinity ? items.length - 1 : at < 0 ? 0 : (at + delta + items.length) % items.length;
    items[next].focus();
  };

  /** Moves the octave; a note already in the cell moves with it (one undo step). */
  const moveOctave = (/** @type {number} */ delta) => {
    const next = octave + delta;
    if (!WRITE_OCTAVES.includes(next)) return;
    setOctave(next);
    if (current) onChoose(writtenPitch(current.degree, next));
  };

  const groups = choices
    ? [
        { kind: "chord", label: T.chordTones, aria: T.noteChord },
        { kind: "key", label: T.keyNotes, aria: T.noteKey },
        { kind: "outside", label: T.outsideNotes, aria: T.noteOutside },
      ].map((group) => ({ ...group, notes: choices.notes.filter((note) => note.kind === group.kind) })).filter((group) => group.notes.length > 0)
    : [];
  const isTarget = (/** @type {number} */ pc) => targets.includes(pc);
  const hasTargets = groups.some((group) => group.notes.some((note) => isTarget(note.pc)));
  const hearHint = muted ? T.hearMuted : playing ? T.hearPlaying : T.hearHint;

  // The sheet is a part of the phone's drawer (its registry names are the drawer's own).
  const host = /** @type {HTMLElement} */ ((sheet ? anchor.closest(".phone-drawer") : null) ?? anchor.closest(".proto-a") ?? document.body);
  return createPortal(
    <div
      ref={rootRef}
      className={`melody-pick${sheet ? " melody-pick--sheet" : ""}`}
      role="dialog"
      aria-label={T.dialog.replace("{n}", String(n))}
      data-melody-pick={step}
      data-fn="composer.melodie-ecrire"
      style={!place ? { visibility: "hidden" } : sheet ? undefined : { left: place.left, top: place.top, maxHeight: place.maxHeight }}
      onKeyDown={onKeyDown}
    >
      <div className="melody-pick__head">
        <span className="melody-pick__title">{choices ? T.title.replace("{n}", String(n)).replace("{chord}", chordName) : T.titleNoChord.replace("{n}", String(n))}</span>
        <button type="button" className="proto-a__btn melody-pick__close" aria-label={T.close} title={T.close} data-pick-close="" onClick={() => onClose(true)}>
          ✕
        </button>
      </div>
      {!choices ? <p className="melody-pick__help">{T.noChord}</p> : null}
      {groups.map((group) => (
        <div key={group.kind} className="melody-pick__group" role="group" aria-label={group.label} data-fn={GROUP_FN[group.kind]}>
          <span className="melody-pick__label">{group.label}</span>
          <div className="melody-pick__notes">
            {group.notes.map((note) => {
              const name = noteName(note.pc, notation);
              const chosen = Boolean(current && current.degree === note.degree && current.octave === octave);
              return (
                <button
                  key={note.degree}
                  type="button"
                  className={`melody-pick__note melody-pick__note--${note.kind}${chosen ? " is-chosen" : ""}${isTarget(note.pc) ? " is-target" : ""}`}
                  aria-pressed={chosen}
                  aria-label={group.aria.replace("{d}", String(note.degree)).replace("{name}", name) + (isTarget(note.pc) ? `, ${T.noteTarget}` : "")}
                  data-target={isTarget(note.pc) ? "" : undefined}
                  data-pick={note.degree}
                  data-kind={note.kind}
                  onClick={() => onChoose(writtenPitch(note.degree, octave))}
                >
                  <span className="melody-pick__degree">{note.degree}</span>
                  <span className="melody-pick__name">{name}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {hasTargets ? <p className="melody-pick__legend" data-pick-legend="">{T.targetLegend}</p> : null}
      <div className="melody-pick__row">
        {choices ? (
          <span className="melody-pick__octave" role="group" aria-label={T.octave} data-fn="composer.melodie-octave">
            <span className="melody-pick__label">{T.octave}</span>
            <button type="button" className="proto-a__btn proto-a__btn--square" aria-label={T.octaveDown} title={T.octaveDown} disabled={!WRITE_OCTAVES.includes(octave - 1)} data-pick-octave="down" onClick={() => moveOctave(-1)}>
              ↓
            </button>
            <output className="melody-pick__octave-value" data-pick-octave="value">{signed(octave)}</output>
            <button type="button" className="proto-a__btn proto-a__btn--square" aria-label={T.octaveUp} title={T.octaveUp} disabled={!WRITE_OCTAVES.includes(octave + 1)} data-pick-octave="up" onClick={() => moveOctave(1)}>
              ↑
            </button>
          </span>
        ) : null}
        <button
          type="button"
          className={`proto-a__btn melody-pick__silence${cell ? "" : " is-active"}`}
          aria-pressed={!cell}
          title={T.silenceHint}
          data-pick="silence"
          data-fn="composer.melodie-silence"
          onClick={() => onChoose(null)}
        >
          {T.silence}
        </button>
        {choices ? (
          <button type="button" className="proto-a__btn" title={hearHint} aria-label={`${T.hear} — ${hearHint}`} disabled={playing || muted} data-pick-hear="" data-fn="composer.melodie-ecouter" onClick={onHear}>
            {T.hear}
          </button>
        ) : null}
      </div>
      {choices && T.singCell ? <p className="compose-tip" data-pick-tip="">{T.singCell}</p> : null}
      <p className="melody-pick__notice" aria-live="polite" data-pick-notice={notice ?? undefined}>
        {notice === "proposal" ? T.frozeProposal : notice === "line" ? T.frozeLine : ""}
      </p>
    </div>,
    host,
  );
}
