/**
 * VMU-239 — the master meter only uses --meter-* / --surface-3 (and the text
 * tokens for its words): no literal colour, no gradient, no shadow.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const css = strip(fs.readFileSync("src/prototype/PrototypeA.css", "utf8"));
const blocks = [...css.matchAll(/([^{}]*\.proto-a__meter[^{}]*)\{([^}]*)\}/g)];
const tokens = strip(fs.readFileSync("src/styles/tokens.css", "utf8"));

describe("VMU-239 meter styles", () => {
  it("finds the meter rules", () => expect(blocks.length).toBeGreaterThanOrEqual(5));
  it("uses no literal colour, gradient or shadow", () => {
    for (const [, sel, body] of blocks) {
      expect(body, sel).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|gradient|shadow/i);
    }
  });
  it("colours only through --meter-*, --surface-3 and the two text tokens", () => {
    for (const [, sel, body] of blocks) {
      for (const m of body.matchAll(/(?:background|color)\s*:\s*([^;]+);/g)) {
        expect(m[1].trim(), sel).toMatch(/^var\(--(meter-(ok|hot|clip)|surface-3|text-muted|text-primary)\)$/);
      }
    }
  });
  it("defines the three tokens from the state colours", () => {
    expect(tokens).toMatch(/--meter-ok:\s*var\(--color-success\)/);
    expect(tokens).toMatch(/--meter-hot:\s*var\(--color-warning\)/);
    expect(tokens).toMatch(/--meter-clip:\s*var\(--color-error\)/);
  });
  it("shows the words at 14px", () => {
    expect(css).toMatch(/\.proto-a__meter-words\s*\{[^}]*font-size:\s*14px/);
  });
});
