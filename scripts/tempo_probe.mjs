#!/usr/bin/env node
/**
 * tempo_probe.mjs — T2 (VMU-025 / VMU-153) measure 4: a Playwright probe
 * against the real served app, like scripts/metronome_probe.mjs.
 *
 *   npm run tempo:probe                 # human-readable table
 *   npm run tempo:probe -- --json       # JSON
 *
 * Port: TEMPO_PROBE_PORT (default 5199, this repo's convention for these
 * harnesses — never 4173). Reuses a dev server already listening there.
 *
 * ## What it checks
 *
 * 1. **Tempo** — the BPM the screen shows equals the tempo the app really
 *    plays at. The real tempo is read from the metronome's own clicks: every
 *    Web Audio `start(when)` is wrapped (same technique and same stack-based
 *    identification of the click as metronome_probe.mjs), and the interval
 *    between consecutive clicks' `when` — the exact AudioContext times the
 *    app scheduled — must equal 60/BPM within 1 ms. Steps: metronome on at
 *    the default style; change style twice while it runs (each style imposes
 *    its tempo); edit the BPM badge. Each step reads the badge, then the
 *    clicks scheduled after it.
 * 2. **Mixer** — after the first Play, the gain each mixer node really has.
 *    Read without adding any code to the app: the page imports the same
 *    `/src/audio/AudioEngine.js` module instance the app runs (Vite serves
 *    source modules at one URL, so the import returns the live instance) and
 *    reads `instrumentVols[name].volume` — Tone's dB view and the native
 *    AudioParam's linear value. Compared with what the mixer displays (the
 *    level text under each fader, "… dB"). VMU-269: each channel is found by
 *    its instrument id (`data-mixer-channel`), never by its position, and the
 *    channels on screen must be exactly the keys of `engine.instrumentVols`:
 *    a missing, extra, duplicated or unreadable one is a failure that names it.
 *    Control that the instance is the live one, not a second copy: where
 *    `transportOwner.getTransportState` exists (T2 and later), its `bpm` must
 *    equal the badge — a fresh copy would read its 120 default.
 *    VMU-171 (one setting per mode): the same check in both modes and across
 *    a round trip — Studio first Play; Studio bass fader to -2; Dictionary on
 *    arrival (its own setting, which must not show the Studio's -2);
 *    Dictionary guitar fader to -2.5 (a half step); back to Studio (bass -2, guitar
 *    untouched); back to Dictionary (guitar -2.5). Faders are moved like a drag
 *    (native value setter + `input` event). Each node is fed a silent
 *    constant before it is read — see readMixer for why.
 */
import path from "node:path";
import process from "node:process";
import { repoRootFrom } from "./lib/repoRoot.mjs";

// VMU-166: decoded with fileURLToPath (a space or a "~" in the path broke .pathname).
const ROOT = repoRootFrom(import.meta.url);

const PORT = Number(process.env.TEMPO_PROBE_PORT ?? 5199);
const ORIGIN = `http://localhost:${PORT}`;

const args = process.argv.slice(2);
const AS_JSON = args.includes("--json");
const KEEP_OPEN = args.includes("--headed");

const TEMPO_TOLERANCE_MS = 1;
const GAIN_TOLERANCE_DB = 0.05;

// ─── dev server (same pattern as metronome_probe.mjs) ───────────────────

async function isServerUp() {
  try {
    const res = await fetch(`${ORIGIN}/`, { signal: AbortSignal.timeout(1500) });
    return res.status < 500;
  } catch {
    return false;
  }
}

async function startDevServer() {
  if (await isServerUp()) return { server: null, reused: true };
  const { createServer } = await import("vite");
  const server = await createServer({
    configFile: path.join(ROOT, "vite.config.js"),
    root: ROOT,
    logLevel: "warn",
    server: { port: PORT, strictPort: true },
  });
  await server.listen();
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (await isServerUp()) return { server, reused: false };
    await new Promise((r) => setTimeout(r, 200));
  }
  await server.close();
  throw new Error(`vite did not answer on ${ORIGIN} within 60s`);
}

