/**
 * VMU-238 — the mauve accent (--tint-line) is a LINE, and it never reaches an
 * instrument or a sequencer case.
 *
 * Why: --tint-line (#a77bd8) and --role-extension (#b084dc, the colour of a
 * chord's 7th / 9th) are 1,11:1 apart. A beginner who sees mauve on a piano
 * key, a fret dot or a step lamp reads "extension". So no --tint-* token may
 * appear in:
 *   - the instruments' styles (src/components/Instruments/*.css and their JSX),
 *   - the sequencer's cases (PianoRoll.css, Chance.css),
 *   - any rule whose selector targets .step-lamp or [data-s1=piano|guitar|bass],
 *     wherever that rule lives.
 * Static scan, like LiteralColors: jsdom paints nothing.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const SRC = path.resolve("src");
const TINT_RE = /--tint-[a-z0-9-]*/g;

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "__tests__") walk(full, acc);
    } else acc.push(full);
  }
  return acc;
}
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const rel = (f) => path.relative(SRC, f).split(path.sep).join("/");

const ALL = walk(SRC);
const CSS = ALL.filter((f) => f.endsWith(".css"));

/** Files in which no --tint-* may appear at all. */
const FORBIDDEN_FILES = [
  ...ALL.filter((f) => rel(f).startsWith("components/Instruments/") && /\.(css|jsx|js)$/.test(f)),
  path.join(SRC, "components/Sequencer/PianoRoll.css"),
  path.join(SRC, "components/Sequencer/Chance.css"),
];

/** Selectors of the guarded surfaces, in any file. */
const GUARDED_SELECTOR = /step-lamp|\[data-s1=["']?(piano|guitar|bass)["']?\]/;

/** Naive CSS rule scan: [selector, body] pairs (nested @media bodies flatten). */
function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(stripComments(css)))) out.push([m[1].trim(), m[2]]);
  return out;
}

describe("VMU-238 accent line scope", () => {
  it("the guarded files exist (the guard is not scanning nothing)", () => {
    expect(FORBIDDEN_FILES.length).toBeGreaterThanOrEqual(5);
    for (const f of FORBIDDEN_FILES) expect(fs.existsSync(f), rel(f)).toBe(true);
  });

  it("no --tint-* in the instruments' or the sequencer cases' files", () => {
    const hits = [];
    for (const f of FORBIDDEN_FILES) {
      const found = stripComments(fs.readFileSync(f, "utf8")).match(TINT_RE);
      if (found) hits.push(`${rel(f)}: ${[...new Set(found)].join(", ")}`);
    }
    expect(hits).toEqual([]);
  });

  it("no --tint-* in any rule targeting .step-lamp or [data-s1=piano|guitar|bass]", () => {
    const hits = [];
    let guarded = 0;
    for (const f of CSS) {
      for (const [sel, body] of rules(fs.readFileSync(f, "utf8"))) {
        if (!GUARDED_SELECTOR.test(sel)) continue;
        guarded += 1;
        if (body.match(TINT_RE)) hits.push(`${rel(f)}: ${sel}`);
      }
    }
    expect(guarded).toBeGreaterThan(0);
    expect(hits).toEqual([]);
  });

  it("--tint-line is the Assistant's border colour, and there is no --tint-fill", () => {
    const tokens = stripComments(fs.readFileSync(path.join(SRC, "styles/tokens.css"), "utf8"));
    expect(tokens).toMatch(/--tint-line:\s*var\(--assistant-border\);/);
    expect(tokens).not.toMatch(/--tint-fill/);
    const all = CSS.map((f) => stripComments(fs.readFileSync(f, "utf8"))).join("\n");
    expect(all).not.toMatch(/--tint-fill/);
  });

  it("--tint-line reaches 3:1 on every background where it is drawn (WCAG 1.4.11)", () => {
    const tokens = fs.readFileSync(path.join(SRC, "styles/tokens.css"), "utf8");
    const hex = (name) => new RegExp(name + String.raw`:\s*(#[0-9a-fA-F]{6})`).exec(tokens)?.[1];
    const lum = (h) => {
      const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const line = hex("--assistant-border");
    for (const bg of ["--bg", "--surface-1", "--surface-2", "--surface-3"]) {
      expect(hex(bg), bg).toBeTruthy();
      expect(ratio(line, hex(bg)), bg).toBeGreaterThanOrEqual(3);
    }
  });
});
