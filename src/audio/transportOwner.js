// @ts-check
/**
 * transportOwner.js — the one owner of Tone's Transport: whether it runs
 * (VMU-163 §4 decision / VMU-165), its tempo, and the context's scheduling
 * look-ahead (T2 / VMU-025). It never touches the mixer or the click/step
 * sound.
 *
 * ## One copy of the state (T2, decisions 1, 2 and 4)
 *
 * - **Tempo** — `setTempo(bpm)` is the only production code that writes
 *   `transport.bpm`. Before T2 there were three writers (AudioEngine.setBpm
 *   on a style change, useSequencer's first Play, useSequencer's
 *   handleBpmChange), each paired with a separate React `setCurrentBpm`.
 * - **lookAhead** — `unlockAudio()` is the only production code that writes
 *   it (and the scheduler's `updateInterval`, VMU-266). Before T2,
 *   AudioEngine.initAudio and useSequencer's first Play each set it after
 *   their own `Tone.start()`.
 * - **Playing / metronome / tempo, for the screen** — React no longer keeps
 *   its own `isPlaying`, `metronomeOn` or `currentBpm`: useSequencer and
 *   useMetronome read `getTransportState()` through `subscribe`
 *   (`useSyncExternalStore`). The owner is the source because it is the one
 *   that must decide synchronously, inside a click, whether Stop may stop the
 *   transport; React only displays the answer. The reverse (React as the
 *   source, the owner told after each render) is what VMU-163-fix2 removed.
 *
 * `src/audio/__tests__/TempoOwnership.test.js` guards the first two,
 * `TransportStateAgreement.test.jsx` the third.
 *
 * ## The rule (coordinator's decision 4, VMU-163-fix2 brief)
 *
 * The transport runs if and only if the music is playing OR the metronome is
 * on. `useSequencer.js` and `metronome.js` report their own intent here and
 * never call `transport.start()` / `.stop()` themselves — this file is the
 * only production module that does (besides `audio/measure/**`, which drives
 * the transport directly to *reproduce* what a real Play/Stop does, and
 * tests). `src/audio/__tests__/TransportOwnership.test.js` is the guard that
 * keeps it that way.
 *
 * - Play (`playMusic`) always restarts the song from its own beginning: it
 *   stops the transport (which resets its tick position to 0 — confirmed
 *   below), then registers the caller's own repeat, then starts it again —
 *   so step 0 of the music sounds at tick 0, not at the next 16th-note
 *   boundary after the click (decision 2). The metronome (already running or
 *   not) re-anchors to that same zero for free — no code here touches it —
 *   because both `metronome.js` and `useSequencer.js` now register their
 *   repeats with an explicit start of `0` (decision 1, "one grid"), and Tone
 *   recomputes every repeat event's next fire time whenever the transport
 *   emits "ticks" or "start" (`TransportRepeatEvent._restart`, confirmed by
 *   reading node_modules/tone/build/esm/core/clock/TransportRepeatEvent.js:
 *   83-99).
 * - Stop (`stopMusic`) stops the transport only if the metronome is off —
 *   turning the music off must never silence a metronome that is still on
 *   (VMU-056: it runs during playback *and* alone).
 * - Turning the metronome on (`enableMetronome`) starts the transport only if
 *   nothing already has it running, and never resets position — only Play
 *   restarts the song; the metronome joining mid-playback must not do it too.
 * - Turning the metronome off (`disableMetronome`) stops the transport only
 *   if the music is not playing.
 *
 * ## Why `stop(); register(); start();` and not `transport.ticks = 0`
 *
 * The first version of this function set `transport.ticks = 0` before
 * registering, on the reasoning that `Transport.js`'s `ticks` setter
 * (node_modules/tone/build/esm/core/clock/Transport.js:449-467) re-anchors
 * every live repeat event by emitting "stop"/"start". **That reasoning was
 * wrong in one case, caught by the offline harness, not by the mocked unit
 * tests below** (VMU-163-fix2, own regression during this ticket): when the
 * transport is already started (the metronome had it running before Play),
 * that setter's own code schedules the reset for "the next tick boundary"
 * (`time = now + remainingTick`) instead of applying it immediately — so a
 * repeat registered right after still saw the *pre-reset* tick count at
 * construction (confirmed with `metronome-then-play-midbar`'s debug
 * instrumentation: `transport.ticks` read the old value, and zero step
 * events were ever captured for the whole render). `transport.stop()`, by
 * contrast, resets the tick position synchronously and unconditionally
 * (confirmed the same way: `transport.ticks` reads `0` immediately after)
 * regardless of whether the transport was running — which is also exactly
 * what the pre-fix `Tone.Transport.stop(); Tone.Transport.start();` in
 * `useSequencer.js`'s old `togglePlayback` did, and what the already-proven
 * `metronome-phase-restart` scenario (this ticket's predecessor) relies on.
 * The bug this ticket fixes was never in stopping-then-starting itself — it
 * was in the *ordering* (registering before the restart, not after) and in
 * the *anchor* (no explicit `0`); reusing the same primitive the app was
 * already calling, just correctly ordered and anchored, is the fix.
 *
 * @module audio/transportOwner
 */
