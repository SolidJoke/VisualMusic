// @ts-check
import React, { useMemo, useState } from "react";
import Td3Sheet from "./Td3Sheet";
import RotaryKnob from "../components/Sequencer/RotaryKnob";
import { ACID_SCALES, BASSLINE_BARS, BASSLINE_FAMILIES } from "../core/bassline";
import "../components/Sequencer/Groove.css";
import "./BassLane.css";

/**
 * VMU-244b — « Basse électro », in the melodic sequencer's header: one button
 * that opens the module in a panel (the header keeps its height, like
 * Varier's). The module is the Studio's bass generator (core/bassline.js, the
 * `bassline` generator): the family chips (None keeps the style's bass), the
 * pitch reference (Pédale sur la tonique ↔ Suivre les accords), the length and
 * the register (VMU-176), then the rates — each a rotary knob WITH a slider
 * and a written value (the knob is hidden on a phone, the slider stays) —, the
 * toggles of the families that have them, and Figer.
 *
 * Every target is --hit-min high (44px, 48px at 3840). A drag is ONE step of
 * the undo history: `onBegin` / `onEnd` bracket it (as the groove's sliders do).
 *
 * @param {Object} props
 * @param {any} props.T the labels (translations `bassline`)
 * @param {import("../core/bassline").BasslineSettings} props.settings
 * @param {(change: Partial<import("../core/bassline").BasslineSettings>) => void} props.onChange
 * @param {(family: import("../core/bassline").BasslineFamily|null) => void} props.onFamily
 * @param {() => void} props.onFreeze
 * @param {() => void} props.onBegin a slider gesture starts
 * @param {() => void} props.onEnd a slider gesture ends
 * @param {any} [props.sheetT] VMU-245: the labels of the « Fiche TD-3 » (translations `td3Sheet`)
 * @param {() => import("../audio/td3Sheet").Td3Pattern[]} [props.sheet] VMU-245: the
 *   TD-3 patterns of the bass line being played; absent = no sheet button
 */
