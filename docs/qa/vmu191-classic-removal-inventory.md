# VMU-191 (+ VMU-150) — removing the classic page: inventory (evidence before deletion)

Written **before** any file is deleted (this commit contains nothing but this document and the script that produced the graph). Base: `origin/main` = `f955f12` (PR #227: A′ serves every width; the classic page is reachable only with `?layout=classic`).

## How the classification was made

- `scripts/import_graph.mjs` (committed: reusable) parses every `import … from`, `export … from`, `import()` and CSS `@import` under `src/` into a graph, then walks it from the real entry point `src/main.jsx` (`main.jsx → AppRouter → AppDesktop → PrototypeA`).
- **The only place the classic page and A′ meet is `AppDesktop.jsx`**: it owns the state and ends with `if (IS_PROTOTYPE_A) return <PrototypeA …/>;` followed by the classic JSX. Its three classic-only imports are `Layout/Sidebar`, `Layout/BottomNav` and `Panels/InstrumentView`. Walking the graph **with those three edges cut** gives the set A′ reaches; everything `AppDesktop` imported and still reaches that way is KEEP (that includes every window A′ opens: `Modal`, `CompositionPanel`, `ControlPanel`, `PlaybackPanel`, `HelpModal`, `AboutModal`, `TheoryModal`, `ConfirmDialog`, and the drawer's `StudioPanel` / `DictionaryPanel` — the ticket's « 34 lines via the classic windows » and « 37 via the provisional drawer » stay).
- Result (208 non-test files under `src/`): **193 reached by A′**, **7 reached only through the cut edges (classic-only)**, **8 not reached by any import** (assets and files used by scripts/tests; see below). Plus 3 files that A′ reaches but that are redundant now: `AppMobile.jsx`, `AppTablet.jsx` (one-line façades `export { default } from './AppDesktop'`, mounted by `AppRouter`'s breakpoint switch) and `AppMobile.css` (imported by nobody).
- Command: `node scripts/import_graph.mjs --cut "src/AppDesktop.jsx>src/components/Layout/Sidebar.jsx" --cut "src/AppDesktop.jsx>src/components/Layout/BottomNav.jsx" --cut "src/AppDesktop.jsx>src/components/Panels/InstrumentView.jsx"` (run on a clean `git archive` of `origin/main`).

## Summary

| | Files |
|---|---|
| DELETE (non-test, `src/`) | 10 (7 classic-only by the graph + 2 façades + 1 dead CSS) |
| TRIM (shared files with a classic-only part) | 12 (`AppDesktop.jsx`, `AppRouter.jsx`, `layout.js`, `App.css`, `styles/layout.css`, `styles/modern-theme.css`, `Layout/AppHeader.jsx`, `setupTests.js`, 4 `i18n` files) |
| KEEP | everything else (listed below) |
| Tests deleted / repointed to A′ / edited | see § Tests |

**VMU-150** (« the sidebar intercepting clicks »): the Sidebar is `src/components/Layout/Sidebar.jsx` (+ `Sidebar.css`); it is DELETE, so the ticket closes by construction.

### DELETE — with the import-chain proof

| File | Imported by (non-test `src/`) | Reached from `main.jsx` without the cut edges? |
|---|---|---|
| `src/AppMobile.jsx` | `src/AppRouter.jsx` | **yes, via `src/AppRouter.jsx`** (a façade of AppDesktop, not a page) |
| `src/AppTablet.jsx` | `src/AppRouter.jsx` | **yes, via `src/AppRouter.jsx`** (a façade of AppDesktop, not a page) |
| `src/AppMobile.css` | nobody | no |
| `src/components/Layout/BottomNav.css` | `src/components/Layout/BottomNav.jsx` | no |
| `src/components/Layout/BottomNav.jsx` | `src/AppDesktop.jsx` | no |
| `src/components/Layout/PositionSelector.jsx` | `src/components/Panels/InstrumentView.jsx` | no |
| `src/components/Layout/Sidebar.css` | `src/components/Layout/Sidebar.jsx` | no |
| `src/components/Layout/Sidebar.jsx` | `src/AppDesktop.jsx` | no |
| `src/components/Panels/FoldSection.jsx` | `src/components/Panels/InstrumentView.jsx` | no |
| `src/components/Panels/InstrumentView.jsx` | `src/AppDesktop.jsx` | no |

### KEEP — every other non-test file under `src/` (A′ reaches it, or it is not part of the classic page)

| File | Evidence |
|---|---|
| `src/App.css` **(TRIM)** | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/AppDesktop.jsx` **(TRIM)** | reached from `main.jsx` (first via `src/AppRouter.jsx`) |
| `src/AppRouter.css` | reached from `main.jsx` (first via `src/AppRouter.jsx`) |
| `src/AppRouter.jsx` **(TRIM)** | reached from `main.jsx` (first via `src/main.jsx`) |
| `src/assets/react.svg` | not reached by any import from `main.jsx` — dead before this ticket, not classic-specific (see « Not touched ») |
| `src/assets/vintage-texture.jpg` | not reached by any import from `main.jsx` — dead before this ticket, not classic-specific (see « Not touched ») |
| `src/assets/vintage-texture.png` | not reached by any import from `main.jsx` — dead before this ticket, not classic-specific (see « Not touched ») |
| `src/audio/AudioEngine.js` | reached from `main.jsx` (first via `src/AppRouter.jsx`) |
| `src/audio/InstrumentPresets.js` | reached from `main.jsx` (first via `src/audio/AudioEngine.js`) |
| `src/audio/MidiExporter.js` | reached from `main.jsx` (first via `src/audio/td3SheetDoc.js`) |
| `src/audio/arpeggio.js` | reached from `main.jsx` (first via `src/hooks/useDictionaryPlayback.js`) |
| `src/audio/dictionaryVoices.js` | reached from `main.jsx` (first via `src/audio/AudioEngine.js`) |
| `src/audio/dispatch.js` | reached from `main.jsx` (first via `src/audio/useSequencer.js`) |
| `src/audio/drumVoices.js` | reached from `main.jsx` (first via `src/audio/useSequencer.js`) |
| `src/audio/masterMeter.js` | reached from `main.jsx` (first via `src/prototype/MasterMeter.jsx`) |
| `src/audio/measure/offlineRender.js` | not imported from `main.jsx`: it is the offline harness `scripts/audio_measure.mjs` loads (`npm run audio:check`) |
| `src/audio/measure/signalMetrics.js` | reached from `main.jsx` (first via `src/audio/dispatch.js`) |
| `src/audio/metronome.js` | reached from `main.jsx` (first via `src/hooks/useMetronome.js`) |
| `src/audio/playStep.js` | reached from `main.jsx` (first via `src/audio/useSequencer.js`) |
| `src/audio/td3Sheet.js` | reached from `main.jsx` (first via `src/audio/td3SheetDoc.js`) |
| `src/audio/td3SheetDoc.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/audio/trackMapping.js` | reached from `main.jsx` (first via `src/core/timeline.js`) |
| `src/audio/transportOwner.js` | reached from `main.jsx` (first via `src/audio/AudioEngine.js`) |
| `src/audio/useSequencer.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Audio/MixerStrip.jsx` | reached from `main.jsx` (first via `src/components/Panels/MixerPanel.jsx`) |
| `src/components/Common/ConfirmDialog.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Common/CustomSelect.css` | reached from `main.jsx` (first via `src/components/Common/CustomSelect.jsx`) |
| `src/components/Common/CustomSelect.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Common/DualToggle.css` | not reached by any import from `main.jsx` — dead before this ticket, not classic-specific (see « Not touched ») |
| `src/components/Common/DualToggle.jsx` | not reached by any import from `main.jsx` — dead before this ticket, not classic-specific (see « Not touched ») |
| `src/components/Common/InfoTooltip.css` | reached from `main.jsx` (first via `src/components/Common/InfoTooltip.jsx`) |
| `src/components/Common/InfoTooltip.jsx` | reached from `main.jsx` (first via `src/components/Panels/StudioPanel.jsx`) |
| `src/components/Common/LcdScreen.jsx` | reached from `main.jsx` (first via `src/components/Panels/StudioPanel.jsx`) |
| `src/components/Common/Modal.css` | reached from `main.jsx` (first via `src/components/Common/Modal.jsx`) |
| `src/components/Common/Modal.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Common/TargetNotesSelector.jsx` | reached from `main.jsx` (first via `src/components/Panels/DictionaryPanel.jsx`) |
| `src/components/Instruments/Fretboard.css` | reached from `main.jsx` (first via `src/components/Instruments/Fretboard.jsx`) |
| `src/components/Instruments/Fretboard.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/components/Instruments/InstrumentBar.css` | reached from `main.jsx` (first via `src/components/Instruments/InstrumentBar.jsx`) |
| `src/components/Instruments/InstrumentBar.jsx` | reached from `main.jsx` (first via `src/prototype/InstrumentHead.jsx`) |
| `src/components/Instruments/PianoKeyboard.css` | reached from `main.jsx` (first via `src/components/Instruments/PianoKeyboard.jsx`) |
| `src/components/Instruments/PianoKeyboard.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/components/Instruments/placementLabel.js` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/components/Instruments/positionPanel.js` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/components/Instruments/verticalNeckGeometry.js` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/components/Intelligence/CompositionPanel.css` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/components/Intelligence/CompositionPanel.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Intelligence/EuclideanCircle.css` | reached from `main.jsx` (first via `src/components/Intelligence/EuclideanCircle.jsx`) |
| `src/components/Intelligence/EuclideanCircle.jsx` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/components/Intelligence/ExportTargetPanel.jsx` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/components/Intelligence/HelpButton.jsx` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/components/Intelligence/PhasingVisualizer.css` | reached from `main.jsx` (first via `src/components/Intelligence/PhasingVisualizer.jsx`) |
| `src/components/Intelligence/PhasingVisualizer.jsx` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/components/Intelligence/PolyrhythmAlgebraPanel.jsx` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/components/Intelligence/SectionTitle.jsx` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/components/Intelligence/VoicingAlert.css` | reached from `main.jsx` (first via `src/components/Intelligence/VoicingAlert.jsx`) |
| `src/components/Intelligence/VoicingAlert.jsx` | reached from `main.jsx` (first via `src/components/Panels/DictPositionPanel.jsx`) |
| `src/components/Intelligence/balanceWord.js` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/components/Layout/AppHeader.jsx` **(TRIM)** | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Modals/AboutModal.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Modals/HelpModal.css` | reached from `main.jsx` (first via `src/components/Modals/HelpModal.jsx`) |
| `src/components/Modals/HelpModal.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Modals/TheoryModal.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Panels/ControlPanel.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Panels/DictChordPanel.jsx` | reached from `main.jsx` (first via `src/components/Panels/DictionaryPanel.jsx`) |
| `src/components/Panels/DictPositionPanel.jsx` | reached from `main.jsx` (first via `src/components/Panels/DictionaryPanel.jsx`) |
| `src/components/Panels/DictionaryPanel.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Panels/ExportMidi.css` | reached from `main.jsx` (first via `src/components/Panels/ExportMidi.jsx`) |
| `src/components/Panels/ExportMidi.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/components/Panels/HarmonicSeriesPanel.jsx` | reached from `main.jsx` (first via `src/components/Panels/DictionaryPanel.jsx`) |
| `src/components/Panels/MixerPanel.jsx` | reached from `main.jsx` (first via `src/components/Panels/PlaybackPanel.jsx`) |
| `src/components/Panels/PlaybackPanel.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Panels/SequencerPanel.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/components/Panels/StudioInfoBlock.css` | reached from `main.jsx` (first via `src/components/Panels/StudioInfoBlock.jsx`) |
| `src/components/Panels/StudioInfoBlock.jsx` | reached from `main.jsx` (first via `src/components/Panels/StudioPanel.jsx`) |
| `src/components/Panels/StudioPanel.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/components/Panels/TheoryLegend.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/components/Sequencer/Chance.css` | reached from `main.jsx` (first via `src/components/Sequencer/PianoRoll.jsx`) |
| `src/components/Sequencer/ChanceBar.jsx` | reached from `main.jsx` (first via `src/components/Panels/SequencerPanel.jsx`) |
| `src/components/Sequencer/DAWHelper.css` | reached from `main.jsx` (first via `src/components/Sequencer/DAWHelper.jsx`) |
| `src/components/Sequencer/DAWHelper.jsx` | reached from `main.jsx` (first via `src/components/Panels/SequencerPanel.jsx`) |
| `src/components/Sequencer/Groove.css` | reached from `main.jsx` (first via `src/components/Sequencer/PianoRoll.jsx`) |
| `src/components/Sequencer/GrooveBar.jsx` | reached from `main.jsx` (first via `src/components/Panels/SequencerPanel.jsx`) |
| `src/components/Sequencer/PianoRoll.css` | reached from `main.jsx` (first via `src/components/Sequencer/PianoRoll.jsx`) |
| `src/components/Sequencer/PianoRoll.jsx` | reached from `main.jsx` (first via `src/components/Panels/SequencerPanel.jsx`) |
| `src/components/Sequencer/RotaryKnob.jsx` | reached from `main.jsx` (first via `src/components/Sequencer/GrooveBar.jsx`) |
| `src/components/Sequencer/Vary.css` | reached from `main.jsx` (first via `src/components/Sequencer/PianoRoll.jsx`) |
| `src/components/Sequencer/VaryBar.jsx` | reached from `main.jsx` (first via `src/components/Panels/SequencerPanel.jsx`) |
| `src/components/Sequencer/knobMath.js` | reached from `main.jsx` (first via `src/components/Sequencer/RotaryKnob.jsx`) |
| `src/components/Visualizer/AudioVisualizer.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/context/AppContext.jsx` | reached from `main.jsx` (first via `src/main.jsx`) |
| `src/context/MusicEngineContext.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/context/PlaybackContext.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/core/acousticEngine.js` | reached from `main.jsx` (first via `src/components/Panels/HarmonicSeriesPanel.jsx`) |
| `src/core/bassEngine.js` | reached from `main.jsx` (first via `src/components/Panels/StudioPanel.jsx`) |
| `src/core/bassline.js` | reached from `main.jsx` (first via `src/hooks/useStudioMode.js`) |
| `src/core/bricks.js` | reached from `main.jsx` (first via `src/utils/persistedState.js`) |
| `src/core/chance.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/core/chordsForNote.js` | reached from `main.jsx` (first via `src/prototype/ChordsForNote.jsx`) |
| `src/core/compositionEngine.js` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/core/constants.js` | reached from `main.jsx` (first via `src/core/theory.js`) |
| `src/core/debugScale.js` | reached from `main.jsx` (first via `src/hooks/useDictionaryPlayback.js`) |
| `src/core/expert_theory_data.json` | reached from `main.jsx` (first via `src/core/theory.js`) |
| `src/core/extendedTheoryData.json` | reached from `main.jsx` (first via `src/components/Panels/DictionaryPanel.jsx`) |
| `src/core/fingeringLogic.js` | reached from `main.jsx` (first via `src/hooks/useMusicEngine.js`) |
| `src/core/fretboardLogic.js` | reached from `main.jsx` (first via `src/hooks/useDictionaryPlayback.js`) |
| `src/core/fretboardUtils.js` | reached from `main.jsx` (first via `src/components/Instruments/Fretboard.jsx`) |
| `src/core/generate/contract.js` | reached from `main.jsx` (first via `src/core/generate/generators.js`) |
| `src/core/generate/generators.js` | reached from `main.jsx` (first via `src/hooks/useStudioMode.js`) |
| `src/core/generate/registry.js` | reached from `main.jsx` (first via `src/core/generate/studio.js`) |
| `src/core/generate/studio.js` | reached from `main.jsx` (first via `src/hooks/useStudioMode.js`) |
| `src/core/groove.js` | reached from `main.jsx` (first via `src/audio/useSequencer.js`) |
| `src/core/guitarGrip.js` | reached from `main.jsx` (first via `src/audio/useSequencer.js`) |
| `src/core/harmonyEngine.js` | reached from `main.jsx` (first via `src/components/Panels/StudioPanel.jsx`) |
| `src/core/history.js` | reached from `main.jsx` (first via `src/hooks/useStudioMode.js`) |
| `src/core/instrumentWindow.js` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/core/keyChoice.js` | reached from `main.jsx` (first via `src/hooks/useStudioMode.js`) |
| `src/core/loopNotePlace.js` | reached from `main.jsx` (first via `src/core/guitarGrip.js`) |
| `src/core/loopWindow.js` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/core/noteEngine.js` | reached from `main.jsx` (first via `src/hooks/useDictionaryMode.js`) |
| `src/core/phasingDrift.js` | reached from `main.jsx` (first via `src/components/Intelligence/CompositionPanel.jsx`) |
| `src/core/pianoWindow.js` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/core/placements.js` | reached from `main.jsx` (first via `src/hooks/useDictionaryMode.js`) |
| `src/core/progressionEdit.js` | reached from `main.jsx` (first via `src/components/Panels/StudioPanel.jsx`) |
| `src/core/progressionPropose.js` | reached from `main.jsx` (first via `src/hooks/useStudioMode.js`) |
| `src/core/quickStart.js` | reached from `main.jsx` (first via `src/components/Panels/StudioPanel.jsx`) |
| `src/core/random.js` | reached from `main.jsx` (first via `src/hooks/useStudioMode.js`) |
| `src/core/realization.js` | reached from `main.jsx` (first via `src/hooks/useMusicEngine.js`) |
| `src/core/scalePositions.js` | reached from `main.jsx` (first via `src/core/placements.js`) |
| `src/core/sections.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/core/selectionOptions.js` | reached from `main.jsx` (first via `src/components/Panels/DictionaryPanel.jsx`) |
| `src/core/targetNotes.js` | reached from `main.jsx` (first via `src/hooks/useMusicEngine.js`) |
| `src/core/theory.js` | reached from `main.jsx` (first via `src/utils/persistedState.js`) |
| `src/core/timeline.js` | reached from `main.jsx` (first via `src/components/Panels/StudioPanel.jsx`) |
| `src/core/tonal-adapter.js` | reached from `main.jsx` (first via `src/core/theory.js`) |
| `src/core/tunings.js` | reached from `main.jsx` (first via `src/audio/useSequencer.js`) |
| `src/core/vary.js` | reached from `main.jsx` (first via `src/hooks/useStudioMode.js`) |
| `src/core/voicingEngine.js` | reached from `main.jsx` (first via `src/hooks/useStudioPlayback.js`) |
| `src/data/bricks.json` | reached from `main.jsx` (first via `src/core/bricks.js`) |
| `src/hooks/playbackUtils.js` | reached from `main.jsx` (first via `src/hooks/useDictionaryPlayback.js`) |
| `src/hooks/useAudioScheduler.js` | reached from `main.jsx` (first via `src/hooks/usePlaybackHandlers.js`) |
| `src/hooks/useBpmEditor.js` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/hooks/useBreakpoint.js` | reached from `main.jsx` (first via `src/AppRouter.jsx`) |
| `src/hooks/useDebugExport.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/hooks/useDictionaryMode.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/hooks/useDictionaryPlayback.js` | reached from `main.jsx` (first via `src/hooks/usePlaybackHandlers.js`) |
| `src/hooks/useEscapeKey.js` | reached from `main.jsx` (first via `src/components/Modals/AboutModal.jsx`) |
| `src/hooks/useFretboard.js` | reached from `main.jsx` (first via `src/components/Instruments/Fretboard.jsx`) |
| `src/hooks/useFretboardPlayback.js` | reached from `main.jsx` (first via `src/hooks/usePlaybackHandlers.js`) |
| `src/hooks/useKeyboardShortcuts.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/hooks/useMediaQuery.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/hooks/useMetronome.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/hooks/useMusicEngine.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/hooks/usePianoWindow.js` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/hooks/usePlaybackHandlers.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/hooks/useStudioMode.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/hooks/useStudioPlayback.js` | reached from `main.jsx` (first via `src/hooks/usePlaybackHandlers.js`) |
| `src/i18n/en.js` **(TRIM)** | reached from `main.jsx` (first via `src/i18n/translations.js`) |
| `src/i18n/fr.js` **(TRIM)** | reached from `main.jsx` (first via `src/i18n/translations.js`) |
| `src/i18n/pt.js` **(TRIM)** | reached from `main.jsx` (first via `src/i18n/translations.js`) |
| `src/i18n/translations.js` | reached from `main.jsx` (first via `src/context/AppContext.jsx`) |
| `src/i18n/zh.js` **(TRIM)** | reached from `main.jsx` (first via `src/i18n/translations.js`) |
| `src/index.css` | reached from `main.jsx` (first via `src/main.jsx`) |
| `src/layout.js` **(TRIM)** | reached from `main.jsx` (first via `src/hooks/useBreakpoint.js`) |
| `src/main.jsx` | entry point |
| `src/prototype/BassLane.css` | reached from `main.jsx` (first via `src/prototype/BassLane.jsx`) |
| `src/prototype/BassLane.jsx` | reached from `main.jsx` (first via `src/components/Panels/SequencerPanel.jsx`) |
| `src/prototype/ChordLane.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/ChordsForNote.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/InstrumentHead.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/KeyChordsRow.jsx` | reached from `main.jsx` (first via `src/prototype/SelectionRow.jsx`) |
| `src/prototype/MasterMeter.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/MathDock.css` | reached from `main.jsx` (first via `src/prototype/MathDock.jsx`) |
| `src/prototype/MathDock.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/PhoneDrawer.css` | reached from `main.jsx` (first via `src/prototype/PhoneDrawer.jsx`) |
| `src/prototype/PhoneDrawer.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/PhoneSettings.css` | reached from `main.jsx` (first via `src/prototype/PhoneSettings.jsx`) |
| `src/prototype/PhoneSettings.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/PositionPanel.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/PositionRail.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/PrototypeA.css` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/PrototypeA.jsx` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/prototype/SectionRow.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/SelectionRow.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/Td3Sheet.css` | reached from `main.jsx` (first via `src/prototype/Td3Sheet.jsx`) |
| `src/prototype/Td3Sheet.jsx` | reached from `main.jsx` (first via `src/prototype/BassLane.jsx`) |
| `src/prototype/TryBar.jsx` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/aPrimeAccess.js` | not imported from `main.jsx` on purpose (« NEVER imported by the page »): the A′-ACCÈS list that `PrototypeAAccess.test.jsx` and `scripts/s1_probe.mjs` (S1-20) read |
| `src/prototype/aPrimeType.css` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/prototype/s1Scenarios.js` | reached from `main.jsx` (first via `src/prototype/PrototypeA.jsx`) |
| `src/styles/animations.css` | reached from `main.jsx` (first via `src/App.css`) |
| `src/styles/buttons.css` | reached from `main.jsx` (first via `src/App.css`) |
| `src/styles/layout.css` **(TRIM)** | reached from `main.jsx` (first via `src/App.css`) |
| `src/styles/modern-theme.css` **(TRIM)** | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/styles/panels.css` | reached from `main.jsx` (first via `src/App.css`) |
| `src/styles/tokens.css` | reached from `main.jsx` (first via `src/main.jsx`) |
| `src/utils/debug.js` | reached from `main.jsx` (first via `src/AppDesktop.jsx`) |
| `src/utils/persistedState.js` | reached from `main.jsx` (first via `src/context/AppContext.jsx`) |


## TRIM — what is cut in each shared file

| File | Cut |
|---|---|
| `src/layout.js` | `?layout=classic` is no longer read; `choosePage`, `isWideViewport`, `PAGE`, `IS_PROTOTYPE_A` and `A_PRIME_QUERY` go (A′ is the only page). `?prototype=a` stays (alias used by the S1 probe and ~20 test files); `IS_PHONE`, `IS_TABLET`, the queries and hooks stay. An old `?layout=classic` URL therefore opens A′ in the variant its width says. |
| `src/AppDesktop.jsx` | The classic JSX (header, grid, sidebar / bottom nav, « Studio & Harmonie » modal, `InstrumentView`, footer), `sidebarOpen`, `showStudioModal`, `isMobile`, the `body.sidebar-open` effect and the imports only they used. It now always returns `<PrototypeA …/>`; `pianoOwnsOctave` is `true`. |
| `src/AppRouter.jsx` | The breakpoint switch (Desktop / Tablet / Mobile were the same component): it mounts `AppDesktop` once, so a resize no longer remounts the app. |
| `src/components/Layout/AppHeader.jsx` | The default export `AppHeader` (the classic header row with the page `<h1>`); `HeaderActions`, which A′ and the phone settings use, stays. |
| `src/App.css`, `src/styles/layout.css`, `src/styles/modern-theme.css` | Rules whose selectors use a class that only deleted code rendered (`.app-container*`, `.app-header*`, `.main-layout-grid`, `.sidebar-*`, `.bottom-nav-btn`, `.fold-section__*`, `.btn-playback-premium`, `.app-footer*`, `.app-main-content`, `.drawer-header-actions`, `.fretboard-scroll-container`, `.theme-modern .main-content`). A class is dead when no non-test `src/**/*.js(x)` mentions it and a deleted file did. Classes inside `:is()` / `:not()` are left. |
| `src/setupTests.js` | The `?layout=classic` default URL (the suite now gets A′ in its desktop variant). |
| `src/i18n/{fr,en,pt,zh}.js` | 15 keys only deleted code read: `sectionSequencer`, `foldSectionExpanded`, `foldSectionCollapsed`, `instrumentPiano`, `instrumentGuitar`, `instrumentBass`, `rootStringLabel`, `voicingSelector`, `sidebar.clickToEditBpm`, `rootOnString`, `resetFocus`, `resetVoicing`, `guitarLabel`, `bassLabel`, `barreLegend`. |

### Deliberately NOT trimmed (listed in the PR as follow-ups, no behaviour change)

- `omitDirect` in `StudioPanel`, `DictionaryPanel`, `DictChordPanel`, `ControlPanel`, `PlaybackPanel`: `AppDesktop` always passes it now, so the `!omitDirect` branches are classic-only. Removing them means rewriting the panels' own unit tests and `ClassicPageDuplicates.test.jsx` (which renders them without the prop on purpose); too wide for a deletion ticket.
- `collapsedSections` / `toggleSection` (the fold sections of VMU-112): still in `AppContext` and the engine context value, read by nothing in A′. Same reason.
- `pianoOwnsOctave` option of `useDictionaryMode` / `useMusicEngine` and `octaveClearsPlacement`: hook-level options with their own tests; only `AppDesktop` chooses the value.
- `src/components/Common/DualToggle.{jsx,css}`, `src/assets/*`: not reached by any import **before** this ticket (dead since VMU-134 / the Vite template); not classic-specific, left alone.

## Not touched

`src/core/theory.js`, `src/core/timeline.js` — unchanged.

## Tests

Baseline on `origin/main`: **282 files, 4264 tests** green. After this change: **276 files, 4206 tests** green (6 test files and 58 tests fewer; counts from `npm test`).

| Test file | Action | Why |
|---|---|---|
| `components/__tests__/InstrumentView.test.jsx` | DELETE | Tests `InstrumentView` (fold sections, position selectors by default): the component is deleted. Fold sections are « ABSENT-PRÉVU » in the parity audit (L1b: « trois colonnes toujours là »). |
| `components/__tests__/InstrumentView.playInstrument.test.jsx` | DELETE | Same component; the tile ▶ behaviour is kept, driven on A′, by `InstrumentTilePlay.integration.test.jsx`. |
| `components/Layout/__tests__/PositionSelector.test.jsx` | DELETE | `PositionSelector` is deleted; A′'s position rail / panel have `PositionRail.test`, `PrototypePositionPanel.test`, `positionPanel.test`. |
| `components/__tests__/PlacementsBehaviour.test.jsx` | DELETE | Drives the position controls through the deleted `InstrumentView` + `PositionSelector`. **To port** (not silently lost): « chord shape kept across an octave change », « out-of-range warning computed on the real shape », « default position label ». |
| `__tests__/ClassicPageOctave.test.jsx` | DELETE | Characterization of the classic page's octave; its own header says the page is no longer a design target. |
| `__tests__/FoldSectionHeaderLayout.test.js` | DELETE | Reads `.fold-section__header` in `App.css`: the rule is deleted with `FoldSection`. |
| `__tests__/ConfirmChange.test.jsx` (21) | REPOINT to A′ | The confirm dialog is shared; now driven through A′'s drawer (`?drawer=open`), selection-row style menu and `nav.mode-*` tabs. |
| `__tests__/PersistedReload.test.jsx` (13→14) | REPOINT to A′ | State persistence. A′ has no « Octave de base » menu nor `+2` segment: the two octaves are asserted through what is stored/restored (same persistence code). |
| `__tests__/MetronomeControls.test.jsx`, `BpmControls.test.jsx` | REPOINT to A′ | Metronome button (`jouer.metronome`) and tempo field (`jouer.tempo-saisie`) replace the sidebar's button and `.bpm-badge`. |
| `__tests__/GlobalNotationToggle.test.jsx`, `EuNotationDefault.test.jsx`, `InstrumentTilePlay.integration.test.jsx`, `PlaybackHandlersContract.test.jsx`, `App.integration.test.jsx`, `BassIntelligence.integration.test.jsx`, `QA_Journeys.integration.test.jsx` | REPOINT to A′ | Same features, A′'s `data-fn` selectors, through the new `__tests__/aPrimeHarness.jsx`. `App.integration` « renders the app title »: A′ has **no `<h1>`** (surprise, listed in the PR) — the test now checks A′'s root, transport and three instruments. `QA_Journeys` Journey 3 (breakpoint → AppMobile / AppTablet) becomes « AppRouter mounts A′ ». |
| `prototype/__tests__/PageChoice.test.jsx`, `__tests__/TabletRouting.test.js` | REWRITE | New contract: one page; `?layout=classic` is ignored; `choosePage` / `PAGE` are gone. |
| `components/__tests__/AppRoot.test.jsx`, `__tests__/SamplerPreload.test.jsx`, `__tests__/LiteralColors.test.js`, `__tests__/Fonts.test.js`, `__tests__/PhoneLayoutOverflow.test.js`, `__tests__/ScriptRepoRoot.test.js` | EDIT | Mechanical: Suspense around the lazy A′, removed mocks / file entries of deleted files, one `App.css` scrim exception fewer. |

## Probes

| Probe | Decision |
|---|---|
| `layout:probe` (`scripts/layout_probe.mjs`) | DELETE (named by the coordinator). It measured the size of the three classic windows at 7 viewports. **To port** (measurement lost): the size / body scroll of A′'s « Math & Rythmes » and « Instruments & Audio » windows (same `Modal`; A′ selectors `[data-fn="composer.math-ouvrir"]` — Dictionary mode only — and `[data-fn="son.ouvrir"]`), and of the Studio panel in the drawer (`[data-testid="proto-drawer-toggle"]`). |
| `instruments:probe` | TRIM: the classic half (`normal`) deleted, A′ half (`proto`) kept. |
| `display:probe` | TRIM: point 41 (classic page, octave moves the necks) deleted. |
| `s1:probe` | Classic controls replaced: an old `?layout=classic` URL must open A′ (S1-30, S1-33). |
| `style:probe`, `metronome:probe`, `tempo:probe`, `quickstart:probe`, `chordnames:probe` | REPOINT to A′ (selectors in the PR). `chordnames_probe` and `quickstart_probe` have no npm script; run with `node`. |
| `dictionary_replay:probe`, `style:data`, `audio:check` | Unchanged (already A′ / data only). |

