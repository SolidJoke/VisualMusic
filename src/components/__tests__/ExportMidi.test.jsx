/**
 * VMU-228 — the one "Exporter MIDI" gesture: the panel (tracks, variation,
 * length), the names of the files, and what each downloaded file holds, read
 * back from the bytes with @tonejs/midi.
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import { Midi } from "@tonejs/midi";
import ExportMidi, { DOWNLOAD_GAP_MS } from "../Panels/ExportMidi";
import SequencerPanel from "../Panels/SequencerPanel";
import { AppProvider } from "../../context/AppContext";
import { PlaybackProvider } from "../../context/PlaybackContext";
import { translations } from "../../i18n/translations";
import { buildStudioTimeline } from "../../core/timeline";
import { BRICKS } from "../../core/bricks";
import { midiKeySignature } from "../../audio/MidiExporter";
import { withMelodyRow } from "../../core/melodyRow";

afterEach(cleanup);

const T = translations.fr.exportMidi;
const BPM = 100;
const withB = BRICKS.findIndex((b) => b.drumTracksVariation || b.melodyTracksVariation || b.nnsProgressionVariation);

function setup(overrides = {}) {
  const brickIndex = overrides.brickIndex ?? withB;
  const download = vi.fn();
  const documentFor = vi.fn((variation) => buildStudioTimeline({ brickIndex, theme: variation }));
  const props = {
    T,
    lang: "fr",
    bpm: BPM,
    styleName: "Pop",
    playing: "A",
    hasVariationB: true,
    windowMeasures: 4,
    documentFor,
    download,
    ...overrides,
  };
  render(<ExportMidi {...props} />);
  return { download, documentFor };
}

const open = () => fireEvent.click(screen.getByRole("button", { name: /Exporter MIDI/ }));
const panel = () => document.querySelector('[data-export-midi="panel"]');
const goButton = () => panel().querySelector('[data-export-midi="go"]');
const names = () => [...panel().querySelectorAll('[data-export-midi="names"] li')].map((li) => li.textContent);
const part = (id) => panel().querySelector(`[data-export-part="${id}"]`);
const variation = (id) => panel().querySelector(`[data-export-variation="${id}"]`);
const length = (id) => panel().querySelector(`[data-export-length="${id}"]`);
const read = (call) => new Midi(call[0]);

describe("the panel", () => {
  it("is one button; it opens a panel with every track ticked, the playing variation and the whole loop", () => {
    setup();
    expect(screen.getAllByRole("button", { name: /Exporter MIDI/ })).toHaveLength(1);
    open();
    ["drums", "chords", "bass"].forEach((id) => expect(part(id).checked).toBe(true));
    expect(variation("playing").checked).toBe(true);
    expect(length("window").checked).toBe(true);
    expect(goButton().textContent).toBe("Exporter 3 fichiers");
    expect(names()).toHaveLength(3);
  });

  it("counts and names the files as the choices change", () => {
    setup();
    open();
    fireEvent.click(part("chords"));
    expect(goButton().textContent).toBe("Exporter 2 fichiers");
    expect(names().every((n) => n.startsWith("VMU_Pop_") && n.endsWith("_A_Batterie.mid") === n.includes("Batterie"))).toBe(true);
    expect(names().some((n) => n.includes("Accords"))).toBe(false);
    fireEvent.click(part("bass"));
    expect(goButton().textContent).toBe("Exporter 1 fichier");
    fireEvent.click(part("drums"));
    expect(goButton().disabled).toBe(true);
    expect(goButton().textContent).toBe(T.exportNone);
    expect(names()).toEqual([]);
  });

  it("A and B: two files per track, A then B", () => {
    setup();
    open();
    fireEvent.click(variation("both"));
    expect(goButton().textContent).toBe("Exporter 6 fichiers");
    expect(names().map((n) => n.split("_").slice(-2).join("_"))).toEqual([
      "A_Batterie.mid", "A_Accords.mid", "A_Basse.mid", "B_Batterie.mid", "B_Accords.mid", "B_Basse.mid",
    ]);
  });

  it("offers B only when the style has one, and says so", () => {
    setup({ hasVariationB: false, brickIndex: 0 });
    open();
    expect(variation("B").disabled).toBe(true);
    expect(variation("both").disabled).toBe(true);
    expect(panel().textContent).toContain(T.noVariationB);
    expect(goButton().textContent).toBe("Exporter 3 fichiers");
  });

  it("names the variation that plays, and exports it by default", () => {
    setup({ playing: "B" });
    open();
    expect(panel().textContent).toContain("Celle qui joue (B)");
    expect(names().every((n) => n.includes("_B_"))).toBe(true);
  });

  it("warns about the browser's multiple downloads, in the panel", () => {
    setup();
    open();
    expect(panel().textContent).toContain(T.multiHint);
  });

  it("explains each choice one click away", () => {
    setup();
    open();
    expect(panel().textContent).not.toContain(T.lengthHelp);
    const helps = panel().querySelectorAll(".export-midi__help-btn");
    // VMU-132: a fourth group, the layout, after the tracks.
    expect(helps).toHaveLength(4);
    fireEvent.click(helps[3]);
    expect(panel().textContent).toContain(T.lengthHelp);
  });
});

describe("the files it sends", () => {
  it("sends one download per ticked track, each read back: 4/4, the document's key, the loop's exact length", async () => {
    const { download, documentFor } = setup();
    open();
    fireEvent.click(goButton());
    await waitFor(() => expect(download).toHaveBeenCalledTimes(3), { timeout: 5 * DOWNLOAD_GAP_MS + 1000 });
    const key = documentFor("A").key;
    const expectedKey = midiKeySignature(key);
    download.mock.calls.forEach((call) => {
      const midi = read(call);
      expect(midi.header.timeSignatures.map((s) => s.timeSignature)).toEqual([[4, 4]]);
      expect(midi.header.keySignatures.map(({ key: k, scale }) => ({ key: k, scale }))).toEqual([expectedKey]);
      expect(midi.header.tempos[0].bpm).toBeCloseTo(BPM, 1);
      expect(midi.tracks[0].endOfTrackTicks).toBe(4 * 4 * midi.header.ppq);
    });
    expect(download.mock.calls.map((c) => c[1])).toEqual(names());
    expect(download.mock.calls.map((c) => read(c).tracks[0].name)).toEqual(["Drums", "Chords", "Bass"]);
    await waitFor(() => expect(panel().querySelector('[data-export-midi="status"]').textContent).toBe("3 fichiers envoyés vers ton dossier de téléchargements."));
  });

  it("A and B: each file is the document of its variation", async () => {
    const { download, documentFor } = setup();
    open();
    fireEvent.click(variation("both"));
    fireEvent.click(part("chords"));
    fireEvent.click(part("bass"));
    fireEvent.click(goButton());
    await waitFor(() => expect(download).toHaveBeenCalledTimes(2), { timeout: 5 * DOWNLOAD_GAP_MS + 1000 });
    expect(documentFor).toHaveBeenCalledWith("A");
    expect(documentFor).toHaveBeenCalledWith("B");
    const [a, b] = download.mock.calls.map(read);
    expect(download.mock.calls.map((c) => c[1])).toEqual(names());
    expect(a.tracks[0].notes.length).toBeGreaterThan(0);
    expect(JSON.stringify(a.tracks[0].notes.map((n) => [n.midi, n.ticks]))).not.toBe(JSON.stringify(b.tracks[0].notes.map((n) => [n.midi, n.ticks])));
  });

  it.each([1, 2, 4, 8])("a length of %i measure(s) is the exact length of every file", async (measures) => {
    const { download } = setup();
    open();
    fireEvent.click(length(measures));
    fireEvent.click(part("chords"));
    fireEvent.click(part("bass"));
    fireEvent.click(goButton());
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
    const midi = read(download.mock.calls[0]);
    expect(midi.tracks[0].endOfTrackTicks).toBe(measures * 4 * midi.header.ppq);
    const lastTick = Math.max(...midi.tracks[0].notes.map((n) => n.ticks));
    expect(lastTick).toBeLessThan(measures * 4 * midi.header.ppq);
  });

  it("says when the export failed, and sends nothing", async () => {
    const { download } = setup({
      documentFor: () => {
        throw new Error("boom");
      },
    });
    open();
    fireEvent.click(goButton());
    await waitFor(() => expect(panel().querySelector('[data-export-midi="status"]').textContent).toBe(T.failed));
    expect(download).not.toHaveBeenCalled();
  });
});

describe("the help page, 'Vers Ableton Live'", () => {
  it("opens one click away and tells what a file holds, how to put it on a track, and the tempo", () => {
    setup();
    open();
    expect(panel().querySelector('[data-export-midi="help"]')).toBeNull();
    fireEvent.click(panel().querySelector('[data-export-midi="help-toggle"]'));
    const help = panel().querySelector('[data-export-midi="help"]');
    expect(within(help).getByRole("heading", { name: "Vers Ableton Live" })).toBeTruthy();
    expect(help.textContent).toContain("glisse chaque fichier sur une piste MIDI");
    expect(help.textContent).toContain(`${BPM} bpm`);
  });

  it("exists in the four languages, with the same keys as the French", () => {
    const keys = (o) => Object.keys(o).sort();
    ["en", "pt", "zh"].forEach((lang) => {
      expect(keys(translations[lang].exportMidi), lang).toEqual(keys(T));
      expect(keys(translations[lang].exportMidi.parts), lang).toEqual(keys(T.parts));
      Object.entries(translations[lang].exportMidi).forEach(([k, v]) => {
        if (typeof v === "string") expect(v.trim().length, `${lang}.${k}`).toBeGreaterThan(0);
      });
    });
    ["fr", "en", "pt", "zh"].forEach((lang) => {
      const text = translations[lang].exportMidi;
      expect(text.helpToggle, lang).toContain("Ableton Live");
      expect(text.helpHow.length, lang).toBeGreaterThan(20);
    });
  });

  it("names no menu, window or command of Live (none was read in the official manual): only generic words", () => {
    // What Live calls its parts; none may appear in what the app says.
    const liveWords = /Drum Rack|Session View|Arrangement View|Clip View|Browser|Groove Pool|Simpler|Sampler|Rack de batterie|Vue Session|Vue Arrangement|Piste de batterie|Preferences|Préférences|Options|Create|Créer|Importer|Import/i;
    ["fr", "en", "pt", "zh"].forEach((lang) => {
      const t = translations[lang].exportMidi;
      [t.helpWhat, t.helpWhatSingle, t.helpHow, t.helpHowSingle, t.helpTempo, t.helpAB, t.helpABSingle, t.helpDrums, t.helpKey].forEach((text) => {
        expect(text, lang).not.toMatch(liveWords);
      });
    });
  });
});

describe("the sequencers' own MIDI buttons", () => {
  const timeline = buildStudioTimeline({ brickIndex: 0 });
  const brick = BRICKS[0];
  const view = (exportMidi) =>
    render(
      <AppProvider>
        <PlaybackProvider value={{ currentStep: -1, isPlaying: false, currentBpm: BPM, togglePlayback: () => {}, handleBpmChange: () => {} }}>
          <SequencerPanel timeline={timeline} currentStep={-1} currentBpm={BPM} activeBrick={brick} exportMidi={exportMidi} />
        </PlaybackProvider>
      </AppProvider>,
    );

  it("are gone: no '⬇️ MIDI' button in any of the three headers", () => {
    view(null);
    expect(screen.queryAllByText(/⬇️ MIDI/)).toHaveLength(0);
    expect(document.querySelectorAll('[data-fn="export.midi"]')).toHaveLength(0);
  });

  it("the classic page draws the one button in the drum machine's header, and nowhere else", () => {
    view({ documentFor: () => timeline, hasVariationB: false, playing: "A", windowMeasures: 4, octaveOffset: 0 });
    expect(screen.queryAllByText(/⬇️ MIDI/)).toHaveLength(0);
    const buttons = document.querySelectorAll('[data-fn="export.midi"]');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].closest(".module-header")).not.toBeNull();
  });
});

describe("VMU-252 — drums combined or track by track", () => {
  const richB = BRICKS.findIndex((b) => (b.drumTracksVariation || []).length >= 4 && b.drumTracksVariation.some((t) => t.name === "Rim"));
  const mode = (id) => panel().querySelector(`[data-export-drum-mode="${id}"]`);
  const row = (id) => panel().querySelector(`[data-export-row="drums:${id}"]`);

  it("by default one combined drum file, every row ticked: nothing changed", () => {
    setup({ brickIndex: richB, playing: "B" });
    open();
    expect(mode("combined").checked).toBe(true);
    expect(names().filter((n) => n.includes("Batterie"))).toHaveLength(1);
    expect(names()).toHaveLength(3);
  });

  it("'Piste par piste' lists one file per row, and the ticked rows are the files written", async () => {
    const { download } = setup({ brickIndex: richB, playing: "B" });
    open();
    fireEvent.click(mode("tracks"));
    expect(names().filter((n) => n.includes("_Batterie-"))).toHaveLength(4);
    fireEvent.click(row("Open Hat"));
    fireEvent.click(row("Rim"));
    expect(names().filter((n) => n.includes("_Batterie-")).map((n) => n.split("_Batterie-")[1])).toEqual(["Kick.mid", "Clap.mid"]);
    fireEvent.click(goButton());
    await waitFor(() => expect(download).toHaveBeenCalledTimes(4), { timeout: 4000 });
    const drumCalls = download.mock.calls.filter((c) => c[1].includes("_Batterie-"));
    expect(drumCalls.map((c) => [...new Set(read(c).tracks[0].notes.map((n) => n.midi))])).toEqual([[36], [39]]);
  });
});

describe("VMU-259 the Mélodie row in the panel", () => {
  const LINE = { name: "Melody", activeSteps: [0, 1, 2, 3], pitchSteps: { 0: "deg:1", 1: "deg:3", 2: "deg:5", 3: "deg:7" } };
  const withRow = (pattern) => ({ documentFor: (variation) => withMelodyRow(buildStudioTimeline({ brickIndex: 0, theme: variation }), pattern) });

  it("offered, by its French name, once filled; the file is counted and downloaded", async () => {
    const { download } = setup(withRow(LINE));
    open();
    const rows = panel().querySelector('[data-export-midi="melody-rows"]');
    expect(rows.textContent).toContain(T.melodyRowsLegend);
    expect(rows.textContent).toContain("Mélodie");
    expect(rows.textContent).not.toContain("Melody");
    expect(goButton().textContent).toBe("Exporter 4 fichiers");
    expect(names().filter((n) => n.endsWith("_A_Mélodie.mid"))).toHaveLength(1);
    fireEvent.click(goButton());
    await waitFor(() => expect(download).toHaveBeenCalledTimes(4), { timeout: 6 * DOWNLOAD_GAP_MS + 1000 });
    expect(download.mock.calls.map((c) => c[1]).some((n) => n.endsWith("_A_Mélodie.mid"))).toBe(true);
  });

  it("not offered while empty", () => {
    setup(withRow(null));
    open();
    expect(panel().querySelector('[data-export-midi="melody-rows"]')).toBeNull();
    expect(goButton().textContent).toBe("Exporter 3 fichiers");
  });
});

describe("VMU-132 one file per track, or a single file", () => {
  const layout = (id) => panel().querySelector(`[data-export-layout="${id}"]`);
  const hint = () => panel().querySelector('[data-export-midi="multi-hint"]');
  const openHelp = () => fireEvent.click(panel().querySelector('[data-export-midi="help-toggle"]'));
  const help = () => panel().querySelector('[data-export-midi="help"]').textContent;
  const sent = async (download, n) => {
    fireEvent.click(goButton());
    await waitFor(() => expect(download).toHaveBeenCalledTimes(n), { timeout: 10 * DOWNLOAD_GAP_MS + 1000 });
    await new Promise((r) => setTimeout(r, DOWNLOAD_GAP_MS + 100));
    expect(download).toHaveBeenCalledTimes(n);
    return download.mock.calls;
  };

  it("one file per track by default, the choice right after the tracks", () => {
    setup();
    open();
    expect(layout("files").checked).toBe(true);
    expect(layout("single").checked).toBe(false);
    const groups = [...panel().querySelectorAll("fieldset")].map((f) => f.getAttribute("data-export-midi"));
    expect(groups).toEqual(["tracks", "layout", "variation", "length"]);
  });

  it("a single file: the button, the names and the download all say 1", async () => {
    const { download } = setup();
    open();
    fireEvent.click(layout("single"));
    expect(goButton().textContent).toBe("Exporter 1 fichier");
    expect(names()).toHaveLength(1);
    expect(names()[0]).toMatch(/_A_Boucle\.mid$/);
    expect(hint()).toBeNull();
    const calls = await sent(download, 1);
    expect(calls[0][1]).toBe(names()[0]);
    expect(read(calls[0]).tracks.map((t) => t.name)).toEqual(["Drums", "Chords", "Bass"]);
    expect(panel().querySelector('[data-export-midi="status"]').textContent).toBe(T.doneOne);
  });

  it("A and B with a single file: two files, one per variation", async () => {
    const { download } = setup();
    open();
    fireEvent.click(layout("single"));
    fireEvent.click(variation("both"));
    expect(goButton().textContent).toBe("Exporter 2 fichiers");
    expect(names().map((n) => n.split("_").slice(-2).join("_"))).toEqual(["A_Boucle.mid", "B_Boucle.mid"]);
    expect(hint().textContent).toBe(T.multiHint);
    const calls = await sent(download, 2);
    expect(calls.map((c) => c[1])).toEqual(names());
  });

  it("the same label with one track ticked; none ticked disables the button", () => {
    setup();
    open();
    fireEvent.click(layout("single"));
    fireEvent.click(part("chords"));
    fireEvent.click(part("bass"));
    expect(names()[0]).toMatch(/_Boucle\.mid$/);
    fireEvent.click(part("drums"));
    expect(goButton().disabled).toBe(true);
    expect(goButton().textContent).toBe(T.exportNone);
    expect(names()).toEqual([]);
  });

  it("the download warning follows the number of files", () => {
    setup();
    open();
    openHelp();
    expect(hint()).not.toBeNull();
    expect(help()).toContain(T.helpBrowser);
    fireEvent.click(part("chords"));
    fireEvent.click(part("bass"));
    expect(hint()).toBeNull();
    expect(help()).not.toContain(T.helpBrowser);
  });

  it.each(["fr", "en", "pt", "zh"])("%s: the panel and the help tell the mode they are in", (lang) => {
    const t = translations[lang].exportMidi;
    setup({ T: t, lang });
    fireEvent.click(document.querySelector('[data-fn="export.midi"]'));
    openHelp();
    expect(panel().textContent).toContain(t.layoutPerTrack);
    expect(panel().textContent).toContain(t.layoutSingle);
    const what = (text) => text.replace("{bpm}", String(BPM));
    expect(help()).toContain(what(t.helpWhat));
    expect(help()).toContain(t.helpHow);
    expect(help()).toContain(t.helpAB);
    fireEvent.click(layout("single"));
    expect(help()).toContain(what(t.helpWhatSingle));
    expect(help()).toContain(t.helpHowSingle);
    expect(help()).toContain(t.helpABSingle);
    expect(help()).not.toContain(t.helpHow);
    expect(help()).not.toContain(t.helpAB);
  });
});
