// @ts-check
import React, { useState } from "react";
import { MAX_CHAIN, MAX_SECTIONS } from "../core/sections";
import { STEPS_PER_MEASURE, loopSteps } from "../core/timeline";

/** @param {string} template @param {Record<string, string|number>} values */
function fill(template, values) {
  return String(template ?? "").replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
}

/**
 * VMU-220 — sections A to D and their chain, one row above the chord row.
 *
 * Left, the SECTIONS: one chip per section (A B C D); the lit one is the
 * section the chord row below edits (touch another to edit it). "+ Section"
 * adds one with a proposed progression, "Dupliquer" copies the one edited,
 * ✕ removes it (never the last). Right, the CHAIN: the order the sections
 * play in, « A ×2 · B ×1 … ». Touching an entry adds a repeat (×1 → ×4 → ×1)
 * and picks it; the picked entry's ‹ › move it and ✕ takes it out. "+ A"
 * plays the edited section once more at the end. The total length closes the
 * row.
 *
 * During playback the entry and the section that play are ringed, and the
 * entry says which repeat plays (« 1/2 »): the transport's own position
 * (useSequencer `chainPosition`), never one computed here.
 *
 * Every gesture is one call of `sections` (useStudioMode), one step of the
 * history. Flat: tokens only, the page's segment and button looks.
 *
 * @param {Object} props
 * @param {Record<string, any>} props.T the page's words (txt.protoA)
 * @param {any} props.sections useStudioMode's `sections`
 * @param {import("../core/sections").ChainPlan|null} props.chain the chain that plays, null for the one loop
 * @param {import("../core/timeline").TimelineDoc} props.timeline the edited section's document
 * @param {{ entry: number, section: string, repetition: number, repeats: number }|null} props.chainPosition
 * @param {boolean} props.isPlaying
 */
