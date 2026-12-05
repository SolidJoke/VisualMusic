// @ts-check
import { useState, useEffect } from "react";
import { PHONE_ANY_QUERY } from "../layout";

export const BREAKPOINTS = {
  PHONE: "phone",
  TABLET: "tablet",
  DESKTOP: "desktop",
};

/**
 * Hook to dynamically track and resolve screen layout breakpoints.
 * Responsive limits:
 * - Phone: < 768px, or a phone held sideways (landscape and at most 500px high:
 *   VMU-031 lot 4, src/layout.js PHONE_ANY_QUERY) — so turning a phone does not
 *   change the breakpoint, and the app is not remounted
 * - Tablet: 768px to 2559px
 * - Desktop: >= 2560px (Optimized 4K experience)
 * 
 * @returns {Object} { breakpoint: 'phone' | 'tablet' | 'desktop' }
 */
export default function useBreakpoint() {
  // SSR Safety check
  const isSSR = typeof window === "undefined" || !window.matchMedia;

  const [breakpoint, setBreakpoint] = useState(() => {
    if (isSSR) return BREAKPOINTS.DESKTOP;

    // Direct initial detection
    const isPhone = window.matchMedia(PHONE_ANY_QUERY).matches;
    const isTablet = window.matchMedia("(min-width: 768px) and (max-width: 2559px)").matches;
    
    if (isPhone) return BREAKPOINTS.PHONE;
    if (isTablet) return BREAKPOINTS.TABLET;
    return BREAKPOINTS.DESKTOP;
  });

  useEffect(() => {
    if (isSSR) return;

    const mediaPhone = window.matchMedia(PHONE_ANY_QUERY);
    const mediaTablet = window.matchMedia("(min-width: 768px) and (max-width: 2559px)");
    const mediaDesktop = window.matchMedia("(min-width: 2560px)");

    const handlePhoneChange = (e) => {
      if (e.matches) {
        setBreakpoint(BREAKPOINTS.PHONE);
      } else {
        // Leaving the phone: the tablet / desktop queries may not change at the
        // same moment (a short window made taller), so read where we landed.
        setBreakpoint(mediaDesktop.matches ? BREAKPOINTS.DESKTOP : BREAKPOINTS.TABLET);
      }
    };

    const handleTabletChange = (e) => {
      // A phone held sideways is wide enough to be a tablet too: the phone wins.
      if (e.matches && !mediaPhone.matches) setBreakpoint(BREAKPOINTS.TABLET);
    };

    const handleDesktopChange = (e) => {
      if (e.matches) setBreakpoint(BREAKPOINTS.DESKTOP);
    };

    // Modern matchMedia listener interface
    mediaPhone.addEventListener("change", handlePhoneChange);
    mediaTablet.addEventListener("change", handleTabletChange);
    mediaDesktop.addEventListener("change", handleDesktopChange);

    // Cleanup listeners
    return () => {
      mediaPhone.removeEventListener("change", handlePhoneChange);
      mediaTablet.removeEventListener("change", handleTabletChange);
      mediaDesktop.removeEventListener("change", handleDesktopChange);
    };
  // isSSR is intentionally omitted from deps: typeof window is a runtime constant, never changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  return { breakpoint };
}
