import React, { useEffect, useRef, useState } from 'react';
import './DAWHelper.css';
import WordHelp from '../Common/WordHelp';
import { translations } from '../../i18n/translations';
import { NOTES, toRoman } from '../../core/theory';
import { chordsInWindow, describeChord } from '../../core/timeline';
import { pitchDisplayLabel } from '../../audio/degreePitch';

/**
 * DAWHelper — Textual description of the current pattern for DAW reproduction.
 *
 * Reads drum and melody tracks and generates a human-readable summary
 * that a user can use to recreate the pattern in their DAW.
 *
 * Props:
 * - drumTracks: Array of { name, activeSteps, lowVelocitySteps? } — one measure of each drum row
 * - melodyTracks: Array of { name, activeSteps, lowVelocitySteps?, pitchSteps? } — one measure of each melodic row
 * - bpm: number
 * - genreName: string
 * - lang: 'fr' | 'en' | 'pt' | 'zh'
 * - timeline: the timeline document the loop plays (core/timeline.js, T3) — its chords, in its key
 * - notation: 'eu' | 'us' — which chord-name notation to display (AppContext, VMU-100)
 * - foldable: (VMU-258) the title becomes a button and the help starts folded —
 *   one click opens it. A′'s wide page (>= 1648px) asks for it, to make room
 *   for the « Mélodie » row; everywhere else it is open, as before. Not kept
 *   across a reload (nothing of it was ever stored).
 * - defaultOpen: (VMU-262) with `foldable`, starts open (3840px and up).
 */
export default function DAWHelper({ drumTracks = [], melodyTracks = [], bpm, genreName, lang = 'fr', timeline = null, notation = 'eu', foldable = false, defaultOpen = false }) {
    const labels = LABELS[lang] || LABELS.fr;
    const [open, setOpen] = useState(!foldable || defaultOpen);
    const shown = !foldable || open;

    // VMU-131 — one entry per chord the loop plays, in order. T3: the chords
    // of the timeline's window, as the document lays them out — the same
    // chordAt the chord and bass rows follow during playback (dispatch.js),
    // shown with the document's describeChord — never a second calculation.
    const measureChords = timeline
        ? chordsInWindow(timeline).map(({ chord }) => describeChord(timeline.key, chord))
        : [];

    // VMU-217 — "Copy the progression": one line a user pastes in a DAW note
    // or a chat, in the notation the chord row shows.
    const progressionLine = formatProgressionLine({ key: timeline?.key, bpm, chords: measureChords, notation });
    const [copyState, setCopyState] = useState('idle'); // 'idle' | 'copied' | 'failed'
    const resetTimer = useRef(null);
    useEffect(() => () => clearTimeout(resetTimer.current), []);
    const copyProgression = async () => {
        let next = 'copied';
        try {
            await navigator.clipboard.writeText(progressionLine);
        } catch {
            next = 'failed';
        }
        setCopyState(next);
        clearTimeout(resetTimer.current);
        resetTimer.current = setTimeout(() => setCopyState('idle'), 2000);
    };

    return (
        <div className={`daw-helper${shown ? '' : ' daw-helper--folded'}`} data-testid="daw-helper">
            <div className="daw-helper__head">
            {foldable ? (
                <button
                    type="button"
                    className="daw-helper__title daw-helper__toggle"
                    data-testid="daw-helper-toggle"
                    aria-expanded={open}
                    onClick={() => setOpen((o) => !o)}
                >
                    <span aria-hidden="true">{open ? '▾' : '▸'}</span> {labels.title}
                </button>
            ) : (
                <div className="daw-helper__title">
                    {labels.title}
                </div>
            )}
            <WordHelp word="daw" txt={translations[lang]} />
            </div>
            {shown && (<>

            {/* Chord-per-measure row (VMU-131) */}
            {measureChords.length > 0 && (
                <div className="daw-helper__chords" data-testid="daw-helper-chords">
                    {measureChords.map((chord, i) => (
                        <span key={`c-${i}`} className="daw-helper__chord">
                            <span className="daw-helper__chord-degree">{toRoman(chord.nns)}</span>{' '}
                            <span className="daw-helper__chord-name">
                                {notation === 'us' ? chord.chordNameUS : chord.chordNameEU}
                            </span>
                        </span>
                    ))}
                </div>
            )}
            {measureChords.length > 0 && (
                <button
                    type="button"
                    className="daw-helper__copy"
                    data-testid="daw-helper-copy"
                    onClick={copyProgression}
                    aria-live="polite"
                >
                    {copyState === 'copied' ? labels.copied : copyState === 'failed' ? labels.copyFailed : labels.copy}
                </button>
            )}

            {/* Drum tracks */}
            {drumTracks.map((track, i) => (
                <div key={`d-${i}`} className="daw-helper__line">
                    <span className="daw-helper__icon">🥁</span>
                    <span className="daw-helper__text">
                        <strong>{track.name}</strong>:{' '}
                        {labels.steps} {formatSteps(track.activeSteps)}
                        {track.lowVelocitySteps?.length > 0 && (
                            <span className="daw-helper__ghost">
                                {' '}— {labels.ghost}: {formatSteps(track.lowVelocitySteps)}
                            </span>
                        )}
                        {' '}({describePattern(track.name, track.activeSteps, labels.rhythm)})
                    </span>
                </div>
            ))}

            {/* Melody tracks */}
            {melodyTracks.map((track, i) => (
                <div key={`m-${i}`} className="daw-helper__line">
                    <span className="daw-helper__icon">🎹</span>
                    <span className="daw-helper__text">
                        <strong>{track.name}</strong>:{' '}
                        {labels.steps} {formatSteps(track.activeSteps)}
                        {track.lowVelocitySteps?.length > 0 && (
                            <span className="daw-helper__ghost">
                                {' '}— {labels.ghost}: {formatSteps(track.lowVelocitySteps)}
                            </span>
                        )}
                        {track.pitchSteps && (
                            <span>
                                {' '}— {labels.pitches}: {formatPitchSteps(track.pitchSteps, track.activeSteps)}
                            </span>
                        )}
                    </span>
                </div>
            ))}

            {/* Pitch Explanation Tip */}
            {(melodyTracks.some(t => t.pitchSteps)) && (
                <div className="daw-helper__tip">
                    {labels.pitchInfo}
                </div>
            )}

            {/* Meta info */}
            <div className="daw-helper__meta">
                ⏱️ {bpm} BPM | 🎵 {genreName} | 📐 16 {labels.steps16th}
            </div>
            </>)}
        </div>
    );
}

