// VMU-200 — the piano flashes only its own notes during the Studio loop.
//
// The loop now publishes chord notes tagged "piano" and melodic notes tagged
// "bass" (audio/playStep.js). PianoKeyboard already ignores a note tagged with
// another instrument; this pins that a bass-tagged loop note leaves every key
// quiet while a piano-tagged chord note still flashes its key.
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { AppProvider } from '../../../context/AppContext';
import { MusicEngineProvider } from '../../../context/MusicEngineContext';
import PianoKeyboard from '../PianoKeyboard';

afterEach(cleanup);

function Harness({ notes, orientation = 'vertical', piano = [], targets = [] }) {
  const value = {
    realizationsByInstrument: { piano },
    targetValuesByInstrument: { piano: targets },
    currentRootValue: 0,
    autoPlayNote: () => {},
    currentlyPlayingNotes: notes,
    contextualScaleAbsoluteValues: [],
    dictType: null,
    appMode: 'studio',
    showFingering: true,
    showFingerNumbers: false,
    fretboardZone: 'all',
    lastClickedContext: null,
    singlePlayContext: null,
    scaleAnchor: null,
  };
  return (
    <AppProvider>
      <MusicEngineProvider value={value}>
        <PianoKeyboard orientation={orientation} />
      </MusicEngineProvider>
    </AppProvider>
  );
}

const keysFlashed = (container) =>
  [...container.querySelectorAll('.piano-key.is-playing')].map((k) => Number(k.getAttribute('data-abs')));

describe('PianoKeyboard — a loop note of another instrument does not flash a key', () => {
  it('a bass-tagged melodic note (nearShape) leaves the piano quiet', () => {
    const { container } = render(<Harness notes={[{ absoluteValue: 36, instrument: 'bass', nearShape: true }]} />);
    expect(keysFlashed(container)).toEqual([]);
  });

  it('a guitar-tagged chord note (nearShape) leaves the piano quiet too', () => {
    // VMU-209 — the loop's chord notes are guitar-tagged when the guitar is
    // chosen; the piano must not flash the other instrument's chord.
    const { container } = render(<Harness notes={[{ absoluteValue: 60, instrument: 'guitar', nearShape: true }]} />);
    expect(keysFlashed(container)).toEqual([]);
  });

  it('a piano-tagged chord note flashes its own key', () => {
    const { container } = render(<Harness notes={[{ absoluteValue: 60, instrument: 'piano' }]} />);
    expect(keysFlashed(container)).toEqual([60]);
  });
});

describe('PianoKeyboard — VMU-264: the « Mélodie » row\'s note has its own mark', () => {
  it('a melody-tagged note marks its key is-playing-melody, not is-playing', () => {
    const { container } = render(<Harness notes={[{ absoluteValue: 72, instrument: 'melody' }]} />);
    const marked = [...container.querySelectorAll('.piano-key.is-playing-melody')].map((k) => Number(k.getAttribute('data-abs')));
    expect(marked).toEqual([72]);
    expect(keysFlashed(container)).toEqual([]);
  });

  it('chord and melody together: the chord key keeps is-playing, the melody key its own class', () => {
    const { container } = render(<Harness notes={[{ absoluteValue: 60, instrument: 'piano' }, { absoluteValue: 72, instrument: 'melody' }]} />);
    expect(keysFlashed(container)).toEqual([60]);
    expect(container.querySelectorAll('.piano-key.is-playing-melody')).toHaveLength(1);
  });

  it('the horizontal keyboard marks it too (no crash, one key)', () => {
    const { container } = render(<Harness orientation="horizontal" notes={[{ absoluteValue: 72, instrument: 'melody' }]} />);
    expect(container.querySelectorAll('.piano-key.is-playing-melody')).toHaveLength(1);
  });

  it('a key that is both a target note and the melody note shows both marks', () => {
    // C5 (72) is a target (pitch class 0) and lies in the shape: role-target
    // (dashed outline, in CSS) AND is-playing-melody (diamond, in CSS) at once.
    const { container } = render(
      <Harness notes={[{ absoluteValue: 72, instrument: 'melody' }]} piano={[{ absoluteValue: 72, value: 0, order: '1' }]} targets={[0]} />,
    );
    const key = container.querySelector('.piano-key[data-abs="72"]');
    expect(key.classList.contains('role-target')).toBe(true);
    expect(key.classList.contains('is-playing-melody')).toBe(true);
  });
});
