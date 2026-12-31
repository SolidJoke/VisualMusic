/**
 * VMU-275 — bass cells written as degrees of the chord ("deg:3") read as the
 * degree in the DAW help, and every other label reads as written.
 */
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup } from "@testing-library/react";

import DAWHelper from "../DAWHelper.jsx";
import { BRICKS } from "../../../core/bricks";
import { buildStudioTimeline, measurePattern, MELODIC_ROLES } from "../../../core/timeline";

afterEach(cleanup);

/** The bass rows that write a degree, as `style:theme` -> the line the help shows. */
const CONVERTED = {
  "4:A": "1:R, 5:2, 9:3, 13:5",
  "4:B": "1:R, 5:2, 9:3, 13:5",
  "8:B": "3:R, 7:5, 11:R, 15:3",
  "12:B": "1:R, 3:3, 4:5, 9:R, 11:b7, 13:8va",
  "21:A": "1:R, 4:5, 9:R, 12:3",
  "21:B": "1:R, 3:5, 7:R, 9:3, 13:R, 15:5",
  "22:A": "1:R, 5:2, 9:3, 13:5",
  "26:B": "1:R, 3:3, 7:5, 9:R, 13:b7, 15:8va",
  "27:B": "1:R, 4:8va, 11:5",
  "28:B": "1:R, 2:R, 4:8va, 5:R, 8:7, 9:R, 11:3, 12:2, 15:8va, 16:R",
  "29:A": "1:R, 4:R, 7:8va, 11:R, 12:7",
  "29:B": "1:R, 3:8va, 4:R, 9:7, 11:5, 15:R",
  "30:A": "3:R, 4:R, 8:5, 12:7, 15:R",
  "30:B": "1:R, 7:8va, 10:5, 14:7",
};

const melodyTracks = (brickIndex, theme) =>
  buildStudioTimeline({ brickIndex, theme })
    .tracks.filter((t) => MELODIC_ROLES.includes(t.role) && t.steps.some(Boolean))
    .map((t) => measurePattern(t, 0));

describe("VMU-275 — DAW help pitches", () => {
  it("shows the degree, never the deg: prefix, on every style and theme", () => {
    let converted = 0;
    BRICKS.forEach((_, index) => {
      ["A", "B"].forEach((theme) => {
        const tracks = melodyTracks(index, theme);
        const { container } = render(<DAWHelper melodyTracks={tracks} bpm={120} genreName="x" />);
        const text = container.textContent;
        expect(text, `${index}:${theme}`).not.toContain("deg:");
        const id = `${index}:${theme}`;
        const written = tracks.some((t) => Object.values(t.pitchSteps || {}).some((p) => p.startsWith("deg:")));
        expect(written, id).toBe(id in CONVERTED);
        if (written) {
          converted++;
          expect(text, id).toContain(CONVERTED[id]);
        } else {
          for (const t of tracks) {
            if (!t.pitchSteps) continue;
            const raw = t.activeSteps.filter((s) => t.pitchSteps[s]).map((s) => `${s + 1}:${t.pitchSteps[s]}`).join(", ");
            expect(text, id).toContain(raw);
          }
        }
        cleanup();
      });
    });
    expect(converted).toBe(Object.keys(CONVERTED).length);
  });
});
