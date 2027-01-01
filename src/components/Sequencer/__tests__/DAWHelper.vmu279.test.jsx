/**
 * VMU-279 — the DAW help names a rhythm from the steps it plays, in the page's
 * language. Every style, variations A and B.
 */
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup } from "@testing-library/react";

import DAWHelper from "../DAWHelper.jsx";
import { BRICKS } from "../../../core/bricks";
import { translations } from "../../../i18n/translations";
import { buildStudioTimeline, measurePattern, DRUM_ROLES } from "../../../core/timeline";

afterEach(cleanup);

const NAMES = {
    fr: { four: "un coup sur chaque temps", b13: "temps 1 et 3", back: "temps 2 et 4", half: "temps 3 seulement", s16: "toutes les cases", e8: "une case sur deux", q4: "un coup sur chaque temps", off: "à contretemps", one: "1 coup", many: (n) => `${n} coups`, steps: "Cases", ghost: "Coups doux" },
    en: { four: "four-on-the-floor", b13: "beats 1 & 3", back: "backbeat (2 & 4)", half: "halftime (beat 3)", s16: "16th notes (all)", e8: "8th notes", q4: "quarter notes", off: "off-beats", one: "1 hit", many: (n) => `${n} hits`, steps: "Steps", ghost: "Ghost notes" },
    pt: { four: "um toque em cada tempo", b13: "tempos 1 e 3", back: "tempos 2 e 4", half: "só no tempo 3", s16: "todos os passos", e8: "um passo em cada dois", q4: "um toque em cada tempo", off: "no contratempo", one: "1 toque", many: (n) => `${n} toques`, steps: "Passos", ghost: "Toques suaves" },
    zh: { four: "每拍一击", b13: "第 1、3 拍", back: "第 2、4 拍", half: "只在第 3 拍", s16: "每格一击", e8: "隔一格一击", q4: "每拍一击", off: "反拍", one: "1 击", many: (n) => `${n} 击`, steps: "格", ghost: "轻击" },
};

/** The expected name, written here on its own from the step numbers (1-based, as shown). */
function expected(name, shown, t) {
    const at = shown.join(",");
    const row = name.toLowerCase();
    const named = row.includes("kick")
        ? { "1,5,9,13": t.four, "1,9": t.b13 }
        : /snare|clap/.test(row)
            ? { "5,13": t.back, "9": t.half }
            : row.includes("hat")
                ? { [Array.from({ length: 16 }, (_, i) => i + 1).join(",")]: t.s16, "1,3,5,7,9,11,13,15": t.e8, "1,5,9,13": t.q4, "3,7,11,15": t.off }
                : {};
    return named[at] ?? (shown.length === 1 ? t.one : t.many(shown.length));
}

const drumsOf = (brickIndex, theme) =>
    buildStudioTimeline({ brickIndex, theme })
        .tracks.filter((track) => DRUM_ROLES.includes(track.role))
        .map((track) => measurePattern(track, 0));

const draw = (drumTracks, lang) =>
    render(<DAWHelper drumTracks={drumTracks} melodyTracks={[]} bpm={120} genreName="X" lang={lang} />).container;

const lineTexts = (container) => [...container.querySelectorAll(".daw-helper__text")].map((e) => e.textContent);

describe("VMU-279 — rhythm names follow the steps", () => {
    it("has the 32 styles", () => {
        expect(BRICKS.length).toBe(32);
    });

    it.each(Object.keys(NAMES))("%s: every drum row of every style, A and B", (lang) => {
        const t = NAMES[lang];
        const wrong = [];
        BRICKS.forEach((brick, brickIndex) => {
            for (const theme of ["A", "B"]) {
                const drums = drumsOf(brickIndex, theme);
                const lines = lineTexts(draw(drums, lang));
                expect(lines.length).toBe(drums.length);
                drums.forEach((track, i) => {
                    const shown = track.activeSteps.map((s) => s + 1);
                    const want = `(${expected(track.name, shown, t)})`;
                    const ok = lines[i].startsWith(`${track.name}: ${t.steps} ${shown.join(", ")}`) && lines[i].endsWith(want);
                    if (!ok) wrong.push(`${brick.name.en} ${theme} ${lines[i]} — wanted ${want}`);
                });
                cleanup();
            }
        });
        expect(wrong).toEqual([]);
    });

    it("four off-beat hats are not quarter notes, and eight scattered hits are not eighths", () => {
        const lines = lineTexts(draw([
            { name: "Hat", activeSteps: [2, 6, 10, 14] },
            { name: "Hat", activeSteps: [0, 1, 4, 5, 8, 9, 12, 13] },
            { name: "Kick", activeSteps: [0, 3, 6, 8, 10, 11, 13, 14] },
        ], "en"));
        expect(lines[0]).toMatch(/\(off-beats\)$/);
        expect(lines[1]).toMatch(/\(8 hits\)$/);
        expect(lines[2]).toMatch(/\(8 hits\)$/);
    });

    it.each(["fr", "pt", "zh"])("%s: no English word left in the help but the drum row names", (lang) => {
        BRICKS.forEach((_, brickIndex) => {
            for (const theme of ["A", "B"]) {
                const text = lineTexts(draw(drumsOf(brickIndex, theme), lang)).join(" | ");
                expect(text).not.toMatch(/\b(steps?|ghost|notes?|hits?|beats?|halftime|backbeat|sparse|double|quarter|floor|pattern)\b/i);
                cleanup();
            }
        });
    });
});

describe("VMU-279 — the harmonic sequencer's title", () => {
    it.each(["fr", "en", "pt", "zh"])("%s has harmonicSeq, one piano like melodicSeq", (lang) => {
        const { harmonicSeq, melodicSeq } = translations[lang];
        expect(harmonicSeq).toMatch(/^🎹 [^🎹]+$/u);
        expect(harmonicSeq).not.toBe(melodicSeq);
    });
});
