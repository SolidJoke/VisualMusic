import React, { useId, useState } from 'react';
import styleSounds from '../../data/styleSounds.json';
import { translations } from '../../i18n/translations';
import WordHelp from '../Common/WordHelp';

/**
 * VMU-173 — « Sons du style »: three lines (timbres, effects, mix) to look for
 * in the DAW. Text only, closed by default, behind one button.
 *
 * @param {Object} props
 * @param {string} [props.styleName] the style's English name, the key of styleSounds.json
 * @param {string} props.lang
 * @param {Record<string, any>} [props.txt] the page's table; French when it has no `styleSounds`.
 */
export default function StyleSounds({ styleName, lang, txt }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const entry = styleName ? styleSounds[styleName] : undefined;
  if (!entry) return null;
  const labels = txt?.styleSounds ?? translations.fr.styleSounds;

  return (
    <div className="style-sounds" data-testid="style-sounds">
      <button
        type="button"
        className={`btn-premium${open ? ' active' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        🎛️ {labels.button}
      </button>
      {open && (
        <div id={panelId} className="style-sounds__body">
          <dl>
            {['timbres', 'effects', 'mixing'].map((line) => (
              <div key={line} data-style-line={line}>
                <dt>{labels[line]}</dt>
                <dd>{entry[line][lang] ?? entry[line].fr}</dd>
              </div>
            ))}
          </dl>
          <WordHelp word="styleSounds" txt={txt} />
        </div>
      )}
    </div>
  );
}