export default function SectionRow({ T, sections, chain, timeline, chainPosition, isPlaying }) {
  const [picked, setPicked] = useState(/** @type {number|null} */ (null));
  if (!sections || !timeline) return null;
  const { arrangement } = sections;
  const { active } = arrangement;
  const playing = isPlaying && chainPosition ? chainPosition : null;
  const entries = arrangement.chain;
  const pick = picked !== null && picked < entries.length ? picked : null;
  const totalSteps = chain ? chain.totalSteps : loopSteps(timeline);
  const totalMeasures = totalSteps / STEPS_PER_MEASURE;
  const trackNames = new Map((timeline.tracks ?? []).map((track) => [track.id, track.name]));
  const nameOf = (/** @type {string} */ id) => trackNames.get(id) ?? id;
  const laneOf = (/** @type {string} */ id) => String(nameOf(id)).toLowerCase().replace(/[^a-z]/g, "");

  return (
    <div className="proto-a__sections" data-testid="section-row">
      <div className="proto-a__sections-group" role="group" aria-label={T.sectionsGroup} data-fn="composer.sections">
        <span className="proto-a__sections-title">{T.sectionsTitle}</span>
        <div className="proto-a__segments">
          {arrangement.sections.map((/** @type {any} */ section) => (
            <button
              key={section.id}
              type="button"
              className={`proto-a__segment ${section.id === active ? "is-active" : ""} ${playing?.section === section.id ? "is-playing" : ""}`}
              aria-pressed={section.id === active}
              aria-label={fill(T.sectionChip, { s: section.id })}
              title={T.sectionChipHint}
              data-section={section.id}
              onClick={() => sections.select(section.id)}
            >
              {section.id}
              {/* VMU-250: a small mark when the section mutes tracks, and which ones. */}
              {section.muted?.length > 0 && (
                <span
                  className="proto-a__mute-mark"
                  data-testid={`section-mutes-${section.id}`}
                  data-muted={section.muted.join(",")}
                  role="img"
                  aria-label={fill(T.sectionMutes, { s: section.id, tracks: section.muted.map(nameOf).join(", ") })}
                  title={fill(T.sectionMutes, { s: section.id, tracks: section.muted.map(nameOf).join(", ") })}
                >
                  {section.muted.map((id) => (
                    <i key={id} className={`proto-a__mute-dot proto-a__mute-dot--${laneOf(id)}`} />
                  ))}
                </span>
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="proto-a__btn"
          data-testid="section-add"
          title={T.sectionAddHint}
          disabled={arrangement.sections.length >= MAX_SECTIONS}
          onClick={() => sections.add()}
        >
          {T.sectionAdd}
        </button>
        <button
          type="button"
          className="proto-a__btn"
          data-testid="section-duplicate"
          title={fill(T.sectionDuplicateHint, { s: active })}
          disabled={arrangement.sections.length >= MAX_SECTIONS}
          onClick={() => sections.duplicate()}
        >
          {T.sectionDuplicate}
        </button>
        {arrangement.sections.length > 1 && (
          <button
            type="button"
            className="proto-a__btn proto-a__btn--square"
            data-testid="section-remove"
            aria-label={fill(T.sectionRemove, { s: active })}
            title={fill(T.sectionRemove, { s: active })}
            onClick={() => {
              setPicked(null);
              sections.remove(active);
            }}
          >
            ✕
          </button>
        )}
      </div>

      <div className="proto-a__chain" role="group" aria-label={T.chainGroup} data-fn="composer.enchainement">
        <span className="proto-a__sections-title">{T.chainTitle}</span>
        <ol className="proto-a__chain-list">
          {entries.map((/** @type {any} */ entry, index) => {
            const isNow = playing?.entry === index;
            const label = isNow && entry.repeats > 1 ? `${entry.section} ${playing.repetition}/${entry.repeats}` : `${entry.section} ×${entry.repeats}`;
            return (
              <li key={index}>
                <button
                  type="button"
                  className={`proto-a__chain-entry ${pick === index ? "is-active" : ""} ${isNow ? "is-playing" : ""}`}
                  aria-label={fill(T.chainEntry, { s: entry.section, n: entry.repeats })}
                  title={T.chainEntryHint}
                  data-chain-entry={index}
                  data-section={entry.section}
                  data-repeats={entry.repeats}
                  {...(isNow ? { "data-repetition": playing.repetition } : {})}
                  onClick={() => {
                    setPicked(index);
                    sections.cycleRepeats(index);
                  }}
                >
                  {label}
                </button>
              </li>
            );
          })}
        </ol>
        {pick !== null && (
          <div className="proto-a__segments" data-testid="chain-tools">
            <button
              type="button"
              className="proto-a__segment"
              aria-label={T.chainEarlier}
              title={T.chainEarlier}
              disabled={pick === 0}
              data-testid="chain-earlier"
              onClick={() => {
                sections.moveInChain(pick, -1);
                setPicked(pick - 1);
              }}
            >
              ‹
            </button>
            <button
              type="button"
              className="proto-a__segment"
              aria-label={T.chainLater}
              title={T.chainLater}
              disabled={pick === entries.length - 1}
              data-testid="chain-later"
              onClick={() => {
                sections.moveInChain(pick, 1);
                setPicked(pick + 1);
              }}
            >
              ›
            </button>
            <button
              type="button"
              className="proto-a__segment"
              aria-label={T.chainRemove}
              title={T.chainRemove}
              disabled={entries.length <= 1}
              data-testid="chain-remove"
              onClick={() => {
                sections.removeFromChain(pick);
                setPicked(null);
              }}
            >
              ✕
            </button>
          </div>
        )}
        <button
          type="button"
          className="proto-a__btn"
          data-testid="chain-add"
          title={fill(T.chainAddHint, { s: active })}
          disabled={entries.length >= MAX_CHAIN}
          onClick={() => sections.addToChain(active)}
        >
          + {active}
        </button>
        <span className="proto-a__muted" data-testid="chain-total" data-steps={totalSteps}>
          {fill(totalMeasures === 1 ? T.chainTotalOne : T.chainTotal, { n: totalMeasures })}
        </span>
      </div>
    </div>
  );
}
