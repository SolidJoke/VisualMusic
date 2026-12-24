// @ts-check
import React, { useRef } from "react";

/**
 * VMU-229 — « 📌 Garder cette version » and one numbered chip per kept version,
 * under the chord row. A chip brings its version back (useStudioMode
 * `recallVersion`); the one equal to what is on screen is lit; its ✕ removes
 * it. At eight the button is off and the row says why.
 *
 * @param {Object} props
 * @param {Record<string, any>} props.T the page's words (txt.protoA)
 * @param {React.ReactNode} props.help the « ? » of the versions
 * @param {string} props.lang
 * @param {{ versions: { number: number, styleName: Record<string, string> }[], current: number|null, full: boolean,
 *   onKeep: () => void, onRecall: (n: number) => void, onRemove: (n: number) => void }} props.kept
 */
export default function KeptVersions({ T, help, lang, kept }) {
  const keepRef = useRef(/** @type {HTMLButtonElement|null} */ (null));
  const { versions, current, full } = kept;
  return (
    <div className="proto-a__keep" role="group" aria-label={T.keptGroup} data-fn="composer.versions">
      <button ref={keepRef} type="button" className="proto-a__btn" disabled={full} data-fn="composer.version-garder" onClick={kept.onKeep}>
        {T.keptKeep}
      </button>
      {versions.length > 0 && (
        <ul className="proto-a__keep-list">
          {versions.map(({ number, styleName }) => (
            <li key={number} className={`proto-a__keep-chip ${number === current ? "is-active" : ""}`}>
              <button
                type="button"
                className="proto-a__keep-recall"
                aria-current={number === current ? "true" : undefined}
                title={T.keptRecall}
                data-version={number}
                onClick={() => kept.onRecall(number)}
              >
                {number} · {styleName[lang] || styleName.en}
              </button>
              <button
                type="button"
                className="proto-a__keep-remove"
                aria-label={String(T.keptRemove).replace("{n}", String(number))}
                title={String(T.keptRemove).replace("{n}", String(number))}
                data-version-remove={number}
                onClick={() => {
                  // The button goes with its chip: the focus stays in the row.
                  keepRef.current?.focus();
                  kept.onRemove(number);
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {help}
      {full && <span className="proto-a__keep-full">{T.keptFull}</span>}
    </div>
  );
}
