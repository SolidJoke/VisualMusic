// VMU-031 lot 5 — which page, and which variant, each width gets (src/layout.js).
//   767 px                  -> A′, phone variant
//   768 / 1024 / 1366 / 1647 -> A′, TABLET variant (touch or mouse alike)
//   1648                    -> A′ as before (no variant)
//   ?layout=classic         -> the classic page, at any width
//   ?prototype=a            -> A′ without the tablet variant (the S1 probe's alias)
// layout.js reads the viewport once, when the module loads: each case sets the
// window, then loads a fresh copy.
import { describe, it, expect, afterEach, vi } from "vitest";

const original = window.matchMedia;

function setViewport(width, height, { coarse = true, search = "" } = {}) {
  const term = (t) => {
    const m = /^\(\s*([a-z-]+)\s*(?::\s*([^)]+?))?\s*\)$/.exec(t.trim());
    if (!m) return false;
    const [, feature, value] = m;
    const n = parseFloat(value);
    switch (feature) {
      case "min-width": return width >= n;
      case "max-width": return width <= n;
      case "max-height": return height <= n;
      case "orientation": return value === (width > height ? "landscape" : "portrait");
      case "pointer": return value === (coarse ? "coarse" : "fine");
      default: return false;
    }
  };
  const evaluate = (query) => query.split(",").some((alt) => alt.split(/\band\b/).every(term));
  window.matchMedia = (query) => ({
    matches: evaluate(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  window.history.replaceState({}, "", `/${search}`);
}

async function load() {
  vi.resetModules();
  return import("../layout");
}

afterEach(() => {
  window.matchMedia = original;
  window.history.replaceState({}, "", "/");
});

describe("which page and variant a viewport gets", () => {
  it.each([
    ["767 x 1024 (the widest phone)", 767, 1024, "a", "phone"],
    ["768 x 1024 (a small tablet)", 768, 1024, "a", "tablet"],
    ["820 x 1180 (a tablet upright)", 820, 1180, "a", "tablet"],
    ["1024 x 768", 1024, 768, "a", "tablet"],
    ["1180 x 820 (a tablet sideways)", 1180, 820, "a", "tablet"],
    ["1366 x 768", 1366, 768, "a", "tablet"],
    ["1647 x 900 (the last tablet width)", 1647, 900, "a", "tablet"],
    ["1648 x 900 (A′ as before)", 1648, 900, "a", null],
    ["1920 x 970", 1920, 970, "a", null],
  ])("%s", async (_label, w, h, page, variant) => {
    setViewport(w, h);
    const layout = await load();
    expect(layout.PAGE).toBe(page);
    expect(layout.IS_PHONE).toBe(variant === "phone");
    expect(layout.IS_TABLET).toBe(variant === "tablet");
  });

  it("a touch phone held sideways (844 x 390) is a phone, not a tablet", async () => {
    setViewport(844, 390, { coarse: true });
    const layout = await load();
    expect(layout.IS_PHONE).toBe(true);
    expect(layout.IS_TABLET).toBe(false);
  });

  it("a short desktop window with a mouse (1280 x 480) is a tablet page, not a phone", async () => {
    setViewport(1280, 480, { coarse: false });
    const layout = await load();
    expect(layout.IS_PHONE).toBe(false);
    expect(layout.IS_TABLET).toBe(true);
  });

  it("a mouse at 1280 x 800 gets the tablet variant too (a narrow desktop window)", async () => {
    setViewport(1280, 800, { coarse: false });
    const layout = await load();
    expect(layout.PAGE).toBe("a");
    expect(layout.IS_TABLET).toBe(true);
  });

  it("?layout=classic at 1024 is the classic page, no variant", async () => {
    setViewport(1024, 768, { search: "?layout=classic" });
    const layout = await load();
    expect(layout.PAGE).toBe("classic");
    expect(layout.IS_PROTOTYPE_A).toBe(false);
    expect(layout.IS_TABLET).toBe(false);
  });

  it("?layout=classic wins on a phone too", async () => {
    setViewport(390, 844, { search: "?layout=classic" });
    const layout = await load();
    expect(layout.PAGE).toBe("classic");
    expect(layout.IS_TABLET).toBe(false);
  });

  it("?prototype=a at 1024 is the compact A′, not the tablet variant", async () => {
    setViewport(1024, 768, { search: "?prototype=a" });
    const layout = await load();
    expect(layout.PAGE).toBe("a");
    expect(layout.IS_TABLET).toBe(false);
  });

  it("choosePage: the tablet argument turns the classic answer into A′", async () => {
    const { choosePage } = await load();
    expect(choosePage("", false, false, false)).toBe("classic");
    expect(choosePage("", false, false, true)).toBe("a");
    expect(choosePage("?layout=classic", false, false, true)).toBe("classic");
  });

  it("the tablet range is exactly 768..A_PRIME_MIN_WIDTH - 1", async () => {
    const layout = await load();
    expect(layout.TABLET_MIN_WIDTH).toBe(768);
    expect(layout.TABLET_QUERY).toBe("(min-width: 768px) and (max-width: 1647px)");
    expect(layout.A_PRIME_MIN_WIDTH).toBe(1648);
  });
});
