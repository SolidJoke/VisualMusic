// @ts-check
import React, { useId, useMemo, useRef, useState } from "react";
import Modal from "../Common/Modal";
import { MELODY_ROW_NAME } from "../../core/melodyRow";
import { PART_ORDER, exportMidiFiles, exportRows, midiFileName, tonicName, triggerMidiDownload } from "../../audio/MidiExporter";
import { STEPS_PER_MEASURE, TIMELINE_LENGTHS } from "../../core/timeline";
import "./ExportMidi.css";

/** The gap between two downloads of one export, so a browser sees one gesture's work. */
export const DOWNLOAD_GAP_MS = 350;

/**
 * VMU-228 — "Exporter MIDI": ONE button, one small panel, every file.
 *
 * The panel picks the tracks (all ticked), the variation (the one that plays,
 * A, B, or both) and the length (the loop's window, or 1 / 2 / 4 / 8 measures).
 * One file goes out per track and per variation - or, if asked (VMU-132), one
 * per variation holding every track - named by `midiFileName`, each with its
 * measure, key and exact length (MidiExporter.js EXPORT-7). The panel
 * is the Modal the app already uses: a window on a desktop, the whole screen
 * on a phone (Modal.css). It replaces the three buttons of the sequencers.
 *
 * What is exported is the document the loop plays (golden rule: what you see =
 * what you hear = what you export): `documentFor(variation)` hands the
 * document of a variation, built by the path playback uses
 * (hooks/useStudioMode.js); the exporter only writes it.
 *
 * Several downloads in a row: a browser may ask to allow them, which the panel
 * and the help say; the files are spaced by DOWNLOAD_GAP_MS so it sees them as
 * one gesture's work.
 *
 * @typedef {"drums"|"chords"|"bass"} Part
 * @typedef {"playing"|"A"|"B"|"both"} VariationChoice
 *
 * @param {Object} props
 * @param {any} props.T the labels (translations `exportMidi`)
 * @param {string} props.lang the interface language
 * @param {number} props.bpm the tempo the files carry
 * @param {string} props.styleName the style's name, in the interface language
 * @param {"A"|"B"} props.playing the variation that plays
 * @param {boolean} props.hasVariationB whether the style has a B
 * @param {number} props.windowMeasures the loop's window, in measures
 * @param {number} [props.octaveOffset] the Studio "Octave Base" (the chord file)
 * @param {(variation: "A"|"B") => import("../../core/timeline").TimelineDoc} props.documentFor
 * @param {(variation: "A"|"B") => import("../../core/sections").ChainPlan|null} [props.chainFor]
 *   VMU-220: the chain of sections a variation plays, null for the one loop.
 *   With a chain, every file holds the whole chain (its length is the chain's,
 *   the length choice is that one only).
 * @param {string} [props.className] the opening button's class (the page's own)
 * @param {boolean} [props.compactLabel] a shorter opening button (phone)
 * @param {(buffer: Uint8Array, name: string) => void} [props.download] (tests)
 */

/** @param {string} template @param {Record<string, string|number>} values */
function fill(template, values) {
  return String(template).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
}

/** @param {any} T @param {number} n */
function measureText(T, n) {
  return fill(n === 1 ? T.measureOne : T.measureMany, { n });
}

/** A "?" that opens a one-sentence explanation in place. */
function Explain({ id, label, text }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="export-midi__help-btn"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        ?
      </button>
      {open && (
        <p className="export-midi__explain" id={id}>
          {text}
        </p>
      )}
    </>
  );
}

