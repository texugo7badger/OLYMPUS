#!/usr/bin/env node
/**
 * sync-standalone-assets.mjs — COMPLETE the standalone output (v0.0.25).
 *
 * `next build` writes JS/CSS to `.next/static/` and the public tree to
 * `public/`, but it does NOT copy them into `.next/standalone/`. Two
 * consumers need them there:
 *   - `olympus start` (source run) spawns `.next/standalone/server.js`;
 *   - the packaged app ships `.next/standalone` as `next-standalone`.
 *
 * Electron main copies them at boot for source runs, and electron-builder
 * copies them for packages — but a bare `node .next/standalone/server.js`
 * (the boot smoke, CI, a debug session) served a page whose pane chunks
 * 404'd. This step makes the standalone tree self-sufficient and lets
 * scripts/verify-standalone.mjs assert the real artifact.
 *
 * v0.0.84 — always mirror, never trust the file count. The old idempotence
 * compared COUNTS only, so a same-count changed file (public/stable.json
 * after mark-stable) stayed stale in the packaged app. The copy is cheap
 * (hundreds of files) and correctness is not optional.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STANDALONE = path.join(ROOT, '.next', 'standalone');

function countFiles(dir) {
  let n = 0;
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else n++;
    }
  };
  walk(dir);
  return n;
}

function sync(from, to, label) {
  if (!fs.existsSync(from)) return `skip ${label} (source absent)`;
  const srcCount = countFiles(from);
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  return `copied ${label} (${srcCount} files)`;
}

if (!fs.existsSync(STANDALONE)) {
  console.error('sync-standalone-assets: .next/standalone is missing — run `next build` first.');
  process.exit(1);
}

const results = [
  sync(path.join(ROOT, '.next', 'static'), path.join(STANDALONE, '.next', 'static'), '.next/static'),
  sync(path.join(ROOT, 'public'), path.join(STANDALONE, 'public'), 'public'),
  // Runtime data read by provider-registry.ts (entitlements / judgment gates).
  sync(path.join(ROOT, 'prices'), path.join(STANDALONE, 'prices'), 'prices'),
  // v0.2.11 — runtime data read by free-lanes-store.ts, curation API and
  // community radar. The v0.2.10 package omitted data/, so Free Lanes showed
  // an empty list in the AppImage.
  sync(path.join(ROOT, 'data'), path.join(STANDALONE, 'data'), 'data'),
];

// v0.2.13 — the detached walker bundle keeps sqlite-vec external. Next's
// tracer omitted it (and its platform binary), so the packaged walk-lane.cjs
// crashed at boot with "Cannot find module 'sqlite-vec'". Copy the package
// and every installed sqlite-vec-* platform package into the standalone tree.
try {
  for (const name of fs.readdirSync(path.join(ROOT, 'node_modules'))) {
    if (name === 'sqlite-vec' || name.startsWith('sqlite-vec-')) {
      const from = path.join(ROOT, 'node_modules', name);
      const to = path.join(STANDALONE, 'node_modules', name);
      if (fs.existsSync(from)) results.push(sync(from, to, `node_modules/${name}`));
    }
  }
} catch { /* node_modules absent in a pruned build */ }
// v0.1.61 — the opt-in MCP kit ships inside the standalone tree: the guide
// server + lib + guide data + skill source. The clean install still declares
// 0 MCP and 0 skills; the kit is opt-in at runtime (npm run guide:install).
for (const rel of [
  'scripts/mcp-guide-server.mjs',
  'scripts/olympus-guide-lib.mjs',
  'scripts/guide-data.mjs',
  'scripts/install-olympus-guide.mjs',
  'scripts/mcp-craft-server.mjs',
  'kits/olympus-guide/SKILL.md',
  'kits/olympus-guide/PROMPTS.md',
  'docs/guide.html',
  'docs/guide.manifest.json',
  'VERSION',
]) {
  const from = path.join(ROOT, rel);
  const to = path.join(STANDALONE, rel);
  if (!fs.existsSync(from)) continue;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  results.push('packaged MCP kit ' + rel);
}
// Turbopack's standalone tracer ignores outputFileTracingExcludes in some
// Next 16 builds and copies previous release artifacts (dist-electron/) into
// the standalone tree. Never ship the previous package inside the next one.
for (const stale of ['dist', 'dist-electron', 'dist-electron-tsc', 'node_modules/@opencode', 'node_modules/opencode-ai', '.next/cache']) {
  const target = path.join(STANDALONE, stale);
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
    results.push(`removed stale ${stale} from standalone`);
  }
}
for (const line of results) console.log(`[standalone] ${line}`);
