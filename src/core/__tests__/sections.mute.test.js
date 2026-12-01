import { describe, it, expect } from "vitest";
import { expandChain, initialArrangement, mutedTracks, soloTrack, toggleMute, withMutedTracks } from "../sections";
import { buildStudioTimeline } from "../timeline";

// VMU-250 — the per-section mask of muted tracks.
const doc = buildStudioTimeline({ brickIndex: 0 });
const ids = doc.tracks.map((t) => t.id); // drum-0 drum-1 drum-2 chords melody-0
const two = () => ({
  sections: [{ id: "A", chords: null }, { id: "B", chords: null }],
  chain: [{ section: "A", repeats: 1 }, { section: "B", repeats: 2 }],
  active: "A",
});

describe("VMU-250 toggleMute", () => {
  it("mutes then un-mutes, returning new arrangements, and drops the key when empty", () => {
    const a = two();
    const muted = toggleMute(a, "B", "drum-0");
    expect(muted).not.toBe(a);
    expect(mutedTracks(muted, "B")).toEqual(["drum-0"]);
    expect(mutedTracks(muted, "A")).toEqual([]);
    expect(a.sections[1]).not.toHaveProperty("muted");
    const back = toggleMute(muted, "B", "drum-0");
    expect(back).toEqual(a);
    expect(back.sections[1]).not.toHaveProperty("muted");
  });

  it("returns the very same arrangement for an unknown section or an empty track id", () => {
    const a = two();
    expect(toggleMute(a, "Z", "drum-0")).toBe(a);
    expect(toggleMute(a, "A", "")).toBe(a);
  });

  it("the initial arrangement has no mask", () => {
    expect(initialArrangement()).toEqual({ sections: [{ id: "A", chords: null }], chain: [{ section: "A", repeats: 1 }], active: "A" });
  });
});

describe("VMU-250 soloTrack", () => {
  it("solo mutes every other row of the section only; solo again restores", () => {
    const a = two();
    const solo = soloTrack(a, "A", "drum-0", ids);
    expect(mutedTracks(solo, "A").slice().sort()).toEqual(ids.filter((id) => id !== "drum-0").sort());
    expect(mutedTracks(solo, "B")).toEqual([]);
    expect(soloTrack(solo, "A", "drum-0", ids)).toEqual(a);
  });

  it("solo of another row moves the solo; an unknown row or section changes nothing", () => {
    const a = two();
    const solo = soloTrack(a, "A", "drum-0", ids);
    const moved = soloTrack(solo, "A", "melody-0", ids);
    expect(mutedTracks(moved, "A")).not.toContain("melody-0");
    expect(mutedTracks(moved, "A")).toContain("drum-0");
    expect(soloTrack(a, "A", "nope", ids)).toBe(a);
    expect(soloTrack(a, "Z", "drum-0", ids)).toBe(a);
  });
});

describe("VMU-250 withMutedTracks / expandChain", () => {
  it("keeps every row and id, empties the muted rows, and leaves the others as they were", () => {
    const out = withMutedTracks(doc, ["drum-0", "chords"]);
    expect(out.tracks.map((t) => t.id)).toEqual(ids);
    for (const track of out.tracks) {
      const was = doc.tracks.find((t) => t.id === track.id);
      if (["drum-0", "chords"].includes(track.id)) expect(track.steps.every((c) => c === null)).toBe(true);
      else expect(track).toBe(was);
    }
    expect(out.tracks.find((t) => t.id === "drum-0").steps).toHaveLength(doc.tracks[0].steps.length);
  });

  it("no mask (or an unknown id): the very same document", () => {
    expect(withMutedTracks(doc, [])).toBe(doc);
    expect(withMutedTracks(doc, undefined)).toBe(doc);
    expect(withMutedTracks(doc, ["nope"])).toBe(doc);
  });

  it("expandChain masks the sections' own documents only; an unmasked section is the document itself", () => {
    const a = toggleMute(two(), "B", "drum-1");
    const plan = expandChain(a, () => doc);
    const [segA, segB1, segB2] = plan.segments;
    expect(segA.doc).toBe(doc);
    expect(segB1.doc.tracks.find((t) => t.id === "drum-1").steps.some(Boolean)).toBe(false);
    expect(segB1.doc.tracks.find((t) => t.id === "drum-0")).toBe(doc.tracks[0]);
    expect(segB2.doc).toBe(segB1.doc);
    expect(plan.totalSteps).toBe(3 * segA.steps);
  });
});
