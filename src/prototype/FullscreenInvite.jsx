import { useCallback, useEffect, useRef, useState } from "react";
import { canOfferFullscreen } from "../layout";
import { translations } from "../i18n/translations";
import { FULLSCREEN_INVITE_KEY, enterFullscreen, isFullscreenNow } from "../fullscreen";

// VMU-256 — a small, non-blocking card offered once on arrival: "use full
// screen?". Shown only where the Fullscreen API exists, off iOS (the same rule as
// the phone's « Plein écran » button: canOfferFullscreen), not already in full
// screen and not silenced by « Ne plus proposer » (localStorage, one key).
// No focus trap, no backdrop: the page stays usable under it. « Plus tard » and
// Escape hide it for this visit; it also folds away by itself after IDLE_MS
// without interaction, so it never stays over a phone's instrument.

const IDLE_MS = 10000;

function silenced() {
  try {
    return window.localStorage.getItem(FULLSCREEN_INVITE_KEY) === "never";
  } catch {
    return false;
  }
}

function shouldShow() {
  if (typeof document === "undefined" || typeof navigator === "undefined") return false;
  if (!canOfferFullscreen({ doc: document, nav: navigator })) return false;
  return !isFullscreenNow(document) && !silenced();
}

export default function FullscreenInvite({ T: table }) {
  // pt / zh may lag: the French stands in for a missing string.
  const T = { ...translations.fr.protoA, ...table };
  const [open, setOpen] = useState(shouldShow);
  const cardRef = useRef(null);
  const timer = useRef(null);

  const hide = useCallback(() => setOpen(false), []);

  const armTimer = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(hide, IDLE_MS);
  }, [hide]);

  useEffect(() => {
    if (!open) return undefined;
    armTimer();
    const onKeyDown = (e) => {
      if (e.key === "Escape") hide();
    };
    // Going full screen by any other way (F11, a button) also retires the card.
    const onFullscreen = () => {
      if (isFullscreenNow(document)) hide();
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [open, armTimer, hide]);

  if (!open) return null;

  const accept = async () => {
    // requestFullscreen() runs inside this click (a user gesture); a refusal
    // hides the card and does nothing else.
    await enterFullscreen(document);
    hide();
  };
  const never = () => {
    try {
      window.localStorage.setItem(FULLSCREEN_INVITE_KEY, "never");
    } catch {
      /* storage refused: it will be offered again next visit */
    }
    hide();
  };

  return (
    <div
      ref={cardRef}
      className="proto-a__fs-invite"
      role="region"
      aria-labelledby="fs-invite-title"
      data-fn="fullscreen.invite"
      onPointerDown={armTimer}
      onFocus={armTimer}
    >
      <p className="proto-a__fs-invite-title" id="fs-invite-title">{T.fullscreenInviteTitle}</p>
      <p className="proto-a__fs-invite-text">{T.fullscreenInviteText}</p>
      <div className="proto-a__fs-invite-actions">
        <button type="button" className="proto-a__btn proto-a__btn--fs-primary" data-fn="fullscreen.invite.accept" onClick={accept}>
          {T.fullscreen}
        </button>
        <button type="button" className="proto-a__btn" data-fn="fullscreen.invite.later" onClick={hide}>
          {T.fullscreenInviteLater}
        </button>
        <button type="button" className="proto-a__btn" data-fn="fullscreen.invite.never" onClick={never}>
          {T.fullscreenInviteNever}
        </button>
      </div>
    </div>
  );
}
