import React, { useState } from 'react';
import PianoRoll from "../Sequencer/PianoRoll";
import DAWHelper from "../Sequencer/DAWHelper";
import ChanceBar from "../Sequencer/ChanceBar";
import GrooveBar from "../Sequencer/GrooveBar";
import VaryBar from "../Sequencer/VaryBar";
import BassLane from "../../prototype/BassLane";
import MelodyLane from "../../prototype/MelodyLane";
import { swingOffsetSteps } from "../../core/groove";
import { translations } from "../../i18n/translations";
import { formatSeed } from "../../core/random";
import ExportMidi from "./ExportMidi";
import { DRUM_ROLES, MELODIC_ROLES, describeChord, loopSteps, measurePattern } from "../../core/timeline";
import { cellChoices, noteName } from "../../core/melodyWrite";
import { measureChords } from "../../core/phraseContinue";
import { MELODY_ROW_ID } from "../../core/melodyRow";
import { getChordTargetNotes } from "../../core/targetNotes";
import { useAppContext } from '../../context/AppContext';
import { usePlaybackContext } from '../../context/PlaybackContext';
import WordHelp from "../Common/WordHelp";

/**
 * The Studio's sequencer: the rows of the timeline document (T3) the loop
 * plays, over its window, and their MIDI export.
 *
 * `timeline` is useStudioMode's document (core/timeline.js).
 *
 * `tight` (VMU-127, the A′ page): the spacing around and between the three
 * rolls is tightened (12px paddings instead of 20, 16px between sections
 * instead of 30, no bottom margin), giving back the height of the chord row
 * A′ puts above the rolls — at 3840 x 2045 the Studio fitted the window with
 * about 6px to spare. The classic page keeps its spacing.
 *
 * `chance` (VMU-221, the Studio's A′ page; absent elsewhere = no chance
 * controls): { settings, dropped, active, onCycle, onDensity, onNewVersion } —
 * useStudioMode's chance state and writers (core/chance.js). The "Chance" mode
 * (touching a cell sets its chance) is the panel's own, not a state of the loop.
 *
 * `exportMidi` (VMU-228): the one "Exporter MIDI" button of the CLASSIC page,
 * drawn in the drum machine's header — { documentFor, hasVariationB, playing,
 * windowMeasures, octaveOffset } (useStudioMode, via AppDesktop). The three
 * buttons that stood in each sequencer's header are gone: a file per track
 * and per variation comes from the one panel (ExportMidi.jsx). A′ draws that
 * same button in its transport instead and leaves this absent.
 *
 * `groove` (VMU-223, the A′ page; absent = no swing / humanisation controls):
 * { swing, humanize, onSwing, onHumanize, onBegin, onEnd } — useStudioMode's two
 * settings (core/groove.js). Their controls sit in the drum machine's header
 * (so on the phone they are in the drawer with the sequencer); each roll shows
 * the swing by drawing its odd cells late, and says what is set in its bar.
 *
 * `vary` (VMU-222, the A-prime page; absent = no loop tools): { amount, track,
 * tracks, steps, onAmount, onToggle, onTrack, onShift, onDouble, onFreeze,
 * onBegin, onEnd } — useStudioMode's Varier, Décaler, Doubler and Figer. The
 * tools are one button in the drum machine's header; `steps` (trackId ->
 * absolute steps) are the cells Varier changed, marked in the rolls.
 *
 * `bassline` (VMU-244b, the A-prime page; absent = no generator): { settings,
 * onChange, onFamily, onFreeze, onBegin, onEnd } — useStudioMode's « Basse
 * électro ». One button in the melodic sequencer's header opens the module.
 *
 * `melody` (VMU-225, the A-prime page; absent = no proposal): { settings,
 * circle, onChange, onToggle, onNewVersion, onFreeze } — useStudioMode's
 * « Proposer une mélodie » for the « Mélodie » row, beside « Basse électro ».
 * VMU-130: `melody.write` ({ onChoose(step, pitch), onHear(step) }, absent =
 * no writing) makes each cell of the row open its note picker (PianoRoll
 * `write`), the notes worked out here from the document the roll shows.
 *
 * `mute` (VMU-250, the Studio only; absent = no buttons): { T, section, muted,
 * onMute(trackId), onSolo(trackId) } — the M / S buttons of every row, which
 * act on the section being edited. The row heard alone (`soloId`) is worked
 * out here from the rows and the mask.
 *
 * `dawFoldable` (VMU-258, A′'s wide page): the DAW helper starts folded, to
 * make room for the « Mélodie » row. `dawOpenAtStart` (VMU-262, 3840px and up,
 * where the Math & Rythmes band stands beside the grids): it starts open again,
 * in the height the band no longer takes; the fold stays.
 *
 * `melodySheet` (VMU-261, the upright phone): the note picker of a « Mélodie »
 * cell is a bottom sheet of the drawer, not a popover by the cell.
 */
