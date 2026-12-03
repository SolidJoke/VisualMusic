// VMU-031 lot 3 (design decision 7) — the two renames, in fr and en, everywhere
// they appear; and the App.css touch-target rule never re-shows an element that
// an inline style hides (Gabriel's phone test, finding 1: the doubled white
// selectors).
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { translations } from "../i18n/translations";

describe("renames (decision 7)", () => {
  it("« Mode Doigté (Expert) » is « Montrer le doigté » / « Show fingering »", () => {
    expect(translations.fr.fingeringToggleOn).toContain("Montrer le doigté");
    expect(translations.fr.fingeringToggleOff).toContain("Montrer le doigté");
    expect(translations.en.fingeringToggleOn).toContain("Show fingering");
    expect(translations.en.fingeringToggleOff).toContain("Show fingering");
  });

  it("« Explorateur libre » is « Toutes les notes » / « All notes »", () => {
    expect(translations.fr.freeExplorer).toContain("Toutes les notes");
    expect(translations.en.freeExplorer).toContain("All notes");
  });

  it("the old names appear nowhere in the fr / en files or the interface", () => {
    const old = /Mode Doigté|Explorateur libre|Fingering Mode|Free Explorer|Voir Doigtés|See Fingering/i;
    for (const lang of ["fr", "en"]) {
      const file = fs.readFileSync(path.resolve(`src/i18n/${lang}.js`), "utf8");
      expect(file, lang).not.toMatch(old);
    }
    const guide = [translations.fr, translations.en].map((t) => JSON.stringify(t)).join("");
    expect(guide).not.toMatch(old);
  });
});

describe("App.css touch-target rule (phone)", () => {
  const css = fs.readFileSync(path.resolve("src/App.css"), "utf8");
  const block = css.slice(css.indexOf("@media (max-width: 768px) {", css.indexOf("Tactile Touch Targets")));
  const rule = block.slice(0, block.indexOf("}") + 1);

  it("forces display only on what is visible: [hidden] and an inline display:none are excluded", () => {
    expect(rule).toMatch(/display:\s*inline-flex\s*!important/);
    expect(rule).toContain(':not([hidden])');
    expect(rule).toContain(':not([style*="display: none"])');
    expect(rule).toContain(':not([style*="display:none"])');
  });

  it("leaves A′ (.proto-a) alone: it sizes its own targets", () => {
    expect(rule).toContain(":not(.proto-a *)");
  });
});
