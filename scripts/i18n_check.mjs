// npm run i18n:check — the translation gaps, in one place (VMU-246).
//
// Fails (exit 1) only when fr and en do not have exactly the same keys: those
// two are the languages people use, so a gap there is a bug. pt and zh may lag
// behind; their missing keys and the keys found nowhere in en are listed, not
// enforced. Keys whose name appears nowhere in src/ are listed as "maybe
// unused" (a name search, so a key read through a variable shows up there).
//
//   npm run i18n:check                 report, exit 1 on a fr/en gap
//   npm run i18n:check -- --todo pt    JSON of the pt keys to translate, with
//                                      their English text, for a batch job
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Flattens a language tree to { "a.b.c": leaf }; functions and arrays are leaves. */
export function flattenKeys(tree, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flattenKeys(v, key, out);
    else out[key] = v;
  }
  return out;
}

/** The gaps between the languages. `required` must match each other exactly. */
export function checkTranslations(translations, { reference = "en", required = ["fr", "en"] } = {}) {
  const flat = Object.fromEntries(Object.entries(translations).map(([l, t]) => [l, flattenKeys(t)]));
  const ref = flat[reference];
  const report = {};
  for (const [lang, keys] of Object.entries(flat)) {
    report[lang] = {
      keys: Object.keys(keys).length,
      missing: Object.keys(ref).filter((k) => !(k in keys)),
      stale: Object.keys(keys).filter((k) => !(k in ref)),
      sameAsReference: lang === reference ? 0 : Object.keys(keys).filter((k) => typeof keys[k] === "string" && keys[k] === ref[k]).length,
    };
  }
  const errors = required.flatMap((lang) => [
    ...report[lang].missing.map((k) => `${lang} is missing "${k}"`),
    ...report[lang].stale.map((k) => `${lang} has "${k}", which ${reference} does not`),
  ]);
  return { flat, report, errors };
}

/** Keys whose last segment appears nowhere in the source outside src/i18n. */
export function maybeUnused(keys, srcDir) {
  const text = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "i18n" && e.name !== "__tests__") walk(p); }
      else if (/\.(jsx?|tsx?|mjs)$/.test(e.name)) text.push(readFileSync(p, "utf8"));
    }
  };
  walk(srcDir);
  const all = text.join("\n");
  return keys.filter((k) => !new RegExp(`\\b${k.split(".").pop()}\\b`).test(all));
}

async function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const { translations } = await import(pathToFileURL(join(root, "src/i18n/translations.js")).href);
  const { flat, report, errors } = checkTranslations(translations);

  const todo = process.argv.indexOf("--todo");
  if (todo !== -1) {
    const lang = process.argv[todo + 1];
    if (!report[lang]) { console.error(`unknown language "${lang}"`); process.exit(2); }
    const out = Object.fromEntries(report[lang].missing.map((k) => [k, String(flat.en[k])]));
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  for (const [lang, r] of Object.entries(report)) {
    console.log(`${lang}: ${r.keys} keys, ${r.missing.length} missing, ${r.stale.length} not in en, ${r.sameAsReference} identical to en`);
    if (r.missing.length) console.log(`  missing: ${r.missing.join(", ")}`);
    if (r.stale.length) console.log(`  not in en: ${r.stale.join(", ")}`);
  }
  const unused = maybeUnused(Object.keys(flat.en), join(root, "src"));
  console.log(`maybe unused (${unused.length}): ${unused.join(", ") || "none"}`);
  if (errors.length) {
    console.error(`\nFAIL — fr and en must have the same keys:\n  ${errors.join("\n  ")}`);
    process.exit(1);
  }
  console.log("\nOK — fr and en have the same keys.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
