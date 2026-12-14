#!/usr/bin/env node
/**
 * leaderboard-ingest.test.mjs — v0.1.46.
 * Offline fixture proves deterministic ingest, preserved states, fail-closed
 * schema drift and no partial output on failure.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ingestLeaderboard, DEFAULT_SOURCE_URL, LEADERBOARD_SCHEMA } from './leaderboard-ingest.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = path.join(ROOT, 'scripts', 'fixtures', 'benchlm-leaderboard.fixture.csv');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-leaderboard-'));
let failures = 0;
const expect = (name, cond, detail) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!cond) failures++;
};
const csv = fs.readFileSync(FIXTURE, 'utf8');
const now = '2026-12-14T12:00:00.000Z';
const aliases = { 'claude fable 5.2': 'anthropic/claude-fable-5.2' };

const first = ingestLeaderboard({ csvText: csv, sourceUrl: DEFAULT_SOURCE_URL, fetchedAt: now, aliases });
const second = ingestLeaderboard({ csvText: csv, sourceUrl: DEFAULT_SOURCE_URL, fetchedAt: now, aliases });
expect('L-1: schema and row count are fixed', first.schema === LEADERBOARD_SCHEMA && first.rowCount === 3, JSON.stringify(first).slice(0, 200));
expect('L-2: repeated ingest is byte-identical', JSON.stringify(first) === JSON.stringify(second), 'nondeterministic snapshot');
expect('L-3: raw CSV sha256 is recorded', /^sha256:[0-9a-f]{64}$/.test(first.sha256), first.sha256);
expect('L-4: supported and estimated are preserved, never promoted',
  first.rows[0].state === 'supported' && first.rows[1].state === 'estimated' && first.rows.every((r) => r.tag === 'SOURCE'),
  JSON.stringify(first.rows.map((r) => r.state)));
expect('L-5: alias mapping fills catalogId and unmatched lists the rest',
  first.rows[0].catalogId === 'anthropic/claude-fable-5.2' && first.rows[1].catalogId === null
  && first.unmatched.join('|') === 'GPT-6.3 Astra|Mystery Model', JSON.stringify(first.unmatched));
let drift = false;
try { ingestLeaderboard({ csvText: 'rank,model,state\n1,x,supported\n', fetchedAt: now }); } catch { drift = true; }
expect('L-6: missing required columns fail closed', drift, 'schema drift accepted');
let badState = false;
try { ingestLeaderboard({ csvText: 'model,score,state\nx,90,maybe\n', fetchedAt: now }); } catch { badState = true; }
expect('L-7: unknown state fails closed', badState, 'unknown state accepted');

const out1 = path.join(tmp, 'one.json');
const out2 = path.join(tmp, 'two.json');
const aliasFile = path.join(tmp, 'aliases.json');
fs.writeFileSync(aliasFile, JSON.stringify(aliases));
for (const out of [out1, out2]) {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'leaderboard-ingest.mjs'), '--input', FIXTURE, '--now', now, '--out', out, '--aliases', aliasFile], { encoding: 'utf8' });
  if (res.status !== 0) console.log('CLI failed:', res.stderr);
}
expect('L-8: CLI output is deterministic across runs',
  fs.existsSync(out1) && fs.existsSync(out2) && fs.readFileSync(out1, 'utf8') === fs.readFileSync(out2, 'utf8'), 'CLI output drift');
const badCsv = path.join(tmp, 'bad.csv');
const badOut = path.join(tmp, 'bad.json');
fs.writeFileSync(badCsv, 'rank,model\n1,x\n');
const badRun = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'leaderboard-ingest.mjs'), '--input', badCsv, '--out', badOut], { encoding: 'utf8' });
expect('L-9: CLI failure exits non-zero and writes no partial file',
  badRun.status !== 0 && !fs.existsSync(badOut), `status=${badRun.status} exists=${fs.existsSync(badOut)}`);

fs.rmSync(tmp, { recursive: true, force: true });
if (failures > 0) { console.error(`\nleaderboard-ingest: ${failures} FAIL`); process.exit(1); }
console.log('\nleaderboard-ingest: all assertions passed');
