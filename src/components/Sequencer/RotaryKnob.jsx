// @ts-check
import React, { useRef } from "react";
import { KNOB_SWEEP, KNOB_START, clampValue, knobAngle, arcPath } from "./knobMath";

/**
 * VMU-240 — a rotary knob, a DISPLAY: it shows the value its slider sets, "as
 * on a synth" (turn = increase). It is always paired with a slider and a
 * written value (owner decision Q2, 2026-11-25), and hidden on a phone.
 *
 * The slider carries the semantics, so the knob is `aria-hidden` and takes no
 * tab stop (tabIndex -1: a click focuses it, Tab goes to the slider). Focused,
 * it answers ↑/↓ (and →/←, PageUp/PageDown, Home/End), and a typed number:
 * digits are kept, Enter or leaving the knob commits it, clamped to
 * [min, max] and snapped to the step; Escape drops it. No drag is needed.
 *
 * @param {Object} props
 * @param {number} props.value
 * @param {number} props.min
 * @param {number} props.max
 * @param {number} [props.step]
 * @param {string} [props.title] the tooltip
 * @param {string} [props.dataId]
 * @param {(value: number) => void} props.onChange
 * @param {() => void} [props.onBegin] a gesture starts (one undo step)
 * @param {() => void} [props.onEnd] a gesture ends
 */
export default function RotaryKnob({ value, min, max, step = 1, title, dataId, onChange, onBegin, onEnd }) {
  const typed = useRef("");
  const angle = knobAngle(value, min, max);
  const set = (/** @type {number} */ next) => {
    const v = clampValue(next, min, max, step);
    if (v !== value) onChange(v);
  };
  const commitTyped = () => {
    if (typed.current === "") return;
    const n = Number(typed.current);
    typed.current = "";
    onBegin?.();
    set(n);
    onEnd?.();
  };
  const onKeyDown = (/** @type {React.KeyboardEvent} */ e) => {
    /** @type {Record<string, number>} */
    const moves = {
      ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step,
      PageUp: step * 5, PageDown: -step * 5,
    };
    if (e.key in moves) {
      e.preventDefault();
      typed.current = "";
      onBegin?.();
      set(value + moves[e.key]);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      onBegin?.();
      set(e.key === "Home" ? min : max);
    } else if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      typed.current = (typed.current + e.key).slice(0, 3);
    } else if (e.key === "Enter") {
      e.preventDefault();
      commitTyped();
    } else if (e.key === "Escape") {
      typed.current = "";
    }
  };
  return (
    <span
      className="rotary-knob"
      aria-hidden="true"
      tabIndex={-1}
      title={title}
      data-knob={dataId}
      data-angle={angle}
      onKeyDown={onKeyDown}
      onKeyUp={onEnd}
      onBlur={() => { commitTyped(); onEnd?.(); }}
      onClick={(e) => { e.preventDefault(); e.currentTarget.focus(); }}
    >
      <svg className="rotary-knob__svg" viewBox="0 0 64 64" focusable="false">
        <path className="rotary-knob__track" d={arcPath(KNOB_START, KNOB_START + KNOB_SWEEP)} />
        {angle > KNOB_START && <path className="rotary-knob__arc" d={arcPath(KNOB_START, angle)} />}
        <circle className="rotary-knob__face" cx="32" cy="32" r="19" />
        <line className="rotary-knob__tick" x1="32" y1="32" x2="32" y2="17" transform={`rotate(${angle} 32 32)`} />
      </svg>
    </span>
  );
}
