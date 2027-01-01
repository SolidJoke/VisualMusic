/**
 * VMU-281 — a "?" outside a panel must not be painted over it: the trigger's
 * z-index stays under every panel that opens over the page.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const zIndexOf = (file, selector) => {
    const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, head, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const z = head.trim() === selector && body.match(/z-index:\s*(\d+)/);
        if (z) return Number(z[1]);
    }
    throw new Error(`no z-index for ${selector} in ${file}`);
};

describe("VMU-281 — help buttons stay under open panels", () => {
    const help = zIndexOf("src/components/Common/InfoTooltip.css", ".info-tooltip-container");

    it.each([
        ["src/prototype/BassLane.css", ".bass-lane__pop"],
        ["src/components/Sequencer/Vary.css", ".vary-bar__pop"],
        ["src/components/Sequencer/Chance.css", ".chance-bar__pop"],
        ["src/components/Sequencer/Groove.css", ".groove-bar__pop"],
        ["src/prototype/PrototypeA.css", ".proto-a__chords-pop"],
    ])("%s %s is above the help button", (file, selector) => {
        expect(zIndexOf(file, selector)).toBeGreaterThan(help);
    });
});
