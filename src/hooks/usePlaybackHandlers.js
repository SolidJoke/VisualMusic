// @ts-check
import { useAudioScheduler } from "./useAudioScheduler";
import { useDictionaryPlayback } from "./useDictionaryPlayback";
import { useStudioPlayback } from "./useStudioPlayback";
import { useFretboardPlayback } from "./useFretboardPlayback";

/**
 * @param {Object} options
 * @param {boolean} options.isAudioReady
 * @param {Function} options.setIsAudioReady
 * @param {number} options.masterVolume
 * @param {number} options.currentBpm
 * @param {any[]} options.activeNotes
 * @param {{piano: any[], guitar: any[], bass: any[]}} options.realizationsByInstrument
 *   what each instrument plays for the current Dictionary selection; the
 *   instrument play buttons read it, so they need not wait for a render
 * @param {string} options.appMode
 * @param {Function} options.setCurrentAbsoluteNotes
 * @param {Function} options.setCurrentlyPlayingNotes
 * @param {Function} options.setContextualScaleAbsoluteValues
 * @param {any} options.lastClickedContext
 * @param {Function} options.setLastClickedContext
 * @param {Function} options.setSinglePlayContext
 * @param {any} options.dictRoot
 * @param {string} options.dictType
 * @param {'piano'|'guitar'|'bass'} options.playbackInstrument
 * @param {Function} options.setPlaybackInstrument
 * @param {any} options.guitarFingering
 * @param {any} options.bassFingering
 * @param {any} options.activeBrick
 * @param {Function} options.setClickedChord
 * @param {number} options.chordOctaveOffset
 * @param {import("../core/timeline").TimelineDoc|null} [options.loopDoc] the loop the page shows (VMU-274)
 * @param {any} options.selectedRootStringGuitar
 * @param {any} options.selectedRootStringBass
 * @param {Function} options.setScaleAnchor
 * @param {any} options.scaleAnchor
 * @param {number} [options.dictOctave]
 * @param {boolean} [options.useShellVoicings]
 */
export function usePlaybackHandlers({
  isAudioReady,
  setIsAudioReady,
  masterVolume,
  currentBpm,
  activeNotes,
  realizationsByInstrument,
  appMode,
  setCurrentAbsoluteNotes,
  setCurrentlyPlayingNotes,
  setContextualScaleAbsoluteValues,
  lastClickedContext,
  setLastClickedContext,
  setSinglePlayContext,
  dictRoot,
  dictType,
  playbackInstrument,
  setPlaybackInstrument,
  guitarFingering,
  bassFingering,
  activeBrick,
  setClickedChord,
  chordOctaveOffset,
  loopDoc = null,
  selectedRootStringGuitar,
  selectedRootStringBass,
  setScaleAnchor,
  scaleAnchor,
  dictOctave = 0,
  useShellVoicings = false
}) {
  const scheduler = useAudioScheduler({
    isAudioReady,
    setIsAudioReady,
    masterVolume,
  });

  const { playDictionaryAudio, playInstrument } = useDictionaryPlayback({
    dictRoot,
    dictType,
    dictOctave,
    playbackInstrument,
    setPlaybackInstrument,
    guitarFingering,
    bassFingering,
    activeBrick,
    realizationsByInstrument,
    currentBpm,
    lastClickedContext,
    setCurrentlyPlayingNotes,
    scheduler,
  });

  const { handleChordClick } = useStudioPlayback({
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
    useShellVoicings,
    currentBpm
  });

  const { playSingleNote, autoPlayNote } = useFretboardPlayback({
    playbackInstrument,
    setPlaybackInstrument,
    appMode,
    dictRoot,
    dictType,
    activeNotes,
    guitarFingering,
    bassFingering,
    activeBrick,
    currentBpm,
    lastClickedContext,
    setCurrentlyPlayingNotes,
    setContextualScaleAbsoluteValues,
    setLastClickedContext,
    setSinglePlayContext,
    setScaleAnchor,
    scheduler,
  });

  return {
    handleChordClick,
    playDictionaryAudio,
    playInstrument,
    playSingleNote,
    autoPlayNote,
    ensureAudioReady: scheduler.ensureAudioReady,
  };
}
