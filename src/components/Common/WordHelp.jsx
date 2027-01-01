import React from "react";
import InfoTooltip from "./InfoTooltip";
import { translations } from "../../i18n/translations";

/**
 * VMU-136 — the InfoTooltip of one technical word (translations `wordHelp`),
 * named after the word. The `title=""` stops a parent's native tooltip from
 * showing over the bubble.
 *
 * @param {Object} props
 * @param {"labels"|"midi"|"key"|"roman"|"borrow"|"kit"|"daw"|"versions"|"locks"|"chained"|"arpeggio"|"styleSounds"} props.word
 * @param {Record<string, any>} [props.txt] the page's table; French when it has no `wordHelp`.
 *   Handed down, not read from the context: its hosts also render without a provider.
 */
export default function WordHelp({ word, txt }) {
  const table = txt?.wordHelp ?? translations.fr.wordHelp;
  const entry = table[word] ?? translations.fr.wordHelp[word];
  return (
    <span className="word-help" data-word-help={word} title="">
      <InfoTooltip text={entry.text} label={table.label.replace("{word}", entry.word)} />
    </span>
  );
}
