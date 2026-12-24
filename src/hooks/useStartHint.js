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
 * "shown"; "spent" (played during this visit: the line is invisible but keeps
 * its room, so nothing the user is about to press moves when it leaves);
 * "none" (played on an earlier visit: not drawn).
 *
 * @param {boolean} isPlaying
 * @returns {"shown" | "spent" | "none"}
 */
export function useStartHint(isPlaying) {
  const [seen] = useState(playedBefore);
  const [played, setPlayed] = useState(false);
  if (isPlaying && !played) setPlayed(true);

  useEffect(() => {
    if (!played) return;
    try {
      window.localStorage.setItem(START_HINT_KEY, "played");
    } catch {
      /* storage refused: gone for this visit only */
    }
  }, [played]);

  if (seen) return "none";
  return played ? "spent" : "shown";
}