import * as Tone from "tone";

/**
 * Tempo before anything sets one: Tone's own Transport default, and the
 * Studio's (useSequencer used to open at `useState(120)`).
 */
export const DEFAULT_BPM = 120;

/**
 * Scheduling safety margin (seconds) between "now" and when Tone actually
 * schedules an event: reduces glitches under CPU load. Set after
 * `Tone.start()`, as both former writers did.
 */
export const LOOK_AHEAD_SEC = 0.1;

/**
 * How often (seconds) the context's clock wakes the scheduler: half what Tone
 * derives from `lookAhead` (0.05, VMU-266).
 *
 * A step callback fires on the first wake-up after it falls due (`time -
 * lookAhead`), so a callback's margin is between `updateInterval` and
 * `lookAhead` before the work that blocks the thread: 50 to 100 ms at 0.05,
 * 75 to 100 ms at 0.025. With the Play and display renders no longer holding
 * the thread, this is what decided the second step's margin at 3840x2160 with
 * the melody: 26.6 and 32.5 ms in two of 12 runs at 0.05, 64 to 96 ms in 20 of
 * 20 at 0.025. It does not touch `lookAhead` (no latency added anywhere).
 */
export const UPDATE_INTERVAL_SEC = 0.025;

/**
 * How long after the usual start (one `lookAhead` after the click) Play
 * starts the transport, in seconds (VMU-266).
 *
 * Clicking Play makes React render the page (57 to 92 ms at 3840x2160, dev
 * build, VMU-263 audit § 1.2) on the one thread that also runs the step
 * callback: tick 0 was due at `now + lookAhead` (100 ms), the callback ran
 * 93 to 101 ms after the click, and the first step's notes had -11.6 to
 * +0.9 ms of margin (a note scheduled in the past starts at `currentTime`
 * with its attack cut). Starting this much later moves tick 0 away from that
 * render: the margin of step 0 gains the same amount (-11.7 to 0.7 ms before,
 * 51 to 63 ms after, five runs at 3840x2160 with the melody). It costs the same on the first sound after Play
 * (100 ms + this, instead of 100 ms).
 *
 * The delay moves the *transport*: the step loop and the metronome both ride
 * its ticks, so they stay on one grid (the module docstring's "one grid").
 */
export const PLAY_START_DELAY_SEC = 0.06;

/**
 * @typedef {Object} TransportState
 * @property {boolean} musicPlaying true while the sequencer plays — set only by playMusic/stopMusic
 * @property {boolean} metronomeOn true while the metronome is on — set only by enableMetronome/disableMetronome
 * @property {number} bpm the tempo the transport is set to — set only by setTempo
 */

/**
 * The owner's whole state. Replaced, never mutated, so the same object is
 * returned until something changes — what `useSyncExternalStore` requires
 * of a snapshot.
 * @type {Readonly<TransportState>}
 */
let state = Object.freeze({ musicPlaying: false, metronomeOn: false, bpm: DEFAULT_BPM });

/** @type {Set<() => void>} */
const listeners = new Set();

/** @param {Partial<TransportState>} patch */
function update(patch) {
  const next = { ...state, ...patch };
  if (next.musicPlaying === state.musicPlaying && next.metronomeOn === state.metronomeOn && next.bpm === state.bpm) {
    return;
  }
  state = Object.freeze(next);
  listeners.forEach((listener) => listener());
}

/**
 * Subscribes to state changes (the `subscribe` half of useSyncExternalStore).
 * @param {() => void} listener
 * @returns {() => void} unsubscribe
 */
