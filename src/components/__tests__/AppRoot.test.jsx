import React, { Suspense } from "react";
import { describe, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import AppDesktop from "../../AppDesktop";

vi.mock("../../audio/AudioEngine", () => ({
  masterAnalyser: { 
    connect: vi.fn(), 
    disconnect: vi.fn(), 
    getValue: () => new Float32Array(64) 
  },
  instrumentVols: {
    piano: { volume: { value: 0 }, connect: vi.fn() },
    bass: { volume: { value: 0 }, connect: vi.fn() },
    kick: { volume: { value: 0 }, connect: vi.fn() },
    snare: { volume: { value: 0 }, connect: vi.fn() },
    hat: { volume: { value: 0 }, connect: vi.fn() },
    guitar: { volume: { value: 0 }, connect: vi.fn() }
  },
  setInstrumentVolume: vi.fn(),
  playDrumHit: vi.fn(),
  getGuitarSynth: vi.fn(),
  initGuitarSampler: vi.fn(),
  playBassNote: vi.fn(),
  getPianoSynth: vi.fn(),
}));

vi.mock("../../audio/useSequencer", () => ({
  // T3: DAWHelper no longer imports resolveMeasureChord from this module (it
  // reads the timeline document, core/timeline.js), and the function is
  // gone; its stub, which kept this whole-module mock from breaking
  // DAWHelper since VMU-131, is removed with it.
  useSequencer: () => ({
    isAudioReady: true,
    setIsAudioReady: vi.fn(),
    isPlaying: false,
    setIsPlaying: vi.fn(),
    masterVolume: 0,
    setMasterVolume: vi.fn(),
    currentBpm: 120,
    setCurrentBpm: vi.fn(),
    instrumentVolumes: {
      piano: 0,
      bass: 0,
      kick: 0,
      snare: 0,
      hat: 0,
      guitar: 0
    },
    handleInstrumentVolumeChange: vi.fn(),
    currentStep: 0,
    togglePlayback: vi.fn(),
    handleBpmChange: vi.fn(),
    currentlyPlayingNotes: [],
    isPianoReady: true,
  }),
}));

import { AppProvider } from "../../context/AppContext";

describe("App runtime error trap", () => {
  it("renders app without throwing", () => {
    // This will throw the exact error that causes the black screen!
    try {
      renderToString(
        <AppProvider>
          {/* A′ is a lazy chunk (VMU-191): the server render stops at the fallback,
              which is enough to catch an error thrown by AppDesktop's own hooks. */}
          <Suspense fallback={null}>
            <AppDesktop />
          </Suspense>
        </AppProvider>
      );
    } catch(e) {
      console.error("APP CRASH TRACE:", e.stack);
      throw e;
    }
  });
});
