import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import WordHelp from "../components/Common/WordHelp";
import { ARPEGGIO_PATTERNS, ARPEGGIO_SPEEDS } from "../core/arpeggio";

const EDGE = 8; // px kept clear of the viewport's left / right edge

/**
 * VMU-224 — the arpeggio's one control, next to « Enchaînés » (SelectionRow):
 * a button that says the pattern playing (or off) and opens the pattern and the
 * speed. The panel floats under the button on a wide page; on the phone and the
 * tablet it takes its place in the sheet (PrototypeA.css). Escape, a press
 * outside or the button itself close it.
 *
 * @param {Object} props
 * @param {Record<string, any>} props.T the page's own words (txt.protoA)
 * @param {Record<string, any>} props.txt the page's whole table (the « ? » text)
 * @param {import("../core/arpeggio").ArpeggioSettings} props.settings
 * @param {(change: Partial<import("../core/arpeggio").ArpeggioSettings>) => void} props.onChange
 */
export default function ArpeggioControl({ T, txt, settings, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const buttonRef = useRef(/** @type {HTMLButtonElement|null} */ (null));
  const panelRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const id = useId();
  const { on, pattern, speed } = settings;
  const state = on ? T.arpeggioPatterns[pattern] : T.arpeggioOff;

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      // Capture: the key is this panel's own, the phone drawer does not hear it.
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPress = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPress, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPress, true);
    };
  }, [open]);

  // A floating panel stays inside the window.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    panel.style.transform = "";
    const { left, right } = panel.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const shift = right > width - EDGE ? width - EDGE - right : left < EDGE ? EDGE - left : 0;
    if (shift) panel.style.transform = `translateX(${shift}px)`;
  }, [open]);

  const choice = (key, label, pressed, change) => (
    <button
      key={key}
      type="button"
      className={`proto-a__btn proto-a__arpeggio-choice ${pressed ? "is-active" : ""}`}
      aria-pressed={pressed}
      data-choice={key}
      onClick={() => onChange(change)}
    >
      {label}
    </button>
  );

  return (
    <div className="proto-a__field proto-a__field--arpeggio" ref={rootRef}>
      <button
        type="button"
        ref={buttonRef}
        className={`proto-a__btn proto-a__arpeggio ${on ? "is-active" : ""}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-testid="selection-arpeggio"
        data-fn="composer.arpege"
        onClick={() => setOpen((value) => !value)}
      >
        {`${T.arpeggioButton} : ${state}`}
        <span aria-hidden="true"> ▾</span>
      </button>
      <WordHelp word="arpeggio" txt={txt} />
      {open && (
        <div id={id} ref={panelRef} className="proto-a__arpeggio-panel" role="group" aria-label={T.arpeggioButton} data-testid="arpeggio-panel">
          <div className="proto-a__arpeggio-row" role="group" aria-label={T.arpeggioPattern}>
            <span className="proto-a__muted" aria-hidden="true">{T.arpeggioPattern}</span>
            {choice("off", T.arpeggioOff, !on, { on: false })}
            {ARPEGGIO_PATTERNS.map((p) => choice(p, T.arpeggioPatterns[p], on && pattern === p, { on: true, pattern: p }))}
          </div>
          <div className="proto-a__arpeggio-row" role="group" aria-label={T.arpeggioSpeed}>
            <span className="proto-a__muted" aria-hidden="true">{T.arpeggioSpeed}</span>
            {ARPEGGIO_SPEEDS.map((s) => choice(s, T.arpeggioSpeeds[s], speed === s, { speed: s }))}
          </div>
        </div>
      )}
    </div>
  );
}
