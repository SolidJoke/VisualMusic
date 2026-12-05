import { vi, beforeEach } from 'vitest';

// The app has one page, A' (VMU-191). The matchMedia mock below answers
// "desktop" (>= 2560 px, not a phone, not a tablet), so a test that renders
// the app gets A' in its desktop variant. This file runs before any test file
// imports the application.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: query === '(min-width: 2560px)' ? true : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
});

// VMU-050: the app now keeps its last selection in localStorage
// (src/utils/persistedState.js). jsdom shares one localStorage across the tests
// of a file, so without this a test's state would leak into the next test's
// first render. Cleared before every test, in every file (this file is the
// setup file of all of them).
beforeEach(() => {
  try { window.localStorage.clear(); } catch { /* a test may have made storage unreachable */ }
});
