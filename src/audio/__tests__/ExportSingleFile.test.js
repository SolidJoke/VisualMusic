import { describe, it, expect } from "vitest";
import { Midi } from "@tonejs/midi";
import { exportMidiFiles, exportRows, midiFileName, midiKeySignature } from "../MidiExporter";
import { buildStudioTimeline, trackFromPattern } from "../../core/timeline";
import { expandChain, withMutedTracks } from "../../core/sections";
import { MELODY_ROW_ID, withMelodyRow } from "../../core/melodyRow";
import { grooveOf } from "../../core/groove";
import { BRICKS } from "../../core/bricks";

/**
 * VMU-132 — the one-file layout: its tracks are the per-track files of the
 * same export, note for note, in the same order, inside the same frame.
 */

const BPM = 100;
const read = (bytes) => new Midi(bytes);
const notesOf = (track) => track.notes.map((n) => [n.midi, n.ticks, n.durationTicks, n.velocity]);

/** The track name each per-track file becomes. */
const trackName = ({ part, row }) =>
  ({ drums: row ? `Drums ${row}` : "Drums", chords: "Chords", bass: "Bass", melody: row })[part];

/** The raw events of every track chunk, with absolute ticks: what the library does not expose. */
function rawTracks(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tracks = [];
  for (let at = 8 + view.getUint32(4); at < bytes.length; ) {
    const end = at + 8 + view.getUint32(at + 4);
    let i = at + 8;
    let tick = 0;
    let status = 0;
    const events = [];
    const number = () => {
      let value = 0;
      do value = (value << 7) | (bytes[i] & 0x7f);
      while (bytes[i++] & 0x80);
      return value;
    };
    while (i < end) {
      tick += number();
      if (bytes[i] & 0x80) status = bytes[i++];
      if (status === 0xff) {
        const type = bytes[i++];
        const length = number();
        events.push({ tick, meta: type, data: [...bytes.subarray(i, i + length)] });
        i += length;
      } else {
        events.push({ tick, status, data: bytes[i] });
        i += [0xc0, 0xd0].includes(status & 0xf0) ? 1 : 2;
      }
    }
    tracks.push(events);
    at = end;
  }
  return { format: view.getUint16(8), tracks };
}

const [TEMPO, TIME_SIG, KEY_SIG, END] = [0x51, 0x58, 0x59, 0x2f];
const count = (events, meta) => events.filter((e) => e.meta === meta).length;

/**
 * Exports `request` in both layouts and checks, variation by variation, that
 * the one file holds the per-track files and nothing else. Returns the single
 * files, parsed.
 */
function compare(request) {
  const perTrack = exportMidiFiles(request);
  const single = exportMidiFiles({ ...request, layout: "single" });
  expect(single.map((f) => [f.variation, f.part])).toEqual(request.documents.map((d) => [d.variation, "loop"]));
  return single.map((file) => {
    const files = perTrack.filter((f) => f.variation === file.variation);
    const midi = read(file.data);
    expect(midi.tracks.map((t) => t.name)).toEqual(files.map(trackName));
    const endTick = read(files[0].data).tracks[0].endOfTrackTicks;
    midi.tracks.forEach((track, i) => expect(notesOf(track), `${file.name} ${track.name}`).toEqual(notesOf(read(files[i].data).tracks[0])));

    // Drums on channel 10; every other track its own, none on 10.
    const sounding = midi.tracks.map((t, i) => ({ t, part: files[i].part })).filter(({ t }) => t.notes.length > 0);
    sounding.filter((x) => x.part === "drums").forEach(({ t }) => expect(t.channel).toBe(9));
    const pitched = sounding.filter((x) => x.part !== "drums").map((x) => x.t.channel);
    expect(pitched).not.toContain(9);
    expect(new Set(pitched).size).toBe(pitched.length);

    // The frame, read from the bytes: said once, in the tempo track; one end for all.
    const raw = rawTracks(file.data);
    const [tempo, ...clips] = raw.tracks;
    expect(raw.format).toBe(1);
    expect(clips).toHaveLength(files.length);
    expect([count(tempo, TEMPO), count(tempo, TIME_SIG), count(tempo, KEY_SIG)]).toEqual([1, 1, 1]);
    clips.forEach((events) => {
      expect([count(events, TEMPO), count(events, TIME_SIG), count(events, KEY_SIG)]).toEqual([0, 0, 0]);
      expect(events.at(-1)).toMatchObject({ meta: END, tick: endTick });
    });
    expect(tempo.find((e) => e.meta === TIME_SIG).data.slice(0, 2)).toEqual([4, 2]);
    expect(midi.header.keySignatures.map(({ key, scale }) => ({ key, scale }))).toEqual([midiKeySignature(request.documents[0].doc.key)]);
    return { midi, files };
  });
}

const PARTS = ["drums", "chords", "bass", "melody"];
const request = (documents, extra = {}) => ({ documents, parts: PARTS, bpm: BPM, styleName: "Pop", lang: "fr", ...extra });
const both = (brickIndex) => ["A", "B"].map((variation) => ({ variation, doc: buildStudioTimeline({ brickIndex, theme: variation }) }));

describe("VMU-132 the one file holds the per-track files", () => {
  it.each(BRICKS.map((b, i) => [i, b.name.en]))("style %i %s, A and B, both drum modes, two lengths", (brickIndex) => {
    for (const drumMode of ["combined", "tracks"]) {
      for (const measures of [undefined, 8]) compare(request(both(brickIndex), { drumMode, measures }));
    }
  });
});

