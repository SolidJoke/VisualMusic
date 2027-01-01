import React from 'react';
import MixerPanel from './MixerPanel';
import LcdScreen from '../Common/LcdScreen';
import CustomSelect from '../Common/CustomSelect';

const PlaybackPanel = ({
  appMode,
  isPlaying,
  masterVolume,
  setMasterVolume,
  currentBpm,
  instrumentVolumes,
  handleInstrumentVolumeChange,
  // VMU-172: { on, toggle } in the Studio, null in the Dictionary.
  styleBalance,
  displayMode,
  setDisplayMode,
  fretboardZone,
  setFretboardZone,
  txt,
  // VMU-216: A′ reaches the master volume directly (the transport's
  // son.volume-general), so its Instruments & Audio window omits this
  // duplicate. The classic page still shows it (default false).
  omitDirect = false
}) => {
  return (
    <div className="layout-col layout-right playback-panel-container">
      {/* Mode selector and play button moved to Sidebar fixed header */}

      <div className={`module-body playback-controls${isPlaying ? " is-playing" : ""}`}>

        {!omitDirect && (
        <div className="sliders-group" data-testid="select-master-volume">
          <div className="slider-item">
            <LcdScreen title={`${txt.masterVol} (dB)`}>
              {masterVolume}
            </LcdScreen>
            <input
              type="range"
              min="-40"
              max="0"
              value={masterVolume}
              // A number, as A′'s transport sends it (A′-ACCÈS shares this
              // state): the string a range input hands over made the fill
              // below ("-20" + 40) / 40 * 100 = -5100% after the first move.
              onChange={(e) => setMasterVolume(Number(e.target.value))}
              className="premium-slider"
              style={{ '--value': `${((masterVolume + 40) / 40) * 100}%` }}
            />
          </div>
        </div>
        )}
      </div>

      <MixerPanel
        instrumentVolumes={instrumentVolumes}
        handleInstrumentVolumeChange={handleInstrumentVolumeChange}
        styleBalance={styleBalance}
        masterVolume={masterVolume}
        setMasterVolume={setMasterVolume}
        txt={txt}
        isPlaying={isPlaying}
      />

      <div className="glass-panel secondary-controls">
        {appMode === "studio" && (
          <div className="controls-group">
            <button
              onClick={() => setDisplayMode("chord")}
              className={`btn-premium ${displayMode === "chord" ? " active" : ""}`}
            >
              {txt.chord}
            </button>
            <button
              onClick={() => setDisplayMode("scale")}
              className={`btn-premium ${displayMode === "scale" ? " active" : ""}`}
            >
              {txt.scale}
            </button>
          </div>
        )}

        {/* VMU-112: "Tout afficher / Mode Focus" removed — replaced by
            per-section folding in InstrumentView. The guitar-position
            selector below no longer depends on it and shows in both
            app modes. */}

        <div className="select-group">
          <span className="section-label">
            {txt.guitarPos}
          </span>
          <CustomSelect
            value={fretboardZone}
            onChange={(val) => setFretboardZone(val)}
            options={[
              { value: "all", label: txt.posAll },
              { value: "open", label: txt.posOpen },
              { value: "mid", label: txt.posMid },
              { value: "high", label: txt.posHigh },
            ]}
          />
        </div>
      </div>
    </div>
  );
};

export default PlaybackPanel;
