import React, { useMemo, useState } from "react";
import { NOTES, chordNamesOf } from "../core/theory";
import { chordsContainingNote, DEFAULT_CHORD_CATEGORIES } from "../core/chordsForNote";

/**
 * VMU-124 — « Accords avec cette note ». In the Dictionary, with a single note
 * selected, every chord of the dictionary that contains it, each one a button
 * that selects that chord (the same two setters as the type menu and the
 * root menu). The list and the role of the note in each chord are
 * core/chordsForNote.js's; the names are chordNamesOf's, in the page's notation.
 *
 * Default: triads and sevenths. « Tous les accords » adds the rest.
 *
 * Props: T (txt.protoA), notation ("eu" | "us"), note (0-11), onSelect(root, type)
 */
const SHORT_ROLE = {
  root: "roleRoot",
  thirdMinor: "roleThird",
  thirdMajor: "roleThird",
  fifthDim: "roleFifth",
  fifthPerfect: "roleFifth",
  fifthAug: "roleFifth",
  seventhDim: "roleSeventh",
  seventhMinor: "roleSeventh",
  seventhMajor: "roleSeventh",
  sixth: "roleSixth",
  ninth: "roleNinth",
  eleventh: "roleEleventh",
  thirteenth: "roleThirteenth",
  sus2: "roleSus2",
  sus4: "roleSus4",
};

const LONG_ROLE = {
  thirdMinor: "roleThirdMinor",
  thirdMajor: "roleThirdMajor",
  fifthDim: "roleFifthDim",
  fifthPerfect: "roleFifthPerfect",
  fifthAug: "roleFifthAug",
  seventhDim: "roleSeventhDim",
  seventhMinor: "roleSeventhMinor",
  seventhMajor: "roleSeventhMajor",
};

export default function ChordsForNote({ T, notation, note, onSelect }) {
  const [all, setAll] = useState(false);
  const pc = ((Number(note) % 12) + 12) % 12;
  const items = useMemo(
    () => chordsContainingNote(pc, all ? {} : { categories: DEFAULT_CHORD_CATEGORIES }),
    [pc, all]
  );
  if (!Number.isFinite(pc)) return null;
  const noteName = notation === "us" ? NOTES[pc].us : NOTES[pc].eu;

  return (
    <div
      className="proto-a__chords-for-note"
      role="group"
      aria-label={`${T.chordsForNoteLabel} ${noteName}`}
      data-fn="dico.accords-note"
      data-testid="chords-for-note"
    >
      <div className="proto-a__chords-for-note-head">
        <span className="proto-a__muted">
          {T.chordsForNoteLabel} : <strong>{noteName}</strong>
        </span>
        <button
          type="button"
          className="proto-a__btn proto-a__chords-for-note-all"
          aria-pressed={all}
          data-testid="chords-for-note-all"
          onClick={() => setAll((v) => !v)}
        >
          {T.chordsForNoteAll}
        </button>
      </div>
      <div className="proto-a__chords-for-note-list">
        {items.map((it) => {
          const names = chordNamesOf(NOTES[it.root], it.type);
          const name = notation === "us" ? names.chordNameUS : names.chordNameEU;
          const short = T[SHORT_ROLE[it.role]];
          const long = T[LONG_ROLE[it.role]] || short;
          return (
            <button
              key={`${it.root}-${it.type}`}
              type="button"
              className="proto-a__btn proto-a__chords-for-note-chip"
              data-role={it.role}
              data-chord={`${it.root}:${it.type}`}
              title={`${name} — ${noteName} : ${long}`}
              aria-label={`${name}, ${noteName} : ${long}`}
              onClick={() => onSelect(it.root, it.type)}
            >
              <span className="proto-a__chord-name">{name}</span>
              <span className="proto-a__chord-why">{short}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
