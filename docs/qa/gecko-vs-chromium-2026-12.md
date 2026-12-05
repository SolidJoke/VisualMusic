# Gecko vs Chromium — audio harness and S1 probe (VMU-139, 2026-12)

Ticket VMU-139 measures; it fixes nothing. Every difference below is a **finding** for a later ticket. No threshold was changed for Firefox, no file under `src/` was touched.

## Engines

| | Chromium (default) | Firefox (`--browser=firefox`) |
|---|---|---|
| Playwright | 1.60.x | 1.60.x |
| Browser | Chromium 148.0.7778.96 | Firefox 150.0.2 (`playwright firefox v1522`) |
| User agent (from the page) | `...HeadlessChrome/148.0.7778.96 Safari/537.36` | `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0` |

**Positive control — the Firefox run really ran in Gecko.** Both tools print, at start, `browser.browserType().name()` = `firefox`, the browser version, the page's `navigator.userAgent` (above, `Gecko/20100101 Firefox/150.0`) and `gecko-only globals present: true` (`InstallTrigger` / `mozInnerScreenX`). The Chromium run prints `chromium`, `HeadlessChrome` and `false`.

**Known limit.** Playwright's Firefox is **not LibreWolf**. LibreWolf's anti-fingerprinting (`privacy.resistFingerprinting`: spoofed screen size, rounded timers, `devicePixelRatio`) is not reproduced. Gabriel's real browser stays unverified by this ticket.

## Reproduce

```
npx playwright install firefox        # one-off, 116 MiB download, 326 MB on disk
npm run audio:check                         # Chromium, unchanged
npm run audio:check -- --browser=firefox
npm run s1:probe                            # Chromium, unchanged
npm run s1:probe -- --browser=firefox
```
Ports: `AUDIO_MEASURE_PORT` / `S1_PROBE_PORT`. Run one probe at a time. The switch lives in `scripts/lib/browser.mjs`. For Firefox, `--autoplay-policy=no-user-gesture-required` has the equivalent prefs `media.autoplay.default=0` and `media.autoplay.blocking_policy=0`; no other Chromium flag was in use.

## Run times (this machine, local)

| Run | Chromium | Firefox |
|---|---|---|
| `audio:check` | 32 s | 175 s |
| `s1:probe` | 321 s | 532 s (a first Firefox run, 543 s, crashed at S1-31, see below, then the script was changed to report it NOT RUN and re-run) |

## Summary of differences

1. **`audio:check`: 106/107 on Firefox, 1 FAIL** — "level is unchanged within 0.5 dB (no static gain)" (a 220 Hz sine at -40 dBFS through the output link): Firefox measures **-1.85 dB**, Chromium **-0.07 dB**. The Firefox measurement line also reads "max reduction 160.00 dB" (Chromium: 0.10 dB) and the harness aligned the two taps by **64 samples (1.45 ms)** where Chromium found **160 samples (3.63 ms)** — a different tap alignment looks like the first suspect. The ceiling check right after it ("the link reduces rather than amplifies", sine at -1 dBFS) still passes on Firefox, but with a level change of **-2.27 dB** vs Chromium's -0.07 dB. Cause not investigated here (candidates: the limiter's look-ahead / latency handling in Gecko's OfflineAudioContext, or the harness's tap alignment).
2. **Level differences that still pass** (no threshold crossed, but a real, repeatable gap): the bass (`_MonoSynth`) peaks about **3.3 dB lower** on Firefox (-2.97 → -6.25 dBFS; -2.89 → -6.34 dBFS at C4), the guitar sampler about **1.1–2.6 dB lower** (e.g. E4 -16.47 → -18.67, fallback C3 -16.55 → -19.15 dBFS). Bass loudness reads -30.58 LUFS on Firefox against -29.44 on Chromium (the "bass Do2 stable after preset" checks compare each engine with itself, so they pass). Guitar-fallback vs guitar-sampler at Do3: Δ -0.03 LU (Chromium) vs **-1.12 LU** (Firefox), tolerance ±1.5, so it passes with less margin. Piano values match to within about 0.1 dB.
3. **`s1:probe`: every measured criterion has the same verdict** on both engines. The only numeric differences are sub-pixel text-measurement rounding (S1-5 `74px` vs `74.1px`; S1-17 `1978.8` vs `1979`; S1-10, S1-21 and S1-23 text widths within 0.9 px), far from any threshold.
4. **S1-31 (phone drawer) is NOT RUN (engine)** on Firefox: the check opens a context with `isMobile: true`, which Playwright rejects in Firefox (`browser.newContext: options.isMobile is not supported in Firefox`). It is never reported PASS. Measuring a phone layout on Gecko needs another approach (touch emulation without `isMobile`, or a real device) — follow-up.
5. S1-14 (a human reading test) and S1-30 (`--single-column-only`, not part of the default run) are not run on either engine.

Not covered: other probes still launch Chromium only (`scripts/layout_probe.mjs` and 7 others); CI installs and runs Chromium only (no Firefox in CI, by design of this ticket).

## `audio:check` — all 107 checks

Both engines, same order. "Chromium measured" / "Firefox measured" are the values the harness printed.

