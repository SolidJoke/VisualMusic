// VMU-139: one place that decides which engine a probe drives.
//
//   --browser=chromium   (default: every existing command and CI keep their meaning)
//   --browser=firefox    Playwright's own Firefox build (Gecko). It is NOT LibreWolf:
//                        resistFingerprinting (spoofed screen, rounded timers,
//                        devicePixelRatio) is not reproduced.
//
// Chromium-only launch flags have a Firefox equivalent here where one exists:
//   --autoplay-policy=no-user-gesture-required  ->  firefoxUserPrefs media.autoplay.*
// Where none exists, the caller passes nothing for Firefox and says so.

export const BROWSER_NAMES = ["chromium", "firefox"];

/** Reads `--browser=<name>` from argv; exits 2 on an unknown name. */
export function browserNameFromArgs(args) {
  const hit = args.find((a) => a.startsWith("--browser="));
  const name = hit ? hit.slice("--browser=".length) : "chromium";
  if (!BROWSER_NAMES.includes(name)) {
    console.error(`Unknown --browser=${name}. Known: ${BROWSER_NAMES.join(", ")}`);
    process.exit(2);
  }
  return name;
}

// Firefox counterpart of Chromium's --autoplay-policy=no-user-gesture-required.
const FIREFOX_AUTOPLAY_PREFS = {
  "media.autoplay.default": 0, // allow
  "media.autoplay.blocking_policy": 0,
};

/**
 * Launches the requested engine. `chromiumArgs` is passed to Chromium only;
 * `autoplay` asks for the autoplay-without-gesture behaviour on either engine.
 */
export async function launchBrowser(name, { headless = true, chromiumArgs = [], autoplay = false } = {}) {
  const pw = await import("playwright");
  const type = pw[name];
  if (name === "firefox") {
    return type.launch({ headless, firefoxUserPrefs: autoplay ? FIREFOX_AUTOPLAY_PREFS : {} });
  }
  return type.launch({ headless, args: chromiumArgs });
}

/**
 * Positive control: the engine that really ran, from Playwright's own
 * `browserType().name()` and the page's `navigator.userAgent`.
 */
export async function engineIdentity(browser) {
  const page = await browser.newPage();
  try {
    const userAgent = await page.evaluate(() => navigator.userAgent);
    const gecko = await page.evaluate(() => typeof InstallTrigger !== "undefined" || "mozInnerScreenX" in window);
    return { engine: browser.browserType().name(), version: browser.version(), userAgent, geckoGlobals: gecko };
  } finally {
    await page.close();
  }
}

export function printEngineIdentity(id, log = console.log) {
  log(`  engine     : ${id.engine} ${id.version}`);
  log(`  userAgent  : ${id.userAgent}`);
  log(`  gecko-only globals present: ${id.geckoGlobals}`);
}