export default function BassLane({ T, settings, onChange, onFamily, onFreeze, onBegin, onEnd, sheetT, sheet }) {
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Worked out only while the panel or the sheet is open: it plays the loop's events once.
  const patterns = useMemo(() => (sheet && (open || sheetOpen) ? sheet() : null), [sheet, open, sheetOpen]);
  const hasSheet = Boolean(patterns && patterns.some((p) => p.notes.length > 0));
  const { family } = settings;
  const on = family !== null;
  const gesture = {
    onPointerDown: onBegin,
    onPointerUp: onEnd,
    onPointerCancel: onEnd,
    onKeyDown: onBegin,
    onKeyUp: onEnd,
    onBlur: onEnd,
  };
  /** @param {"accents"|"slides"|"density"|"variation"} key */
  const rate = (key) => {
    const value = settings[key];
    return (
      <label className="bass-lane__field" title={T[`${key}Hint`]} data-bass={key}>
        <span className="bass-lane__name">{T[key]}</span>
        <RotaryKnob
          value={value}
          min={0}
          max={100}
          step={5}
          title={T[`${key}Hint`]}
          dataId={`bass-${key}`}
          onChange={(v) => onChange({ [key]: v })}
          onBegin={onBegin}
          onEnd={onEnd}
        />
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          className="proto-a__volume-slider bass-lane__slider"
          value={value}
          aria-label={T[key]}
          aria-valuetext={`${value} %`}
          style={/** @type {any} */ ({ "--value": `${value}%` })}
          data-bass={`${key}-input`}
          onChange={(e) => onChange({ [key]: Number(e.target.value) })}
          {...gesture}
        />
        <output className="bass-lane__value" data-bass={`${key}-value`}>{value} %</output>
      </label>
    );
  };
  /** @param {string} id @param {string} label @param {string} hint @param {boolean} pressed @param {() => void} onClick */
  const chip = (id, label, hint, pressed, onClick) => (
    <button key={id} type="button" className={`proto-a__btn bass-lane__chip ${pressed ? "is-active" : ""}`} aria-pressed={pressed} title={hint} data-bass={id} onClick={onClick}>
      {label}
    </button>
  );
  return (
    <div className="bass-lane" role="group" aria-label={T.group} data-bass="module">
      <button
        type="button"
        className={`proto-a__btn bass-lane__open ${on || open ? "is-active" : ""}`}
        aria-expanded={open}
        aria-controls="bass-lane-panel"
        title={T.hint}
        data-bass="open"
        onClick={() => setOpen((value) => !value)}
      >
        {T.title}
        {on ? ` · ${T[family]}` : ""}
      </button>
      {open && (
        <div id="bass-lane-panel" className="bass-lane__pop" role="group" aria-label={T.group} data-bass="panel">
          <div className="bass-lane__row" role="group" aria-label={T.familyLegend}>
            {chip("family-none", T.none, T.noneHint, !on, () => onFamily(null))}
            {BASSLINE_FAMILIES.map((id) => chip(`family-${id}`, T[id], T[`${id}Hint`], family === id, () => onFamily(id)))}
          </div>
          {on && (
            <>
              <div className="bass-lane__row">
                <span className="bass-lane__name">{T.reference}</span>
                {chip("pedal", T.pedal, T.pedalHint, settings.pedal, () => onChange({ pedal: true }))}
                {chip("follow", T.follow, T.followHint, !settings.pedal, () => onChange({ pedal: false }))}
              </div>
              <div className="bass-lane__row">
                <span className="bass-lane__name">{T.length}</span>
                {BASSLINE_BARS.map((n) => chip(`bars-${n}`, T.lengthBars.replace("{n}", String(n)), T.lengthHint, settings.bars === n, () => onChange({ bars: n })))}
              </div>
              {rate("accents")}
              {rate("slides")}
              {rate("density")}
              {rate("variation")}
              <div className="bass-lane__row">
                {chip("clear-kick", T.clearKick, T.clearKickHint, settings.clearKick, () => onChange({ clearKick: !settings.clearKick }))}
                {(family === "rolling" || family === "gallop") &&
                  chip("ghost-first", T.ghostFirst, T.ghostFirstHint, settings.ghostFirst, () => onChange({ ghostFirst: !settings.ghostFirst }))}
              </div>
              {family === "acid" && (
                <div className="bass-lane__row">
                  <span className="bass-lane__name">{T.scale}</span>
                  {ACID_SCALES.map((id) =>
                    chip(`scale-${id}`, T[id === "pentatonic" ? "scalePentatonic" : "scalePhrygian"], "", settings.scale === id, () => onChange({ scale: id })),
                  )}
                </div>
              )}
            </>
          )}
          <div className="bass-lane__row">
            <span className="bass-lane__name">{T.register}</span>
            {chip("octave-1", T.registerLow, T.registerHint, settings.octave === 1, () => onChange({ octave: 1 }))}
            {chip("octave-2", T.registerStyle, T.registerHint, settings.octave === 2, () => onChange({ octave: 2 }))}
          </div>
          <div className="bass-lane__row">
            <button
              type="button"
              className="proto-a__btn"
              disabled={!on}
              title={on ? T.freezeHint : T.freezeNeeds}
              aria-label={`${T.freeze}${on ? "" : ` — ${T.freezeNeeds}`}`}
              data-bass="freeze"
              onClick={onFreeze}
            >
              {T.freeze}
            </button>
            {sheet && sheetT && (
              <button
                type="button"
                className="proto-a__btn"
                disabled={!hasSheet}
                title={hasSheet ? sheetT.openHint : sheetT.openNeeds}
                aria-label={`${sheetT.open}${hasSheet ? "" : ` — ${sheetT.openNeeds}`}`}
                data-bass="td3"
                onClick={() => setSheetOpen(true)}
              >
                {sheetT.open}
              </button>
            )}
            <button type="button" className="proto-a__btn" data-bass="close" onClick={() => setOpen(false)}>
              {T.close}
            </button>
          </div>
          <p className="bass-lane__help">{T.help}</p>
        </div>
      )}
      {sheetOpen && patterns && sheetT && <Td3Sheet T={sheetT} patterns={patterns} onClose={() => setSheetOpen(false)} />}
    </div>
  );
}
