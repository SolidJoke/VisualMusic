import { useEffect, useState } from "react";

// VMU-191 — the page the app shows. There is ONE page, A′, at every width; the
// classic page was removed (Gabriel, 2026-10-10; done by VMU-191). This module
// owns what is left of the choice: which VARIANT of A′ the viewport gets. Nothing
// else reads the `prototype` URL parameter (PageChoice.test.jsx enforces it).
//
// The variant is read once, when this module loads (no live switch on resize):
//
//   >= 1648 px                  -> A′ (C-104: 1648..2559 shows ONE instrument
//                                  column, 2560 and wider all three)
//   <= 767 px, or
//   landscape and <= 500 px high -> A′ in its PHONE variant (C-109: one
//                                  instrument on the stage, the centre in a
//                                  bottom drawer; VMU-031 lot 4: a phone held
//                                  sideways is a phone too, its drawer a right
//                                  column); PHONE_MAX_WIDTH / IS_PHONE tell
//                                  PrototypeA to wear .proto-a--phone
//   768..1647 px                -> A′ in its TABLET variant (VMU-031 lot 5: one
//                                  instrument on the stage, the tools in a
//                                  column that is always open, the instrument
//                                  turned along the long side live); IS_TABLET
//                                  tells PrototypeA to wear .proto-a--tablet.
//                                  Touch or mouse alike: a narrow desktop
//                                  window gets it too.
//
// The tablet variant is chosen by the WIDTH alone: an explicit ?prototype=a is
// still the compact A′ page at any width (the S1 probe's threshold scan and the
// A′ tests rely on that), never the tablet variant. That alias is kept.
//
// An old ?layout=classic URL (bookmarks) is no longer read: it opens A′ like
// any other URL. Below 768 px IS_PHONE is what turns on the phone layout, and it
// is read once at load (no live switch on resize). What does follow live, on the
// phone page, is the ORIENTATION (usePhoneLandscape): turning the phone switches
// portrait <-> landscape with no reload.
//
// C-104 (Step 3b): A_PRIME_MIN_WIDTH is the three-column / tablet boundary, ONE
// named constant the probe may move later. C-107 moved it from 1600 to 1648: at
// 1600 the guitar's position rail left the sequencer's step cells 45.9px wide,
// under S1-11's 48px minimum; 1648 is the first multiple of 16 where the rule
// holds (~48.9px). DESKTOP_QUERY keeps its meaning — "three instrument columns" —
// and is read live by PrototypeA.jsx (it follows a resize).

/** The width from which A′ shows its desktop layout (C-104; moved to 1648 by C-107); below it, the tablet variant. */
export const A_PRIME_MIN_WIDTH = 1648;

/** Three instrument columns in A′ (PrototypeA.jsx reads it live). */
export const DESKTOP_QUERY = "(min-width: 2560px)";

/** C-109: the last phone width. Below 768 px A′ wears its phone layout. */
export const PHONE_MAX_WIDTH = 767;

/** The phone's query — the same 767 px useBreakpoint calls PHONE. */
export const PHONE_QUERY = `(max-width: ${PHONE_MAX_WIDTH}px)`;

/**
 * VMU-031 lot 4: the last height of a phone held sideways. A phone in landscape
 * is 360-430 px high (844 x 390, 932 x 430...) and 640-932 px wide, so the width
 * rule alone calls it a tablet. 500 sits above the tallest phone in landscape
 * and below the smallest tablet's short side (>= 600), so the two never meet.
 * The user agent is not read: the viewport and the pointer decide.
 */
export const PHONE_LANDSCAPE_MAX_HEIGHT = 500;

/**
 * A phone held sideways: landscape, short, and a touch screen (pointer: coarse).
 * Without the pointer test a short DESKTOP window (devtools docked below, a
 * 1920 x 480 window) would be served the phone layout, and resizing it would
 * flip the app. Also what the phone layout follows live.
 */
export const PHONE_LANDSCAPE_QUERY = `(orientation: landscape) and (max-height: ${PHONE_LANDSCAPE_MAX_HEIGHT}px) and (pointer: coarse)`;

/** VMU-031 lot 5: the first tablet width (the phone's last + 1). */
export const TABLET_MIN_WIDTH = PHONE_MAX_WIDTH + 1;

/** The tablet's query: 768 px up to the last width before A_PRIME_MIN_WIDTH. */
export const TABLET_QUERY = `(min-width: ${TABLET_MIN_WIDTH}px) and (max-width: ${A_PRIME_MIN_WIDTH - 1}px)`;

function matches(query) {
  // SSR has no window: no phone variant.
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return Boolean(window.matchMedia(query)?.matches);
}

