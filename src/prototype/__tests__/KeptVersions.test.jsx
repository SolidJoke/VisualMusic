// VMU-229 — the row of kept versions: its chips, their names, and the button at eight.
import React from "react";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import KeptVersions from "../KeptVersions";
import { translations } from "../../i18n/translations";

const T = translations.fr.protoA;
afterEach(cleanup);

const version = (number) => ({ number, styleName: { fr: "Bossa Nova", en: "Bossa Nova" } });
const row = (kept) =>
  render(<KeptVersions T={T} lang="fr" kept={{ current: null, full: false, onKeep: vi.fn(), onRecall: vi.fn(), onRemove: vi.fn(), ...kept }} />);
const keep = (view) => view.getByRole("button", { name: T.keptKeep });

describe("VMU-229: the row of kept versions", () => {
  it("names each chip by number and style, lights the current one, and removes by number", () => {
    const onRecall = vi.fn();
    const onRemove = vi.fn();
    const view = row({ versions: [version(1), version(3)], current: 3, onRecall, onRemove });
    const first = view.getByRole("button", { name: "1 · Bossa Nova" });
    expect(first.getAttribute("aria-current")).toBeNull();
    expect(view.getByRole("button", { name: "3 · Bossa Nova" }).getAttribute("aria-current")).toBe("true");
    fireEvent.click(first);
    expect(onRecall).toHaveBeenCalledWith(1);
    fireEvent.click(view.getByRole("button", { name: "Retirer la version 3" }));
    expect(onRemove).toHaveBeenCalledWith(3);
    expect(document.activeElement).toBe(keep(view));
  });

  it("is off at eight and says why", () => {
    expect(row({ versions: [] }).queryByText(T.keptFull)).toBeNull();
    cleanup();
    const view = row({ versions: [1, 2, 3, 4, 5, 6, 7, 8].map(version), full: true });
    expect(keep(view).disabled).toBe(true);
    expect(view.getByText(T.keptFull)).toBeTruthy();
  });
});