// ─── in-page instrumentation (installed before any app script) ──────────

function installProbe() {
  Error.stackTraceLimit = 50;
  // @ts-ignore — page context
  window.__probeEvents = [];
  const wrap = (proto, kind) => {
    const original = proto.start;
    proto.start = function start(when, ...rest) {
      const stack = new Error().stack || "";
      // @ts-ignore
      window.__probeEvents.push({
        kind,
        when: typeof when === "number" ? when : 0,
        isMetronome: stack.includes("metronome.js"),
        t: performance.now(),
      });
      return original.apply(this, [when, ...rest]);
    };
  };
  wrap(OscillatorNode.prototype, "oscillator");
  wrap(AudioBufferSourceNode.prototype, "buffer");
}

// ─── page actions ───────────────────────────────────────────────────────

async function waitForAppReady(page) {
  // VMU-191: A′ is the only page (the probe used to drive the classic sidebar):
  // the header's mode tabs, the transport's tempo field and metronome button.
  await page.goto(`${ORIGIN}/`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-fn="nav.mode-studio"]').first().waitFor({ state: "attached", timeout: 30_000 });
  await page.locator('[data-fn="nav.mode-studio"]').first().evaluate((el) => el.click());
  await page.locator('[data-fn="jouer.tempo-saisie"]').first().waitFor({ state: "attached", timeout: 15_000 });
}

/** element.click(), not a coordinate click: see metronome_probe.mjs. */
async function clickEl(locator) {
  return locator.first().evaluate((el) => {
    el.click();
    return performance.now();
  });
}

async function readBadge(page) {
  const text = await page.locator('[data-fn="jouer.tempo-saisie"]').first().textContent();
  return Number(String(text).trim());
}

async function closeModal(page) {
  const close = page.locator('.modal-container .modal-close-btn');
  if (await close.count()) await clickEl(close);
}

/**
 * Picks the style whose label matches, in the selection row's style menu (A′:
 * the Studio panel's own copy is omitted from the drawer, VMU-216).
 */
async function chooseStyle(page, labelRegex) {
  return chooseStyleInPanel(page, labelRegex);
}

async function chooseStyleInPanel(page, labelRegex) {
  await clickEl(page.locator(".proto-a__field--style .custom-select-header"));
  await page.locator('[data-testid="custom-select-dropdown"]').first().waitFor({ state: "attached", timeout: 5_000 });
  const item = page.locator('[data-testid="custom-select-dropdown"] .select-item', { hasText: labelRegex });
  if ((await item.count()) === 0) throw new Error(`style not found: ${labelRegex}`);
  return clickEl(item);
}

async function editBadge(page, bpm) {
  await clickEl(page.locator('[data-fn="jouer.tempo-saisie"]'));
  const input = page.locator('input[data-fn="jouer.tempo-saisie"]').first();
  await input.fill(String(bpm));
  await input.press("Enter");
  return page.evaluate(() => performance.now());
}

async function clicksSince(page, fromT) {
  const events = await page.evaluate(() => /** @type {any} */ (window).__probeEvents);
  return events
    .filter((e) => e.isMetronome && e.t >= fromT)
    .map((e) => e.when)
    .sort((a, b) => a - b);
}

const fmt = (n, d = 2) => (typeof n === "number" && Number.isFinite(n) ? n.toFixed(d) : String(n));

/**
 * Real tempo from the clicks scheduled after a change. The first interval
 * after a change can straddle it (one click at the old tempo, the next at
 * the new), so it is dropped; the median of the rest is the tempo.
 */
function tempoFromClicks(whens) {
  const intervals = whens.slice(1).map((t, i) => (t - whens[i]) * 1000).slice(1);
  if (intervals.length < 2) return { intervals, medianMs: null };
  const sorted = [...intervals].sort((a, b) => a - b);
  return { intervals, medianMs: sorted[Math.floor(sorted.length / 2)] };
}

