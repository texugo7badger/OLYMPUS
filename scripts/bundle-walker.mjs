#!/usr/bin/env node
/**
 * bundle-walker.mjs — v0.2.10: ship the detached walker inside the standalone
 * runtime so the packaged app never needs tsx or TypeScript sources at run time.
 *
 * Usage: node scripts/bundle-walker.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STANDALONE = path.join(ROOT, '.next', 'standalone');
const entry = path.join(ROOT, 'scripts', 'walk-lane.ts');
const outfile = path.join(STANDALONE, 'scripts', 'walk-lane.cjs');

if (!fs.existsSync(entry)) {
  console.error(`bundle-walker: FAIL — missing ${entry}`);
  process.exit(1);
}
if (!fs.existsSync(STANDALONE)) {
  console.error(`bundle-walker: FAIL — missing ${STANDALONE}; run next build first`);
  process.exit(1);
}
fs.mkdirSync(path.dirname(outfile), { recursive: true });

await build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  // The standalone tree carries better-sqlite3 and sqlite-vec. Everything
  // else is bundled, so no dev dependency (tsx/esbuild/typescript) is needed.
  packages: 'external',
  logLevel: 'warning',
  define: { 'import.meta.url': '__olympus_import_meta_url' },
  banner: { js: "const __olympus_import_meta_url = require('node:url').pathToFileURL(__filename).href;" },
});

const bytes = fs.statSync(outfile).size;
if (bytes < 100_000) {
  console.error(`bundle-walker: FAIL — suspiciously small bundle (${bytes} bytes)`);
  process.exit(1);
}
console.log(`[bundle-walker] standalone detached walker ready: ${outfile} (${bytes} bytes)`);
