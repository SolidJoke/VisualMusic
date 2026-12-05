import { useEffect, useState } from "react";

// VMU-188 / C-104 — which page the app shows. This module is the ONE owner of
// that choice: AppDesktop reads IS_PROTOTYPE_A from here, and nothing else reads
// the `layout` or `prototype` URL parameters (PageChoice.test.jsx enforces it).
//
// The choice is read once, when this module loads (no live switch on resize):
//
//   ?layout=classic             -> the classic page (escape hatch and comparison;
//                                  not linked from the interface)
//   ?prototype=a                -> A′ (alias kept: bookmarks, the S1 probe, A′ tests)
//   no parameter, >= 1648 px    -> A′ (C-104: 1648..2559 shows ONE instrument
//                                  column, 2560 and wider all three)
//   no parameter, <= 767 px, or
//   landscape and <= 500 px high -> A′ in its PHONE variant (C-109: one
//                                  instrument on the stage, the centre in a
//                                  bottom drawer; VMU-031 lot 4: a phone held
//                                  sideways is a phone too, its drawer a right
//                                  column); PHONE_MAX_WIDTH / IS_PHONE tell
//                                  PrototypeA to wear .proto-a--phone
//   no parameter, 768..1647 px  -> A′ in its TABLET variant (VMU-031 lot 5: one
//                                  instrument on the stage, the tools in a
//                                  column that is always open, the instrument
//                                  turned along the long side live); IS_TABLET
//                                  tells PrototypeA to wear .proto-a--tablet.
//                                  Touch or mouse alike: a narrow desktop
//                                  window gets it too. The classic page stays
//                                  reachable with ?layout=classic.
//
// The tablet variant is chosen by the WIDTH alone: an explicit ?prototype=a is
// still the compact A′ page at any width (the S1 probe's threshold scan and the
// A′ tests rely on that), never the tablet variant.
//
// ?layout=classic wins over ?prototype=a when both are present. Below 768 px
// the choice does not stop at A′: IS_PHONE is what turns on the phone layout,
// and it is read once with PAGE (no live switch on resize, like the page). What
// does follow live, on the phone page, is the ORIENTATION (usePhoneLandscape):
// turning the phone switches portrait <-> landscape with no reload.
//
// C-104 (Step 3b): A_PRIME_MIN_WIDTH is the page's threshold, ONE named constant
// the probe may move later. C-107 (Step 3b, part 4) moved it from 1600 to 1648:
// at 1600 the guitar's position rail left the sequencer's step cells 45.9px
// wide, under S1-11's 48px minimum; 1648 is the first multiple of 16 where the
// rule holds (~48.9px). DESKTOP_QUERY keeps its meaning — "three instrument
// columns" — and is read live by PrototypeA.jsx (it follows a resize); it is no
// longer the page's threshold. A_PRIME_QUERY is the page's, here only.

/** The width from which A′ is served (C-104; moved to 1648 by C-107). */
export const A_PRIME_MIN_WIDTH = 1648;

/** The page's query: A′ from A_PRIME_MIN_WIDTH. */
export const A_PRIME_QUERY = `(min-width: ${A_PRIME_MIN_WIDTH}px)`;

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

export function choosePage(search, isWide, isPhone = false, isTablet = false) {
  const params = new URLSearchParams(search);
  if (params.get("layout") === "classic") return "classic";
  if (params.get("prototype") === "a") return "a";
  // C-109: below 768 px A′ is served too (its phone variant); VMU-031 lot 5:
  // so is 768..1647 (its tablet variant).
  if (isPhone || isTablet) return "a";
  return isWide ? "a" : "classic";
}

function isWideViewport() {
  // Without matchMedia (SSR) useBreakpoint answers "desktop": answer the same.
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia(A_PRIME_QUERY).matches;
}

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
 * C-109 / VMU-031 lot 4 — the viewport is a phone, read once at load: a phone in
 * landscape counts. Phone <-> non-phone is NOT live (a desktop window resized
 * across 768 px keeps the page it loaded with); the orientation inside the phone
 * page is (usePhoneLandscape).
 */
export const IS_PHONE = isPhoneViewport();

/**
 * VMU-031 lot 4 — true while the phone is held sideways; re-renders on rotation
 * with no reload. Only meaningful on the phone page (false elsewhere).
 */
export function usePhoneLandscape() {
  const [landscape, setLandscape] = useState(() => IS_PHONE && isPhoneLandscape());
  useEffect(() => {
    if (!IS_PHONE || typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mql = window.matchMedia(PHONE_LANDSCAPE_QUERY);
    if (!mql || typeof mql.addEventListener !== "function") return undefined;
    const onChange = () => setLandscape(Boolean(window.matchMedia(PHONE_LANDSCAPE_QUERY).matches));
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return landscape;
}

/**
 * VMU-031 lot 4 — the « Plein écran » button's rule: the phone layout is on,
 * the element-fullscreen API exists, and the platform is not iOS (iOS Safari
 * has no element fullscreen; iPadOS reports itself as a Mac with touch points).
 */
export function canOfferFullscreen({ phone, doc, nav }) {
  if (!phone || !doc || !doc.documentElement) return false;
  if (typeof doc.documentElement.requestFullscreen !== "function") return false;
  const ua = (nav && nav.userAgent) || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints || 0) > 1);
  return !ios;
}

const SEARCH = typeof window === "undefined" ? "" : window.location.search;

export const PAGE = choosePage(SEARCH, isWideViewport(), IS_PHONE, isTabletViewport());

export const IS_PROTOTYPE_A = PAGE === "a";

/**
 * VMU-031 lot 5 — the tablet variant of A′, read once at load with PAGE: A′ was
 * chosen by the width (no parameter says otherwise), the width is 768..1647 and
 * the viewport is not a phone. Like IS_PHONE it is NOT live across the width
 * thresholds; the orientation inside the page is (useStageLandscape).
 */
export const IS_TABLET = (() => {
  if (PAGE !== "a" || IS_PHONE) return false;
  if (new URLSearchParams(SEARCH).get("prototype") === "a") return false;
  return isTabletViewport();
})();

/** The tablet's orientation query: a tablet turned sideways is landscape. */
export const TABLET_LANDSCAPE_QUERY = "(orientation: landscape)";

/**
 * VMU-031 lot 5 — the instrument runs along the long side while the viewport is
 * landscape. The phone page keeps its own rule (PHONE_LANDSCAPE_QUERY), the
 * tablet page uses plain `orientation: landscape`; re-renders on rotation with
 * no reload and no remount. False on every other page.
 */
export function useStageLandscape() {
  const query = IS_TABLET ? TABLET_LANDSCAPE_QUERY : PHONE_LANDSCAPE_QUERY;
  const [landscape, setLandscape] = useState(() => (IS_PHONE || IS_TABLET) && matches(query));
  useEffect(() => {
    if (!(IS_PHONE || IS_TABLET) || typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mql = window.matchMedia(query);
    if (!mql || typeof mql.addEventListener !== "function") return undefined;
    const onChange = () => setLandscape(Boolean(window.matchMedia(query).matches));
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return landscape;
}
