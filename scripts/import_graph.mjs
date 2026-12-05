// Import graph of src/: which files are reachable from an entry, optionally
// with some edges cut. Used by VMU-191 (docs/qa/vmu191-classic-removal-inventory.md).
// Usage: node scripts/import_graph.mjs [--cut from>to ...] [--entry src/main.jsx] [--json]
import fs from "node:fs";
import path from "node:path";

const SRC = "src";
const EXT = [".js", ".jsx", ".mjs", ".ts", ".tsx", ".json", ".css"];
const norm = (p) => p.split(path.sep).join("/");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(norm(p));
  }
  return out;
}

function resolveImport(from, spec, files) {
  if (!spec.startsWith(".")) return null;
  const base = norm(path.join(path.dirname(from), spec));
  const cands = [base, ...EXT.map((e) => base + e), ...EXT.map((e) => `${base}/index${e}`)];
  return cands.find((c) => files.has(c)) || null;
}

export function buildGraph() {
  const all = walk(SRC);
  const files = new Set(all);
  const edges = new Map();
  const re = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|new URL\(\s*['"]([^'"]+)['"]/g;
  for (const f of all) {
    const isCss = f.endsWith(".css");
    if (!isCss && !/\.(js|jsx|mjs|ts|tsx)$/.test(f)) { edges.set(f, []); continue; }
    const text = fs.readFileSync(f, "utf8");
    const out = new Set();
    if (isCss) {
      for (const m of text.matchAll(/@import\s+(?:url\()?\s*['"]([^'"]+)['"]/g)) {
        const r = resolveImport(f, m[1], files);
        if (r) out.add(r);
      }
      edges.set(f, [...out]);
      continue;
    }
    for (const m of text.matchAll(re)) {
      const spec = m[1] || m[2] || m[3] || m[4];
      const r = spec && resolveImport(f, spec, files);
      if (r) out.add(r);
    }
    edges.set(f, [...out]);
  }
  return { all, edges };
}

export function reach(edges, entry, cuts = []) {
  const cut = new Set(cuts);
  const seen = new Set([entry]);
  const via = new Map();
  const q = [entry];
  while (q.length) {
    const f = q.shift();
    for (const t of edges.get(f) || []) {
      if (cut.has(`${f}>${t}`) || seen.has(t)) continue;
      seen.add(t); via.set(t, f); q.push(t);
    }
  }
  return { seen, via };
}

if (process.argv[1] && process.argv[1].endsWith("import_graph.mjs")) {
  const args = process.argv.slice(2);
  const cuts = []; let entry = "src/main.jsx";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--cut") cuts.push(args[++i]);
    else if (args[i] === "--entry") entry = args[++i];
  }
  const { all, edges } = buildGraph();
  const full = reach(edges, entry).seen;
  const { seen, via } = reach(edges, entry, cuts);
  const isTest = (f) => /__tests__|\.test\./.test(f) || f.endsWith("setupTests.js");
  const rows = all.filter((f) => !isTest(f)).sort().map((f) => ({
    file: f,
    status: seen.has(f) ? "A′" : full.has(f) ? "classic-only" : "unreached",
    via: via.get(f) || "",
  }));
  console.log(JSON.stringify(rows, null, 1));
}