async function tempoStep(page, name, action, settleMs) {
  const t = await action();
  await page.waitForTimeout(settleMs);
  const displayed = await readBadge(page);
  const whens = await clicksSince(page, t);
  const { intervals, medianMs } = tempoFromClicks(whens);
  const expectedMs = 60000 / displayed;
  const ok = medianMs != null && Math.abs(medianMs - expectedMs) <= TEMPO_TOLERANCE_MS;
  return {
    name,
    displayed,
    expectedMs,
    medianMs,
    clicks: whens.length,
    maxDeviationMs: intervals.length ? Math.max(...intervals.map((i) => Math.abs(i - expectedMs))) : null,
    ok,
  };
}

/**
 * Installs, once and for the whole run, a measuring tap on each mixer node:
 * a small DC (ConstantSource, offset 0.01 = -40 dBFS) into the node and an
 * analyser on its output. readMixer reads the output mean / DC, which is the
 * gain the node really renders — the audio, not a getter.
 *
 * Why not the param's `.value` getter (the first version): it returns the
 * value of the last render quantum the node *processed*, and Chrome does not
 * process a gain node with no live input. A node whose instrument had not
 * sounded since its level changed read its old value (guitar shown +1.5,
 * scheduled at 0.60 s, still reading 1.0 at 4.4 s).
 *
 * Why installed once, never disconnected (the second version connected and
 * disconnected a tap around each read): after such a cycle the *next* fader
 * ramp on that node was intermittently not rendered (bass 0 -> -2 dB, events
 * identical to a passing run). The same UI sequence with no intermediate tap,
 * measured once at the end, rendered correctly 3 times out of 3
 * (logs/debug_ui_ramp.mjs, not committed). The app does not do this; the
 * probe did. With one permanent tap there is no cycle.
 *
 * Reads happen with the transport stopped: an instrument sounding adds AC to
 * the mean. Probe-only; nothing in the app changes. The DC reaches the mix at
 * -40 dBFS in a headless browser nobody listens to.
 */
async function installTaps(page) {
  await page.evaluate(async () => {
    const engine = await import("/src/audio/AudioEngine.js");
    const DC = 0.01;
    const taps = {};
    for (const [name, vol] of Object.entries(engine.instrumentVols)) {
      // @ts-ignore — Tone internals: the node's own context and gain node
      const ctx = vol.context.rawContext;
      const src = ctx.createConstantSource();
      src.offset.value = DC;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      // @ts-ignore
      src.connect(vol.output._gainNode);
      // @ts-ignore
      vol.output._gainNode.connect(analyser);
      src.start();
      taps[name] = analyser;
    }
    // @ts-ignore — page context
    window.__mixerTaps = taps;
    // @ts-ignore
    window.__mixerTapDc = DC;
  });
}

