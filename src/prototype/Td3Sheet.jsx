// @ts-check
import React from "react";
import { createPortal } from "react-dom";
import { TD3_BASE_OCTAVE } from "../audio/td3Sheet";
import "./Td3Sheet.css";

/**
 * VMU-245 — « Fiche TD-3 »: the bass line being played, written step by step to
 * key into a Behringer TD-3 by hand (audio/td3Sheet.js). A modal on screen,
 * and the only thing `window.print()` prints (Td3Sheet.css). Each pattern is a
 * grid of at most 16 columns (step numbers, then the TIME line), then its PITCH
 * line: the notes in the order they are keyed, with ↓ / ↑ and the A / S marks.
 *
 * @param {Object} props
 * @param {any} props.T the labels (translations `td3Sheet`)
 * @param {import("../audio/td3Sheet").Td3Pattern[]} props.patterns
 * @param {() => void} props.onClose
 */
export default function Td3Sheet({ T, patterns, onClose }) {
  const fill = (/** @type {string} */ text, /** @type {Record<string, string|number>} */ values) =>
    Object.entries(values).reduce((out, [k, v]) => out.replaceAll(`{${k}}`, String(v)), text);
  const warnings = patterns.flatMap((p) => p.warnings);
  const slideLast = patterns.some((p) => p.notes.at(-1)?.slide);
  const SHORT = /** @type {const} */ ({ note: T.noteShort, tie: T.tieShort, rest: T.restShort });
  const LONG = /** @type {const} */ ({ note: T.note, tie: T.tie, rest: T.rest });
  const arrow = (/** @type {number} */ octave) => (octave === 0 ? "" : (octave > 0 ? "↑" : "↓").repeat(Math.abs(octave)));

  return createPortal(
    <div
      className="td3-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={T.title}
      data-td3="sheet"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="td3-sheet__card">
        <div className="td3-sheet__bar td3-sheet__noprint">
          <h2 className="td3-sheet__title">{T.title}</h2>
          <button type="button" className="td3-sheet__btn" data-td3="print" onClick={() => window.print()}>{T.print}</button>
          <button type="button" className="td3-sheet__btn" data-td3="close" autoFocus onClick={onClose}>{T.close}</button>
        </div>
        <h2 className="td3-sheet__title td3-sheet__printonly">{T.title}</h2>
        <p className="td3-sheet__text">{T.intro}</p>
        <p className="td3-sheet__text" data-td3="legend">{T.legend}</p>

        {patterns.map((p, i) => (
          <section key={i} className="td3-sheet__pattern" data-td3="pattern" aria-label={fill(T.pattern, { n: i + 1, total: patterns.length })}>
            <h3 className="td3-sheet__h">
              {fill(T.pattern, { n: i + 1, total: patterns.length })} · <span data-td3="length">{fill(T.length, { n: p.length })}</span>
            </h3>
            <div className="td3-sheet__scroll">
              <table className="td3-sheet__grid">
                <tbody>
                  <tr>
                    <th scope="row">{T.stepRow}</th>
                    {p.time.map((_, s) => <td key={s} data-td3="step">{s + 1}</td>)}
                  </tr>
                  <tr>
                    <th scope="row">{T.timeRow}</th>
                    {p.time.map((t, s) => (
                      <td key={s} className={`td3-sheet__time is-${t}`} data-td3="time" data-kind={t} title={LONG[t]} aria-label={LONG[t]}>
                        {SHORT[t]}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="td3-sheet__h td3-sheet__sub">{T.pitchRow}</p>
            <ol className="td3-sheet__pitch" data-td3="pitch">
              {p.notes.map((n, k) => (
                <li key={k} className={`td3-sheet__note${n.outOfRange ? " is-warn" : ""}`} data-td3="note" title={fill(T.noteAt, { step: n.step })}>
                  <span className="td3-sheet__key">{n.key}</span>
                  {n.octave !== 0 && (
                    <span className="td3-sheet__oct" aria-label={n.octave > 0 ? T.octaveUp : T.octaveDown}>{arrow(n.octave)}</span>
                  )}
                  {n.accent && <span className="td3-sheet__mark" data-td3="accent" aria-label={T.accent}>A</span>}
                  {n.slide && <span className="td3-sheet__mark" data-td3="slide" aria-label={T.slide}>S</span>}
                  <span className="td3-sheet__at">{n.step}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}

        {(warnings.length > 0 || slideLast) && (
          <div className="td3-sheet__warn" data-td3="warnings">
            <h3 className="td3-sheet__h">{T.warnings}</h3>
            <ul>
              {warnings.map((w, i) => (
                <li key={i}>{fill(w.kind === "range" ? T.warnRange : T.warnBoundary, { pattern: w.pattern, step: w.step, octave: w.octave ?? 0 })}</li>
              ))}
              {slideLast && <li>{T.slideLast}</li>}
            </ul>
          </div>
        )}

        <h3 className="td3-sheet__h">{T.gestures}</h3>
        <ul className="td3-sheet__gestures">
          <li>{T.gestureLength}</li>
          <li>{T.gesturePitch}</li>
          <li>{T.gestureTime}</li>
          <li>{T.gestureMarks}</li>
        </ul>
        <p className="td3-sheet__text td3-sheet__assume">{fill(T.assumptions, { octave: TD3_BASE_OCTAVE })}</p>
      </div>
    </div>,
    document.body,
  );
}
