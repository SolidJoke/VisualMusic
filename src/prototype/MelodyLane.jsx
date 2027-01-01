// @ts-check
import React, { useEffect, useRef, useState } from "react";
import ContinuePhrase from "./ContinuePhrase";
import { MELODY_CHORD_TONES, MELODY_DENSITIES, MELODY_LEAPS, MELODY_RANGES, MELODY_RHYTHMS } from "../core/melody";
import { formatSeed } from "../core/random";
import "./BassLane.css";
import "./MelodyLane.css";

/** The label key of each value, per setting (translations `melodyLane`). */
const WORDS = {
  leaps: { small: "leapsSmall", medium: "leapsMedium", large: "leapsLarge" },
  chordTones: { mostly: "chordTonesMostly", often: "chordTonesOften", sometimes: "chordTonesSometimes" },
  range: { one: "rangeOne", oneHalf: "rangeOneHalf", two: "rangeTwo" },
  rhythm: { circle: "rhythmCircle", kick: "rhythmKick", offKick: "rhythmOffKick", free: "rhythmFree" },
  density: { few: "densityFew", some: "densitySome", many: "densityMany" },
};

/** The parity registry's name of each setting's group (src/prototype/aPrimeAccess.js). */
const FN = { leaps: "composer.melodie-sauts", chordTones: "composer.melodie-accord", range: "composer.melodie-etendue", rhythm: "composer.melodie-rythme", density: "composer.melodie-densite" };

/**
 * VMU-225 — « Proposer une mélodie », in the melodic sequencer's header, beside
 * « Basse électro »: one button that opens the panel over the page (the header
 * keeps its height; the panel adds none to the page). The panel is the
 * `melody` generator's (core/melody.js): three settings in words — « Sauts »,
 * « Notes de l'accord », « Étendue » —, the rhythm (« du cercle » of Math &
 * Rythmes, « avec la grosse caisse », « entre les grosses caisses », « libre »
 * with its density), « Proposer » / « Retirer la mélodie », « Une autre
 * version » with the version code, and « Figer ».
 *
 * Every target is --hit-min high (44px, 48px at 3840). Each click is one step
 * of the undo history.
 *
 * @param {Object} props
 * @param {any} props.T the labels (translations `melodyLane`)
 * @param {import("../core/melody").MelodySettings} props.settings
 * @param {{ activeSteps: number[], cycleLength: number }} props.circle Math & Rythmes' circle
 * @param {(change: Partial<import("../core/melody").MelodySettings>) => void} props.onChange
 * @param {() => void} props.onToggle « Proposer » / « Retirer la mélodie »
 * @param {() => void} props.onNewVersion
 * @param {() => void} props.onFreeze
 * @param {import("./ContinuePhrase").Continuation|null} [props.continuation] VMU-284: the second tab
 */
