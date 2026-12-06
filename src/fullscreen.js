// VMU-256 — the one place that talks to the Fullscreen API. Shared by the phone's
// « Plein écran » button (PrototypeA) and the invitation shown on arrival
// (FullscreenInvite). Real full screen needs a user gesture: callers invoke
// these from a click handler. A reload would leave full screen, so nothing here
// reloads: the layout follows the viewport live (src/layout.js, useLayoutVariant).

/**
 * The invitation's ONE localStorage key. Value "never" = the user chose
 * « Ne plus proposer ». Absent = the invitation may be shown. Read only by
 * FullscreenInvite, at mount.
 */
export const FULLSCREEN_INVITE_KEY = "visualmusic.fullscreenInvite";

/** True while the page is in full screen (element API, or the browser's own F11 mode). */
export function isFullscreenNow(doc = document) {
  if (doc.fullscreenElement) return true;
  try {
    const win = doc.defaultView;
    return Boolean(win && typeof win.matchMedia === "function" && win.matchMedia("(display-mode: fullscreen)").matches);
  } catch {
    return false;
  }
}

/** Asks for full screen on the whole page. Resolves true when it was granted, false when refused. */
export async function enterFullscreen(doc = document) {
  try {
    await doc.documentElement.requestFullscreen();
    return true;
  } catch {
    return false;
  }
}

/** Leaves full screen; a failure leaves the page as it was. */
export async function exitFullscreen(doc = document) {
  try {
    if (typeof doc.exitFullscreen === "function") await doc.exitFullscreen();
  } catch {
    /* nothing to undo */
  }
}

/** Enters or leaves full screen, whichever the page is not in. */
export function toggleFullscreen(doc = document) {
  return doc.fullscreenElement ? exitFullscreen(doc) : enterFullscreen(doc);
}