// ─── Helpers ─────────────────────────────────────────────────────────

/** "Sol · 130 bpm · Am7 – D7 – Gmaj7 – Gmaj7": key, tempo, then the chords the row above shows. */
function formatProgressionLine({ key, bpm, chords, notation }) {
    const tonic = key ? NOTES.find((note) => note.value === key.rootValue) : null;
    const names = chords.map((chord) => (notation === 'us' ? chord.chordNameUS : chord.chordNameEU));
    return [tonic && (notation === 'us' ? tonic.us : tonic.eu), `${bpm} bpm`, names.join(' – ')]
        .filter(Boolean)
        .join(' · ');
}

/** Format step indices as 1-based human-readable list */
function formatSteps(steps) {
    return steps.map(s => s + 1).join(', ');
}

/** Format pitchSteps as "step:interval" pairs */
function formatPitchSteps(pitchSteps, activeSteps) {
    return activeSteps
        .filter(s => pitchSteps[s])
        .map(s => `${s + 1}:${pitchDisplayLabel(pitchSteps[s])}`)
        .join(', ');
}

/**
 * Name a drum row's rhythm from the steps it plays (VMU-279), never from their
 * number alone: a name is given only to the exact figure, anything else is
 * counted.
 */
function describePattern(name, steps, rhythm) {
    const n = name.toLowerCase();
    const is = (...figure) => arraysEqual(steps, figure);

    if (n.includes('kick')) {
        if (is(0, 4, 8, 12)) return rhythm.fourOnFloor;
        if (is(0, 8)) return rhythm.beats13;
    } else if (n.includes('snare') || n.includes('clap')) {
        if (is(4, 12)) return rhythm.backbeat;
        if (is(8)) return rhythm.halftime;
    } else if (n.includes('hat')) {
        if (steps.length === 16) return rhythm.sixteenths;
        if (is(0, 2, 4, 6, 8, 10, 12, 14)) return rhythm.eighths;
        if (is(0, 4, 8, 12)) return rhythm.quarters;
        if (is(2, 6, 10, 14)) return rhythm.offbeats;
    }
    return (steps.length === 1 ? rhythm.oneHit : rhythm.hits).replace('{n}', String(steps.length));
}

