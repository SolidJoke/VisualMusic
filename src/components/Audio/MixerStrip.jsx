import React from "react";
import InfoTooltip from "../Common/InfoTooltip";
import { translations } from "../../i18n/translations";

// VMU-258: `melodyLabel` names the « Mélodie » row's fader in the page's
// language (the other labels are the instruments' own names).
// VMU-172: `styleBalance` ({ on, toggle }, Studio only) adds the « Équilibre du
// style » button; `styleMixTxt` is its texts in the page's language.
export default function MixerStrip({ instrumentVolumes, handleInstrumentVolumeChange, isPlaying, melodyLabel = "Melody", styleBalance = null, styleMixTxt }) {
  const mix = styleMixTxt ?? translations.fr.styleMix;
  const instruments = [
    { id: "kick", label: "Kick" },
    { id: "snare", label: "Snare/Clap" },
    { id: "hat", label: "Hi-Hat" },
    { id: "bass", label: "Bass Synth" },
    { id: "melody", label: melodyLabel },
    { id: "piano", label: "Piano" },
    { id: "guitar", label: "Guitar" },
  ];

  return (
    <div
      className="dashboard-panel"
      style={{
        padding: "15px",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        backgroundColor: "var(--bg-panel)",
        borderRadius: "8px",
        border: `1px solid ${isPlaying ? "var(--color-success)" : "var(--border-default)"}`,
        boxSizing: "border-box",
        width: "100%",
        boxShadow: isPlaying ? "0 0 15px var(--lg-accent-glow)" : "none",
        transition: "all 0.3s",
      }}
    >
      <h3 style={{ margin: "0 0 10px 0", color: "var(--text-secondary)", fontSize: "16px" }}>🎚️ Mixer Volumes</h3>
      {styleBalance && (
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            data-testid="style-balance"
            className={`btn-premium${styleBalance.on ? " active" : ""}`}
            aria-pressed={styleBalance.on}
            onClick={styleBalance.toggle}
            style={{ minHeight: "var(--hit-min)", fontSize: "12px", padding: "4px 12px" }}
          >
            {mix.button}
          </button>
          <InfoTooltip text={mix.help} />
        </div>
      )}
      <div
        style={{
          display: "flex",
          gap: "15px",
          flexWrap: "wrap",
          justifyContent: "space-between",
        }}
      >
        {instruments.map((inst) => (
          <div
            key={inst.id}
            data-mixer-channel={inst.id}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              flex: "1 1 min-content",
              minWidth: "60px",
              backgroundColor: "var(--bg-overlay)",
              padding: "10px",
              borderRadius: "6px",
              border: "1px solid var(--border-muted)",
            }}
          >
            <div
              style={{
                height: "100px",
                display: "flex",
                justifyContent: "center",
                marginBottom: "10px",
              }}
            >
              <input
                type="range"
                orient="vertical"
                min="-60"
                max="10"
                // 0.5 dB (VMU-171): the HTML default of 1 could not hold a
                // default such as guitar -1.5, nor be dragged back to it.
                step="0.5"
                value={instrumentVolumes[inst.id]}
                onChange={(e) => handleInstrumentVolumeChange(inst.id, e.target.value)}
                className="premium-slider"
                style={{
                  WebkitAppearance: "slider-vertical",
                  cursor: "pointer",
                  width: "10px",
                  height: "100%",
                  '--value': `${((instrumentVolumes[inst.id] + 60) / 70) * 100}%`,
                  background: `linear-gradient(to top, var(--led-cyan) 0%, var(--led-cyan) ${((instrumentVolumes[inst.id] + 60) / 70) * 100}%, var(--border-default) ${((instrumentVolumes[inst.id] + 60) / 70) * 100}%, var(--border-default) 100%)`
                }}
              />
            </div>
            <span style={{ color: "var(--text-bright)", fontSize: "11px", fontWeight: "bold", textAlign: "center" }}>
              {inst.label}
            </span>
            <span style={{ color: "var(--text-faint)", fontSize: "10px" }}>
              {instrumentVolumes[inst.id]} dB
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
