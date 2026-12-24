// VMU-204 — the app is called « VisualMusic ». The old name (« Vmu », « Coach »)
// must not come back in anything the page shows.
import React from "react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { AppProvider } from "../context/AppContext";
import { translations } from "../i18n/translations";
import AboutModal from "../components/Modals/AboutModal";
import HelpModal from "../components/Modals/HelpModal";

afterEach(cleanup);

// Case-sensitive: ticket ids in comments are « VMU-123 ».
const OLD_NAME = /\bVmu\b|\bCoach\b/;

const strings = (node) =>
  typeof node === "string" ? [node] : node && typeof node === "object" ? Object.values(node).flatMap(strings) : [];

const sources = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" ? [] : sources(path);
    return /\.(jsx?|json)$/.test(e.name) ? [path] : [];
  });

describe("VMU-204 — the old name is gone", () => {
  it("no translated string carries it, in any language", () => {
    expect(strings(translations).filter((s) => OLD_NAME.test(s))).toEqual([]);
  });

  it("no source file (nor index.html) carries it", () => {
    const hits = [...sources("src"), "index.html"].filter((p) => OLD_NAME.test(readFileSync(p, "utf8")));
    expect(hits).toEqual([]);
  });

  it("About and the Guide's about tab say VisualMusic", () => {
    const about = render(<AppProvider><AboutModal isOpen onClose={() => {}} /></AppProvider>);
    expect(about.container.querySelector("h2").textContent.trim()).toBe("VisualMusic");
    cleanup();
    const guide = render(<AppProvider><HelpModal isOpen onClose={() => {}} /></AppProvider>);
    const tabs = [...document.querySelectorAll("button")];
    fireEvent.click(tabs.find((b) => /propos|about/i.test(b.textContent)));
    expect(guide.container.querySelector(".help-about-section h3").textContent).toBe("VisualMusic");
  });
});
