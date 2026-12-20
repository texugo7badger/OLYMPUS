#!/usr/bin/env node
/**
 * opencode-preflight.mjs — v0.1.68: "OpenCode always latest" preflight.
 *
 * Checks the latest @opencode/cli version on npm against the pinned version in
 * package.json and the isolated gate report. Run at the start of every version
 * and before any release:
 *
 *   node scripts/opencode-preflight.mjs           # report (exit 0 always unless --check)
 *   node scripts/opencode-preflight.mjs --check   # exit 1 when behind or ungated
 *   node scripts/opencode-preflight.mjs --json
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const JSON_OUT = args.includes('--json');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
const pinned = pkg.dependencies?.['@opencode/cli'] ?? null;
const pluginPinned = pkg.dependencies?.['@opencode/plugin'] ?? null;

let latest = null;
let npmError = null;
try {
  latest = execFileSync('npm', ['view', '@opencode/cli', 'version'], { encoding: 'utf-8', timeout: 30_000 }).trim() || null;
} catch (e) {
  npmError = String(e?.message || e).slice(0, 200);
}

const reportPath = pinned ? path.join(os.homedir(), '.olympus', 'opencode-updates', pinned, 'report.json') : null;
let gate = null;
try {
  const r = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
  gate = { approved: r.approved === true, probe: r.probe ?? null, checkedAt: r.checkedAt ?? null, failed: (r.checks || []).filter((c) => !c.ok).map((c) => c.name) };
} catch { gate = null; }

const upToDate = Boolean(latest && pinned === latest);
const pluginUpToDate = Boolean(latest && pluginPinned === latest);
const gateApproved = gate?.approved === true;
const ok = upToDate && pluginUpToDate && gateApproved;
const result = {
  schema: 'olympus.opencode-preflight/1',
  pinned,
  pluginPinned,
  latest,
  upToDate,
  pluginUpToDate,
  gateApproved,
  gate,
  ok,
  ...(npmError ? { npmError } : {}),
  next: ok ? 'ready' : (latest && !upToDate ? `run: npm run opencode:gate -- --version ${latest} --probe mock --install` : 'approve the isolated gate and bump the pins'),
};

if (JSON_OUT) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`opencode-preflight — pinned ${pinned ?? '?'} · plugin ${pluginPinned ?? '?'} · latest ${latest ?? 'unavailable'} · gate ${gateApproved ? 'approved' : 'missing'}`);
  if (!ok) console.log(`  next: ${result.next}`);
}
if (CHECK && !ok) process.exit(1);
