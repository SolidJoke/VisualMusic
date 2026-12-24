import { useEffect, useState } from "react";

// VMU-205 — « Où commencer ? »: one quiet line under the Studio's ▶, gone at the
// first playback, however it was started (the button, Space, the drawer, the
// Math dock: they all turn the sequencer's isPlaying on). One localStorage key
// of its own (persistedState.js keeps content only); storage refused = it is
// gone for the visit and offered again at the next one.

export const START_HINT_KEY = "visualmusic.startHint";

function playedBefore() {
  try {
    return window.localStorage.getItem(START_HINT_KEY) === "played";
  } catch {
    return false;
  }
}

/**
 * "shown"; "spent" (just played: the line is invisible but keeps its room, so
 * nothing the user is about to press moves when it leaves); "none" (not drawn:
 * played on an earlier visit, or the layout has changed since the playback, so
 * the room is given back with it - never on a timer, on play or on stop).
 *
 * @param {boolean} isPlaying
 * @param {string} layoutKey what the user switches to rearrange the page:
 *   Studio / Dictionary, and on the phone and tablet the sheet's height and view
 * @returns {"shown" | "spent" | "none"}
 */
export function useStartHint(isPlaying, layoutKey) {
  const [seen] = useState(playedBefore);
  const [playedOn, setPlayedOn] = useState(/** @type {string|null} */ (null));
  const [released, setReleased] = useState(false);
  const played = playedOn !== null;
  if (isPlaying && !played) setPlayedOn(layoutKey);
  else if (played && !released && playedOn !== layoutKey) setReleased(true);

  useEffect(() => {
    if (!played) return;
    try {
      window.localStorage.setItem(START_HINT_KEY, "played");
    } catch {
      /* storage refused: gone for this visit only */
    }
  }, [played]);

  if (seen || released) return "none";
  return played ? "spent" : "shown";
}
