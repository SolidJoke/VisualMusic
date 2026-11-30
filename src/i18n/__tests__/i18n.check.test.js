// The same rule as `npm run i18n:check`, so `npm test` catches a fr/en gap
// before CI does (VMU-246).
import { describe, it, expect } from "vitest";
import { translations } from "../translations.js";
import { checkTranslations } from "../../../scripts/i18n_check.mjs";

describe("i18n check", () => {
  it("fr and en have exactly the same keys", () => {
    expect(checkTranslations(translations).errors).toEqual([]);
  });

  it("flags a key added to fr only (positive control)", () => {
    const fr = { ...translations.fr, onlyInFrench: "x" };
    const { errors } = checkTranslations({ ...translations, fr });
    expect(errors).toEqual(['fr has "onlyInFrench", which en does not']);
  });

  it("lists pt/zh gaps without failing", () => {
    const pt = { ...translations.pt };
    delete pt.langLabel;
    const { errors, report } = checkTranslations({ ...translations, pt });
    expect(errors).toEqual([]);
    expect(report.pt.missing).toContain("langLabel");
  });
});
