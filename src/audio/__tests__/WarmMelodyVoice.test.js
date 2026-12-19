import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * VMU-266 — the melody voice exists before its first note.
 *
 * `playMelodyNote` used to build the synth on the first note, inside the
 * transport callback that schedules step 0 of a Play: 9 to 11 ms of the first
 * step's margin at 3840x2160 (VMU-263 audit § 1.2). `warmMelodyVoice` builds it
 * at Play instead; the first note then only triggers it.
 */

const made = vi.hoisted(() => ({ synths: /** @type {any[]} */ ([]), channel: /** @type {any} */ ({ name: "melody-channel" }) }));

vi.mock("tone", () => ({
  Synth: class {
    constructor(options) {
      this.options = options;
      this.connected = null;
      this.triggerAttackRelease = vi.fn();
      this.triggerRelease = vi.fn();
      made.synths.push(this);
    }
    connect(destination) {
      this.connected = destination;
      return this;
    }
  },
}));

vi.mock("../AudioEngine", () => ({
  get instrumentVols() {
    return { melody: made.channel };
  },
}));

describe("melodyVoice: built at Play, reused for every note", () => {
  beforeEach(() => {
    vi.resetModules();
    made.synths.length = 0;
  });

  it("nothing is built until something asks for it", async () => {
    await import("../melodyVoice");
    expect(made.synths).toHaveLength(0);
  });

  it("warmMelodyVoice builds the synth on the melody channel before any note", async () => {
    const { warmMelodyVoice } = await import("../melodyVoice");
    expect(warmMelodyVoice()).toBe(true);
    expect(made.synths).toHaveLength(1);
    expect(made.synths[0].connected).toBe(made.channel);
  });

  it("the first note then triggers the voice that was built, and builds nothing", async () => {
    const { warmMelodyVoice, playMelodyNote } = await import("../melodyVoice");
    warmMelodyVoice();
    playMelodyNote("C5", "16n", 1.5, 0.9);
    playMelodyNote("E5", "16n", 1.625, 0.9);
    expect(made.synths).toHaveLength(1);
    expect(made.synths[0].triggerAttackRelease).toHaveBeenNthCalledWith(1, "C5", "16n", 1.5, 0.9);
    expect(made.synths[0].triggerAttackRelease).toHaveBeenCalledTimes(2);
  });

  it("warming twice builds once", async () => {
    const { warmMelodyVoice } = await import("../melodyVoice");
    warmMelodyVoice();
    warmMelodyVoice();
    expect(made.synths).toHaveLength(1);
  });

  it("without a note ever played the voice is still built lazily by the first note, as before (no Play warm)", async () => {
    const { playMelodyNote } = await import("../melodyVoice");
    playMelodyNote("C5", "16n", 0, 1);
    expect(made.synths).toHaveLength(1);
  });
});
