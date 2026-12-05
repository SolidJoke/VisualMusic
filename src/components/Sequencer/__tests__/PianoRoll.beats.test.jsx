// VMU-031 lot 3 — a bar of 16 steps is 4 rows of 4 on the phone. jsdom does no
// layout, so what is asserted is the structure the phone's CSS lays out
// (PianoRoll.jsx groups the cells by beat; PhoneDrawer.css makes each group a
// row under .proto-a--phone) and that the page's own row is untouched (the
// groups are `display: contents` there: PianoRoll.css).
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import PianoRoll from "../PianoRoll";

afterEach(cleanup);

const track = (steps = 16) => ({
  id: "kick",
  name: "Kick",
  role: "kick",
  steps: Array.from({ length: steps }, (_, i) => (i % 4 === 0 ? { vel: "normal" } : null)),
});

describe("PianoRoll: cells by beat", () => {
  it("renders 16 steps as 4 groups of 4, in order", () => {
    const { container } = render(<PianoRoll tracks={[track()]} totalSteps={16} />);
    const groups = [...container.querySelectorAll(".steps-container > .steps-group")];
    expect(groups).toHaveLength(4);
    for (const g of groups) expect(g.querySelectorAll(".step-lamp")).toHaveLength(4);
    expect(container.querySelectorAll(".steps-container .step-lamp")).toHaveLength(16);
    // The first cell of each beat is the beat marker.
    expect(groups.map((g) => g.firstElementChild.classList.contains("step--beat"))).toEqual([true, true, true, true]);
  });

  it("a 32-step page is 8 groups of 4; a short loop keeps its last group short", () => {
    const { container, rerender } = render(<PianoRoll tracks={[track(32)]} totalSteps={32} />);
    // The default page is 16: the density buttons change it.
    expect(container.querySelectorAll(".steps-group")).toHaveLength(4);
    rerender(<PianoRoll tracks={[track(8)]} totalSteps={8} />);
    expect(container.querySelectorAll(".steps-group")).toHaveLength(2);
  });

  it("the page's CSS keeps the groups out of the layout; the phone's makes each a row", () => {
    const base = fs.readFileSync(path.resolve("src/components/Sequencer/PianoRoll.css"), "utf8");
    expect(base).toMatch(/\.steps-group\s*\{\s*display:\s*contents;?\s*\}/);
    // VMU-031 lot 5: the phone's rules are written for the tablet too (:is(.proto-a--phone, .proto-a--tablet)).
    const phone = fs.readFileSync(path.resolve("src/prototype/PhoneDrawer.css"), "utf8");
    expect(phone).toMatch(/:is\(\.proto-a--phone, \.proto-a--tablet\) \.steps-container\s*\{[^}]*flex-direction:\s*column/);
    expect(phone).toMatch(/:is\(\.proto-a--phone, \.proto-a--tablet\) \.steps-group\s*\{[^}]*display:\s*flex/);
    // 44px cells, never the 28px / 496px row of the classic mobile page.
    expect(phone).toMatch(/:is\(\.proto-a--phone, \.proto-a--tablet\) \.step-lamp\s*\{[^}]*height:\s*44px/);
  });
});
