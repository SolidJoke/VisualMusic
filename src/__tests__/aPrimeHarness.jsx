// VMU-191 — one way to mount the app in a test: A′ is the only page, and it is
// a lazy chunk (AppDesktop's React.lazy), so a test renders AppDesktop inside a
// Suspense boundary and waits for A′'s root. Not a test file (no .test. in the
// name): imported by the integration tests that drive the whole page.
import { expect } from "vitest";
import React, { Suspense } from "react";
import { render, waitFor } from "@testing-library/react";
import AppDesktop from "../AppDesktop";
import { AppProvider } from "../context/AppContext";

/**
 * Renders AppDesktop (A′) and resolves once A′'s root is in the document.
 * `search` is the URL query the page reads once (e.g. "?drawer=open").
 */
export async function renderAPrime({ search = "", strict = false } = {}) {
  window.history.replaceState({}, "", `/${search}`);
  const tree = (
    <AppProvider>
      <Suspense fallback={null}>
        <AppDesktop />
      </Suspense>
    </AppProvider>
  );
  const view = render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
  await waitFor(() => expect(document.querySelector('[data-prototype="a"]')).not.toBeNull(), { timeout: 20_000 });
  return view;
}

/** The element carrying a data-fn id (the A′-ACCÈS names). */
export const fn = (id) => document.querySelector(`[data-fn="${id}"]`);

/** A CustomSelect of A′'s selection row keeps a native select: that one. */
export const nativeSelect = (testId) =>
  document.querySelector(`[data-testid="${testId}"]`).closest(".proto-a__field").querySelector("select");
