/**
 * VMU-239 — the master level meter, next to the volume slider.
 *
 * 20 segments of 2 dB over -40..0 dBFS, lit from the left. Each lit segment is
 * --meter-ok / --meter-hot / --meter-clip by its own level, an unlit one is
 * --surface-3. The words "bon / fort / trop fort" sit beside it at 14 px; the
 * current zone's word is in --text-primary, the other two in --text-muted.
 *
 * Cheap by construction: nothing runs while stopped (no rAF, the analyser is
 * not even built); while playing, ONE requestAnimationFrame loop that sets
 * state only when the lit count or the zone changes. With
 * prefers-reduced-motion the loop is throttled to 2 updates per second.
 */
import React, { useEffect, useRef, useState } from "react";
import { METER_MIN_DB, METER_MAX_DB, primeMasterMeter, readMasterLevelDb, zoneOf } from "../audio/masterMeter";

const SEGMENTS = 20;
const STEP_DB = (METER_MAX_DB - METER_MIN_DB) / SEGMENTS;
const REDUCED_INTERVAL_MS = 500;

const segmentZone = (i) => zoneOf(METER_MIN_DB + STEP_DB * (i + 1) - STEP_DB / 2);

const prefersReducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && Boolean(window.matchMedia("(prefers-reduced-motion: reduce)")?.matches);

export default function MasterMeter({ isPlaying, labels, readLevel = readMasterLevelDb, prime = primeMasterMeter }) {
  const [db, setDb] = useState(METER_MIN_DB);
  const last = useRef({ lit: 0, zone: "ok" });

  useEffect(() => {
    if (!isPlaying) return undefined;
    Promise.resolve(prime()).catch(() => {}); // no engine (tests, odd hosts): the meter stays at silence
    last.current = { lit: 0, zone: "ok" };
    const reduced = prefersReducedMotion();
    let raf = 0;
    let lastTick = -Infinity;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (reduced && now - lastTick < REDUCED_INTERVAL_MS) return;
      lastTick = now;
      const v = readLevel();
      const lit = Math.round((v - METER_MIN_DB) / STEP_DB);
      const zone = zoneOf(v);
      if (lit !== last.current.lit || zone !== last.current.zone) {
        last.current = { lit, zone };
        setDb(v);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, readLevel, prime]);

  // Stopped: the level state is ignored (and reset on the next start), so no
  // state is set from the effect itself.
  const lit = isPlaying ? Math.round((db - METER_MIN_DB) / STEP_DB) : 0;
  const zone = isPlaying && db > METER_MIN_DB ? zoneOf(db) : null;
  const rounded = isPlaying ? Math.round(db) : METER_MIN_DB;
  const zoneWord = zone === "clip" ? labels.clip : zone === "hot" ? labels.hot : labels.ok;
  const valueText = isPlaying ? `${rounded} ${labels.db}, ${zoneWord}` : labels.silent;

  return (
    <div className="proto-a__meter">
      <div
        className="proto-a__meter-bar"
        role="meter"
        aria-label={labels.label}
        aria-valuemin={METER_MIN_DB}
        aria-valuemax={METER_MAX_DB}
        aria-valuenow={isPlaying ? rounded : METER_MIN_DB}
        aria-valuetext={valueText}
        data-fn="son.niveau-general"
      >
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span key={i} className={`proto-a__meter-seg proto-a__meter-seg--${segmentZone(i)}${i < lit ? " is-lit" : ""}`} />
        ))}
      </div>
      <span className="proto-a__meter-words" aria-hidden="true">
        <span className={zone === "ok" ? "is-on" : ""}>{labels.ok}</span>
        {" / "}
        <span className={zone === "hot" ? "is-on" : ""}>{labels.hot}</span>
        {" / "}
        <span className={zone === "clip" ? "is-on" : ""}>{labels.clip}</span>
      </span>
    </div>
  );
}