async function readMixer(page) {
  return page.evaluate(async () => {
    const engine = await import("/src/audio/AudioEngine.js");
    let owner = null;
    try {
      owner = await import("/src/audio/transportOwner.js");
    } catch {
      owner = null;
    }
    // Measured, not read from the param: see installTaps for why and how.
    // @ts-ignore — page context
    const taps = window.__mixerTaps;
    if (!taps) throw new Error("installTaps() was not run before readMixer()");
    await new Promise((resolve) => setTimeout(resolve, 250));
    const nodes = {};
    for (const [name, vol] of Object.entries(engine.instrumentVols)) {
      const analyser = taps[name];
      const buf = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(buf);
      const mean = buf.reduce((a, b) => a + b, 0) / buf.length;
      // @ts-ignore
      const rendered = mean / window.__mixerTapDc;
      // @ts-ignore — Tone internals: Param._param is the param under Tone's wrapper
      const linear = vol.volume._param ? vol.volume._param.value : null;
      nodes[name] = {
        toneDb: vol.volume.value,
        renderedLinear: rendered,
        nativeDb: rendered > 0 ? 20 * Math.log10(rendered) : -Infinity,
        getterLinear: linear,
        // For the JSON output: what Tone scheduled, and when the read happened.
        // @ts-ignore — Tone internals
        events: (vol.volume._events?._timeline ?? []).map((e) => `${e.type}@${e.time.toFixed(3)}=${e.value.toFixed(4)}`),
        ctxTime: vol.context.currentTime,
      };
    }
    const waitedMs = 250;
    const ownerBpm = owner && typeof owner.getTransportState === "function" ? owner.getTransportState().bpm : null;
    // VMU-269: one entry per channel on screen, read inside its own container.
    // VMU-191: only the window's own channels (A′ shows other "n dB" texts).
    // VMU-171: `fader` is the value the browser holds. A range input snaps it
    // to its step, so this is where a 1 dB step would show (-1.5 held as -1);
    // jsdom does not apply that rule.
    const channels = [...document.querySelectorAll(".modal-container [data-mixer-channel]")].map((el) => {
      const text = [...el.querySelectorAll("*")]
        .filter((child) => child.children.length === 0)
        .map((child) => (child.textContent || "").trim())
        .find((t) => /^-?\d+(\.\d+)? dB$/.test(t));
      const input = /** @type {HTMLInputElement | null} */ (el.querySelector('input[type="range"]'));
      return {
        id: el.getAttribute("data-mixer-channel"),
        display: text == null ? null : Number(text.replace(" dB", "")),
        fader: input ? Number(input.value) : null,
      };
    });
    return { nodes, waitedMs, channels, ownerBpm };
  });
}

// ─── run ────────────────────────────────────────────────────────────────

const { chromium } = await import("playwright");
const dev = await startDevServer();
if (!AS_JSON) {
  console.log("\nVisualMusic tempo & mixer probe (T2 — VMU-025 / VMU-153)");
  console.log(`  dev server : ${ORIGIN}${dev.reused ? " (reused)" : " (started here)"}\n`);
}

