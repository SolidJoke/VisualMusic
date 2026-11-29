/**
 * VMU-241 (Gabriel, 2026-11-29, « Oui, en aplat ») — renamed from
 * GradientControls.test.js (VMU-193/194/197), which required the opposite.
 * A′'s controls are flat: no gradient, a 1 px --tint-line border on the
 * primary ones, and the Assistant's --assistant-from / --assistant-to survive
 * only on the Assistant button itself (spec F1, VMU-183/184).
 * The slider and Gecko-parity assertions of VMU-194 are kept.
 *
 * jsdom resolves neither custom properties nor pseudo-elements, so, like
 * AssistantButtonTokens.test.js, this is a static scan of the stylesheets:
 * comments stripped, rules found by selector, their declarations matched.
 * What the browser actually paints is measured elsewhere (S1 probes).
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const SRC = path.resolve("src");
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const stripped = (rel) => strip(fs.readFileSync(path.join(SRC, rel), "utf8"));
const protoCss = stripped("prototype/PrototypeA.css");
const appCss = stripped("App.css");
const panelCss = stripped("components/Intelligence/CompositionPanel.css");

/** Every `selector { body }` whose selector contains `needle`, with its
 *  position in the file (`index`) so cascade tests can compare source order. */
function rulesWith(css, needle) {
  const out = [];
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (m[1].includes(needle)) out.push({ selector: m[1].trim(), body: m[2], index: m.index });
  }
  return out;
}

/** Number of class selectors and pseudo-classes in one complex selector:
 *  the (0,b,0) part of the specificity of these class-only selectors. */
function classSpecificity(selector) {
  return (selector.match(/\.[\w-]+|:(?!:)[\w-]+/g) || []).length;
}

const isState = (r) => /:hover|:disabled|:focus|:active/.test(r.selector);
const LITERAL_COLOUR = /#[0-9a-fA-F]{3,8}\b|rgba?\(/;

const noAssistantGradient = (body, what) => {
  expect(body, what).not.toMatch(/gradient/);
  expect(body, what).not.toMatch(/--assistant-(from|to)/);
};

