// VMU-264 — the « Mélodie » row's note is lit on the necks, with its own mark.
//
// A note tagged "melody" (audio/playStep.js) lights exactly one cell of a neck
// that can sound it, as isPlayingMelody — never isPlaying (the chord fill) nor
// isPlayingOutside (the bass ring). Chord and bass lighting stay what
// loopNoteShapeNeck.test.js pins.
import { describe, it, expect } from 'vitest';
import { computeFretMetadata } from '../fretboardUtils';
import { getGuitarFingering, getBassFingering } from '../fingeringLogic';
import { TUNINGS } from '../tunings';
import { getAbsoluteNoteValue } from '../theory';
import { shapeCellsFromFingering } from '../loopNotePlace';

const neck = (tuningKey, fingering, instrument) => {
  const tuning = [...TUNINGS[tuningKey]].reverse();
  return { instrument, tuning, numFrets: 20, shapeCells: shapeCellsFromFingering(fingering, tuning) };
};
const GUITAR = neck('GUITAR_STANDARD', getGuitarFingering(0, 'chord_major', null, 0), 'guitar');
const BASS = neck('BASS_STANDARD', getBassFingering(0, 'chord_major', null, 0), 'bass');

function sweep({ instrument, tuning, numFrets, shapeCells }, notes) {
  const out = [];
  for (let stringIndex = 0; stringIndex < tuning.length; stringIndex++) {
    const openStringAbsValue = getAbsoluteNoteValue(tuning[stringIndex]);
    for (let fret = 0; fret <= numFrets; fret++) {
      const meta = computeFretMetadata({
        appMode: 'studio', dictType: null, activeNotes: [], fingering: null, scaleAnchor: null,
        activeBrick: null, rootValue: 0, targetValues: [], notation: 'us',
        contextualScaleAbsoluteValues: [], activePath: [], showFingering: false,
        showFingerNumbers: false, singlePlayContext: null,
        shapeCells, tuning, numFrets, instrument, stringIndex, fret, openStringAbsValue,
        currentlyPlayingNotes: notes,
      });
      out.push({ stringIndex, fret, ...meta });
    }
  }
  return out;
}
const cellsWith = (cells, key) => cells.filter((c) => c[key]).map(({ stringIndex, fret }) => ({ stringIndex, fret }));

describe('computeFretMetadata — a melody-tagged note', () => {
  it.each([72, 76, 79])('lights exactly one guitar cell (%i), as isPlayingMelody only', (pitch) => {
    const cells = sweep(GUITAR, [{ absoluteValue: pitch, instrument: 'melody' }]);
    expect(cellsWith(cells, 'isPlayingMelody')).toHaveLength(1);
    expect(cellsWith(cells, 'isPlaying')).toEqual([]);
    expect(cellsWith(cells, 'isPlayingOutside')).toEqual([]);
  });

  it('lights a bass-neck cell when the neck can sound the pitch (E2, 40)', () => {
    const cells = sweep(BASS, [{ absoluteValue: 40, instrument: 'melody' }]);
    expect(cellsWith(cells, 'isPlayingMelody')).toHaveLength(1);
    expect(cellsWith(cells, 'isPlaying')).toEqual([]);
  });

  it('lights nothing on the bass neck when the pitch is out of its range (octave 5)', () => {
    expect(cellsWith(sweep(BASS, [{ absoluteValue: 72, instrument: 'melody' }]), 'isPlayingMelody')).toEqual([]);
  });

  it('lights nothing when no shape is drawn', () => {
    const cells = sweep({ ...GUITAR, shapeCells: [] }, [{ absoluteValue: 72, instrument: 'melody' }]);
    expect(cellsWith(cells, 'isPlayingMelody')).toEqual([]);
  });

  it('leaves chord and bass lighting unchanged next to a melody note', () => {
    const bassNote = { absoluteValue: 36, instrument: 'bass', nearShape: true };
    const alone = sweep(BASS, [bassNote]);
    const withMelody = sweep(BASS, [bassNote, { absoluteValue: 72, instrument: 'melody' }]);
    expect(cellsWith(withMelody, 'isPlaying')).toEqual(cellsWith(alone, 'isPlaying'));
    expect(cellsWith(withMelody, 'isPlayingOutside')).toEqual(cellsWith(alone, 'isPlayingOutside'));
    expect(cellsWith(alone, 'isPlaying')).toHaveLength(1);
  });
});
