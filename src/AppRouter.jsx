import React, { lazy, Suspense, useEffect } from "react";
import "./AppRouter.css";

// Lazy load the page
const AppDesktop = lazy(() => import("./AppDesktop"));

// Fallback loader while bundle is resolved — uses design system tokens via AppRouter.css
const LoadingFallback = () => (
  <div className="app-loading-fallback">
    Loading VisualMusic...
  </div>
);

/**
 * AppRouter — mounts the one page, A′. Since VMU-191 there is no breakpoint
 * switch here: the phone, tablet and desktop variants are chosen inside A′
 * (src/layout.js, useLayoutVariant: live, VMU-256), so a resize or a switch to full screen never remounts the app.
 */
export default function AppRouter() {
  // Start fetching and decoding the instrument samples as soon as the app is on
  // screen, rather than on the first click that makes a sound. Loading takes no
  // user gesture, but it does take time, and a click that arrives first gets the
  // PolySynth fallback (VMU-102). Imported dynamically so Tone.js stays out of
  // the entry chunk.
  useEffect(() => {
    let cancelled = false;
    import("./audio/AudioEngine").then((engine) => {
      if (!cancelled) engine.preloadSamplers();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Suspense fallback={<LoadingFallback />}>
      <AppDesktop />
    </Suspense>
  );
}
