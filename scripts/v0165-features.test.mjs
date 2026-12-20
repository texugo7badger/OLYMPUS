#!/usr/bin/env node
/**
 * v0165-features.test.mjs — v0.1.65: optional run ledger + free-lane telemetry
 * behind a flag (default OFF), consent round-trip and byte-identical routing.
 *
 * Run: npx tsx scripts/v0165-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RUN_LEDGER_FLAG, RUN_LEDGER_SCHEMA, appendRunLedger, readRunLedger,
  readRunLedgerConsent, runLedgerEnabled, runLedgerRoutingSnapshot,
  validateRunLedgerEntry, writeRunLedgerConsent,
} from '../src/lib/run-ledger.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-run-ledger-'));
const entry = { kind: 'run', lane: 'opencode-go/deepseek-v4.1-flash', outcome: 'completed', tokensIn: 1200, tokensOut: 300, durationMs: 4200 };
check('L1: flag defaults OFF and the routing snapshot is byte-identical to v0.1.60',
  runLedgerEnabled({}) === false && runLedgerEnabled({ [RUN_LEDGER_FLAG]: '0' }) === false
  && runLedgerRoutingSnapshot({}).enabled === false && runLedgerRoutingSnapshot({}).routingChange === false && runLedgerRoutingSnapshot({}).byteIdenticalTo === 'v0.1.60');
const off = appendRunLedger(entry, { home, env: {} });
check('L2: flag off records nothing and writes no file',
  off.recorded === false && off.reason === 'flag-off' && !fs.existsSync(path.join(home, 'run-ledger.jsonl')));
const noConsent = appendRunLedger(entry, { home, env: { [RUN_LEDGER_FLAG]: '1' } });
check('L3: flag on without consent records nothing',
  noConsent.recorded === false && noConsent.reason === 'no-consent' && !fs.existsSync(path.join(home, 'run-ledger.jsonl')));
check('L4: consent round-trips (grant + revoke)',
  writeRunLedgerConsent({ granted: true, grantedAt: '2026-12-20T00:00:00Z', scope: 'run-ledger' }, home) === true
  && readRunLedgerConsent(home).granted === true
  && writeRunLedgerConsent({ granted: false, revokedAt: '2026-12-20T01:00:00Z' }, home) === true
  && readRunLedgerConsent(home).granted === false);
writeRunLedgerConsent({ granted: true, grantedAt: '2026-12-20T00:00:00Z', scope: 'run-ledger' }, home);
const on = appendRunLedger(entry, { home, env: { [RUN_LEDGER_FLAG]: '1' }, now: new Date('2026-12-20T02:00:00Z') });
const rows = readRunLedger(10, { home });
check('L5: flag on + consent records a bounded, sanitized JSONL row',
  on.recorded === true && rows.length === 1 && rows[0].schema === RUN_LEDGER_SCHEMA && rows[0].lane === entry.lane && rows[0].tokensIn === 1200
  && rows[0].at === '2026-12-20T02:00:00.000Z' && rows[0].kind === 'run');
check('L6: entries reject prompts, output, secrets and private paths',
  validateRunLedgerEntry({ ...entry, prompt: 'secret prompt' }).ok === false
  && validateRunLedgerEntry({ ...entry, lane: '/home/me/project' }).ok === false
  && validateRunLedgerEntry({ ...entry, lane: 'sk-abcdefgh12345678' }).ok === false
  && validateRunLedgerEntry({ ...entry, outcome: 'weird' }).ok === false
  && validateRunLedgerEntry({ ...entry, kind: 'free-lane', degraded: true }).ok === true);
const free = appendRunLedger({ kind: 'free-lane', lane: 'cloudflare/deepseek-v4.1-flash-1214', outcome: 'degraded', degraded: true }, { home, env: { [RUN_LEDGER_FLAG]: '1' } });
check('L7: free-lane telemetry rows record with degraded flag and stay newest-first',
  free.recorded === true && readRunLedger(10, { home })[0].kind === 'free-lane' && readRunLedger(10, { home })[0].degraded === true);
for (let i = 0; i < 520; i++) appendRunLedger({ ...entry, durationMs: i }, { home, env: { [RUN_LEDGER_FLAG]: '1' } });
const bounded = fs.readFileSync(path.join(home, 'run-ledger.jsonl'), 'utf-8').trim().split('\n');
check('L8: the ledger is bounded to the last 500 rows', bounded.length === 500, String(bounded.length));
fs.rmSync(home, { recursive: true, force: true });

const route = read('src/app/api/olympus/run-ledger/route.ts');
check('L9: run-ledger API is auth-gated, default off, explicit consent and no-store',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && /confirm !== true/.test(route) && /defaultOff: true/.test(route)
  && /runLedgerRoutingSnapshot/.test(route) && /NO_CACHE_HEADERS/.test(route));
const routingFiles = ['src/lib/task-router.ts', 'src/lib/policy.ts', 'src/lib/strategy-state.ts', 'src/lib/cost-caps.ts', 'src/lib/budget-broker.ts'];
check('L10: routing and budget modules never import the run ledger (flag-off routing identical)',
  routingFiles.every((f) => !/run-ledger/.test(read(f))), routingFiles.filter((f) => /run-ledger/.test(read(f))).join(','));

console.log(failures ? `\nv0165-features: ${failures} failure(s)` : '\nv0165-features: all checks passed');
process.exit(failures ? 1 : 0);
