/**
 * VMU-239 — the meter's analyser is a SIDE TAP: one extra consumer of the
 * master's last node, never a node in series, never built at import time.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const analyser = { getValue: vi.fn(() => new Float32Array([0, 0.5, -0.1])), connect: vi.fn(), toDestination: vi.fn() };
const connect = vi.fn();
vi.mock("tone", () => ({ Analyser: vi.fn(() => analyser) }));
vi.mock("../AudioEngine", () => ({ masterLimiter: { connect } }));

describe("masterMeter side tap", () => {
  beforeEach(() => { vi.resetModules(); connect.mockClear(); analyser.connect.mockClear(); });

  it("builds nothing at import time", async () => {
    await import("../masterMeter");
    expect(connect).not.toHaveBeenCalled();
  });

  it("before priming it reads silence and builds nothing", async () => {
    const mod = await import("../masterMeter");
    expect(mod.readMasterLevelDb()).toBe(-40);
    expect(connect).not.toHaveBeenCalled();
  });

  it("taps the master's last node once, and the tap goes nowhere", async () => {
    const mod = await import("../masterMeter");
    await Promise.all([mod.primeMasterMeter(), mod.primeMasterMeter()]);
    mod.readMasterLevelDb();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledWith(analyser);
    expect(analyser.connect).not.toHaveBeenCalled();
    expect(analyser.toDestination).not.toHaveBeenCalled();
  });

  it("reads the peak in dBFS and maps the zones", async () => {
    const mod = await import("../masterMeter");
    await mod.primeMasterMeter();
    expect(mod.readMasterLevelDb()).toBeCloseTo(20 * Math.log10(0.5), 5);
    expect(mod.zoneOf(-13)).toBe("ok");
    expect(mod.zoneOf(-12)).toBe("hot");
    expect(mod.zoneOf(-3)).toBe("clip");
  });

  it("the module never inserts a node in series (source check)", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/audio/masterMeter.js", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src.match(/\.connect\(/g)).toHaveLength(1);
    expect(src).not.toMatch(/disconnect|toDestination|chain\(|\.output/);
  });
});
