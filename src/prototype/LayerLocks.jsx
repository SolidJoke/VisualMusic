// @ts-check
import React from "react";

/**
 * VMU-229 — « Garder au changement de style »: one labelled switch per layer
 * (useStudioMode `layerLocks`, core/heldLayers.js). A layer that comes from
 * another style also says which one. On the phone there is no switch: one line,
 * only when a layer comes from another style.
 *
 * @param {Object} props
 * @param {Record<string, any>} props.T the page's words (txt.protoA)
 * @param {React.ReactNode} props.help the « ? » of the locks
 * @param {string} props.lang
 * @param {boolean} props.phone
 * @param {{ layers: { layer: string, locked: boolean, from: Record<string, string>|null }[], onToggle: (layer: string) => void }} props.locks
 */
export default function LayerLocks({ T, help, lang, phone, locks }) {
  const nameOf = (/** @type {Record<string, string>} */ style) => style[lang] || style.en;
  if (phone) {
    const held = locks.layers.filter(({ from }) => from);
    if (held.length === 0) return null;
    const list = held.map(({ layer, from }) => `${T.locksLayers[layer]} · ${nameOf(/** @type {any} */ (from))}`).join(", ");
    return (
      <p className="proto-a__locks-held" data-fn="composer.couches-gardees">
        {T.locksHeld.replace("{list}", list)}
      </p>
    );
  }
  return (
    <div className="proto-a__keep" role="group" aria-label={T.locksGroup} data-fn="composer.verrous">
      <span className="proto-a__muted" aria-hidden="true">{T.locksGroup}</span>
      {locks.layers.map(({ layer, locked, from }) => (
        <button
          key={layer}
          type="button"
          className={`proto-a__btn proto-a__lock ${locked ? "is-active" : ""}`}
          aria-pressed={locked}
          title={from ? T.locksFrom.replace("{style}", nameOf(from)) : locked ? T.locksOn : T.locksOff}
          data-lock={layer}
          onClick={() => locks.onToggle(layer)}
        >
          <span aria-hidden="true">{locked ? "🔒" : "🔓"}</span> {T.locksLayers[layer]}
          {from && ` · ${nameOf(from)}`}
        </button>
      ))}
      {help}
    </div>
  );
}