| # | Scenario — check | Chromium | Firefox | Chromium measured | Firefox measured |
|---|---|---|---|---|---|
| 1 | Harness self-check — a bare 440 Hz sine through a real OfflineAudioCon — renders a non-silent buffer | PASS | PASS | peak -6.00 dBFS | peak -6.00 dBFS |
| 2 | Harness self-check — a bare 440 Hz sine through a real OfflineAudioCon — detects exactly one pitch | PASS | PASS | got 1 | got 1 |
| 3 | Harness self-check — a bare 440 Hz sine through a real OfflineAudioCon — that pitch is A4 (440 Hz) within 50 cents | PASS | PASS | heard A4 440.0Hz +0c; worst error 0 cents | heard A4 440.0Hz +0c; worst error 0 cents |
| 4 | A single piano C4, through the real playback router — is not silent | PASS | PASS | peak -17.98 dBFS | peak -18.03 dBFS |
| 5 | A single piano C4, through the real playback router — sounds C4 (261.63 Hz) within 50 cents | PASS | PASS | heard C4 261.3Hz -2c, C5 523.4Hz +0c [partial 2], G5 785.6Hz +4c [partial 3], C6 1048.6Hz +3c [partial 4], E6 1311.9Hz -9c [partial 5], G6 1577.0Hz +10c [partial 6], A#6 1843.2Hz -20c [partial 7]; worst error 2 cents | heard C4 261.3Hz -2c, C5 523.4Hz +0c [partial 2], G5 785.6Hz +4c [partial 3], C6 1048.6Hz +3c [partial 4], E6 1311.9Hz -9c [partial 5], G6 1577.0Hz +10c [partial 6], A#6 1843.2Hz -20c [partial 7]; worst error 2 cents |
| 6 | A C major triad (C4 E4 G4) on piano — is not silent | PASS | PASS | peak -13.74 dBFS | peak -13.83 dBFS |
| 7 | A C major triad (C4 E4 G4) on piano — sounds C4, E4 and G4 and nothing unaccounted for | PASS | PASS | heard C4 261.3Hz -2c, E4 329.7Hz +1c, G4 391.4Hz -3c, C5 523.4Hz +0c [partial 2], E5 659.6Hz +1c [partial 2], G5 783.5Hz -1c [partial 3], B5 990.2Hz +4c [partial 3], D7 2327.3Hz -16c [partial 9]; worst error 3 cents | heard C4 261.3Hz -2c, E4 329.7Hz +1c, G4 391.4Hz -3c, C5 523.4Hz +0c [partial 2], E5 659.6Hz +1c [partial 2], G5 783.5Hz -1c [partial 3], B5 990.3Hz +4c [partial 3], D7 2327.4Hz -16c [partial 9]; worst error 3 cents |
| 8 | VMU-144 (a): piano, C4 — is not silent | PASS | PASS | peak -17.98 dBFS | peak -18.03 dBFS |
| 9 | VMU-144 (a): guitar, C4 — is not silent | PASS | PASS | peak -15.83 dBFS | peak -16.13 dBFS |
| 10 | VMU-144 (a): bass, C4 — is not silent | PASS | PASS | peak -2.89 dBFS | peak -6.34 dBFS |
| 11 | VMU-144 (b): piano, its own usual register (C4) — is not silent | PASS | PASS | peak -17.98 dBFS | peak -18.03 dBFS |
| 12 | VMU-144 (b): guitar, its own usual register (C3) — is not silent | PASS | PASS | peak -20.85 dBFS | peak -20.88 dBFS |
| 13 | VMU-144 (b): bass, its own usual register (C2) — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 14 | VMU-144 (c): piano, C-E-G at C4 (C4 E4 G4) — is not silent | PASS | PASS | peak -13.74 dBFS | peak -13.83 dBFS |
| 15 | VMU-144 (c): guitar, C-E-G at C3 (C3 E3 G3) — is not silent | PASS | PASS | peak -13.74 dBFS | peak -13.75 dBFS |
| 16 | VMU-144 (c): bass, C-E-G at C2 (C2 E2 G2) — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 17 | VMU-144 phase B relevé: guitar, C2 (its own sample, no transposition) — is silent (outside guitar's playable range) | PASS | PASS | peak -200.00 dBFS | peak -200.00 dBFS |
| 18 | VMU-144 phase B relevé: guitar, E2 (its own sample, no transposition) — is not silent | PASS | PASS | peak -18.95 dBFS | peak -18.96 dBFS |
| 19 | VMU-144 phase B relevé: guitar, G2 (its own sample, no transposition) — is not silent | PASS | PASS | peak -18.45 dBFS | peak -18.46 dBFS |
| 20 | VMU-144 phase B relevé: guitar, C3 (its own sample, no transposition) — is not silent | PASS | PASS | peak -20.85 dBFS | peak -20.88 dBFS |
| 21 | VMU-144 phase B relevé: guitar, E3 (its own sample, no transposition) — is not silent | PASS | PASS | peak -17.99 dBFS | peak -18.01 dBFS |
| 22 | VMU-144 phase B relevé: guitar, G3 (its own sample, no transposition) — is not silent | PASS | PASS | peak -21.20 dBFS | peak -21.21 dBFS |
| 23 | VMU-144 phase B relevé: guitar, C4 (its own sample, no transposition) — is not silent | PASS | PASS | peak -15.83 dBFS | peak -16.13 dBFS |
| 24 | VMU-144 phase B relevé: guitar, E4 (its own sample, no transposition) — is not silent | PASS | PASS | peak -16.47 dBFS | peak -18.67 dBFS |
| 25 | VMU-144 phase B relevé: guitar, G4 (its own sample, no transposition) — is not silent | PASS | PASS | peak -15.42 dBFS | peak -17.26 dBFS |
| 26 | VMU-144 phase B relevé: guitar, C5 (its own sample, no transposition) — is not silent | PASS | PASS | peak -21.39 dBFS | peak -21.94 dBFS |
| 27 | VMU-144 phase B relevé: guitar, E5 (its own sample, no transposition) — is not silent | PASS | PASS | peak -20.76 dBFS | peak -21.86 dBFS |
| 28 | VMU-144 phase B relevé: guitar, G5 (its own sample, no transposition) — is not silent | PASS | PASS | peak -16.88 dBFS | peak -17.97 dBFS |
| 29 | VMU-144 phase B relevé: guitar, C6 (its own sample, no transposition) — is not silent | PASS | PASS | peak -22.99 dBFS | peak -24.15 dBFS |
| 30 | VMU-144 phase B relevé: piano, C2 (its own sample, no transposition) — is not silent | PASS | PASS | peak -20.58 dBFS | peak -20.58 dBFS |
| 31 | VMU-144 phase B relevé: piano, E2 (its own sample, no transposition) — is not silent | PASS | PASS | peak -17.84 dBFS | peak -17.84 dBFS |
| 32 | VMU-144 phase B relevé: piano, G2 (its own sample, no transposition) — is not silent | PASS | PASS | peak -18.78 dBFS | peak -18.78 dBFS |
| 33 | VMU-144 phase B relevé: piano, C3 (its own sample, no transposition) — is not silent | PASS | PASS | peak -17.95 dBFS | peak -17.96 dBFS |
| 34 | VMU-144 phase B relevé: piano, E3 (its own sample, no transposition) — is not silent | PASS | PASS | peak -17.72 dBFS | peak -17.91 dBFS |
| 35 | VMU-144 phase B relevé: piano, G3 (its own sample, no transposition) — is not silent | PASS | PASS | peak -20.45 dBFS | peak -20.53 dBFS |
| 36 | VMU-144 phase B relevé: piano, C4 (its own sample, no transposition) — is not silent | PASS | PASS | peak -17.98 dBFS | peak -18.03 dBFS |
| 37 | VMU-144 phase B relevé: piano, E4 (its own sample, no transposition) — is not silent | PASS | PASS | peak -17.08 dBFS | peak -17.27 dBFS |
| 38 | VMU-144 phase B relevé: piano, G4 (its own sample, no transposition) — is not silent | PASS | PASS | peak -19.61 dBFS | peak -19.64 dBFS |
| 39 | VMU-144 phase B relevé: piano, C5 (its own sample, no transposition) — is not silent | PASS | PASS | peak -26.25 dBFS | peak -26.33 dBFS |
| 40 | VMU-144 phase B relevé: piano, E5 (its own sample, no transposition) — is not silent | PASS | PASS | peak -24.33 dBFS | peak -24.56 dBFS |
| 41 | VMU-144 phase B relevé: piano, G5 (its own sample, no transposition) — is not silent | PASS | PASS | peak -21.22 dBFS | peak -21.31 dBFS |
| 42 | VMU-144 phase B relevé: piano, C6 (its own sample, no transposition) — is not silent | PASS | PASS | peak -20.44 dBFS | peak -21.26 dBFS |
| 43 | VMU-144 phase B: guitar fallback (forced), C3 — is not silent | PASS | PASS | peak -16.55 dBFS | peak -19.15 dBFS |
| 44 | VMU-144 phase B: bass, C2, Dictionary path, after applyGenrePreset("el — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 45 | VMU-144 phase B: bass, C2, Dictionary path, after applyGenrePreset("ja — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 46 | VMU-144 phase B: bass, C2, Dictionary path, after applyGenrePreset("ro — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 47 | VMU-144 phase B: bass, C2, Dictionary path, after applyGenrePreset("po — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 48 | VMU-144 phase B: bass, C2, Dictionary path, after applyGenrePreset("ur — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 49 | VMU-144 phase B: bass, C2, Dictionary path, after applyGenrePreset("wo — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 50 | Output link characterised: a 220 Hz sine at -40 dBFS, far below the ~- — the pitch survives the chain | PASS | PASS | heard A3 220.0Hz -0c; worst error 0 cents | heard A3 220.0Hz -0c; worst error 0 cents |
| 51 | Output link characterised: a 220 Hz sine at -40 dBFS, far below the ~- — level is unchanged within 0.5 dB (no static gain) | PASS | FAIL | level change -0.07 dB (positive = louder after the link) | level change -1.85 dB (positive = louder after the link) |
| 52 | Output link characterised: a 220 Hz sine at -40 dBFS, far below the ~- — end-to-end: rendered mix is never louder than what was injected (whole chain, not one tap) | PASS | PASS | injected -40.00 dBFS, mix peak -40.10 dBFS | injected -40.00 dBFS, mix peak -40.10 dBFS |
| 53 | Output link characterised: a 220 Hz sine at -1 dBFS, at the ~-1 dBFS c — the link reduces rather than amplifies | PASS | PASS | level change -0.07 dB (positive = louder after the link) | level change -2.27 dB (positive = louder after the link) |
| 54 | Output link characterised: a 220 Hz sine at -1 dBFS, at the ~-1 dBFS c — end-to-end: rendered mix is never louder than what was injected (whole chain, not one tap) | PASS | PASS | injected -1.00 dBFS, mix peak -1.10 dBFS | injected -1.00 dBFS, mix peak -1.10 dBFS |
| 55 | Output link characterised: a 220 Hz sine at +12 dBFS, well above the ~ — the pitch survives the chain | PASS | PASS | heard A3 220.0Hz -0c, E5 660.0Hz +2c [partial 3], C#6 1100.0Hz -14c [partial 5], G6 1540.0Hz -31c [partial 7], B6 1980.0Hz +4c [partial 9]; worst error 0 cents | heard A3 220.0Hz -0c, E5 660.0Hz +2c [partial 3], C#6 1100.0Hz -14c [partial 5], G6 1540.0Hz -31c [partial 7], B6 1980.0Hz +4c [partial 9]; worst error 0 cents |
| 56 | Output link characterised: a 220 Hz sine at +12 dBFS, well above the ~ — the output holds the ~-1 dBFS ceiling instead of passing the input through | PASS | PASS | injected 12.00 dBFS, mix peak -1.00 dBFS (ceiling -1 dBFS) | injected 12.00 dBFS, mix peak -1.00 dBFS (ceiling -1 dBFS) |
| 57 | Output link characterised: a 220 Hz sine at +12 dBFS, well above the ~ — no digital clipping | PASS | PASS | 0 of 52920 samples past full scale | 0 of 52920 samples past full scale |
| 58 | A path asked for nothing — is silent | PASS | PASS | peak -200.00 dBFS | peak -200.00 dBFS |
| 59 | Metronome alone at 120 BPM, sequencer stopped (VMU-056) — is not silent | PASS | PASS | peak -9.02 dBFS | peak -9.05 dBFS |
| 60 | Metronome alone at 120 BPM, sequencer stopped (VMU-056) — at least 4 clicks detected over 2.3s at 120 BPM | PASS | PASS | 5 onsets at 0.006, 0.505, 1.004, 1.503, 2.009s | 5 onsets at 0.006, 0.505, 1.004, 1.503, 2.009s |
| 61 | Metronome alone at 120 BPM, sequencer stopped (VMU-056) — click spacing matches 120 BPM (500ms) within 20ms | PASS | PASS | mean interval 500.7 ms (expected 500 ms) | mean interval 500.7 ms (expected 500 ms) |
| 62 | Metronome running, then a Studio-style Play restart mid-bar (VMU-163) — clicks detected before and after the restart | PASS | PASS | 12 onsets | 12 onsets |
| 63 | Metronome running, then a Studio-style Play restart mid-bar (VMU-163) — the first click after the Play restart is the accent | PASS | PASS | at 1.004s (restart at 1.000s), accent (1046.6 Hz) | at 1.004s (restart at 1.000s), accent (1046.6 Hz) |
| 64 | Metronome running, then a Studio-style Play restart mid-bar (VMU-163) — that first click lands within 5ms of the restart — beat 0, not an offset carried over from before Play | PASS | PASS | 4.3 ms from the restart | 4.3 ms from the restart |
| 65 | Metronome running, then a Studio-style Play restart mid-bar (VMU-163) — the accent then recurs every 4 beats, off-beats in between | PASS | PASS | pattern after restart: A...A...A. | pattern after restart: A...A...A. |
| 66 | VMU-163-fix2 measure 1a: metronome running, then Play restarts the def — every click from the restart onward lands within 1ms of a music step | PASS | PASS | 10 clicks from 1.250s, worst click-to-step distance 0.00 ms | 10 clicks from 1.250s, worst click-to-step distance 0.00 ms |
| 67 | VMU-163-fix2 measure 1a: metronome running, then Play restarts the def — the first click after the restart is the accent (heard, cross-checked against the schedule) | PASS | PASS | accent at 1.251s | accent at 1.251s |
| 68 | VMU-163-fix2 measure 1b: default progression already playing, metronom — every click from the metronome switching on lands within 1ms of a music step | PASS | PASS | 9 clicks from 1.370s, worst click-to-step distance 0.00 ms | 9 clicks from 1.370s, worst click-to-step distance 0.00 ms |
| 69 | VMU-163-fix2 measure 1b: default progression already playing, metronom — at least 4 clicks were captured after the metronome switched on | PASS | PASS | 9 onsets, pattern .A...A... | 9 onsets, pattern .A...A... |
| 70 | VMU-163-fix2 measure 1c: metronome on, Play, then Stop — clicks must c — at least 3 clicks scheduled after Stop | PASS | PASS | 4 clicks after 1.60s: 2.000, 2.500, 3.000, 3.500 | 4 clicks after 1.60s: 2.000, 2.500, 3.000, 3.500 |
| 71 | VMU-163-fix2 measure 1c: metronome on, Play, then Stop — clicks must c — those clicks are still spaced at 120 BPM (500ms) within 20ms | PASS | PASS | mean interval 500.0 ms | mean interval 500.0 ms |
| 72 | The Studio's default four-chord pop loop, 120 BPM, default mixer — the loop is not silent | PASS | PASS | peak -1.00 dBFS | peak -1.00 dBFS |
| 73 | The Studio's default four-chord pop loop, 120 BPM, default mixer — the output link's effect on level is measurable | PASS | PASS | 720 frames compared | 720 frames compared |
| 74 | The Studio's default four-chord pop loop, 120 BPM, default mixer — notes were scheduled | PASS | PASS | 60 note events | 60 note events |
| 75 | VMU-244: a 4-bar acid bass line (accents, slides, key-relative pitches — the acid line is not silent | PASS | PASS | peak -2.59 dBFS | peak -2.77 dBFS |
| 76 | INST-A2: Dictionary C major chord, as the piano plays it (C4 E4 G4) — is not silent | PASS | PASS | peak -13.74 dBFS | peak -13.83 dBFS |
| 77 | INST-A2: Dictionary C major chord, as the piano plays it (C4 E4 G4) — the notes handed to the synth are C4 E4 G4 | PASS | PASS | asked for C4 E4 G4 (theory) | asked for C4 E4 G4 (theory) |
| 78 | INST-A2: Dictionary C major chord, as the piano plays it (C4 E4 G4) — sounds C4, E4 and G4 and nothing unaccounted for | PASS | PASS | heard C4 261.3Hz -2c, E4 329.7Hz +1c, G4 391.4Hz -3c, C5 523.4Hz +0c [partial 2], E5 659.6Hz +1c [partial 2], G5 783.5Hz -1c [partial 3], B5 990.2Hz +4c [partial 3], D7 2327.3Hz -16c [partial 9]; worst error 3 cents | heard C4 261.3Hz -2c, E4 329.7Hz +1c, G4 391.4Hz -3c, C5 523.4Hz +0c [partial 2], E5 659.6Hz +1c [partial 2], G5 783.5Hz -1c [partial 3], B5 990.3Hz +4c [partial 3], D7 2327.4Hz -16c [partial 9]; worst error 3 cents |
| 79 | INST-A2: Dictionary C major chord, as the guitar plays it (open grip,  — is not silent | PASS | PASS | peak -9.38 dBFS | peak -9.47 dBFS |
| 80 | INST-A2: Dictionary C major chord, as the guitar plays it (open grip,  — the notes handed to the synth are the open grip: C3 E3 G3 C4 E4 | PASS | PASS | asked for C3 E3 G3 C4 E4 (fingering) | asked for C3 E3 G3 C4 E4 (fingering) |
| 81 | INST-A2: Dictionary C major chord, as the guitar plays it (open grip,  — sounds C3, E3, G3, C4 and E4 and nothing unaccounted for | PASS | PASS | heard C3 130.5Hz -4c, E3 164.7Hz -1c, G3 196.4Hz +3c, C4 261.8Hz +1c [partial 2], E4 330.1Hz +3c [partial 2], G4 392.0Hz +0c [partial 3], C5 523.3Hz +0c [partial 4], C6 1046.4Hz -0c [partial 8]; worst error 4 cents | heard C3 130.5Hz -4c, E3 164.7Hz -1c, G3 196.4Hz +3c, C4 261.8Hz +1c [partial 2], E4 330.1Hz +3c [partial 2], G4 392.0Hz +0c [partial 3], C5 523.3Hz +0c [partial 4], C6 1046.4Hz -0c [partial 8]; worst error 4 cents |
| 82 | INST-A2: Dictionary C major chord, as the bass plays it (asked C2 G2 C — is not silent | PASS | PASS | peak -2.97 dBFS | peak -6.25 dBFS |
| 83 | INST-A2: Dictionary C major chord, as the bass plays it (asked C2 G2 C — the notes handed to the synth are the bass's grip: C2 G2 C3 | PASS | PASS | asked for C2 G2 C3 (fingering) | asked for C2 G2 C3 (fingering) |
| 84 | INST-A2: Dictionary C major chord, as the bass plays it (asked C2 G2 C — sounds C2 and nothing unaccounted for (monophonic synth) | PASS | PASS | heard C2 65.4Hz +1c, C3 130.8Hz -0c [partial 2], G3 196.2Hz +2c [partial 3], C4 261.7Hz +0c [partial 4], E4 327.0Hz -14c [partial 5], G4 392.4Hz +2c [partial 6], A#4 457.9Hz -31c [partial 7], C5 523.3Hz +0c [partial 8]; worst error 1 cents | heard C2 65.4Hz +1c, C3 130.8Hz -0c [partial 2], G3 196.2Hz +2c [partial 3], C4 261.7Hz +0c [partial 4], E4 327.0Hz -14c [partial 5], G4 392.4Hz +2c [partial 6], A#4 457.9Hz -31c [partial 7], C5 523.3Hz +0c [partial 8]; worst error 1 cents |
| 85 | INST-A2 control: the guitar's render against the piano's expectation ( — the guitar is not mistaken for the piano: the piano's expectation does NOT match | PASS | PASS | heard C3 130.5Hz -4c, E3 164.7Hz -1c, G3 196.4Hz +3c, C4 261.8Hz +1c [partial 2], E4 330.1Hz +3c [partial 2], G4 392.0Hz +0c [partial 3], C5 523.3Hz +0c [partial 4], C6 1046.4Hz -0c [partial 8]; UNEXPLAINED C3, E3, G3 | heard C3 130.5Hz -4c, E3 164.7Hz -1c, G3 196.4Hz +3c, C4 261.8Hz +1c [partial 2], E4 330.1Hz +3c [partial 2], G4 392.0Hz +0c [partial 3], C5 523.3Hz +0c [partial 4], C6 1046.4Hz -0c [partial 8]; UNEXPLAINED C3, E3, G3 |
| 86 | INST-A2 control: the piano's render against the guitar's expectation ( — the piano is not mistaken for the guitar: the guitar's expectation does NOT match | PASS | PASS | heard C4 261.3Hz -2c, E4 329.7Hz +1c, G4 391.4Hz -3c, C5 523.4Hz +0c [partial 2], E5 659.6Hz +1c [partial 2], G5 783.5Hz -1c [partial 3], B5 990.2Hz +4c [partial 3], D7 2327.3Hz -16c [partial 9]; MISSING C3, E3, G3 | heard C4 261.3Hz -2c, E4 329.7Hz +1c, G4 391.4Hz -3c, C5 523.4Hz +0c [partial 2], E5 659.6Hz +1c [partial 2], G5 783.5Hz -1c [partial 3], B5 990.3Hz +4c [partial 3], D7 2327.4Hz -16c [partial 9]; MISSING C3, E3, G3 |
| 87 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — guitar C4 vs piano C4 | PASS | PASS | vmu144-c4-guitar -29.39 LUFS, vmu144-c4-piano -30.86 LUFS, Δ 1.47 LU, mixer +1.50 dB, voice Δ -0.03 LU (tolerance ±1.5) | vmu144-c4-guitar -29.45 LUFS, vmu144-c4-piano -30.88 LUFS, Δ 1.43 LU, mixer +1.50 dB, voice Δ -0.07 LU (tolerance ±1.5) |
| 88 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — guitar C-E-G chord at Do3 vs piano C-E-G chord at Do4 | PASS | PASS | vmu144-chord-guitar -26.86 LUFS, vmu144-chord-piano -27.73 LUFS, Δ 0.87 LU, mixer +1.50 dB, voice Δ -0.63 LU (tolerance ±1.5) | vmu144-chord-guitar -26.88 LUFS, vmu144-chord-piano -27.75 LUFS, Δ 0.87 LU, mixer +1.50 dB, voice Δ -0.63 LU (tolerance ±1.5) |
| 89 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — guitar fallback (forced) at Do3 vs guitar sampler at Do3 | PASS | PASS | vmu144-guitar-fallback-c3 -31.36 LUFS, vmu144-register-guitar -31.33 LUFS, Δ -0.03 LU, mixer +0.00 dB, voice Δ -0.03 LU (tolerance ±1.5) | vmu144-guitar-fallback-c3 -32.46 LUFS, vmu144-register-guitar -31.34 LUFS, Δ -1.12 LU, mixer +0.00 dB, voice Δ -1.12 LU (tolerance ±1.5) |
| 90 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar E2 vs piano E2 | PASS | PASS | vmu144-releve-guitar-E2 -30.22 LUFS, vmu144-releve-piano-E2 -31.73 LUFS, Δ 1.51 LU, mixer +1.50 dB, voice Δ 0.01 LU (tolerance ±1.5) | vmu144-releve-guitar-E2 -30.23 LUFS, vmu144-releve-piano-E2 -31.76 LUFS, Δ 1.53 LU, mixer +1.50 dB, voice Δ 0.03 LU (tolerance ±1.5) |
| 91 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar G2 vs piano G2 | PASS | PASS | vmu144-releve-guitar-G2 -29.79 LUFS, vmu144-releve-piano-G2 -31.25 LUFS, Δ 1.47 LU, mixer +1.50 dB, voice Δ -0.03 LU (tolerance ±1.5) | vmu144-releve-guitar-G2 -29.80 LUFS, vmu144-releve-piano-G2 -31.27 LUFS, Δ 1.47 LU, mixer +1.50 dB, voice Δ -0.03 LU (tolerance ±1.5) |
| 92 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar C3 vs piano C3 | PASS | PASS | vmu144-releve-guitar-C3 -31.33 LUFS, vmu144-releve-piano-C3 -32.82 LUFS, Δ 1.49 LU, mixer +1.50 dB, voice Δ -0.01 LU (tolerance ±1.5) | vmu144-releve-guitar-C3 -31.34 LUFS, vmu144-releve-piano-C3 -32.85 LUFS, Δ 1.51 LU, mixer +1.50 dB, voice Δ 0.01 LU (tolerance ±1.5) |
| 93 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar E3 vs piano E3 | PASS | PASS | vmu144-releve-guitar-E3 -30.01 LUFS, vmu144-releve-piano-E3 -31.54 LUFS, Δ 1.53 LU, mixer +1.50 dB, voice Δ 0.03 LU (tolerance ±1.5) | vmu144-releve-guitar-E3 -30.04 LUFS, vmu144-releve-piano-E3 -31.55 LUFS, Δ 1.52 LU, mixer +1.50 dB, voice Δ 0.02 LU (tolerance ±1.5) |
| 94 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar G3 vs piano G3 | PASS | PASS | vmu144-releve-guitar-G3 -35.24 LUFS, vmu144-releve-piano-G3 -36.70 LUFS, Δ 1.46 LU, mixer +1.50 dB, voice Δ -0.04 LU (tolerance ±1.5) | vmu144-releve-guitar-G3 -35.29 LUFS, vmu144-releve-piano-G3 -36.72 LUFS, Δ 1.43 LU, mixer +1.50 dB, voice Δ -0.07 LU (tolerance ±1.5) |
| 95 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar C4 vs piano C4 | PASS | PASS | vmu144-releve-guitar-C4 -29.39 LUFS, vmu144-releve-piano-C4 -30.86 LUFS, Δ 1.47 LU, mixer +1.50 dB, voice Δ -0.03 LU (tolerance ±1.5) | vmu144-releve-guitar-C4 -29.45 LUFS, vmu144-releve-piano-C4 -30.88 LUFS, Δ 1.43 LU, mixer +1.50 dB, voice Δ -0.07 LU (tolerance ±1.5) |
| 96 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar E4 vs piano E4 | PASS | PASS | vmu144-releve-guitar-E4 -32.37 LUFS, vmu144-releve-piano-E4 -33.87 LUFS, Δ 1.50 LU, mixer +1.50 dB, voice Δ -0.00 LU (tolerance ±1.5) | vmu144-releve-guitar-E4 -32.49 LUFS, vmu144-releve-piano-E4 -33.92 LUFS, Δ 1.43 LU, mixer +1.50 dB, voice Δ -0.07 LU (tolerance ±1.5) |
| 97 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar G4 vs piano G4 | PASS | PASS | vmu144-releve-guitar-G4 -31.81 LUFS, vmu144-releve-piano-G4 -33.33 LUFS, Δ 1.52 LU, mixer +1.50 dB, voice Δ 0.02 LU (tolerance ±1.5) | vmu144-releve-guitar-G4 -32.01 LUFS, vmu144-releve-piano-G4 -33.35 LUFS, Δ 1.34 LU, mixer +1.50 dB, voice Δ -0.16 LU (tolerance ±1.5) |
| 98 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar C5 vs piano C5 | PASS | PASS | vmu144-releve-guitar-C5 -37.70 LUFS, vmu144-releve-piano-C5 -39.25 LUFS, Δ 1.55 LU, mixer +1.50 dB, voice Δ 0.05 LU (tolerance ±1.5) | vmu144-releve-guitar-C5 -37.95 LUFS, vmu144-releve-piano-C5 -39.30 LUFS, Δ 1.35 LU, mixer +1.50 dB, voice Δ -0.15 LU (tolerance ±1.5) |
| 99 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar E5 vs piano E5 | PASS | PASS | vmu144-releve-guitar-E5 -37.25 LUFS, vmu144-releve-piano-E5 -38.17 LUFS, Δ 0.92 LU, mixer +1.50 dB, voice Δ -0.58 LU (tolerance ±1.5) | vmu144-releve-guitar-E5 -37.43 LUFS, vmu144-releve-piano-E5 -38.19 LUFS, Δ 0.75 LU, mixer +1.50 dB, voice Δ -0.75 LU (tolerance ±1.5) |
| 100 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar G5 vs piano G5 | PASS | PASS | vmu144-releve-guitar-G5 -33.73 LUFS, vmu144-releve-piano-G5 -34.66 LUFS, Δ 0.93 LU, mixer +1.50 dB, voice Δ -0.57 LU (tolerance ±1.5) | vmu144-releve-guitar-G5 -33.98 LUFS, vmu144-releve-piano-G5 -34.70 LUFS, Δ 0.72 LU, mixer +1.50 dB, voice Δ -0.78 LU (tolerance ±1.5) |
| 101 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — relevé: guitar C6 vs piano C6 | PASS | PASS | vmu144-releve-guitar-C6 -38.87 LUFS, vmu144-releve-piano-C6 -39.69 LUFS, Δ 0.82 LU, mixer +1.50 dB, voice Δ -0.68 LU (tolerance ±1.5) | vmu144-releve-guitar-C6 -39.17 LUFS, vmu144-releve-piano-C6 -39.86 LUFS, Δ 0.69 LU, mixer +1.50 dB, voice Δ -0.81 LU (tolerance ±1.5) |
| 102 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — bass Do2 stable after "electronic" preset | PASS | PASS | fresh -29.44 LUFS, after "electronic" -29.44 LUFS, Δ 0.00 LU (tolerance ±0.5) | fresh -30.58 LUFS, after "electronic" -30.58 LUFS, Δ 0.00 LU (tolerance ±0.5) |
| 103 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — bass Do2 stable after "jazz" preset | PASS | PASS | fresh -29.44 LUFS, after "jazz" -29.44 LUFS, Δ 0.00 LU (tolerance ±0.5) | fresh -30.58 LUFS, after "jazz" -30.58 LUFS, Δ 0.00 LU (tolerance ±0.5) |
| 104 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — bass Do2 stable after "rock" preset | PASS | PASS | fresh -29.44 LUFS, after "rock" -29.44 LUFS, Δ 0.00 LU (tolerance ±0.5) | fresh -30.58 LUFS, after "rock" -30.58 LUFS, Δ 0.00 LU (tolerance ±0.5) |
| 105 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — bass Do2 stable after "pop" preset | PASS | PASS | fresh -29.44 LUFS, after "pop" -29.44 LUFS, Δ 0.00 LU (tolerance ±0.5) | fresh -30.58 LUFS, after "pop" -30.58 LUFS, Δ 0.00 LU (tolerance ±0.5) |
| 106 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — bass Do2 stable after "urban" preset | PASS | PASS | fresh -29.44 LUFS, after "urban" -29.44 LUFS, Δ 0.00 LU (tolerance ±0.5) | fresh -30.58 LUFS, after "urban" -30.58 LUFS, Δ 0.00 LU (tolerance ±0.5) |
| 107 | VMU-144 phase B — cross-scenario checks (guitar vs piano, bass genre s — bass Do2 stable after "world" preset | PASS | PASS | fresh -29.44 LUFS, after "world" -29.44 LUFS, Δ 0.00 LU (tolerance ±0.5) | fresh -30.58 LUFS, after "world" -30.58 LUFS, Δ 0.00 LU (tolerance ±0.5) |

## `s1:probe` — per criterion

Matrix criteria S1-1..S1-22 are `passing states / 60` (2 viewports x scenarios x label modes); S1-20..S1-29 are viewports; S1-31 is steps.

| Criterion | Chromium 148 | Firefox 150 | What it checks |
|---|---|---|---|
| S1-1 | PASS 60/60 | PASS 60/60 | label font-size >= 18px |
| S1-2 | PASS 60/60 | PASS 60/60 | label fits its pastille / key (no overflow, no ellipsis) |
| S1-3 | PASS 60/60 | PASS 60/60 | guitar/bass pastille diameter >= 48px |
| S1-4 | PASS 60/60 | PASS 60/60 | 0 overlapping pairs (pastilles, labels, fret numbers, black keys) |
| S1-5 | PASS 60/60 | PASS 60/60 | fret pitch (frets 0..12) >= 64px |
| S1-6 | PASS 60/60 | PASS 60/60 | frets visible without scroll: guitar 0-15, bass 0-12 |
| S1-7 | PASS 60/60 | PASS 60/60 | string pitch centre to centre >= 56px |
| S1-8 | PASS 60/60 | PASS 60/60 | white key >= 52px thick, black key >= 30px |
| S1-9 | PASS 60/60 | PASS 60/60 | piano: >= 29 white keys (4 octaves) visible without scroll |
| S1-10 | PASS 60/60 | PASS 60/60 | black-key label inside its key |
| S1-11 | PASS 60/60 | PASS 60/60 | sequencer: 16 step cells per row, each >= 48px wide, the grid never cut |
| S1-12 | PASS 60/60 | PASS 60/60 | no page scroll: scrollHeight <= innerHeight, scrollWidth <= innerWidth  [correction, not a decision criterion] |
| S1-13 | PASS 60/60 | PASS 60/60 | no interactive element intercepted (elementFromPoint)  [correction, not a decision criterion] |
| S1-14 | NOT RUN (human reading test) | NOT RUN (human reading test) | Gabriel's reading test, 10 labels per instrument |
| S1-15 | PASS 60/60 | PASS 60/60 | every active note has its key (piano) or its pastille (neck), on screen |
| S1-16 | PASS 60/60 | PASS 60/60 | instrument columns: no overlap, piano -> guitar and guitar -> bass >= 24px, right margin >= 24px, head padding |
| S1-17 | PASS 60/60 | PASS 60/60 | neck: its bottom is the keyboard's bottom (+-1px) and starts where it starts, fret pitch linear and strictly d |
| S1-18 | PASS 60/60 | PASS 60/60 | mode tabs: 'Mode Studio' / 'Mode Dictionnaire' in the 56px header after the title, >= 48px high; no left rail  |
| S1-19 | PASS 60/60 | PASS 60/60 | label modes: one 'Sur les notes' group of 3 segments (data-fn nav.noms-notes-eu / -us / nav.etiquettes-doigts) |
| S1-20 | PASS 2/2 | PASS 2/2 | A′-ACCÈS: every function of src/prototype/aPrimeAccess.js on Gabriel's page, on top; openers open |
| S1-21 | PASS 2/2 | PASS 2/2 | L1b-1b heads: 100 +-1px x3, one line per row, 48px targets on top, labels fitting, keyboard >= 40 |
| S1-22 | PASS 60/60 | PASS 60/60 | piano: all 49 keys named (an unplayed key by its name, a C with its octave, a black key with its flat), each n |
| S1-23 | PASS 2/2 | PASS 2/2 | VMU-185 direct selectors: a second row of the transport block holding the Studio's style / the Di |
| S1-24 | PASS 2/2 | PASS 2/2 | VMU-186 chord octave: Studio - no arrow on the piano head, "Octave des accords" in the selection  |
| S1-25 | PASS 2/2 | PASS 2/2 | VMU-126 / VMU-050: the box opens only with an edit (row, drawer menu, header tabs; never for a sc |
| S1-26 | PASS 2/2 | PASS 2/2 | L1b-1c position panel: the label of a neck's position opens a panel over the neck (heads stay 100 |
| S1-27 | PASS 2/2 | PASS 2/2 | VMU-195-C Math & Rythmes dock: phase A one title, every text = 14px (+-0.5; SVG >= 14px on screen |
| S1-28 | PASS 2/2 | PASS 2/2 | VMU-212 one text size: every A′ text 14px (+-0.5), the instruments' frozen drawing excepted, SVG  |
| S1-29 | PASS 5/5 | PASS 5/5 | C-103 Step 3a / C-105 Step 3b height fit: at 2560+ the white key stays 61px; below 2560px it shri |
| S1-30 | NOT RUN (not in the default run) | NOT RUN (not in the default run) | C-107 Step 3b single column, 1648..2559px (`--single-column-only`, ~55 pages) |
| S1-31 | PASS 13 step(s) | NOT RUN (engine)  | VMU-031 lot 3 phone drawer, 390x844: no horizontal scroll, no hidden element shown again, no native select, no |

