// VMU-136 — the drum machine's words and « DAW » carry their « ? », outside the
// DAW helper's own fold button.
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AppProvider } from "../../../context/AppContext";
import DAWHelper from "../../Sequencer/DAWHelper";

afterEach(cleanup);

describe("VMU-136 — « DAW »", () => {
  it.each([[false], [true]])("has its help beside the title (foldable: %s)", (foldable) => {
    const { container } = render(<AppProvider><DAWHelper foldable={foldable} /></AppProvider>);
    const button = container.querySelector('[data-word-help="daw"] button');
    expect(button.getAttribute("aria-label")).toBe("Aide : DAW");
    expect(button.parentElement.closest("button")).toBeNull();
  });
});
