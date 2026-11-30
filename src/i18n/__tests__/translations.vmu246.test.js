// VMU-246 migration proof: splitting translations.js into one file per
// language must not change a single visible string. The fixture is the old
// file flattened (functions called with fixed arguments), taken before the
// move. It pins the migration, not the product: delete this test and its
// fixture in the first PR that changes a string on purpose.
import { describe, it, expect } from "vitest";
import { translations } from "../translations.js";
import snapshot from "./translations.vmu246.snapshot.json";

const ARGS = ["‹a›", "‹b›", "‹c›"];
export function flatten(tree, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "function") out[key] = { fn: v(...ARGS) };
    else if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

describe("VMU-246 — the per-language split changes no string", () => {
  it("has the same four languages", () => {
    expect(Object.keys(translations)).toEqual(Object.keys(snapshot));
  });
  for (const lang of Object.keys(snapshot)) {
    it(`${lang}: every key resolves to the same string as before`, () => {
      expect(flatten(translations[lang])).toEqual(snapshot[lang]);
    });
  }
});