const SequencerPanel = ({
  timeline,
  currentStep,
  currentBpm,
  activeBrick,
  viewRequest = 0,
  tight = false,
  chance = null,
  groove = null,
  vary = null,
  bassline = null,
  melody = null,
  exportMidi = null,
  mute = null,
  dawFoldable = false,
  dawOpenAtStart = false,
  melodySheet = false,
}) => {
  const [chanceMode, setChanceMode] = useState(false);
  const sectionGap = tight ? "16px" : "30px";
  const { lang, txt, notation, state } = useAppContext();
  const targetNotesPreset = state?.targetNotesPreset ?? "off";
  const { isPlaying, togglePlayback, handleBpmChange } = usePlaybackContext();

  const C = txt?.chance ?? translations.fr.chance;
  const rollChance = chance
    ? { T: C, settings: chance.settings, dropped: chance.dropped, mode: chanceMode, onCycle: chance.onCycle, onDensity: chance.onDensity }
    : null;

  // VMU-222: what each roll marks of Varier.
  const V = txt?.vary ?? translations.fr.vary;
  const rollVary = vary ? { T: V, steps: vary.steps } : null;

  // VMU-223: what each roll shows of the groove.
  const G = txt?.groove ?? translations.fr.groove;
  const B = txt?.bassline ?? translations.fr.bassline;
  // VMU-273: the advice of the melody panel and of a cell's sheet.
  const tips = txt?.composeTips ?? translations.fr.composeTips;
  const rollGroove = groove
    ? {
        swingShift: swingOffsetSteps(1, groove.swing),
        note: [
          groove.swing > 50 ? `${G.swing} ${groove.swing} %` : "",
          groove.humanize > 0 ? `${G.humanize} ${groove.humanize} %` : "",
        ].filter(Boolean).join(" · "),
      }
    : null;

  const rows = timeline ? timeline.tracks : [];
  const drumRows = rows.filter((track) => DRUM_ROLES.includes(track.role));
  const chordRows = rows.filter((track) => track.role === "chordHits");
  const melodicRows = rows.filter((track) => MELODIC_ROLES.includes(track.role));
  // VMU-258: the « Mélodie » row (core/melodyRow.js) shows its name in the page's language.
  const melodicRollRows = melodicRows.map((track) =>
    track.id === MELODY_ROW_ID ? { ...track, label: txt?.melodyRow ?? translations.fr.melodyRow } : track,
  );
  const totalSteps = timeline ? loopSteps(timeline) : 0;

  // VMU-250: M / S in each row's header. The solo row is the only one heard.
  const soloId = mute
    ? (rows.length > 1 && rows.filter((track) => !mute.muted.includes(track.id)).length === 1
        ? rows.find((track) => !mute.muted.includes(track.id))?.id ?? null
        : null)
    : null;
  const rollMute = mute ? { ...mute, soloId } : null;

  // VMU-130: the « Mélodie » row written by hand, cell by cell.
  const rollWrite = melody?.write && timeline
    ? {
        trackId: MELODY_ROW_ID,
        T: { ...(txt?.melodyWrite ?? translations.fr.melodyWrite), singCell: tips.singCell },
        notation,
        playing: isPlaying,
        sheet: melodySheet,
        muted: Boolean(mute?.muted.includes(MELODY_ROW_ID)),
        describe: (/** @type {number} */ step) => {
          const choices = cellChoices(timeline, step);
          const names = choices ? describeChord(timeline.key, choices.chord) : null;
          // VMU-260: the « Notes à viser » of the chord over the cell, from the same core
          // function the instruments' marks use (« Aucune » = none).
          const targets = choices ? getChordTargetNotes(choices.chord.rootPc, choices.chord.type, targetNotesPreset) : [];
          return { choices, chordName: names ? (notation === "us" ? names.chordNameUS : names.chordNameEU) : "", targets };
        },
        onChoose: melody.write.onChoose,
        onHear: melody.write.onHear,
      }
    : null;

  return (
    <div
      className="module-body"
      style={{
        width: "100%",
        marginBottom: tight ? 0 : "30px",
        padding: tight ? "12px 20px" : "20px",
        boxSizing: "border-box",
      }}
    >
      <div className="sequencer-mobile-controls" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px", flexWrap: "wrap", gap: "15px", background: "var(--surface-sunken)", padding: "10px", borderRadius: "8px" }}>
        <button 
          className={`btn-premium ${isPlaying ? 'active' : ''}`}
          onClick={togglePlayback}
          style={{ flex: 1, minWidth: "120px" }}
        >
          {isPlaying ? "⏸ Pause" : "▶ Play"}
        </button>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: "120px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "5px" }}>
            <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>BPM</span>
            <span style={{ fontSize: "12px", color: "var(--text-primary)", fontWeight: "bold" }}>{currentBpm}</span>
          </div>
          <input 
            type="range" 
            min="60" 
            max="200" 
            value={currentBpm} 
            onChange={(e) => handleBpmChange(Number(e.target.value))}
            style={{ width: "100%" }}
          />
        </div>
      </div>

      <div className={`module-header${chance || groove || vary ? " module-header--chance" : ""}`}>
        <span className="proto-a__with-help">
          {txt.drumMachine}
          <WordHelp word="kit" txt={txt} />
        </span>
        {groove && (
          <GrooveBar
            T={G}
            swing={groove.swing}
            humanize={groove.humanize}
            onSwing={groove.onSwing}
            onHumanize={groove.onHumanize}
            onBegin={groove.onBegin}
            onEnd={groove.onEnd}
          />
        )}
        {vary && (
          <VaryBar
            T={V}
            amount={vary.amount}
            track={vary.track}
            tracks={vary.tracks}
            onAmount={vary.onAmount}
            onToggle={vary.onToggle}
            onTrack={vary.onTrack}
            onShift={vary.onShift}
            onDouble={vary.onDouble}
            onFreeze={vary.onFreeze}
            onBegin={vary.onBegin}
            onEnd={vary.onEnd}
          />
        )}
        {chance && (
          <ChanceBar
            T={C}
            mode={chanceMode}
            onMode={setChanceMode}
            seed={formatSeed(chance.settings.seed)}
            canVary={chance.active || (groove?.humanize ?? 0) > 0 || (vary?.amount ?? 0) > 0}
            onNewVersion={chance.onNewVersion}
          />
        )}
        {exportMidi && (
          <ExportMidi
            T={txt?.exportMidi ?? translations.fr.exportMidi}
            lang={lang}
            bpm={currentBpm}
            styleName={activeBrick?.name?.[lang] || activeBrick?.name?.en || ""}
            {...exportMidi}
          />
        )}
      </div>
      <div className="scrollable-instrument">
        <PianoRoll
          tracks={drumRows}
          totalSteps={totalSteps}
          currentStep={currentStep}
          viewRequest={viewRequest}
          chance={rollChance}
          groove={rollGroove}
          vary={rollVary}
          mute={rollMute}
        />
      </div>

      <div className="module-header" style={{ marginTop: sectionGap }}>
        <span>{txt.harmonicSeq || translations.fr.harmonicSeq}</span>
      </div>
      <div className="scrollable-instrument">
        <PianoRoll
          tracks={chordRows}
          totalSteps={totalSteps}
          currentStep={currentStep}
          viewRequest={viewRequest}
          // VMU-224: an arpeggiated row has the chances and Varier's marks too.
          chance={chordRows.some((track) => track.arpeggiated) ? rollChance : null}
          vary={chordRows.some((track) => track.arpeggiated) ? rollVary : null}
          groove={rollGroove}
          mute={rollMute}
        />
      </div>

      <div className={`module-header${bassline || melody ? " module-header--chance" : ""}`} style={{ marginTop: sectionGap }}>
        <span>{txt.melodicSeq}</span>
        {bassline && (
          <BassLane
            T={B}
            settings={bassline.settings}
            onChange={bassline.onChange}
            onFamily={bassline.onFamily}
            onFreeze={bassline.onFreeze}
            onBegin={bassline.onBegin}
            onEnd={bassline.onEnd}
            sheetT={txt?.td3Sheet ?? translations.fr.td3Sheet}
            sheet={bassline.sheet}
          />
        )}
        {melody && (
          <MelodyLane
            T={{ ...(txt?.melodyLane ?? translations.fr.melodyLane), ownIdea: tips.ownIdea, sing: tips.sing }}
            settings={melody.settings}
            circle={melody.circle}
            onChange={melody.onChange}
            onToggle={melody.onToggle}
            onNewVersion={melody.onNewVersion}
            onFreeze={melody.onFreeze}
            continuation={
              melody.continuation && timeline
                ? {
                    T: txt?.continuePhrase ?? translations.fr.continuePhrase,
                    preview: melody.continuation.preview,
                    apply: melody.continuation.apply,
                    bars: timeline.lengthMeasures,
                    chordsAt: (/** @type {number} */ bar) =>
                      measureChords(timeline, bar)
                        .map((chord) => {
                          const names = describeChord(timeline.key, chord);
                          return notation === "us" ? names.chordNameUS : names.chordNameEU;
                        })
                        .join(" "),
                    noteName: (/** @type {number} */ midi) => noteName(midi % 12, notation),
                  }
                : null
            }
          />
        )}
      </div>
      <div className="scrollable-instrument">
        <PianoRoll
          tracks={melodicRollRows}
          totalSteps={totalSteps}
          currentStep={currentStep}
          viewRequest={viewRequest}
          chance={rollChance}
          groove={rollGroove}
          vary={rollVary}
          mute={rollMute}
          write={rollWrite}
        />
      </div>
      {/* The DAW helper still describes each row one measure at a time: the
          first one. Every row the Studio fills today repeats it (a style or
          an override copies one measure into all of them). */}
      <DAWHelper
        drumTracks={drumRows.map((track) => measurePattern(track, 0))}
        // VMU-258: the « Mélodie » row is described once something is in it.
        melodyTracks={melodicRows
          .filter((track) => track.id !== MELODY_ROW_ID || track.steps.some(Boolean))
          .map((track) => measurePattern(track, 0))}
        bpm={currentBpm}
        genreName={activeBrick.name?.[lang] || activeBrick.name?.en || ""}
        lang={lang}
        timeline={timeline}
        notation={notation}
        foldable={dawFoldable}
        defaultOpen={dawOpenAtStart}
      />
    </div>
  );
};

export default SequencerPanel;