/** The phone predicate as ONE media query list (a comma is "or"): useBreakpoint's PHONE. */
export const PHONE_ANY_QUERY = `${PHONE_QUERY}, ${PHONE_LANDSCAPE_QUERY}`;

/**
 * The phone predicate, written once: portrait-width (<= 767 px) OR a short
 * landscape viewport. Evaluated as two queries here (the first keeps its exact
 * C-109 text), the second is the one the layout follows live.
 */
export function isPhoneViewport() {
  return matches(PHONE_QUERY) || matches(PHONE_LANDSCAPE_QUERY);
}

/**
 * VMU-031 lot 5 — a tablet: 768..1647 px wide and not a phone held sideways.
 * No test of the pointer: a narrow desktop window is served the tablet page too.
 */
export function isTabletViewport() {
  return !isPhoneViewport() && matches(TABLET_QUERY);
}

/** The viewport is held sideways (a short landscape one). */
export function isPhoneLandscape() {
  return matches(PHONE_LANDSCAPE_QUERY);
}


/**
 * C-109 / VMU-031 lot 4 — the viewport is a phone AT LOAD: a phone in landscape
 * counts. The page itself follows the viewport live (useLayoutVariant, VMU-256).
 */
export const IS_PHONE = isPhoneViewport();

/**
 * VMU-031 lot 4 — the « Plein écran » rule: the element-fullscreen API exists and
 * the platform is not iOS (iOS Safari has no element fullscreen; iPadOS reports
 * itself as a Mac with touch points). `phone` is kept for the phone's button
 * (VMU-256: the invitation passes phone: true, it is offered on every variant).
 */
export function canOfferFullscreen({ phone = true, doc, nav }) {
  if (!phone || !doc || !doc.documentElement) return false;
  if (typeof doc.documentElement.requestFullscreen !== "function") return false;
  const ua = (nav && nav.userAgent) || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints || 0) > 1);
  return !ios;
}

const SEARCH = typeof window === "undefined" ? "" : window.location.search;
const ALIAS_A = new URLSearchParams(SEARCH).get("prototype") === "a";

/**
 * VMU-031 lot 5 — the tablet variant AT LOAD: 768..1647 wide, not a phone, no
 * ?prototype=a. The page reads useLayoutVariant (live); this is the load value.
 */
export const IS_TABLET = !IS_PHONE && !ALIAS_A && isTabletViewport();

/** The tablet's orientation query: a tablet turned sideways is landscape. */
export const TABLET_LANDSCAPE_QUERY = "(orientation: landscape)";

/** The variant of the viewport right now: { phone, tablet } (both false = wide). ?prototype=a never gets the tablet. */
export function currentVariant() {
  const phone = isPhoneViewport();
  return { phone, tablet: !phone && !ALIAS_A && isTabletViewport() };
}

/**
 * VMU-256 — the variant (phone / tablet / wide) follows the viewport live: a
 * window that enters full screen, or is resized across 768 / 1648 px, changes
 * layout with no reload and no remount (the hook only changes what PrototypeA
 * renders; the component tree keeps its identity, so no state is lost).
 */
export function useLayoutVariant() {
  const [variant, setVariant] = useState(currentVariant);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const update = () => {
      const next = currentVariant();
      setVariant((prev) => (prev.phone === next.phone && prev.tablet === next.tablet ? prev : next));
    };
    update();
    window.addEventListener("resize", update);
    document.addEventListener("fullscreenchange", update);
    const lists = typeof window.matchMedia === "function"
      ? [PHONE_ANY_QUERY, TABLET_QUERY].map((q) => window.matchMedia(q)).filter((m) => m && typeof m.addEventListener === "function")
      : [];
    lists.forEach((m) => m.addEventListener("change", update));
    return () => {
      window.removeEventListener("resize", update);
      document.removeEventListener("fullscreenchange", update);
      lists.forEach((m) => m.removeEventListener("change", update));
    };
  }, []);
  return variant;
}

/**
 * The instrument runs along the long side while the viewport is landscape. The
 * phone page keeps its own rule (PHONE_LANDSCAPE_QUERY), the tablet page plain
 * `orientation: landscape`; re-renders on rotation and on a variant change, no
 * reload, no remount. False on every other page.
 */
export function useStageLandscape() {
  const { phone, tablet } = useLayoutVariant();
  const stage = phone || tablet;
  const query = tablet ? TABLET_LANDSCAPE_QUERY : PHONE_LANDSCAPE_QUERY;
  const [landscape, setLandscape] = useState(() => stage && matches(query));
  useEffect(() => {
    if (!stage || typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mql = window.matchMedia(query);
    if (!mql || typeof mql.addEventListener !== "function") return undefined;
    const onChange = () => setLandscape(Boolean(window.matchMedia(query).matches));
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query, stage]);
  return stage && landscape;
}