export default function ExportMidi({
  T,
  lang,
  bpm,
  styleName,
  playing,
  hasVariationB,
  windowMeasures,
  octaveOffset = 0,
  documentFor,
  chainFor,
  className = "export-midi__open",
  download = triggerMidiDownload,
  help = null, // VMU-136: the "?" beside the button
}) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState(/** @type {Record<Part, boolean>} */ ({ drums: true, chords: true, bass: true }));
  const [choice, setChoice] = useState(/** @type {VariationChoice} */ ("playing"));
  const [length, setLength] = useState(/** @type {"window"|number} */ ("window"));
  // VMU-252: the drums go out combined (one file, each row on its GM key) or
  // track by track; rows can be left out. `rowsOff` holds the unticked ones
  // ("drums:Kick"), so the default — nothing off — is every row, as before.
  // VMU-132: one file per track (the default), or one file for all of them.
  const [layout, setLayout] = useState(/** @type {"files"|"single"} */ ("files"));
  const single = layout === "single";
  const [drumMode, setDrumMode] = useState(/** @type {"combined"|"tracks"} */ ("combined"));
  const [rowsOff, setRowsOff] = useState(/** @type {Record<string, boolean>} */ ({}));
  const [helpOpen, setHelpOpen] = useState(false);
  const [status, setStatus] = useState("");
  const busy = useRef(false);

  // A style without a B: "B" and "A and B" have nothing to bring.
  const effectiveChoice = !hasVariationB && (choice === "B" || choice === "both") ? "playing" : choice;
  const variations = /** @type {Array<"A"|"B">} */ (
    effectiveChoice === "both" ? ["A", "B"] : effectiveChoice === "playing" ? [playing] : [effectiveChoice]
  );
  // The rows of the loop that plays (a variation B with other rows is filtered by name).
  const rows = useMemo(() => {
    if (!open) return { drums: [], melody: [] };
    try {
      return exportRows(documentFor(playing));
    } catch {
      return { drums: [], melody: [] };
    }
  }, [open, documentFor, playing]);
  const drumsOn = rows.drums.filter((row) => !rowsOff[`drums:${row.name}`]);
  const melodyOn = rows.melody.filter((row) => !rowsOff[`melody:${row.name}`]);
  const allDrums = drumsOn.length === rows.drums.length;
  // [part, row] of each track of one variation, in the order exportMidiFiles writes them.
  const trackSpecs = /** @type {Array<["drums"|"chords"|"bass"|"melody"|"loop", string|undefined]>} */ ([]);
  if (parts.drums && drumsOn.length > 0) {
    if (drumMode === "tracks") drumsOn.forEach((row) => trackSpecs.push(["drums", row.name]));
    else trackSpecs.push(["drums", undefined]);
  }
  if (parts.chords) trackSpecs.push(["chords", undefined]);
  if (parts.bass) trackSpecs.push(["bass", undefined]);
  melodyOn.forEach((row) => trackSpecs.push(["melody", row.name]));
  const chosenParts = /** @type {Array<Part|"melody">} */ ([...PART_ORDER.filter((part) => parts[part] && (part !== "drums" || drumsOn.length > 0)), ...(melodyOn.length > 0 ? ["melody"] : [])]);
  // The files of one variation: the tracks themselves, or the one that holds them.
  const fileSpecs = /** @type {typeof trackSpecs} */ (single && trackSpecs.length > 0 ? [["loop", undefined]] : trackSpecs);
  const fileCount = fileSpecs.length * variations.length;
  // VMU-220: the chain that plays, when the sections are chained.
  const playingChain = useMemo(() => {
    if (!open || !chainFor) return null;
    try {
      return chainFor(playing);
    } catch {
      return null;
    }
  }, [open, chainFor, playing]);
  const chainMeasures = playingChain ? playingChain.totalSteps / STEPS_PER_MEASURE : null;
  const measures = chainMeasures ?? (length === "window" ? windowMeasures : length);

  // The key is the loop's: the same under both variations (the chain moves both).
  const key = useMemo(() => {
    if (!open) return null;
    try {
      return documentFor(playing).key;
    } catch {
      return null; // the export itself says so (status "failed"); the page keeps standing
    }
  }, [open, documentFor, playing]);
  const names = useMemo(
    () =>
      variations.flatMap((variation) =>
        fileSpecs.map(([part, row]) => midiFileName({ styleName, key, lang, bpm, variation, part, row })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [variations.join(), fileSpecs.join("|"), styleName, key, lang, bpm],
  );

  const exportNow = async () => {
    if (busy.current || fileCount === 0) return;
    busy.current = true;
    setStatus("");
    try {
      const files = exportMidiFiles({
        documents: variations.map((variation) => ({ variation, doc: documentFor(variation), chain: chainFor ? chainFor(variation) : null })),
        parts: chosenParts,
        layout,
        drumMode,
        drumRows: allDrums ? null : drumsOn.map((row) => row.name),
        melodyRows: melodyOn.map((row) => row.name),
        bpm,
        measures: length === "window" || playingChain ? undefined : length,
        octaveOffset,
        styleName,
        lang,
      });
      for (let i = 0; i < files.length; i++) {
        if (i > 0) await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP_MS));
        download(files[i].data, files[i].name);
      }
      setStatus(files.length === 1 ? T.doneOne : fill(T.doneMany, { n: files.length }));
    } catch {
      setStatus(T.failed);
    } finally {
      busy.current = false;
    }
  };

  const variationOptions = [
    { id: "playing", label: fill(T.varPlaying, { v: playing }), enabled: true },
    { id: "A", label: T.varA, enabled: true },
    { id: "B", label: T.varB, enabled: hasVariationB },
    { id: "both", label: T.varBoth, enabled: hasVariationB },
  ];
  const lengthOptions = playingChain
    ? [{ id: "window", label: fill(T.lengthChain, { n: measureText(T, /** @type {number} */ (chainMeasures)) }) }]
    : [
        { id: "window", label: fill(T.lengthWindow, { n: measureText(T, windowMeasures) }) },
        ...TIMELINE_LENGTHS.map((n) => ({ id: n, label: measureText(T, n) })),
      ];
  const summary = fill(T.summary, { style: styleName, key: tonicName(key, lang), bpm: Math.round(bpm) });

  return (
    <>
      <button
        type="button"
        className={className}
        title={T.openHint}
        aria-haspopup="dialog"
        data-fn="export.midi"
        onClick={() => {
          setStatus("");
          setOpen(true);
        }}
      >
        ⬇ {T.open}
      </button>
      {help}
      <Modal isOpen={open} onClose={() => setOpen(false)} title={T.title} columns={false}>
        <div className="export-midi" data-export-midi="panel">
          <p className="export-midi__summary">{summary} · {measureText(T, measures)}</p>

          <fieldset className="export-midi__group" data-export-midi="tracks">
            <legend>
              {T.tracksLegend}
              <Explain id={`${uid}-tracks`} label={`${T.helpButton} : ${T.tracksLegend}`} text={T.tracksHelp} />
            </legend>
            {PART_ORDER.map((part) => (
              <React.Fragment key={part}>
              <label className="export-midi__choice">
                <input
                  type="checkbox"
                  checked={parts[part]}
                  data-export-part={part}
                  onChange={(e) => setParts((p) => ({ ...p, [part]: e.target.checked }))}
                />
                <span>{T.parts[part]}</span>
              </label>
              {part === "drums" && (
                <>
                {parts.drums && rows.drums.length > 1 && (
                  <div className="export-midi__rows" data-export-midi="drum-rows">
                    <div role="radiogroup" aria-label={T.drumModeLegend} className="export-midi__modes">
                      {["combined", "tracks"].map((mode) => (
                        <label key={mode} className="export-midi__mode">
                          <input
                            type="radio"
                            name={`${uid}-drum-mode`}
                            checked={drumMode === mode}
                            data-export-drum-mode={mode}
                            onChange={() => setDrumMode(/** @type {"combined"|"tracks"} */ (mode))}
                          />
                          <span>{mode === "combined" ? T.drumCombined : T.drumByTrack}</span>
                        </label>
                      ))}
                    </div>
                    <div className="export-midi__chips" aria-label={T.drumRowsLegend}>
                      {rows.drums.map((row) => (
                        <label key={row.name} className="export-midi__chip">
                          <input
                            type="checkbox"
                            checked={!rowsOff[`drums:${row.name}`]}
                            data-export-row={`drums:${row.name}`}
                            onChange={(e) => setRowsOff((o) => ({ ...o, [`drums:${row.name}`]: !e.target.checked }))}
                          />
                          <span>{row.name} <small>{row.key}</small></span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                </>
              )}
              </React.Fragment>
            ))}
            {rows.melody.length > 0 && (
              <div className="export-midi__rows" data-export-midi="melody-rows">
                <span className="export-midi__rows-title">{T.melodyRowsLegend}</span>
                <div className="export-midi__chips">
                  {rows.melody.map((row) => (
                    <label key={row.name} className="export-midi__chip">
                      <input
                        type="checkbox"
                        checked={!rowsOff[`melody:${row.name}`]}
                        data-export-row={`melody:${row.name}`}
                        onChange={(e) => setRowsOff((o) => ({ ...o, [`melody:${row.name}`]: !e.target.checked }))}
                      />
                      <span>{row.name === MELODY_ROW_NAME ? T.melodyRowName ?? row.name : row.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </fieldset>

          <fieldset className="export-midi__group" data-export-midi="layout">
            <legend>
              {T.layoutLegend}
              <Explain id={`${uid}-layout`} label={`${T.helpButton} : ${T.layoutLegend}`} text={T.layoutHelp} />
            </legend>
            {["files", "single"].map((id) => (
              <label key={id} className="export-midi__choice">
                <input
                  type="radio"
                  name={`${uid}-layout`}
                  checked={layout === id}
                  data-export-layout={id}
                  onChange={() => setLayout(/** @type {"files"|"single"} */ (id))}
                />
                <span>{id === "single" ? T.layoutSingle : T.layoutPerTrack}</span>
              </label>
            ))}
          </fieldset>

          <fieldset className="export-midi__group" data-export-midi="variation">
            <legend>
              {T.variationLegend}
              <Explain id={`${uid}-variation`} label={`${T.helpButton} : ${T.variationLegend}`} text={T.variationHelp} />
            </legend>
            {variationOptions.map((option) => (
              <label key={option.id} className={`export-midi__choice${option.enabled ? "" : " is-disabled"}`}>
                <input
                  type="radio"
                  name={`${uid}-variation`}
                  checked={effectiveChoice === option.id}
                  disabled={!option.enabled}
                  data-export-variation={option.id}
                  onChange={() => setChoice(/** @type {VariationChoice} */ (option.id))}
                />
                <span>{option.label}</span>
              </label>
            ))}
            {!hasVariationB && <p className="export-midi__note">{T.noVariationB}</p>}
          </fieldset>

          <fieldset className="export-midi__group" data-export-midi="length">
            <legend>
              {T.lengthLegend}
              <Explain id={`${uid}-length`} label={`${T.helpButton} : ${T.lengthLegend}`} text={T.lengthHelp} />
            </legend>
            {lengthOptions.map((option) => (
              <label key={option.id} className="export-midi__choice">
                <input
                  type="radio"
                  name={`${uid}-length`}
                  checked={playingChain ? true : length === option.id}
                  data-export-length={option.id}
                  onChange={() => setLength(/** @type {"window"|number} */ (option.id))}
                />
                <span>{option.label}</span>
              </label>
            ))}
            {playingChain && <p className="export-midi__note" data-export-midi="chain-note">{T.chainNote}</p>}
          </fieldset>

          <div className="export-midi__names" data-export-midi="names">
            <strong>{T.namesTitle}</strong>
            <ul>
              {names.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
            {fileCount > 1 && <p className="export-midi__note" data-export-midi="multi-hint">{T.multiHint}</p>}
          </div>

          <div className="export-midi__actions">
            <button
              type="button"
              className="export-midi__go"
              disabled={fileCount === 0}
              data-export-midi="go"
              onClick={exportNow}
            >
              {fileCount === 0 ? T.exportNone : fileCount === 1 ? T.exportOne : fill(T.exportMany, { n: fileCount })}
            </button>
            <p className="export-midi__status" role="status" aria-live="polite" data-export-midi="status">{status}</p>
          </div>

          <div className="export-midi__live">
            <button
              type="button"
              className="export-midi__help-toggle"
              aria-expanded={helpOpen}
              aria-controls={`${uid}-live`}
              data-export-midi="help-toggle"
              onClick={() => setHelpOpen((o) => !o)}
            >
              {helpOpen ? "▾" : "▸"} {T.helpToggle}
            </button>
            {helpOpen && (
              <div className="export-midi__live-body" id={`${uid}-live`} data-export-midi="help">
                <h3>{T.helpTitle}</h3>
                <p>{fill(single ? T.helpWhatSingle : T.helpWhat, { bpm: Math.round(bpm) })}</p>
                <p>{single ? T.helpHowSingle : T.helpHow}</p>
                <p>{fill(T.helpTempo, { bpm: Math.round(bpm) })}</p>
                <p>{single ? T.helpABSingle : T.helpAB}</p>
                <p>{T.helpDrums}</p>
                <p>{T.helpKey}</p>
                {fileCount > 1 && <p>{T.helpBrowser}</p>}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
