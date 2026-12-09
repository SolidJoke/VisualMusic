import React, { useEffect, useId, useRef, useState } from "react";
import { useAppContext } from "../context/AppContext";
import { TARGET_NOTES_PRESETS } from "../core/targetNotes";
import InfoTooltip from "../components/Common/InfoTooltip";
import TargetNotesSelector from "../components/Common/TargetNotesSelector";

const PRESET_LABEL_KEYS = {
  off: "targetNotesOff",
  majorMinor: "targetNotesMajorMinor",
  color: "targetNotesColor",
  skeleton: "targetNotesSkeleton",
};

/**
 * VMU-260 — the « Notes à viser » control of A′, out of the Assistant drawer.
 *
 *   inline   (the phone) the very same four-preset selector as before, in the
 *            sheet, the registry name on its group.
 *   popover  (desktop, tablet) one square button in the lead instrument's head,
 *            drawn with the mark it controls (a dashed ring in --role-target);
 *            it opens a small panel out of the flow, under the head, with the
 *            four presets and the « ? » help. Escape and a press outside close
 *            it, the focus returns to the button. The button is lit while a
 *            preset other than « Aucune » is on.
 *
 * One state, the same setter as the drawer's panels had (targetNotesPreset).
 *
 * @param {{ preset: string, onChange: (preset: string) => void, variant?: "inline"|"popover", idle?: boolean }} props
 *   `idle`: a single note in the Dictionary has no target notes; the control is there, off.
 */
export default function TargetNotesControl({ preset, onChange, variant = "popover", idle = false }) {
  const { txt } = useAppContext();
  const label = txt.targetNotesLabel;
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  if (variant === "inline") {
    return <TargetNotesSelector preset={preset} onChange={onChange} fn="jouer.notes-a-viser" disabled={idle} hint={idle ? txt.targetNotesSingle : undefined} />;
  }

  const active = preset && preset !== "off";
  const current = txt[PRESET_LABEL_KEYS[preset]] ?? "";
  return (
    <div ref={rootRef} className="proto-a__target" data-target-notes="">
      <button
        ref={buttonRef}
        type="button"
        className={`proto-a__head-btn proto-a__target-btn${active ? " is-on" : ""}`}
        aria-label={`${label} — ${current}`}
        title={idle ? `${label} — ${txt.targetNotesSingle}` : `${label} — ${current}`}
        disabled={idle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-fn="jouer.notes-a-viser"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="proto-a__target-ring" aria-hidden="true" />
      </button>
      {open && !idle && (
        <div id={panelId} className="proto-a__position-panel proto-a__target-panel" role="dialog" aria-label={label}>
          <div className="proto-a__pp">
            <div className="proto-a__target-title">
              <span className="proto-a__pp-title">{label}</span>
              <InfoTooltip text={txt.tooltip?.targetNotes} />
            </div>
            <div className="proto-a__pp-group" role="group" aria-label={label} data-testid="target-notes-selector">
              {TARGET_NOTES_PRESETS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`proto-a__pp-btn${preset === key ? " is-active" : ""}`}
                  aria-pressed={preset === key}
                  data-target-preset={key}
                  onClick={() => onChange(key)}
                >
                  {txt[PRESET_LABEL_KEYS[key]]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
