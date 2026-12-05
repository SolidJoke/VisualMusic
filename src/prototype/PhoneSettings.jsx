import React, { forwardRef, useImperativeHandle, useRef } from "react";
import { HeaderActions } from "../components/Layout/AppHeader";
import "./PhoneSettings.css";

/**
 * VMU-031 lot 3 (phone) — the drawer's settings section, last in the centre
 * column (e5, "Où va chaque fonction": language, label modes, help, debug and
 * the Assistant are reached at the sheet's full height).
 *
 * It holds what the page's header holds and the phone's 56px header cannot:
 *   · the language, ONE segmented control (FR / EN; a third segment only when
 *     the page is in another language, so it can be left again) — no native
 *     <select>;
 *   · the label modes (the same node the page puts in its header);
 *   · Guide, Theory, About (and Debug, in development) — HeaderActions without
 *     its language and note-name controls;
 *   · the Assistant button.
 * Every control keeps its data-fn, exactly once.
 *
 * `reveal()` (through the ref) scrolls the section into view and moves the
 * focus to its heading: what the header's "Aide et réglages" button does.
 */
const LANGUAGES = ["fr", "en"];

const PhoneSettings = forwardRef(function PhoneSettings({ T, lang, setLang, headerProps, labelModes, assistant, fullscreen = null }, ref) {
  const sectionRef = useRef(null);
  const headingRef = useRef(null);

  useImperativeHandle(
    ref,
    () => ({
      reveal() {
        const section = sectionRef.current;
        if (section && typeof section.scrollIntoView === "function") section.scrollIntoView({ block: "start" });
        if (headingRef.current) headingRef.current.focus({ preventScroll: true });
      },
    }),
    []
  );

  const shown = LANGUAGES.includes(lang) ? LANGUAGES : [...LANGUAGES, lang];

  return (
    <section
      ref={sectionRef}
      className="proto-a__panel proto-a__phone-settings"
      data-s1="phone-settings"
      aria-labelledby="phone-settings-title"
    >
      <h2 id="phone-settings-title" ref={headingRef} className="proto-a__phone-settings-title" tabIndex={-1}>
        {T.phoneSettings}
      </h2>

      {setLang && (
        <div className="proto-a__phone-field">
          <span className="proto-a__muted" aria-hidden="true">{T.languageGroup}</span>
          <div className="proto-a__segments" role="group" aria-label={T.languageGroup} data-fn="nav.langue">
            {shown.map((code) => (
              <button
                key={code}
                type="button"
                lang={code}
                className={`proto-a__segment ${lang === code ? "is-active" : ""}`}
                aria-pressed={lang === code}
                data-lang={code}
                onClick={() => setLang(code)}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      )}

      {labelModes}

      {headerProps && (
        <div className="proto-a__phone-actions">
          <HeaderActions {...headerProps} showNotation={false} showLanguage={false} />
        </div>
      )}

      {fullscreen && <div className="proto-a__phone-fullscreen">{fullscreen}</div>}

      <div className="proto-a__phone-assistant">{assistant}</div>
    </section>
  );
});

export default PhoneSettings;
