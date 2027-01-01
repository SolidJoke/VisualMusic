// @ts-check
import React, { useState } from "react";
import "./Vary.css";

/**
 * VMU-222 — « Une boucle qui varie », in the drum machine's header: ONE square
 * button (≈, named "Varier · 20 %" when it is on; the header has room for 48px
 * and no more) that opens the loop tools in a
 * panel — so the header keeps its height. In the panel: Varier (on/off and its
 * amount, 0-100 %), the track the tools act on, Décaler (1 or 4 steps, left or
 * right), Doubler and Figer. Varier is a setting of the Studio (a generator,
 * core/vary.js); Décaler, Doubler and Figer write real cells (the overrides),
 * each ONE step of the undo history. The cells Varier changed are marked in the
 * grid (PianoRoll.jsx).
 *
 * Every target is --hit-min high (44px, 48px at 3840).
 *
 * @param {Object} props
 * @param {any} props.T the labels (translations `vary`)
 * @param {number} props.amount 0..100
 * @param {string|null} props.track the track the tools act on (null = every lane)
 * @param {Array<{ id: string, name: string }>} props.tracks
 * @param {(value: number) => void} props.onAmount
 * @param {() => void} props.onToggle
 * @param {(id: string|null) => void} props.onTrack
 * @param {(steps: number) => void} props.onShift
 * @param {() => void} props.onDouble
 * @param {() => void} props.onFreeze
 * @param {() => void} props.onBegin an amount gesture starts
 * @param {() => void} props.onEnd an amount gesture ends
 */
export default function VaryBar({ T, amount, track, tracks, onAmount, onToggle, onTrack, onShift, onDouble, onFreeze, onBegin, onEnd }) {
  const [open, setOpen] = useState(false);
  const on = amount > 0;
  // VMU-224: the arpeggiated chord row has no pattern of its own to shift or double.
  const arpeggioOnly = track === "chords";
  const gesture = {
    onPointerDown: onBegin,
    onPointerUp: onEnd,
    onPointerCancel: onEnd,
    onKeyDown: onBegin,
    onKeyUp: onEnd,
    onBlur: onEnd,
  };
  const shiftLabel = (/** @type {number} */ steps) => (steps < 0 ? T.shiftLeft : T.shiftRight).replace("{n}", String(Math.abs(steps)));
  return (
    <div className="vary-bar" role="group" aria-label={T.group} data-vary="bar">
      <button
        type="button"
        className={`proto-a__btn proto-a__btn--square vary-bar__open ${on || open ? "is-active" : ""}`}
        aria-expanded={open}
        aria-controls="vary-panel"
        aria-label={`${T.open}${on ? ` · ${amount} %` : ""}`}
        title={`${T.open}${on ? ` · ${amount} %` : ""} — ${T.openHint}`}
        data-vary="open"
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">≈</span>
      </button>
      {open && (
        <div id="vary-panel" className="vary-bar__pop" role="group" aria-label={T.group} data-vary="panel">
          <div className="vary-bar__row">
            <button
              type="button"
              className={`proto-a__btn ${on ? "is-active" : ""}`}
              aria-pressed={on}
              title={T.varyHint}
              data-vary="toggle"
              onClick={onToggle}
            >
              {T.vary}
            </button>
            <label className="vary-bar__field" title={T.amountHint}>
              <span className="vary-bar__name">{T.amount}</span>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                className="proto-a__volume-slider vary-bar__slider"
                value={amount}
                aria-label={T.amount}
                aria-valuetext={`${amount} %`}
                style={/** @type {any} */ ({ "--value": `${amount}%` })}
                data-vary="amount"
                onChange={(e) => onAmount(Number(e.target.value))}
                {...gesture}
              />
              <output className="vary-bar__value" data-vary="amount-value">{amount} %</output>
            </label>
          </div>
          <div className="vary-bar__row">
            <label className="vary-bar__field">
              <span className="vary-bar__name">{T.track}</span>
              <select
                className="vary-bar__select"
                value={track ?? ""}
                aria-label={T.track}
                data-vary="track"
                onChange={(e) => onTrack(e.target.value === "" ? null : e.target.value)}
              >
                <option value="">{T.allTracks}</option>
                {tracks.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="vary-bar__row" role="group" aria-label={T.shift}>
            <span className="vary-bar__name">{T.shift}</span>
            {[-4, -1, 1, 4].map((steps) => (
              <button
                key={steps}
                type="button"
                className="proto-a__btn vary-bar__shift"
                aria-label={shiftLabel(steps)}
                title={arpeggioOnly ? T.arpeggioFixed : shiftLabel(steps)}
                disabled={arpeggioOnly}
                data-vary="shift"
                data-steps={steps}
                onClick={() => onShift(steps)}
              >
                {steps < 0 ? `‹ ${-steps}` : `${steps} ›`}
              </button>
            ))}
            <button type="button" className="proto-a__btn" title={arpeggioOnly ? T.arpeggioFixed : T.doubleHint} disabled={arpeggioOnly} data-vary="double" onClick={onDouble}>
              {T.double}
            </button>
            <button
              type="button"
              className="proto-a__btn"
              disabled={!on}
              title={on ? T.freezeHint : T.freezeNeeds}
              aria-label={`${T.freeze}${on ? "" : ` — ${T.freezeNeeds}`}`}
              data-vary="freeze"
              onClick={onFreeze}
            >
              {T.freeze}
            </button>
          </div>
          <p className="vary-bar__help">{T.help}</p>
          <button type="button" className="proto-a__btn" data-vary="close" onClick={() => setOpen(false)}>
            {T.close}
          </button>
        </div>
      )}
    </div>
  );
}