function arraysEqual(a, b) {
    return a.length === b.length && a.every((v, i) => v === b[i]);
}

// ─── i18n labels ─────────────────────────────────────────────────────

const LABELS = {
    fr: {
        title: '📋 Aide DAW — Reproduire ce pattern',
        steps: 'Cases',
        ghost: 'Coups doux',
        pitches: 'Hauteurs (R=Fondamentale, 3=Tierce, 5=Quinte)',
        rhythm: {
            fourOnFloor: 'un coup sur chaque temps',
            beats13: 'temps 1 et 3',
            backbeat: 'temps 2 et 4',
            halftime: 'temps 3 seulement',
            sixteenths: 'toutes les cases',
            eighths: 'une case sur deux',
            quarters: 'un coup sur chaque temps',
            offbeats: 'à contretemps',
            oneHit: '1 coup',
            hits: '{n} coups',
        },
        steps16th: 'doubles-croches par mesure',
        pitchInfo: '💡 Les étiquettes (R, 3, 5, etc.) indiquent le degré par rapport à l\'accord en cours.',
        copy: 'Copier la progression',
        copied: 'Copié ✓',
        copyFailed: 'Copie impossible'
    },
    en: {
        title: '📋 DAW Helper — Reproduce this pattern',
        steps: 'Steps',
        ghost: 'Ghost notes',
        pitches: 'Pitches (R=Root, 3=Third, 5=Fifth)',
        rhythm: {
            fourOnFloor: 'four-on-the-floor',
            beats13: 'beats 1 & 3',
            backbeat: 'backbeat (2 & 4)',
            halftime: 'halftime (beat 3)',
            sixteenths: '16th notes (all)',
            eighths: '8th notes',
            quarters: 'quarter notes',
            offbeats: 'off-beats',
            oneHit: '1 hit',
            hits: '{n} hits',
        },
        steps16th: '16th notes per bar',
        pitchInfo: '💡 Labels (R, 3, 5, etc.) indicate the scale degree relative to the active chord.',
        copy: 'Copy the progression',
        copied: 'Copied ✓',
        copyFailed: 'Copy failed'
    },
    pt: {
        title: '📋 Ajuda DAW — Reproduzir este padrão',
        steps: 'Passos',
        ghost: 'Toques suaves',
        pitches: 'Alturas (R=Fundamental, 3=Terça, 5=Quinta)',
        rhythm: {
            fourOnFloor: 'um toque em cada tempo',
            beats13: 'tempos 1 e 3',
            backbeat: 'tempos 2 e 4',
            halftime: 'só no tempo 3',
            sixteenths: 'todos os passos',
            eighths: 'um passo em cada dois',
            quarters: 'um toque em cada tempo',
            offbeats: 'no contratempo',
            oneHit: '1 toque',
            hits: '{n} toques',
        },
        steps16th: 'semicolcheias por compasso',
        pitchInfo: '💡 As etiquetas (R, 3, 5, etc.) indicam o grau em relação ao acorde em curso.',
        copy: 'Copiar a progressão',
        copied: 'Copiado ✓',
        copyFailed: 'Falha ao copiar'
    },
    zh: {
        title: '📋 DAW 帮助 — 复制此节奏',
        steps: '格',
        ghost: '轻击',
        pitches: '音高 (R=根音, 3=三度, 5=五度)',
        rhythm: {
            fourOnFloor: '每拍一击',
            beats13: '第 1、3 拍',
            backbeat: '第 2、4 拍',
            halftime: '只在第 3 拍',
            sixteenths: '每格一击',
            eighths: '隔一格一击',
            quarters: '每拍一击',
            offbeats: '反拍',
            oneHit: '1 击',
            hits: '{n} 击',
        },
        steps16th: '十六分音符/小节',
        pitchInfo: '💡 标签 (R、3、5 等) 表示相对于当前和弦的级数。',
        copy: '复制和弦进行',
        copied: '已复制 ✓',
        copyFailed: '复制失败'
    },
};
