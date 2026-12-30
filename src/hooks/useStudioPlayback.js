// @ts-check
import { useCallback } from "react";
import * as Tone from 'tone';
import { resolveNnsToChordType, getClosestInversionN, resolveChordSemitones, midiToNoteName } from "../core/theory";
import { playDictionaryNote } from "../audio/AudioEngine";
import { planArpeggio, arpeggioStepSeconds, ARPEGGIO_NOTE_VALUE } from "../audio/arpeggio";
import { rememberDictionaryVoice, stopDictionaryVoices } from "../audio/dictionaryVoices";
import { getGuitarFingering, getBassFingering } from "../core/fingeringLogic";
import { getInstrumentTuning, fingeringMapToAbsolutePitches } from "./playbackUtils";
import { applyShellVoicing } from "../core/voicingEngine";
import { chordPitches } from "../core/chainedChords";

/**
 * @param {Object} options
 * @param {'piano'|'guitar'|'bass'} options.playbackInstrument
 * @param {any} options.selectedRootStringGuitar
 * @param {any} options.selectedRootStringBass
 * @param {any} options.activeBrick
 * @param {number} [options.chordOctaveOffset]
 * @param {import("../core/timeline").TimelineDoc|null} [options.loopDoc] the
 *   loop the page shows: a chord clicked at a place of it sounds as it does
 *   there (VMU-274)
 * @param {Function} options.setCurrentAbsoluteNotes
 * @param {Function} options.setCurrentlyPlayingNotes
 * @param {Function} options.setClickedChord
 * @param {any} options.scheduler
 * @param {boolean} [options.useShellVoicings]
 * @param {number} [options.currentBpm] the tempo the arpeggio's steps follow;
 *   120 when the caller has no tempo yet.
 */
