// UI strings — one file per language; this index only assembles them (VMU-246).
// How to add or change a string:
//   1. Write it in fr.js and en.js, same key, same place in the tree.
//   2. Add pt.js / zh.js too if you can. If not, leave them: the check reports
//      the gap without failing, and the screen keeps its current behaviour.
//   3. Run `npm run i18n:check` (also run by `npm test` and CI): it fails if fr
//      and en differ in keys, and lists pt/zh gaps and keys found nowhere in en.
//   4. To get pt/zh translated in one batch: `npm run i18n:check -- --todo pt`
//      prints every missing key with its English text, ready to hand over.
// Read strings through `txt` from useAppContext(); import `translations` only
// where no context exists (probes, tests, a few explicit fallbacks).
import fr from "./fr.js";
import en from "./en.js";
import pt from "./pt.js";
import zh from "./zh.js";

export const translations = { fr, en, pt, zh };