describe("VMU-132 the harder loops", () => {
  const doc = () => buildStudioTimeline({ brickIndex: 0 });
  const one = (d) => [{ variation: "A", doc: d }];
  const byName = (midi, name) => midi.tracks.find((t) => t.name === name);

  it("a chain of sections", () => {
    const sections = [{ id: "A", chords: null }, { id: "B", chords: null }];
    const chain = expandChain({ sections, chain: [{ section: "A", repeats: 2 }, { section: "B", repeats: 1 }], active: "A" }, doc);
    for (const drumMode of ["combined", "tracks"]) compare(request([{ variation: "A", doc: doc(), chain }], { drumMode }));
  });

  it("a muted row is an empty track that keeps its name and ends with the others", () => {
    const muted = withMutedTracks(doc(), ["chords", "drum-1"]);
    const [{ midi }] = compare(request(one(muted), { drumMode: "tracks" }));
    expect(byName(midi, "Chords").notes).toEqual([]);
    expect(byName(midi, "Drums Snare").notes).toEqual([]);
  });

  it("an octave offset", () => {
    const [{ midi }] = compare(request(one(doc()), { octaveOffset: 1 }));
    const [{ midi: flat }] = compare(request(one(doc())));
    expect(byName(midi, "Chords").notes[0].midi).toBe(byName(flat, "Chords").notes[0].midi + 12);
  });

  it("swing and humanisation", () => {
    const groovy = { ...doc(), groove: grooveOf(66, 100, 7) };
    const [{ midi }] = compare(request(one(groovy), { drumMode: "tracks" }));
    const [{ midi: straight }] = compare(request(one(doc()), { drumMode: "tracks" }));
    expect(midi.tracks.map(notesOf)).not.toEqual(straight.tracks.map(notesOf));
  });

  it("a slide on the last step is cut at the end of the loop", () => {
    const row = trackFromPattern(
      { name: "Bass", activeSteps: [0, 15], slideSteps: [15], pitchSteps: { 0: "R", 15: "5" }, pitchRef: "key", leadingTone: false },
      { id: "acid", role: "bass" },
    );
    const base = buildStudioTimeline({ brickIndex: 0, overrides: { customProgression: ["1"] } });
    const acid = { ...base, tracks: base.tracks.map((t) => (t.role === "bass" ? row : t)) };
    const [{ midi }] = compare(request(one(acid), { measures: 1 }));
    const last = byName(midi, "Bass").notes.at(-1);
    expect(last.ticks + last.durationTicks).toBe(4 * midi.header.ppq);
  });

  it("a filled « Mélodie » row is a track named Melody; unticked rows stay out", () => {
    const filled = withMelodyRow(doc(), { name: "Melody", activeSteps: [0, 4, 8], pitchSteps: { 0: "R", 4: "3", 8: "5" } });
    expect(filled.tracks.some((t) => t.id === MELODY_ROW_ID)).toBe(true);
    const [{ midi }] = compare(request(one(filled)));
    expect(byName(midi, "Melody").notes).not.toHaveLength(0);
    const [{ midi: without }] = compare(request(one(filled), { melodyRows: [], drumRows: ["Kick"], drumMode: "tracks" }));
    expect(without.tracks.map((t) => t.name)).toEqual(["Drums Kick", "Chords", "Bass"]);
  });

  it("track names are ASCII whatever the language of the app", () => {
    const filled = withMelodyRow(doc(), { name: "Melody", activeSteps: [0] });
    const [file] = exportMidiFiles(request(one(filled), { lang: "zh", layout: "single", drumMode: "tracks" }));
    read(file.data).tracks.forEach((t) => expect(t.name).toMatch(/^[ -~]+$/));
    expect(exportRows(filled).drums.every((r) => /^[ -~]+$/.test(r.name))).toBe(true);
  });

  it("more tracks than channels: the channels are used again, 10 never", () => {
    const d = doc();
    const bass = d.tracks.find((t) => t.role === "bass");
    const leads = Array.from({ length: 20 }, (_, i) => ({ ...bass, id: `lead-${i}`, name: `Lead ${i}`, role: "melody" }));
    const [file] = exportMidiFiles(request(one({ ...d, tracks: [...d.tracks, ...leads] }), { parts: ["melody"], layout: "single" }));
    const channels = read(file.data).tracks.map((t) => t.channel);
    expect(channels).toHaveLength(20);
    expect(channels).not.toContain(9);
    expect(new Set(channels).size).toBe(15);
  });

  it("nothing ticked: no file", () => {
    expect(exportMidiFiles(request(one(doc()), { parts: [], layout: "single" }))).toEqual([]);
  });

  it("is named after the whole loop, in the interface language, and like no per-track file", () => {
    const name = (lang, part) => midiFileName({ styleName: "Pop", key: { rootValue: 0 }, lang, bpm: BPM, part });
    expect(name("fr", "loop")).toBe("VMU_Pop_Do_100bpm_A_Boucle.mid");
    expect(name("en", "loop")).toBe("VMU_Pop_C_100bpm_A_Loop.mid");
    expect(name("pt", "loop")).toBe("VMU_Pop_Do_100bpm_A_Loop.mid");
    expect(name("zh", "loop")).toBe("VMU_Pop_C_100bpm_A_循环.mid");
    for (const lang of ["fr", "en", "pt", "zh"]) {
      expect(["drums", "chords", "bass", "melody"].map((p) => name(lang, p))).not.toContain(name(lang, "loop"));
    }
  });
});