describe("VMU-241: A′'s step buttons are flat, with a --tint-line border", () => {
  const tempo = rulesWith(protoCss, ".proto-a__tempo .proto-a__btn--square");
  const arrows = rulesWith(protoCss, ".proto-a__head-arrow");
  const sbtn = rulesWith(panelCss, ".sbtn");
  const TARGETS = [
    ["the tempo's − / +", tempo],
    ["the ‹ / › head arrows", arrows],
    ["the chord-octave − / + (.sbtn)", sbtn],
  ];
  const rest = (list) => list.find((r) => !isState(r));

  it("no gradient and no --assistant-from/to in these controls' rules, whatever the state", () => {
    for (const [what, list] of TARGETS) {
      expect(list.length, what).toBeGreaterThan(0);
      for (const r of list) noAssistantGradient(r.body, `${what}: ${r.selector}`);
    }
  });

  it("rest: a neutral surface, a --tint-line border, primary text", () => {
    for (const [what, list] of TARGETS) {
      const r = rest(list);
      expect(r, `a rest rule for ${what}`).toBeDefined();
      expect(r.body, what).toMatch(/background:\s*var\(--surface-[23]\)/);
      expect(r.body, what).toMatch(/border(-color)?:[^;]*var\(--tint-line\)/);
      expect(r.body, what).toMatch(/color:\s*var\(--text-primary\)/);
    }
  });

  it("the arrows' rest rule wins the cascade over .proto-a__head-btn", () => {
    // Every arrow carries BOTH classes `proto-a__head-btn proto-a__head-arrow`:
    // same specificity as `.proto-a .proto-a__head-btn`, so the later rule
    // paints. The arrow rule must be more specific, or tie and come later.
    const arrowRule = rest(arrows);
    const arrowSelector = arrowRule.selector.split(",").map((s) => s.trim()).find((s) => s.includes(".proto-a__head-arrow"));
    const baseRule = rulesWith(protoCss, ".proto-a__head-btn").find(
      (r) => !r.selector.includes(":") && !r.selector.includes(".proto-a__head-arrow")
    );
    expect(baseRule, "the .proto-a__head-btn base rule").toBeDefined();
    const g = classSpecificity(arrowSelector);
    const b = classSpecificity(baseRule.selector);
    expect(g > b || (g === b && arrowRule.index > baseRule.index)).toBe(true);
  });

  it("hover steps up to --surface-3 (never on a disabled button)", () => {
    for (const [what, list] of TARGETS) {
      const hover = list.filter((r) => r.selector.includes(":hover"));
      expect(hover.length, `${what}: a hover rule`).toBeGreaterThan(0);
      expect(hover.some((r) => /background:\s*var\(--surface-3\)/.test(r.body)), what).toBe(true);
      expect(hover.every((r) => r.selector.includes(":disabled")), `${what}: hover skips disabled`).toBe(true);
    }
  });

  it("pressed turns the border white (--select) on --surface-3", () => {
    for (const [what, list] of TARGETS) {
      const pressed = list.filter((r) => r.selector.includes(":active"));
      expect(pressed.length, `${what}: an :active rule`).toBeGreaterThan(0);
      expect(
        pressed.some((r) => /border-color:\s*var\(--select\)/.test(r.body) && /var\(--surface-3\)/.test(r.body)),
        what
      ).toBe(true);
    }
  });

  it("a disabled step button keeps its muted look", () => {
    for (const [what, list] of TARGETS) {
      const disabled = list.filter((r) => /:disabled/.test(r.selector) && !/:hover|:focus|:active/.test(r.selector));
      expect(disabled.length, `${what}: a :disabled rule`).toBeGreaterThan(0);
      for (const r of disabled) expect(r.body, `${what}: ${r.selector}`).toMatch(/border-color:\s*var\(--border-subtle\)/);
    }
  });

  it("the ▶ play button's head variant has no gradient rule", () => {
    for (const r of rulesWith(protoCss, ".proto-a__head-play")) noAssistantGradient(r.body, r.selector);
  });
});

describe("VMU-241: the position rail is flat", () => {
  it("the active rail tab: --surface-3, a --tint-line border, no gradient", () => {
    const r = rulesWith(protoCss, ".proto-a__rail-tab.is-active").find((x) => !x.selector.includes(":"));
    expect(r, "the active tab rule").toBeDefined();
    noAssistantGradient(r.body, r.selector);
    expect(r.body).toMatch(/background:\s*var\(--surface-3\)/);
    expect(r.body).toMatch(/border-color:\s*var\(--tint-line\)/);
  });

  it("the active thread is flat --tint-line; the grand-écart one a hard-stop dash pattern in --tint-line", () => {
    const active = rulesWith(protoCss, ".proto-a__rail-thread.is-active::before").find((x) => !x.selector.includes("grand-ecart"));
    expect(active.body).toMatch(/background:\s*var\(--tint-line\)/);
    noAssistantGradient(active.body, active.selector);
    const dashed = rulesWith(protoCss, ".proto-a__rail-thread.is-grand-ecart.is-active::before")[0];
    expect(dashed.body).toMatch(/repeating-linear-gradient\(180deg, var\(--tint-line\) 0 4px, transparent 4px 8px\)/);
    expect(dashed.body).not.toMatch(/--assistant-/);
  });
});

