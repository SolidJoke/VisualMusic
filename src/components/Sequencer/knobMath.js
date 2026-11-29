// @ts-check
// VMU-240 — the geometry and the clamping of RotaryKnob (kept apart: pure, testable).

/** The knob sweeps 270 degrees, from 7 o'clock (min) to 5 o'clock (max). */
export const KNOB_SWEEP = 270;
export const KNOB_START = -135;

/**
 * A value held inside [min, max] and snapped to the step; NaN falls back to min.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @param {number} [step]
 */
export function clampValue(value, min, max, step = 1) {
  if (!Number.isFinite(value)) return min;
  const snapped = min + Math.round((value - min) / step) * step;
  return Math.min(max, Math.max(min, snapped));
}

/**
 * The pointer angle in degrees, -135 (min) .. 0 (mid) .. +135 (max), 0 = up.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 */
export function knobAngle(value, min, max) {
  const ratio = max === min ? 0 : (Math.min(max, Math.max(min, value)) - min) / (max - min);
  return KNOB_START + ratio * KNOB_SWEEP;
}

/** @param {number} cx @param {number} cy @param {number} r @param {number} deg 0 = up, clockwise */
function point(cx, cy, r, deg) {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)];
}

/**
 * The SVG path of an arc between two angles (same convention as knobAngle).
 * @param {number} from
 * @param {number} to
 * @param {number} [r]
 */
export function arcPath(from, to, r = 26) {
  const [x1, y1] = point(32, 32, r, from);
  const [x2, y2] = point(32, 32, r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}