export function useStudioPlayback({
  playbackInstrument,
  selectedRootStringGuitar,
  selectedRootStringBass,
  activeBrick,
  chordOctaveOffset = 0,
  loopDoc = null,
  setCurrentAbsoluteNotes,
  setCurrentlyPlayingNotes,
  setClickedChord,
  scheduler,
  useShellVoicings = false,
  currentBpm = 120,
}) {
  // `placeInLoop`: the clicked chord's place in the loop (0 = the first), or
  // nothing for a chord that is not one of the loop's (the key's chords, a
  // preview): that one sounds in root position.
  const handleChordClick = useCallback(async (c, placeInLoop) => {
    await scheduler.ensureAudioReady();
    if (setClickedChord) setClickedChord(c);
    const rootVal = c.rootNote.value;
    const chordType = resolveNnsToChordType(c.nns);
    
    let absolutePitches = [];
    // VMU-180: what the neck flashes, tagged with its instrument and place so the
    // piano (which flashes every untagged pitch as its own) stays still. Stays
    // null when the notes do not come from a grip: they are then bare pitches.
    let flashedNotes = null;
    
    if (playbackInstrument === "guitar" || playbackInstrument === "bass") {
      // VMU-201 — the neck keeps its octave-0 shape whatever "Octave des
      // accords" says; the piano path below still follows the setting.
      const localFingering = (playbackInstrument === "guitar")
        ? getGuitarFingering(rootVal, chordType, selectedRootStringGuitar, 0)
        : getBassFingering(rootVal, chordType, selectedRootStringBass, 0);

      const fingeringMap = localFingering?.fingeringMap;
      
      if (fingeringMap) {
        const tuning = getInstrumentTuning(playbackInstrument, activeBrick);
        const reversedTuning = [...tuning].reverse();
        const grip = fingeringMapToAbsolutePitches(fingeringMap, reversedTuning, playbackInstrument);
        absolutePitches = grip.map(p => p.absoluteValue);
        if (grip.length > 0) flashedNotes = grip;
      }
    }

    if (absolutePitches.length === 0) {
      // VMU-274: a chord of the loop plays what the loop plays at its place —
      // if the chord there is still the clicked one.
      const placed = Number.isInteger(placeInLoop) ? loopDoc?.chords?.[placeInLoop] : null;
      if (placed && placed.rootPc === rootVal && placed.type === chordType) {
        absolutePitches = chordPitches(loopDoc, placeInLoop, chordOctaveOffset);
      } else {
        const isMinor = c.nns.includes("-");
        const isDim = c.nns.includes("°") || c.nns.includes("b5");
        let thirdInterval = isMinor || isDim ? 3 : 4;
        let fifthInterval = isDim ? 6 : 7;

        const chordData = resolveChordSemitones(chordType);
        const semitones = chordData ? chordData.semitones : [0, thirdInterval, fifthInterval];

        // With no previous notes: root position, at the octave chosen.
        absolutePitches = getClosestInversionN([], rootVal, semitones, chordOctaveOffset || 0);
      }
    }
    
    if (useShellVoicings && playbackInstrument === "piano") {
       // Only apply shell voicings for piano to avoid breaking guitar fingering maps
       // MIDI, like the pitches it filters — only its pitch class matters here.
       const baseMidiRoot = (4 + 1 + (chordOctaveOffset || 0)) * 12 + rootVal;
       absolutePitches = applyShellVoicing(absolutePitches, baseMidiRoot);
    }

    // Synth names are always scientific pitch in US spelling. Spelling them in
    // the UI notation sent "Do4" in EU mode, which Tone reads as NaN — silence.
    const notesToPlay = absolutePitches.map((n) => midiToNoteName(n));

    const currentToken = scheduler.startPlaybackSession();
    const scheduleTime = Tone.now() + 0.5;

    if (playbackInstrument === "bass") {
      // VMU-199 — the bass is monophonic: the drawn grip is played one note at
      // a time, lowest to highest, each lit while it sounds (the Dictionary's
      // scale mechanism). A second click takes back the notes the first one
      // had scheduled, or the mono synth would still sound them underneath.
      stopDictionaryVoices();
      const stepTime = arpeggioStepSeconds(currentBpm);
      for (const { note, time, clearAt } of planArpeggio(
        flashedNotes ?? absolutePitches,
        Tone.now(),
        stepTime,
      )) {
        const pitch = typeof note === "object" ? note.absoluteValue : note;
        rememberDictionaryVoice(
          playDictionaryNote("bass", midiToNoteName(pitch), ARPEGGIO_NOTE_VALUE, time)
        );
        Tone.getDraw().schedule(() => {
          if (scheduler.isCurrentSession(currentToken)) setCurrentlyPlayingNotes([note]);
        }, time);
        Tone.getDraw().schedule(() => {
          if (!scheduler.isCurrentSession(currentToken)) return;
          // VMU-203 hold: never blank the next note. The clear fires only while
          // THIS note is still the one shown, so a clear scheduled at the same
          // instant as the next note's light cannot erase it (whichever fires
          // first, the next note's light wins).
          setCurrentlyPlayingNotes((prev) =>
            Array.isArray(prev) && prev.length === 1 && prev[0] === note ? [] : prev
          );
        }, clearAt);
      }
    } else {
      playDictionaryNote(playbackInstrument, notesToPlay, "2n");
      setCurrentlyPlayingNotes(flashedNotes ?? absolutePitches);
      Tone.getDraw().schedule(() => {
        if (scheduler.isCurrentSession(currentToken)) setCurrentlyPlayingNotes([]);
      }, scheduleTime);
    }
    setCurrentAbsoluteNotes(absolutePitches);
  }, [
    playbackInstrument,
    selectedRootStringGuitar,
    selectedRootStringBass,
    activeBrick,
    chordOctaveOffset,
    loopDoc,
    setCurrentAbsoluteNotes,
    setCurrentlyPlayingNotes,
    setClickedChord,
    scheduler,
    currentBpm,
  ]);

  return { handleChordClick };
}
