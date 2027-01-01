// @ts-check
import React from "react";
import { CONTINUE_WAYS, PHRASE_BARS, continuationCount } from "../core/phraseContinue";
import { STEPS_PER_MEASURE } from "../core/timeline";

/** The label keys of each way (translations `continuePhrase`). */
const WAY_KEYS = { same: "waySame", follow: "wayFollow", wider: "wayWider", reversed: "wayReversed" };
const REASONS = { tooShort: "reasonShort", empty: "reasonEmpty", outOfScale: "reasonScale" };

/**
 * @typedef {Object} Continuation
 * @property {any} T the labels (translations `continuePhrase`)
 * @property {(options: { phraseBars: number, ways?: any[] }) => import("../core/phraseContinue").Continuation|null} preview
 * @property {(options: { phraseBars: number, ways?: any[] }) => void} apply
 * @property {number} bars the loop's window, in measures
 * @property {(bar: number) => string} chordsAt the chords over a measure, named
 * @property {(midi: number) => string} noteName
 */

/**
 * VMU-284 — the « Continuer ma phrase » tab of the melody panel (MelodyLane.jsx):
 * the phrase's length, then one column per block of the loop — the phrase, then
 * each block with its way and the notes it would play —, what the button will
 * replace, and « Continuer » (one undo step, core/phraseContinue.js).
 *
 * @param {Object} props
 * @param {Continuation} props.api
 * @param {boolean} props.proposing the proposal is on: « Continuer » freezes it
 * @param {{ bars: number, ways: any[] }} props.phrase
 * @param {(next: { bars: number, ways: any[] }) => void} props.onPhrase
 */
export default function ContinuePhrase({ api, proposing, phrase, onPhrase }) {
  const { T, bars, chordsAt, noteName } = api;
  const options = { phraseBars: phrase.bars, ways: phrase.ways };
  const result = api.preview(options);
  if (!result) return null;
  const size = phrase.bars;
  const columns = Math.max(1, Math.floor(bars / size));
  const blockName = (/** @type {number} */ block) => {
    const first = block * size + 1;
    return size === 1 ? T.bar.replace("{n}", String(first)) : T.barRange.replace("{a}", String(first)).replace("{b}", String(first + size - 1));
  };
  const notesOf = (/** @type {number} */ block) => {
    const from = block * size * STEPS_PER_MEASURE;
    const to = from + size * STEPS_PER_MEASURE;
    return result.notes.filter((note) => note.step >= from && note.step < to).map((note) => noteName(note.midi)).join(" ");
  };
  const reason = result.reason ? (result.reason === "empty" && size === 2 ? T.reasonEmptyTwo : T[REASONS[result.reason]]) : "";
  const approximateBlocks = [...new Set(result.approximate.map((step) => Math.floor(step / (size * STEPS_PER_MEASURE))))];
  const setWay = (/** @type {number} */ index, /** @type {string} */ way) => {
    const ways = Array.from({ length: continuationCount(bars * STEPS_PER_MEASURE, size) }, (_, i) => (i === index ? way : result.ways[i]));
    onPhrase({ bars: size, ways });
  };

  return (
    <div className="continue-phrase" data-melody="continue">
      <div className="bass-lane__row" role="group" aria-label={T.phraseLength} data-melody="phrase-bars">
        <span className="bass-lane__name">{T.phraseLength}</span>
        {PHRASE_BARS.map((value) => (
          <button
            key={value}
            type="button"
            className={`proto-a__btn bass-lane__chip ${size === value ? "is-active" : ""}`}
            aria-pressed={size === value}
            data-melody={`phrase-bars-${value}`}
            onClick={() => onPhrase({ bars: value, ways: [] })}
          >
            {value === 1 ? T.oneBar : T.twoBars}
          </button>
        ))}
      </div>
      <div className="continue-phrase__grid">
        {Array.from({ length: columns }, (_, block) => (
          <div key={block} className="continue-phrase__block" data-melody={`block-${block}`}>
            <span className="continue-phrase__title">
              {blockName(block)} · {Array.from({ length: size }, (_, i) => chordsAt(block * size + i)).join(" ")}
            </span>
            {block === 0 ? (
              <span className="continue-phrase__mine">{T.phrase}</span>
            ) : (
              <select
                className="continue-phrase__way"
                aria-label={T.wayFor.replace("{bars}", blockName(block))}
                title={T[`${WAY_KEYS[result.ways[block - 1]]}Hint`]}
                value={result.ways[block - 1]}
                data-melody={`way-${block}`}
                onChange={(e) => setWay(block - 1, e.target.value)}
              >
                {CONTINUE_WAYS.map((way) => (
                  <option key={way} value={way}>
                    {T[WAY_KEYS[way]]}
                  </option>
                ))}
              </select>
            )}
            <span className="continue-phrase__notes" data-melody={`notes-${block}`}>
              {notesOf(block) || "—"}
            </span>
          </div>
        ))}
      </div>
      {!result.reason && (
        <p className="continue-phrase__say" aria-live="polite" data-melody="say">
          {result.written ? T.written : result.replaces ? T.replaces : ""}
          {!result.written && proposing ? ` ${T.freezes}` : ""}
        </p>
      )}
      {approximateBlocks.length > 0 && (
        <p className="continue-phrase__say" data-melody="approximate">
          {T.approximate.replace("{n}", String(result.approximate.length)).replace("{bars}", approximateBlocks.map(blockName).join(", "))}
        </p>
      )}
      <div className="bass-lane__row">
        <button
          type="button"
          className="proto-a__btn"
          disabled={Boolean(result.reason)}
          aria-describedby={reason ? "continue-phrase-reason" : undefined}
          data-melody="continue-go"
          onClick={() => api.apply(options)}
        >
          {T.go}
        </button>
      </div>
      {reason && (
        <p id="continue-phrase-reason" className="continue-phrase__say" data-melody="reason">
          {reason}
        </p>
      )}
      <p className="bass-lane__help">{T.help}</p>
      <p className="bass-lane__help">{T.sections}</p>
    </div>
  );
}
