import React from "react";
import CompositionPanel from "../components/Intelligence/CompositionPanel";
import "./MathDock.css";

/**
 * MathDock — VMU-195 C, PR 1: the "Math & Rythmes" window becomes a dock, a
 * band at the bottom of A′'s centre column (after the sequencer, before the
 * legend), in the Studio only. The classic page (?layout=classic) keeps its
 * Modal exactly as today, and the Dictionary's transport button still opens
 * that Modal with its warning.
 *
 * VMU-213 (part 2): the dock is now always there in the Studio (no transport
 * button, no ✕, no Escape: the dock cannot be closed). It renders the SAME
 * CompositionPanel the classic Modal renders — the same props, the same state
 * holders AppDesktop already owns (never a copy of the state) — under its own
 * header: ONE title "📐 Math & Rythmes". `hideTitle` is always on, so the
 * window's title is the dock header's, not a second one.
 *
 * VMU-262 (lot 1): ONE band. The recipes ("Pour aller plus loin") came back
 * from A′'s right-hand column into the band as pills (`recipesInBand`); the
 * zones (wheel / sentence + Essayer + footer / recipes) are laid out by
 * MathDock.css according to the band's own width.
 *
 * VMU-262 lot 2: on the phone and the tablet the sheet's « Rythme » view shows it;
 * in the « Boucle » view it stays mounted (same state, the wheel keeps turning)
 * and is `hidden`.
 */
export default function MathDock({
  title,
  setSuggestedBassTrack,
  setCustomRhythm,
  setCustomDrums,
  setCustomMelody,
  onResetRows,
  onCircle,
  currentStep,
  txt,
  isPlaying,
  togglePlayback,
  onSendView,
  hidden = false,
}) {
  return (
    <section className="math-dock" data-s1="math-dock" aria-label={title} hidden={hidden}>
      <header className="math-dock__header">
        <h2 className="math-dock__title">{title}</h2>
      </header>
      <div className="math-dock__body">
        <CompositionPanel
          setSuggestedBassTrack={setSuggestedBassTrack}
          setCustomRhythm={setCustomRhythm}
          setCustomDrums={setCustomDrums}
          setCustomMelody={setCustomMelody}
          onResetRows={onResetRows}
          onCircle={onCircle}
          currentStep={currentStep}
          txt={txt}
          hideTitle
          isPlaying={isPlaying}
          togglePlayback={togglePlayback}
          recipesInBand
          onSendView={onSendView}
        />
      </div>
    </section>
  );
}
