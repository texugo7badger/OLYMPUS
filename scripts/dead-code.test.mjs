#!/usr/bin/env node
/**
 * dead-code.test.mjs — v0.1.59: wave-1 dead component scan.
 *
 * Every component under src/components/olympus must be imported or named by
 * another source file. Test-pinned components are explicitly allowlisted.
 * The scan is textual (fast, deterministic) and catches orphan files left
 * behind by refactors.
 *
 * Run: npx tsx scripts/dead-code.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOW = new Set([
  'artcraft-style-board.tsx', // pinned by scripts/design-decision.test.mjs
  // v0.1.60 — legacy strategy/cost widgets kept for API/test compatibility but
  // no longer mounted in the automatic/minimal UI.
  'provider-settings.tsx',
  'strategy-builder.tsx',
  'go-usage-bar.tsx',
  'go-forecast-chart.tsx',
  'burn-panel.tsx',
]);
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -- ${detail}`}`);
  if (!ok) failures++;
}
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(full);
  }
  return out;
}
const files = walk(path.join(ROOT, 'src'));
const texts = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf-8')]));
const dir = path.join(ROOT, 'src/components/olympus');
const components = fs.readdirSync(dir).filter((f) => f.endsWith('.tsx'));
const orphans = [];
for (const name of components) {
  if (ALLOW.has(name)) continue;
  const base = name.slice(0, -4);
  const file = path.join(dir, name);
  let used = false;
  for (const [f, text] of texts) {
    if (f === file) continue;
    if (text.includes(`/${base}'`) || text.includes(`/${base}"`) || text.includes(base)) { used = true; break; }
  }
  if (!used) orphans.push(name);
}
check('DC-1: no orphan components under src/components/olympus', orphans.length === 0, orphans.join(', '));
check('DC-2: the retired sse-stream-panel stays removed', !fs.existsSync(path.join(dir, 'sse-stream-panel.tsx')));
console.log(failures ? `\ndead-code: ${failures} failure(s)` : '\ndead-code: all checks passed');
process.exit(failures ? 1 : 0);
