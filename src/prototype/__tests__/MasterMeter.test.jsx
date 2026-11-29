/** VMU-239 — MasterMeter: role, aria values, 4 languages, nothing heavy when stopped. */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";

vi.mock("../../audio/masterMeter", () => ({
  METER_MIN_DB: -40,
  METER_MAX_DB: 0,
  readMasterLevelDb: vi.fn(() => -40),
  primeMasterMeter: vi.fn(() => Promise.resolve()),
  zoneOf: (db) => (db >= -3 ? "clip" : db >= -12 ? "hot" : "ok"),
}));

import MasterMeter from "../MasterMeter";

const SEGMENTS = 20;
import { translations } from "../../i18n/translations";

const labelsOf = (lang) => {
  const T = translations[lang].protoA;
  return { label: T.meterLabel, ok: T.meterOk, hot: T.meterHot, clip: T.meterClip, silent: T.meterSilent, db: T.db };
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("MasterMeter", () => {
  it("has the 4-language words", () => {
    for (const lang of ["fr", "en", "pt", "zh"]) {
      const l = labelsOf(lang);
      for (const k of ["label", "ok", "hot", "clip", "silent"]) expect(l[k], `${lang}.${k}`).toBeTruthy();
    }
    expect(labelsOf("fr")).toMatchObject({ ok: "bon", hot: "fort", clip: "trop fort" });
  });

  it("stopped: role=meter with aria values, no loop, no read, no lit segment", () => {
    const raf = vi.spyOn(window, "requestAnimationFrame");
    const read = vi.fn(() => -10);
    const { container } = render(<MasterMeter isPlaying={false} labels={labelsOf("fr")} readLevel={read} />);
    const m = screen.getByRole("meter", { name: "Niveau de sortie" });
    expect(m.getAttribute("aria-valuemin")).toBe("-40");
    expect(m.getAttribute("aria-valuemax")).toBe("0");
    expect(m.getAttribute("aria-valuenow")).toBe("-40");
    expect(m.getAttribute("aria-valuetext")).toBe("silence");
    expect(container.querySelectorAll(".proto-a__meter-seg").length).toBe(SEGMENTS);
    expect(container.querySelectorAll(".is-lit").length).toBe(0);
    expect(raf).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(container.textContent).toContain("bon / fort / trop fort");
  });

  it("playing: reads on animation frames, updates the aria value and zone, stops the loop", () => {
    const frames = [];
    vi.stubGlobal("requestAnimationFrame", (cb) => { frames.push(cb); return frames.length; });
    const cancel = vi.fn();
    vi.stubGlobal("cancelAnimationFrame", cancel);
    const read = vi.fn(() => -8);
    const { container, rerender } = render(<MasterMeter isPlaying labels={labelsOf("en")} readLevel={read} />);
    act(() => frames.shift()(0));
    const m = screen.getByRole("meter");
    expect(m.getAttribute("aria-valuenow")).toBe("-8");
    expect(m.getAttribute("aria-valuetext")).toBe("-8 dB, loud");
    expect(container.querySelectorAll(".is-lit").length).toBeGreaterThan(10);
    rerender(<MasterMeter isPlaying={false} labels={labelsOf("en")} readLevel={read} />);
    expect(cancel).toHaveBeenCalled();
    expect(container.querySelectorAll(".is-lit").length).toBe(0);
  });

  it("reduced motion: updates at most twice a second", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const frames = [];
    vi.stubGlobal("requestAnimationFrame", (cb) => { frames.push(cb); return 1; });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const read = vi.fn(() => -20);
    render(<MasterMeter isPlaying labels={labelsOf("fr")} readLevel={read} />);
    act(() => frames.shift()(0));
    act(() => frames.shift()(100));
    act(() => frames.shift()(300));
    expect(read).toHaveBeenCalledTimes(1);
    act(() => frames.shift()(600));
    expect(read).toHaveBeenCalledTimes(2);
  });
});
