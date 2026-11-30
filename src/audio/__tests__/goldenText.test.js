import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { exportDrums, exportChords, exportBass } from "../MidiExporter";
import { GOLDEN_BPM, studioState } from "./goldenCases";
import { midiFilesToText, journalToText, caseFileName } from "./goldenText";

/** Positive control for the readable goldens (VMU-247). */
function parsed() {
  const s = studioState(0, "A");
  return {
    drums: new Midi(exportDrums(s.drums, GOLDEN_BPM, "Genre")),
    chords: new Midi(exportChords(s.brick, s.progression, s.rhythm, s.octaveOffset, GOLDEN_BPM, "Genre")),
    bass: new Midi(exportBass(s.melody, s.brick, s.progression, GOLDEN_BPM)),
  };
}
const noteLines = (text, file) => text.split("\n").filter((l) => l.startsWith(`${file}  `) && !l.startsWith(`${file}  track`));

describe("golden text", () => {
  it("0:A Modern Pop holds note lines for drums, chords and bass", () => {
    const text = midiFilesToText(parsed());
    ["drums", "chords", "bass"].forEach((f) => expect(noteLines(text, f).length).toBeGreaterThan(0));
  });

  it("changing one note's velocity changes exactly one line", () => {
    const before = midiFilesToText(parsed());
    const files = parsed();
    const note = files.bass.tracks.find((t) => t.notes.length).notes[0];
    note.velocity = note.velocity > 0.5 ? 0.2 : 0.9;
    const a = before.split("\n");
    const b = midiFilesToText(files).split("\n");
    expect(b).toHaveLength(a.length);
    expect(b.filter((l, i) => l !== a[i])).toHaveLength(1);
  });

  it("is deterministic", () => {
    expect(midiFilesToText(parsed())).toBe(midiFilesToText(parsed()));
  });

  it("journal text is one line per entry, keys sorted; file names are portable", () => {
    expect(journalToText([{ call: "x", args: [{ b: 1, a: 2 }] }], [3])).toBe('03  x  [{"a":2,"b":1}]\n');
    expect(caseFileName("0:A Modern Pop")).toBe("0_A_Modern_Pop.txt");
  });
});
