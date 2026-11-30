/**
 * Readable text of the golden events (VMU-247). Not a test file: a pure helper.
 *
 * The SHA-256 fingerprints in ExportGolden / PlaybackGolden stay the lock; the
 * text written here (one snapshot file per case) is the explanation, so a PR
 * diff shows WHICH notes moved instead of a hash that changed.
 */

/** A case name as a file name: "0:A Modern Pop" -> "0_A_Modern_Pop". */
export function caseFileName(name) {
  return `${name.replace(/[^A-Za-z0-9._-]+/g, "_")}.txt`;
}

/**
 * One block per exported file. `files` maps a label ("drums", "chords", "bass")
 * to a parsed @tonejs/midi `Midi`. Per note, one line:
 *   file  track  tick  name(midi)  vel(0-127)  durTicks
 * sorted by file order, tick, pitch, track; headers carry tempo, time
 * signature, key and the end-of-track tick.
 */
export function midiFilesToText(files) {
  const out = [];
  for (const [file, midi] of Object.entries(files)) {
    const h = midi.header;
    out.push(`# ${file}`);
    out.push(`tempo ${h.tempos.map((t) => `${t.ticks}:${Math.round(t.bpm * 1000) / 1000}`).join(" ") || "-"}`);
    out.push(`timeSignature ${h.timeSignatures.map((t) => `${t.ticks}:${t.timeSignature.join("/")}`).join(" ") || "-"}`);
    out.push(`key ${h.keySignatures.map((k) => `${k.ticks}:${k.key}${k.scale ? ` ${k.scale}` : ""}`).join(" ") || "-"}`);
    out.push(`endOfTrack ${Math.max(0, ...midi.tracks.map((t) => t.endOfTrackTicks ?? 0), midi.durationTicks ?? 0)}`);
    out.push("file  track  tick  note  vel  durTicks");
    const rows = [];
    midi.tracks.forEach((track) => {
      track.notes.forEach((n) => rows.push({ track: track.name || "-", n }));
    });
    rows.sort((a, b) => a.n.ticks - b.n.ticks || a.n.midi - b.n.midi || (a.track < b.track ? -1 : a.track > b.track ? 1 : 0));
    rows.forEach(({ track, n }) => {
      out.push(`${file}  ${track}  ${n.ticks}  ${n.name}(${n.midi})  ${Math.round(n.velocity * 127)}  ${n.durationTicks}`);
    });
    out.push("");
  }
  return out.join("\n");
}

/** JSON with keys in sorted order at every depth, so the text is stable. */
export function stableJson(value) {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
      : v,
  );
}

/** One line per journal entry: `step  call  args`. `steps[i]` is entry i's loop step. */
export function journalToText(journal, steps) {
  return `${journal.map((e, i) => `${String(steps[i]).padStart(2, "0")}  ${e.call}  ${stableJson(e.args)}`).join("\n")}\n`;
}