describe("VMU-241: only the Assistant button references the gradient tokens", () => {
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (f.endsWith(".css")) files.push(f);
    }
  })(SRC);

  it("outside .proto-a__assistant (rest, hover, pressed), no CSS rule under src/ uses var(--assistant-from|to)", () => {
    expect(files.length).toBeGreaterThan(5);
    const offenders = [];
    for (const f of files) {
      const css = strip(fs.readFileSync(f, "utf8"));
      for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        if (!/var\(--assistant-(from|to)/.test(m[2])) continue;
        const sels = m[1].split(",").map((s) => s.trim());
        if (!sels.every((s) => /\.proto-a__assistant(:hover|\.is-active)?$/.test(s))) {
          offenders.push(`${path.relative(SRC, f)}: ${m[1].trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the Assistant button itself keeps its gradient (out of scope here)", () => {
    const r = rulesWith(protoCss, ".proto-a__assistant").find((x) => !x.selector.includes(":") && !x.selector.includes(".is-"));
    expect(r.body).toMatch(/linear-gradient\([^;]*var\(--assistant-from\b[^;]*var\(--assistant-to\b/);
  });
});

describe("VMU-194: A′'s volume slider, visible and filled in Chromium and Gecko", () => {
  const sliderRules = (pseudo) => rulesWith(protoCss, `.proto-a__volume-slider${pseudo}`);

  it("has a visible 8px track for both engines: --surface-3, --border-strong", () => {
    for (const pseudo of ["::-webkit-slider-runnable-track", "::-moz-range-track"]) {
      const rs = sliderRules(pseudo);
      expect(rs.length, pseudo).toBeGreaterThan(0);
      for (const r of rs) {
        expect(r.selector, `${pseudo} is scoped to .proto-a`).toMatch(/\.proto-a \.proto-a__volume-slider/);
        expect(r.body, pseudo).toMatch(/height:\s*8px/);
        expect(r.body, pseudo).toMatch(/var\(--surface-3\b/);
        expect(r.body, pseudo).toMatch(/1px solid var\(--border-strong\b/);
      }
    }
  });

  it("fills the left of the thumb flat in --tint-line (VMU-238), in both engines", () => {
    // Chromium: the track's background, limited to --value (the filled %), a hard
    // stop between --tint-line and the track: no Assistant gradient any more.
    const webkit = sliderRules("::-webkit-slider-runnable-track");
    expect(
      webkit.some((r) => /var\(--value/.test(r.body) && /var\(--tint-line/.test(r.body)),
      "Chromium: --value + --tint-line on the track"
    ).toBe(true);
    // Gecko: its own progress element, which only covers the filled part.
    const progress = sliderRules("::-moz-range-progress");
    expect(progress.length, "::-moz-range-progress").toBeGreaterThan(0);
    expect(
      progress.some((r) => /background:\s*var\(--tint-line\)/.test(r.body) && !/gradient/.test(r.body)),
      "Gecko: flat --tint-line on ::-moz-range-progress"
    ).toBe(true);
  });

  it("shows a 24px round thumb in the Assistant's colours in both engines", () => {
    for (const pseudo of ["::-webkit-slider-thumb", "::-moz-range-thumb"]) {
      const rs = sliderRules(pseudo);
      expect(rs.length, pseudo).toBeGreaterThan(0);
      const body = rs.map((r) => r.body).join(";");
      expect(body, pseudo).toMatch(/width:\s*24px/);
      expect(body, pseudo).toMatch(/height:\s*24px/);
      expect(body, pseudo).toMatch(/border-radius:\s*50%/);
      expect(body, pseudo).toMatch(/background:\s*var\(--assistant-text\b/);
      expect(body, pseudo).toMatch(/border:\s*2px solid var\(--assistant-border\b/);
    }
    // The webkit thumb is centred on the track by hand.
    expect(
      sliderRules("::-webkit-slider-thumb").some((r) => /margin-top:\s*-\d+px/.test(r.body)),
      "webkit thumb margin-top"
    ).toBe(true);
  });
});

describe("VMU-194: Gecko parity for every range input (App.css)", () => {
  it("mirrors the webkit track and thumb with ::-moz-range-track / ::-moz-range-thumb", () => {
    const track = rulesWith(appCss, 'input[type="range"]::-moz-range-track');
    const thumb = rulesWith(appCss, 'input[type="range"]::-moz-range-thumb');
    expect(track.length, 'input[type="range"]::-moz-range-track').toBeGreaterThan(0);
    expect(thumb.length, 'input[type="range"]::-moz-range-thumb').toBeGreaterThan(0);
    expect(track[0].body).toMatch(/height:\s*4px/);
    expect(track[0].body).toMatch(/var\(--surface-1\b/);
    expect(thumb[0].body).toMatch(/height:\s*28px/);
    expect(thumb[0].body).toMatch(/width:\s*14px/);
    expect(thumb[0].body).toMatch(/border:\s*1px solid var\(--border-strong\b/);
  });
});

/** Body of the block introduced by `header` (a regex source), braces balanced
 *  so `@keyframes` / `@media` bodies are read whole, not one rule at a time. */
function blockBody(css, header) {
  const re = new RegExp(`${header}\\s*\\{`, "g");
  const m = re.exec(css);
  if (!m) return null;
  let depth = 1;
  for (let i = re.lastIndex; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(re.lastIndex, i);
  }
  return null;
}

describe("VMU-241 (was VMU-197): the ▶ / ■ play button, playing, flat", () => {
  const playingRule = rulesWith(protoCss, ".proto-a__btn--primary.is-playing")[0];
  const keyframes = blockBody(protoCss, "@keyframes\\s+proto-a-playing");
  const reduced = rulesWith(
    blockBody(protoCss, "@media\\s*\\(prefers-reduced-motion:\\s*reduce\\)") || "",
    ".proto-a__btn--primary.is-playing"
  );

  it("is flat: --surface-3, a white (--select) border, no gradient", () => {
    expect(playingRule, "the .is-playing rule").toBeDefined();
    noAssistantGradient(playingRule.body, ".is-playing");
    expect(playingRule.body).toMatch(/background:\s*var\(--surface-3\)/);
    expect(playingRule.body).toMatch(/border-color:\s*var\(--select\)/);
    expect(playingRule.body, "the animation names the keyframes").toMatch(/animation:\s*proto-a-playing\b/);
  });

  it("has a @keyframes proto-a-playing that only changes border-color", () => {
    expect(keyframes, "@keyframes proto-a-playing").not.toBeNull();
    expect(keyframes).not.toMatch(/gradient/);
    const props = [...keyframes.matchAll(/([-\w]+)\s*:/g)].map((m) => m[1]);
    expect(props.length, "the keyframes' declarations").toBeGreaterThan(0);
    expect(new Set(props), "nothing but border-color moves").toEqual(new Set(["border-color"]));
  });

  it("stops the animation under prefers-reduced-motion, the border staying white", () => {
    expect(reduced.length, "a reduced-motion rule for .is-playing").toBeGreaterThan(0);
    for (const r of reduced) expect(r.body, r.selector).toMatch(/animation:\s*none\b/);
  });

  it("uses tokens only in these rules", () => {
    expect(playingRule.body).not.toMatch(LITERAL_COLOUR);
    expect(keyframes).not.toMatch(LITERAL_COLOUR);
    for (const r of reduced) expect(r.body, r.selector).not.toMatch(LITERAL_COLOUR);
  });
});

describe("VMU-241: the flat rules use tokens only", () => {
  it("has no literal colour in the rules of the flat controls", () => {
    const added = [
      ...rulesWith(protoCss, ".proto-a__tempo .proto-a__btn--square"),
      ...rulesWith(protoCss, ".proto-a__head-arrow"),
      ...rulesWith(protoCss, ".proto-a__volume-slider"),
      ...rulesWith(protoCss, ".proto-a__rail-tab"),
      ...rulesWith(panelCss, ".sbtn"),
    ];
    expect(added.length).toBeGreaterThan(0);
    for (const r of added) expect(r.body, r.selector).not.toMatch(LITERAL_COLOUR);
  });
});
