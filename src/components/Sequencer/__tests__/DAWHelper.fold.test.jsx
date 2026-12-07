// VMU-258 — on A′'s wide page the DAW helper starts folded (room for the
// « Mélodie » row); one click opens it, and opened it is the very same help.
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup, fireEvent, screen } from "@testing-library/react";
import DAWHelper from "../DAWHelper.jsx";
import { buildStudioTimeline } from "../../../core/timeline";

afterEach(cleanup);

const props = {
  drumTracks: [{ name: "Kick", activeSteps: [0, 8] }],
  melodyTracks: [{ name: "Bass", activeSteps: [0], pitchSteps: { 0: "R" } }],
  bpm: 120,
  genreName: "Pop",
  lang: "fr",
  timeline: buildStudioTimeline({ brickIndex: 0 }),
};

describe("VMU-258 — the foldable DAW helper", () => {
  it("not foldable (everywhere but A′'s wide page): open, no toggle, as before", () => {
    const { container } = render(<DAWHelper {...props} />);
    expect(screen.queryByTestId("daw-helper-toggle")).toBeNull();
    expect(container.textContent).toContain("Kick");
    expect(screen.getByTestId("daw-helper-chords")).toBeTruthy();
  });

  it("foldable: starts folded on its title; one click opens the same content; another folds it", () => {
    const open = render(<DAWHelper {...props} />).container.querySelector(".daw-helper").innerHTML;
    cleanup();
    const { container } = render(<DAWHelper {...props} foldable />);
    const toggle = screen.getByTestId("daw-helper-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toContain("Aide DAW");
    expect(container.textContent).not.toContain("Kick");
    expect(screen.queryByTestId("daw-helper-chords")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("Kick");
    expect(container.textContent).toContain("Bass");
    expect(screen.getByTestId("daw-helper-chords")).toBeTruthy();
    expect(screen.getByTestId("daw-helper-copy")).toBeTruthy();
    // Opened, the body is the very help the unfoldable page shows (after the title).
    const body = (html) => html.slice(html.indexOf("<div class=\"daw-helper__chords\""));
    expect(body(container.querySelector(".daw-helper").innerHTML)).toBe(body(open));

    fireEvent.click(toggle);
    expect(container.textContent).not.toContain("Kick");
  });
});
