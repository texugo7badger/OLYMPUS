#!/usr/bin/env node
/**
 * hygiene.mjs — v0.0.99: the zero-error release gate.
 *
 * Runs the deterministic checks a release must pass:
 *   tsc · lint · docs:check · repo:privacy · suites:manifest · audit(high)
 *
 * `--battery` adds the full hermetic battery (`scripts/*.test.mjs`; 55 at
 * v0.0.99). The maintainer-local suites need the live app/vault and are
 * declared in scripts/local-suites.manifest.json, not silently skipped.
 *
 * Usage: npm run hygiene [-- --battery]
 * Exit 0 = every gate green.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const withBattery = process.argv.includes('--battery');
// v0.0.99 — the battery runs every `scripts/*.test.mjs` present on disk, so
// the report counts the real suites instead of a hardcoded number.
const suiteCount = (() => {
  try { return fs.readdirSync(path.join(ROOT, 'scripts')).filter((f) => f.endsWith('.test.mjs')).length; } catch { return 0; }
})();
const checks = [
  { name: 'typescript', cmd: 'npx', args: ['tsc', '--noEmit'] },
  { name: 'lint', cmd: 'npm', args: ['run', 'lint'] },
  { name: 'docs', cmd: 'npm', args: ['run', 'docs:check'] },
  { name: 'guide', cmd: 'npm', args: ['run', 'guide:check'] },
  { name: 'regen', cmd: 'npm', args: ['run', 'docs:regen:check'] },
  { name: 'menu', cmd: 'npm', args: ['run', 'menu:audit'] },
  { name: 'lanes', cmd: 'npm', args: ['run', 'lane:audit'] },
  { name: 'strategy-sync', cmd: 'node', args: ['scripts/check-strategy-sync.js'] },
  // v0.1.23 — the hardcoded-string / language audit is a release gate. It
  // requires the desktop core in Arabic and the full set in the other seven.
  { name: 'i18n', cmd: 'npm', args: ['run', 'i18n:audit'] },
  { name: 'privacy', cmd: 'npm', args: ['run', 'repo:privacy'] },
  { name: 'suite-manifest', cmd: 'node', args: ['scripts/suites-manifest.mjs'] },
  { name: 'audit-high', cmd: 'npm', args: ['audit', '--audit-level=high'] },
  { name: 'extension-audit', cmd: 'npm', args: ['audit', '--audit-level=high'], cwd: path.join(ROOT, 'extensions/vscode-olympus') },
  ...(withBattery ? [{ name: 'battery', cmd: 'npm', args: ['run', 'battery'] }] : []),
];

let failed = 0;
const results = [];
let battery = null;
for (const c of checks) {
  const started = Date.now();
  // npm run exports npm_config_* vars; a user-level allow-scripts value makes
  // `npm audit` exit 1 with no output in npm 12. Audit gates need a clean env.
  const env = { ...process.env };
  delete env.npm_config_allow_scripts;
  const r = spawnSync(c.cmd, c.args, { cwd: c.cwd || ROOT, encoding: 'utf-8', env, timeout: c.name === 'battery' ? 3_600_000 : 600_000 });
  const summary = c.name === 'battery'
    ? String(r.stdout || '').match(/^battery: (\d+) PASS \/ (\d+) FAIL \/ (\d+) SKIP \(declared\) of (\d+)$/m)
    : null;
  if (summary) {
    const [, pass, fail, skip, suites] = summary.map(Number);
    battery = { pass, fail, skip, suites };
  }
  const ok = r.status === 0 && (c.name !== 'battery'
    || (battery?.fail === 0 && battery.pass + battery.skip === suiteCount && battery.suites === suiteCount));
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  results.push({ name: c.name, ok, ms: Date.now() - started });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.name} (${secs}s)`);
  if (summary && ok) console.log(summary[0]);
  if (!ok) {
    failed++;
    const tail = String(r.stdout || '').trim().split('\n').slice(-12).join('\n');
    const err = String(r.stderr || '').trim().split('\n').slice(-8).join('\n');
    if (tail) console.log(tail);
    if (err) console.log(err);
  }
}
try {
  const version = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();
  fs.mkdirSync(path.join(ROOT, 'public'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'public', 'hygiene.json'), JSON.stringify({
    version,
    generatedAt: new Date().toISOString(),
    ok: failed === 0,
    gates: results,
    battery,
  }, null, 2) + '\n');
} catch { /* the report is evidence, never a gate blocker */ }
console.log('');
if (failed > 0) {
  console.log(`hygiene: ${failed} gate(s) FAIL`);
  process.exit(1);
}
console.log(`hygiene: all ${checks.length} gate(s) PASS${withBattery ? ' (battery included)' : ' — add --battery for the hermetic suite sweep'}`);