const browser = await chromium.launch({ headless: !KEEP_OPEN, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(String(e)));
await page.addInitScript(installProbe);

/** Opens "Instruments & Audio" (where the mixer lives, in both modes), reads it, closes it. */
async function readMixerInModal(page) {
  await clickEl(page.locator('[data-fn="son.ouvrir"]'));
  await page.waitForTimeout(300);
  const m = await readMixer(page);
  await closeModal(page);
  return m;
}

/**
 * Moves one mixer fader the way a drag does: the native value setter, then
 * the `input` event React's onChange listens to.
 */
async function setFader(page, instrument, db) {
  await clickEl(page.locator('[data-fn="son.ouvrir"]'));
  await page.waitForTimeout(200);
  await page.evaluate(
    ({ id, value }) => {
      const el = document.querySelector(`.modal-container [data-mixer-channel="${id}"] input[type="range"]`);
      if (!el) throw new Error(`mixer channel "${id}" not found on screen: its fader cannot be moved`);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(el, String(value));
      el.dispatchEvent(new Event("input", { bubbles: true }));
    },
    { id: instrument, value: db },
  );
  await page.waitForTimeout(200);
  await closeModal(page);
}

async function switchMode(page, mode) {
  await clickEl(page.locator(`[data-fn="nav.mode-${mode === "dictionary" ? "dictionnaire" : mode}"]`));
  // The slider ramp is 50 ms; leave the node time to reach its target.
  await page.waitForTimeout(300);
}

/** The level each channel shows, keyed by instrument. */
function shownLevels(m) {
  return Object.fromEntries(m.channels.map((c) => [c.id, c.display]));
}

/**
 * One mixer observation: node gains vs the levels shown, and (when given)
 * the levels shown vs what this step expects — the latter is what proves
 * the two modes keep separate settings, not just that each is applied.
 */
function judgeMixer(name, m, expectShown) {
  const engineIds = Object.keys(m.nodes);
  const screenIds = m.channels.map((c) => c.id);
  // VMU-269: the two sets must match; every name in either one gets a row.
  const problems = [
    ...engineIds.filter((id) => !screenIds.includes(id)).map((id) => `channel "${id}" missing on screen`),
    ...screenIds.filter((id) => !engineIds.includes(id)).map((id) => `channel "${id}" on screen has no engine node`),
    ...screenIds.filter((id, i) => screenIds.indexOf(id) !== i).map((id) => `channel "${id}" on screen twice`),
  ];
  const rows = [...new Set([...screenIds, ...engineIds])].map((inst) => {
    const node = m.nodes[inst];
    const channel = m.channels.find((c) => c.id === inst);
    const display = channel ? channel.display : null;
    const fader = channel ? channel.fader : null;
    const applied = node != null && display != null && Math.abs(node.nativeDb - display) <= GAIN_TOLERANCE_DB;
    const expected = expectShown ? expectShown[inst] : null;
    const asExpected = expected == null || display === expected;
    const faderOk = fader === display;
    return { inst, display, expected, fader, ...node, ok: applied && asExpected && faderOk };
  });
  const failed = rows.filter((r) => !r.ok).map((r) => r.inst);
  return {
    name,
    rows,
    problems,
    failed,
    ok: problems.length === 0 && failed.length === 0,
  };
}

const tempo = [];
const mixerSteps = [];
let mixer = null;
let failures = 0;

try {
  await waitForAppReady(page);

  // Mixer first: it is about the *first* Play of the session.
  await installTaps(page);
  await clickEl(page.locator('[data-fn="jouer.lecture"]'));
  await page.waitForTimeout(600);
  mixer = { badge: await readBadge(page) };
  await clickEl(page.locator('[data-fn="jouer.lecture"]'));
  // Let the instruments ring out: the measurement reads the output's mean.
  await page.waitForTimeout(1500);
  mixer = { ...(await readMixerInModal(page)), badge: mixer.badge };
  mixerSteps.push(judgeMixer("Studio, after the first Play (read after Stop)", mixer, null));

  // VMU-171: one setting per mode, each applied, and a round trip.
  const studioStart = shownLevels(mixer);
  await setFader(page, "bass", -2); // Studio only
  mixerSteps.push(judgeMixer("Studio, bass fader to -2", await readMixerInModal(page), { ...studioStart, bass: -2 }));
  await switchMode(page, "dictionary");
  const dictStart = await readMixerInModal(page);
  mixerSteps.push(judgeMixer("Dictionary, on arrival (its own setting)", dictStart, null));
  const dictLevels = shownLevels(dictStart);
  // The two settings are separate: the Studio's bass move must not show up here.
  mixerSteps.push({
    name: "Dictionary did not take the Studio's bass -2",
    rows: [],
    ok: dictLevels.bass != null && dictLevels.bass !== -2,
    detail: `Dictionary bass shown ${dictLevels.bass} dB, Studio bass set to -2 dB`,
  });
  await setFader(page, "guitar", -2.5); // Dictionary only
  mixerSteps.push(judgeMixer("Dictionary, guitar fader to -2.5 (half step)", await readMixerInModal(page), { ...dictLevels, guitar: -2.5 }));
  await switchMode(page, "studio");
  mixerSteps.push(judgeMixer("back to Studio (bass -2 kept, guitar untouched)", await readMixerInModal(page), { ...studioStart, bass: -2 }));
  await switchMode(page, "dictionary");
  mixerSteps.push(judgeMixer("back to Dictionary (guitar -2.5 kept)", await readMixerInModal(page), { ...dictLevels, guitar: -2.5 }));
  await switchMode(page, "studio");

  // Tempo: metronome on at the default style, then change style twice, then the badge.
  tempo.push(await tempoStep(page, "default style, metronome on", () => clickEl(page.locator('[data-fn="jouer.metronome"]')), 2600));
  tempo.push(await tempoStep(page, "style -> Metal Épique / Epic Metal (180)", () => chooseStyle(page, /Metal Épique|Epic Metal/), 2000));
  tempo.push(await tempoStep(page, "style -> Reggae Joyeux / Joyful Reggae (90)", () => chooseStyle(page, /Reggae Joyeux|Joyful Reggae/), 4000));
  tempo.push(await tempoStep(page, "badge edited to 150", () => editBadge(page, 150), 2600));
  await clickEl(page.locator('[data-fn="jouer.metronome"]'));
  // Instance control again, now that the tempo is no longer the 120 default
  // a fresh module copy would also report.
  mixer.badgeAtEnd = await readBadge(page);
  mixer.ownerBpmAtEnd = await page.evaluate(async () => {
    try {
      const owner = await import("/src/audio/transportOwner.js");
      return typeof owner.getTransportState === "function" ? owner.getTransportState().bpm : null;
    } catch {
      return null;
    }
  });
} finally {
  await page.close();
  await browser.close();
  if (dev.server) await dev.server.close();
}

for (const s of tempo) {
  if (!s.ok) failures++;
  if (!AS_JSON) {
    console.log(`${s.ok ? "PASS" : "FAIL"}  tempo: ${s.name}`);
    console.log(
      `        badge ${s.displayed} BPM (expects ${fmt(s.expectedMs, 1)} ms/beat) — clicks: median ${fmt(s.medianMs, 2)} ms over ${s.clicks} clicks, worst ${fmt(s.maxDeviationMs, 2)} ms off`,
    );
  }
}

for (const step of mixerSteps) {
  if (!step.ok) failures++;
  if (!AS_JSON) {
    console.log(
      `${step.ok ? "PASS" : "FAIL"}  mixer: ${step.name}${step.detail ? ` — ${step.detail}` : ` — node gain = shown level (±${GAIN_TOLERANCE_DB} dB) = fader value`}${step.failed?.length ? ` — wrong: ${step.failed.join(", ")}` : ""}`,
    );
    for (const p of step.problems ?? []) console.log(`        ${p}`);
    for (const r of step.rows) {
      console.log(
        `        ${r.inst.padEnd(7)} shown ${String(r.display).padStart(4)} dB${r.expected != null ? ` (expects ${r.expected})` : ""}   fader ${String(r.fader).padStart(4)}   measured ${fmt(r.nativeDb, 2)} dB (gain ${fmt(r.renderedLinear, 4)}; Tone ${fmt(r.toneDb, 2)} dB, getter ${fmt(r.getterLinear, 4)})`,
      );
    }
  }
}

if (mixer) {
  const identityOk =
    mixer.ownerBpm == null || (mixer.ownerBpm === mixer.badge && mixer.ownerBpmAtEnd === mixer.badgeAtEnd);
  if (!identityOk) failures++;
  if (!AS_JSON) {
    console.log(
      `${identityOk ? "PASS" : "FAIL"}  module instance control: ${mixer.ownerBpm == null ? "getTransportState absent (pre-T2 tree) — not checkable" : `owner bpm ${mixer.ownerBpm} vs badge ${mixer.badge} at the first Play, ${mixer.ownerBpmAtEnd} vs ${mixer.badgeAtEnd} at the end`}`,
    );
  }
}

if (pageErrors.length > 0) {
  failures++;
  if (!AS_JSON) {
    console.log(`\nFAIL  page errors during the probe (${pageErrors.length}):`);
    pageErrors.slice(0, 5).forEach((e) => console.log(`  ${e.slice(0, 200)}`));
  }
}

if (AS_JSON) {
  console.log(JSON.stringify({ tempo, mixerSteps, mixer, pageErrors }, null, 2));
} else {
  console.log(`\n${failures === 0 ? "PASS" : "FAIL"} — ${failures} failure(s)\n`);
}

process.exit(failures > 0 ? 1 : 0);
