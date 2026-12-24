import React from "react";

// VMU-205 — « Où commencer ? » (its state: hooks/useStartHint.js).
export default function StartHint({ T, state, onOpenGuide }) {
  if (state === "none") return null;
  const spent = state === "spent";
  return (
    <div className={`proto-a__start-hint${spent ? " is-spent" : ""}`} data-testid="start-hint" aria-hidden={spent || undefined}>
      <span>{T.startHint}</span>
      {onOpenGuide && (
        <button type="button" className="proto-a__start-hint-btn" data-testid="start-hint-guide" onClick={onOpenGuide}>
          {T.startHintGuide}
        </button>
      )}
    </div>
  );
}