export default function MelodyLane({ T, settings, circle, onChange, onToggle, onNewVersion, onFreeze, continuation = null }) {
  const [open, setOpen] = useState(false);
  // VMU-284: the tab and its choices are kept while the panel is closed.
  const [tab, setTab] = useState(/** @type {"propose"|"continue"} */ ("propose"));
  const [phrase, setPhrase] = useState({ bars: 1, ways: /** @type {any[]} */ ([]) });
  const rootRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const buttonRef = useRef(/** @type {HTMLButtonElement|null} */ (null));
  const continuing = tab === "continue" && continuation;

  // VMU-283 (this panel): Escape closes it and gives the focus back. Only when
  // the key is the panel's own (focus inside it, or nowhere): a window or the
  // cell's picker on top keeps it. Capture, so the phone drawer does not hear it.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (e.target !== document.body && !rootRef.current?.contains(e.target)) return;
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open]);
  const on = settings.on;
  /**
   * @param {"leaps"|"chordTones"|"range"|"rhythm"|"density"} key
   * @param {ReadonlyArray<string>} values
   * @param {string} hint
   */
  const choice = (key, values, hint) => (
    <div className="bass-lane__row" role="group" aria-label={T[key]} title={hint} data-melody={key} data-fn={FN[key]}>
      <span className="bass-lane__name">{T[key]}</span>
      {values.map((value) => {
        const pressed = settings[key] === value;
        const label = T[WORDS[key][value]].replace("{k}", String(circle.activeSteps.length)).replace("{n}", String(circle.cycleLength));
        return (
          <button
            key={value}
            type="button"
            className={`proto-a__btn bass-lane__chip ${pressed ? "is-active" : ""}`}
            aria-pressed={pressed}
            title={key === "rhythm" ? T[`${WORDS.rhythm[value]}Hint`] : hint}
            data-melody={`${key}-${value}`}
            onClick={() => onChange({ [key]: value })}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
  return (
    <div ref={rootRef} className="bass-lane melody-lane" role="group" aria-label={T.group} data-melody="module">
      <button
        ref={buttonRef}
        type="button"
        className={`proto-a__btn bass-lane__open ${on || open ? "is-active" : ""}`}
        aria-expanded={open}
        aria-controls="melody-lane-panel"
        title={T.openHint}
        data-melody="open"
        data-fn="composer.melodie-proposer"
        onClick={() => setOpen((value) => !value)}
      >
        {T.open}
      </button>
      {open && (
        <div id="melody-lane-panel" className="bass-lane__pop melody-lane__pop" role="group" aria-label={T.group} data-melody="panel">
          {continuation && (
            <div className="bass-lane__row melody-lane__tabs" role="group" aria-label={T.group} data-fn="composer.melodie-continuer">
              {[
                ["propose", continuation.T.tabPropose],
                ["continue", continuation.T.tabContinue],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`proto-a__btn bass-lane__chip ${tab === id ? "is-active" : ""}`}
                  aria-pressed={tab === id}
                  data-melody={`tab-${id}`}
                  onClick={() => setTab(/** @type {any} */ (id))}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {continuing ? (
            <>
              <ContinuePhrase api={continuation} proposing={on} phrase={phrase} onPhrase={setPhrase} />
              <div className="bass-lane__row">
                <button type="button" className="proto-a__btn" data-melody="close" onClick={() => setOpen(false)}>
                  {T.close}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="bass-lane__row">
                <button
                  type="button"
                  className={`proto-a__btn ${on ? "is-active" : ""}`}
                  aria-pressed={on}
                  title={on ? T.removeHint : T.proposeHint}
                  data-melody="propose"
                  data-fn="composer.melodie-proposer-lancer"
                  onClick={onToggle}
                >
                  {on ? T.remove : T.propose}
                </button>
                <button type="button" className="proto-a__btn" title={T.newVersionHint} data-melody="new-version" data-fn="composer.melodie-autre-version" onClick={onNewVersion}>
                  {T.newVersion}
                </button>
                <span className="melody-lane__seed" data-melody="seed">{T.version.replace("{seed}", formatSeed(settings.seed))}</span>
              </div>
              {choice("leaps", MELODY_LEAPS, T.leapsHint)}
              {choice("chordTones", MELODY_CHORD_TONES, T.chordTonesHint)}
              {choice("range", MELODY_RANGES, T.rangeHint)}
              {choice("rhythm", MELODY_RHYTHMS, "")}
              {settings.rhythm === "free" && choice("density", MELODY_DENSITIES, T.densityHint)}
              <div className="bass-lane__row">
                <button
                  type="button"
                  className="proto-a__btn"
                  disabled={!on}
                  title={on ? T.freezeHint : T.freezeNeeds}
                  aria-label={`${T.freeze}${on ? "" : ` — ${T.freezeNeeds}`}`}
                  data-melody="freeze"
                  data-fn="composer.melodie-figer"
                  onClick={onFreeze}
                >
                  {T.freeze}
                </button>
                <button type="button" className="proto-a__btn" data-melody="close" onClick={() => setOpen(false)}>
                  {T.close}
                </button>
              </div>
              <p className="bass-lane__help">{T.help}</p>
              {T.ownIdea && <p className="compose-tip">{T.ownIdea}</p>}
              {T.sing && <p className="compose-tip">{T.sing}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