export function subscribe(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The current state (the `getSnapshot` half of useSyncExternalStore). Read it
 * at call time inside handlers, rather than a value captured by a render: two
 * clicks before an `await` resolves must see each other's effect.
 * @returns {Readonly<TransportState>}
 */
export function getTransportState() {
  return state;
}

function transport() {
  return Tone.getTransport();
}

/**
 * Sets the tempo — the only production writer of `transport.bpm` (T2,
 * decision 1). A style change, the BPM badge or slider, and the first Play
 * all come through here; the metronome and the step loop schedule in musical
 * time ("4n", "16n"), so they follow without being told.
 *
 * Ignores anything that is not a positive finite number, as
 * useSequencer.handleBpmChange used to for non-numbers: a tempo of 0 or NaN
 * would stall the transport.
 *
 * @param {number | string} bpm
 */
export function setTempo(bpm) {
  const value = Number(bpm);
  if (!Number.isFinite(value) || value <= 0) return;
  transport().bpm.value = value;
  update({ bpm: value });
}

/**
 * Unlocks the audio context and sets its look-ahead — the only production
 * writer of `lookAhead` (T2, decision 2). Every path that starts audio goes
 * through here: AudioEngine.initAudio (the Dictionary, the fretboard, the
 * metronome) and the Studio's first Play (useSequencer.togglePlayback).
 *
 * `Tone.context`, not `getContext()`, deliberately: it is what both former
 * writers used, it is the same object in the app (one real-time context for
 * the page's life — the reasoning in metronome.js's header), and the offline
 * harness never calls this.
 */
export async function unlockAudio() {
  await Tone.start();
  Tone.context.lookAhead = LOOK_AHEAD_SEC;
  // After the lookAhead: its setter derives the interval from it.
  /** @type {import("tone").Context} */ (Tone.context).updateInterval = UPDATE_INTERVAL_SEC;
}

/**
 * Play: the music always starts from its own beginning.
 *
 * `stop()` first — synchronously resets the tick position to 0, whether or
 * not the transport was already running (see the module docstring's "why
 * stop(); register(); start();" for what was tried and measured wrong).
 * `registerSteps(transport)` then synchronously registers the caller's own
 * step repeat (with an explicit start of `0`, decision 1), *before* the
 * transport is started again, so the first step is scheduled for the same
 * tick the position was just reset to (decision 2). Doing it in the other
 * order — starting first, registering later — is the pre-fix bug: by the
 * time a deferred registration ran (a React effect, one render after
 * `Tone.Transport.start()`), the transport had already ticked forward by
 * however long the render took (measured 9.6 ms in the app), so the music's
 * own grid anchored late relative to the metronome's.
 *
 * @param {(transport: import("tone").Transport) => void} registerSteps
 */
export function playMusic(registerSteps) {
  transport().stop();
  registerSteps(transport());
  transport().start(`+${PLAY_START_DELAY_SEC}`);
  update({ musicPlaying: true });
}

/**
 * Stop: the music stops; the transport itself stops only if the metronome is
 * not keeping it alive (VMU-056).
 *
 * `unregisterSteps(transport)` must synchronously clear the caller's own step
 * repeat — always, whether or not the transport itself actually stops, since
 * a metronome-kept-alive transport must not keep firing stale step events.
 *
 * @param {(transport: import("tone").Transport) => void} unregisterSteps
 */
export function stopMusic(unregisterSteps) {
  unregisterSteps(transport());
  if (!state.metronomeOn) {
    transport().stop();
  }
  update({ musicPlaying: false });
}

/**
 * Metronome on: starts the transport only if nothing already has it running.
 * Never resets position — only Play does that (decision 4); the metronome
 * joining mid-playback re-anchors to the existing grid for free (decision 1),
 * and joining while nothing plays just starts wherever ticks already are
 * (0, from the last full stop).
 *
 * @param {(transport: import("tone").Transport) => void} registerClick
 */
export function enableMetronome(registerClick) {
  registerClick(transport());
  // `state.musicPlaying` too: for PLAY_START_DELAY_SEC after Play, Tone still
  // reads the transport as "stopped" (it starts a moment from now), and
  // starting it here would move the music's tick 0 to now (VMU-266).
  if (!state.musicPlaying && transport().state !== "started") {
    transport().start();
  }
  update({ metronomeOn: true });
}

/**
 * Metronome off: stops the transport only if the music is not playing.
 *
 * @param {(transport: import("tone").Transport) => void} unregisterClick
 */
export function disableMetronome(unregisterClick) {
  unregisterClick(transport());
  if (!state.musicPlaying) {
    transport().stop();
  }
  update({ metronomeOn: false });
}
