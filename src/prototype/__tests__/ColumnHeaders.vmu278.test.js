/**
 * VMU-278 — in the narrow column (phone, tablet 768..1647px, landscape) the
 * sequencer headers and roll bars wrap, so the negative block margins made for
 * one-line bars must be cancelled there. The geometry itself is measured in a
 * browser (PR description); this holds the rules in place.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("src/prototype/PhoneDrawer.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of the rule written with exactly this selector. */
const rule = (selector) => {
    for (const [, head, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (head.trim() === selector) return body;
    }
    return "";
};

describe("VMU-278 — wrapped headers do not overlap", () => {
    it("cancels the bass and melody buttons' negative margin on the tablet column", () => {
        expect(rule(".proto-a--tablet .module-header--chance .bass-lane")).toMatch(/margin:\s*0;/);
        expect(rule(".proto-a--tablet .melody-lane")).toMatch(/flex-wrap:\s*wrap;/);
    });

    it("cancels the density slider's negative margin wherever the roll bar wraps", () => {
        expect(rule(":is(.proto-a--phone, .proto-a--tablet, .proto-a--landscape) .chance-density")).toMatch(/margin-block:\s*0;/);
    });
});
