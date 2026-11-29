/**
 * masterMeter.js — VMU-239: the master output's level, read from a SIDE TAP.
 *
 * `masterLimiter` (the last node of the chain) already goes to the destination.
 * This adds ONE more consumer to its output, a `Tone.Analyser` that has no
 * output of its own: Web Audio fan-out, nothing is inserted in series, the
 * signal that reaches the speakers is the same bit for bit. The analyser is
 * built on the first read (the meter only runs while audio plays), never at
 * import time, so the offline harness (audio:check) never sees it.
 *
 * Zones, in dBFS of the peak of the last ~10 ms (the limiter's ceiling is -1):
 *   bon        peak <  -12
 *   fort       -12 <= peak < -3
 *   trop fort  peak >= -3   (a few dB from the ceiling: the limiter is working)
 */
import * as Tone from "tone";

export const METER_MIN_DB = -40;
export const METER_MAX_DB = 0;
export const ZONE_FORT_DB = -12;
export const ZONE_CLIP_DB = -3;

/** @returns {"ok"|"hot"|"clip"} */
export function zoneOf(db) {
  if (db >= ZONE_CLIP_DB) return "clip";
  if (db >= ZONE_FORT_DB) return "hot";
  return "ok";
}

let tap = null;
let loading = null;

/**
 * Builds the tap (once), as a fan-out from the master's last node. AudioEngine
 * is imported here, not at the top, so rendering the page (and the many tests
 * that mount it without Web Audio) never loads the engine for the meter's sake.
 */
export function primeMasterMeter() {
  if (tap) return Promise.resolve(tap);
  if (!loading) {
    loading = import("./AudioEngine").then(({ masterLimiter }) => {
      tap = new Tone.Analyser({ type: "waveform", size: 512 });
      masterLimiter.connect(tap);
      return tap;
    });
  }
  return loading;
}

export const getMasterTap = () => tap;

/** Peak level of the master output right now, in dBFS (METER_MIN_DB floor). */
export function readMasterLevelDb() {
  if (!tap) return METER_MIN_DB; // not primed yet: silence, no node built
  const wave = tap.getValue();
  let peak = 0;
  for (let i = 0; i < wave.length; i += 1) {
    const a = Math.abs(wave[i]);
    if (a > peak) peak = a;
  }
  if (peak <= 0) return METER_MIN_DB;
  return Math.max(METER_MIN_DB, Math.min(METER_MAX_DB, 20 * Math.log10(peak)));
}
