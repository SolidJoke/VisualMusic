// VMU-256 — the variant (phone / tablet / wide) follows the viewport live, with
// no remount: a child's state survives a resize and a fullscreenchange. The
// viewport is a stub matchMedia whose width the test moves, then a "resize".
import { describe, it, expect, afterEach } from "vitest";
import { useState, useEffect } from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { useLayoutVariant, currentVariant } from "../layout";

const original = window.matchMedia;
let viewport = { width: 1600, height: 900, coarse: false };

function evaluateTerm(t) {
  const m = /^\(\s*([a-z-]+)\s*(?::\s*([^)]+?))?\s*\)$/.exec(t.trim());
  if (!m) return false;
  const [, feature, value] = m;
  const n = parseFloat(value);
  const { width, height, coarse } = viewport;
  switch (feature) {
    case "min-width": return width >= n;
    case "max-width": return width <= n;
    case "max-height": return height <= n;
    case "orientation": return value === (width > height ? "landscape" : "portrait");
    case "pointer": return value === (coarse ? "coarse" : "fine");
    default: return false;
  }
}
const evaluate = (q) => q.split(",").some((alt) => alt.split(/\band\b/).every(evaluateTerm));

function useStubViewport() {
  window.matchMedia = (query) => ({ matches: evaluate(query), media: query, addEventListener: () => {}, removeEventListener: () => {} });
}

let mounts = 0;
function Probe() {
  const v = useLayoutVariant();
  const [count, setCount] = useState(0); // state that a remount would lose
  useEffect(() => { mounts += 1; }, []);
  const name = v.phone ? "phone" : v.tablet ? "tablet" : "wide";
  return (
    <div>
      <span data-testid="variant">{name}</span>
      <button onClick={() => setCount(count + 1)}>count {count}</button>
    </div>
  );
}

function resizeTo(width, height, extra = {}) {
  viewport = { ...viewport, width, height, ...extra };
  act(() => { window.dispatchEvent(new Event("resize")); });
}

afterEach(() => {
  window.matchMedia = original;
  viewport = { width: 1600, height: 900, coarse: false };
  mounts = 0;
});

describe("useLayoutVariant", () => {
  it("reads the viewport now", () => {
    useStubViewport();
    expect(currentVariant()).toEqual({ phone: false, tablet: true });
    viewport = { width: 390, height: 844, coarse: true };
    expect(currentVariant()).toEqual({ phone: true, tablet: false });
    viewport = { width: 3840, height: 2160, coarse: false };
    expect(currentVariant()).toEqual({ phone: false, tablet: false });
  });

  it("switches tablet -> wide -> phone on resize without remounting, state kept", () => {
    useStubViewport();
    render(<Probe />);
    expect(screen.getByTestId("variant").textContent).toBe("tablet");
    fireEvent.click(screen.getByText("count 0"));
    fireEvent.click(screen.getByText("count 1"));

    resizeTo(3840, 2160);
    expect(screen.getByTestId("variant").textContent).toBe("wide");
    resizeTo(390, 844, { coarse: true });
    expect(screen.getByTestId("variant").textContent).toBe("phone");
    resizeTo(1024, 768, { coarse: false });
    expect(screen.getByTestId("variant").textContent).toBe("tablet");

    expect(screen.getByText("count 2")).toBeTruthy();
    expect(mounts).toBe(1);
  });

  it("re-reads the viewport on fullscreenchange", () => {
    useStubViewport();
    render(<Probe />);
    expect(screen.getByTestId("variant").textContent).toBe("tablet");
    viewport = { ...viewport, width: 1920, height: 1080 };
    act(() => { document.dispatchEvent(new Event("fullscreenchange")); });
    expect(screen.getByTestId("variant").textContent).toBe("wide");
    expect(mounts).toBe(1);
  });

  it("follows a media-query change event too", () => {
    const listeners = [];
    viewport = { width: 1600, height: 900, coarse: false };
    window.matchMedia = (query) => ({
      get matches() { return evaluate(query); },
      media: query,
      addEventListener: (_t, fn) => listeners.push(fn),
      removeEventListener: () => {},
    });
    render(<Probe />);
    viewport = { ...viewport, width: 2000 };
    act(() => { listeners.forEach((fn) => fn({})); });
    expect(screen.getByTestId("variant").textContent).toBe("wide");
  });
});
