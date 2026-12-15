#!/usr/bin/env node
/**
 * lap-odometer.test.mjs — v0.1.51.
 *
 * P1-2 per-lap / per-hop odometer:
 *   - cycle window = first hop start → last hop settle;
 *   - total spend = MEASURED ledger rows inside the window (USD canonical);
 *   - per-hop allocation by token share is DESIGN-MATH, never MEASURED;
 *   - hops without tokens keep allocatedSpendUsd null; no cycle = null spend;
 *   - reader strips prompts/reasoning/outputTail and reads generation;
 *   - route is read-only, requires auth, rejects traversal, exposes no payloads.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 300)}`);
  if (!cond) failures++;
}

const { computeLapOdometer, readLapOdometer, ODOMETER_SCHEMA } = await import('../src/lib/lap-odometer.ts');
const { appendDecision } = await import('../src/lib/decision-ledger.ts');

const T0 = Date.parse('2026-12-15T12:00:00.000Z');
const iso = (ms) => new Date(ms).toISOString();
const telemetry = [
  { ts: iso(T0 + 60_000), hop: 'a', god: 'apollo', lane: 'opencode-go/deepseek-v4.1-flash', tokensIn: 600, tokensOut: 400, durationMs: 60_000, status: 'completed', retriesAbsorbed: 0 },
  { ts: iso(T0 + 120_000), hop: 'b', god: 'athena', lane: 'opencode-go/deepseek-v4.1-flash', tokensIn: 300, tokensOut: 200, durationMs: 30_000, status: 'parked-retry-exhausted', retriesAbsorbed: 1, errorClass: 'provider.no-route' },
  { ts: iso(T0 + 150_000), hop: 'c', god: 'hermes', lane: 'opencode-go/glm-5.3-flash', tokensIn: null, tokensOut: null, durationMs: 10_000, status: 'completed', retriesAbsorbed: 0 },
];
const costRows = [
  { ts: iso(T0 + 30_000), model: 'opencode-go/deepseek-v4.1-flash', spend_estimated_usd: 0.10 },
  { ts: iso(T0 + 100_000), model: 'opencode-go/deepseek-v4.1-flash', spend_estimated_usd: 0.20 },
  { ts: iso(T0 - 1_000), model: 'opencode-go/deepseek-v4.1-flash', spend_estimated_usd: 0.50 }, // before cycle
  { ts: iso(T0 + 400_000), model: 'opencode-go/deepseek-v4.1-flash', spend_estimated_usd: 0.30 }, // after cycle
  { ts: 'not-a-timestamp', spend_estimated_usd: 1 },
];
const decisions = [
  { ts: iso(T0 + 10_000), kind: 'router', blocked: false, chosen: 'opencode-go/deepseek-v4.1-flash' },
  { ts: iso(T0 + 110_000), kind: 'router', blocked: true },
  { ts: iso(T0 - 5_000), kind: 'router', blocked: true }, // outside
  { ts: iso(T0 + 500_000), kind: 'router', blocked: true }, // outside
];
const base = { lane: 'lane-x', generation: 3, telemetry, costRows, decisions, now: T0 + 200_000 };

// O-1: main cycle report
const o = computeLapOdometer(base);
expect('O-1: cycle window, status totals and MEASURED total spend', o.schema === ODOMETER_SCHEMA && o.cycle?.startMs === T0 && o.cycle?.endMs === T0 + 150_000 && o.totals.hops === 3 && o.totals.completed === 2 && o.totals.parked === 1 && o.totals.failed === 0 && o.totals.retriesAbsorbed === 1 && o.totals.durationMs === 100_000 && o.totals.spendUsd === 0.3 && o.totals.costWindowRows === 2 && o.totals.costTag === 'MEASURED' && o.totals.tokensIn === 900 && o.totals.tokensOut === 600 && o.totals.totalTokens === 1500 && o.totals.tokensTag === 'MEASURED' && o.totals.decisions === 2 && o.totals.blockedDecisions === 1, JSON.stringify(o.totals));
const ha = o.hops.find((h) => h.hop === 'a');
const hb = o.hops.find((h) => h.hop === 'b');
const hc = o.hops.find((h) => h.hop === 'c');
expect('O-2: per-hop allocation is DESIGN-MATH by token share; no-token hop stays null', ha?.tokens === 1000 && ha?.sharePct === 66.6667 && ha?.allocatedSpendUsd === 0.2 && ha?.allocatedSpendTag === 'DESIGN-MATH' && hb?.tokens === 500 && hb?.sharePct === 33.3333 && hb?.allocatedSpendUsd === 0.1 && hb?.allocatedSpendTag === 'DESIGN-MATH' && hc?.tokens === null && hc?.tokensTag === 'NONE' && hc?.allocatedSpendUsd === null && hc?.allocatedSpendTag === null && o.unallocatedSpendUsd === 0 && o.unallocatedSpendTag === 'DESIGN-MATH' && o.evidenceTags.join(',') === 'MEASURED,DESIGN-MATH', JSON.stringify({ ha, hb, hc, unallocated: o.unallocatedSpendUsd }));
expect('O-3: hop B keeps the named errorClass (no payload fields)', hb?.kind === 'parked' && hb?.errorClass === 'provider.no-route' && !('reasoning' in hb) && !('outputTail' in hb), JSON.stringify(hb));

// O-4: no telemetry => no cycle, null spend (honest, never fake $0)
const empty = computeLapOdometer({ telemetry: [], costRows, decisions, now: T0 });
expect('O-4: no telemetry → cycle null, spendUsd null, zero hops, honest tags', empty.cycle === null && empty.totals.spendUsd === null && empty.totals.costTag === 'NONE' && empty.totals.hops === 0 && empty.hops.length === 0 && empty.unallocatedSpendUsd === null && empty.evidenceTags.length === 0, JSON.stringify(empty.totals));

// O-5: no evidence in the window is distinct from a measured zero.
const outside = computeLapOdometer({ ...base, costRows: [costRows[2], costRows[3]], decisions: [] });
expect('O-5: out-of-window cost rows ignored', outside.totals.spendUsd === null && outside.totals.costWindowRows === 0 && outside.totals.costTag === 'NONE' && outside.hops.every((h) => h.allocatedSpendUsd === null), JSON.stringify(outside.totals));

// O-6: all hops without tokens → spend stays unallocated (DESIGN-MATH)
const noTok = computeLapOdometer({ ...base, telemetry: telemetry.map((r) => ({ ...r, tokensIn: null, tokensOut: null })) });
expect('O-6: no token data → tokens NONE, allocated null, full spend unallocated', noTok.totals.totalTokens === 0 && noTok.totals.tokensTag === 'NONE' && noTok.hops.every((h) => h.allocatedSpendUsd === null && h.sharePct === null) && noTok.unallocatedSpendUsd === 0.3 && noTok.evidenceTags.join(',') === 'MEASURED', JSON.stringify({ total: noTok.totals, unallocated: noTok.unallocatedSpendUsd }));

// O-7: graceMs expands the window deterministically; input order irrelevant
const graced = computeLapOdometer({ ...base, telemetry: [telemetry[2], telemetry[0], telemetry[1]], graceMs: 2_000 });
expect('O-7: graceMs includes the near-boundary row (0.8 total) and telemetry order does not change the result', graced.totals.spendUsd === 0.8 && graced.totals.costWindowRows === 3 && graced.cycle?.startMs === T0 && JSON.stringify(graced.hops.map((h) => h.hop)) === JSON.stringify(['a', 'b', 'c']) && JSON.stringify(computeLapOdometer(base)) === JSON.stringify(o), JSON.stringify({ spend: graced.totals.spendUsd, rows: graced.totals.costWindowRows }));

// O-8: server reader on real files + privacy strip
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-odo-'));
const lane = path.join(HOME, 'lane-x');
fs.mkdirSync(path.join(lane, '.next'), { recursive: true });
fs.mkdirSync(path.join(HOME, 'metrics'), { recursive: true });
const rawTelemetry = telemetry.map((r) => ({ ...r, reasoning: 'SECRET_REASONING', outputTail: 'SECRET_OUTPUT', promptExcerpt: 'SECRET_PROMPT', sessionId: 'SECRET_SESSION' }));
fs.writeFileSync(path.join(lane, '.olympus-hop-telemetry.jsonl'), rawTelemetry.map((r) => JSON.stringify(r)).join('\n') + '\n');
fs.writeFileSync(path.join(lane, '.olympus-hop-state.json'), JSON.stringify({ version: 1, generation: 7 }));
fs.writeFileSync(path.join(HOME, 'metrics', 'cost.jsonl'), costRows.filter((r) => Number.isFinite(Date.parse(r.ts))).map((r) => JSON.stringify(r)).join('\n') + '\n');
const prevHome = process.env.OLYMPUS_HOME;
process.env.OLYMPUS_HOME = HOME;
appendDecision({ kind: 'router', blocked: false, chosen: 'opencode-go/deepseek-v4.1-flash', reason: 'requested-lane' }, { home: HOME, now: T0 + 10_000 });
appendDecision({ kind: 'router', blocked: true, reason: 'budget-broker:cap' }, { home: HOME, now: T0 + 110_000 });
let read;
try { read = readLapOdometer(lane, { home: HOME, now: T0 + 200_000 }); } finally { process.env.OLYMPUS_HOME = prevHome; }
const readJson = JSON.stringify(read);
expect('O-8: readLapOdometer reads generation/telemetry/ledger and strips prompt/reasoning/session fields', read.generation === 7 && read.lane === 'lane-x' && read.totals.spendUsd === 0.3 && read.totals.decisions === 2 && read.totals.blockedDecisions === 1 && read.hops.length === 3 && !/SECRET_/.test(readJson), JSON.stringify({ generation: read.generation, spend: read.totals.spendUsd, leak: /SECRET_/.test(readJson) }));

// O-9: odometer route is read-only, guarded, traversal-safe, no payload/secret fields
const routeSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'api', 'olympus', 'odometer', 'route.ts'), 'utf-8');
const libSrc = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'lap-odometer.ts'), 'utf-8');
const pure = libSrc.slice(libSrc.indexOf('export function computeLapOdometer'), libSrc.indexOf('export interface ReadLapOdometerOptions'));
expect('O-9: route GET-only + requireReadAuth + safe slug; compute core has no fs/network/clock/random', /export async function GET/.test(routeSrc) && !/export async function POST|PUT|DELETE/.test(routeSrc) && /requireReadAuth\(req\)/.test(routeSrc) && !/writeFile|appendFile|atomicWrite|withFileLock/.test(routeSrc) && /resolveProjectLane\(getVaultRoot\(\)/.test(routeSrc) && !/sourceUrl|apiKey|api_key|token\b/.test(routeSrc) && !/node:fs|from 'fs'|Date\.now\(|Math\.random\(/.test(pure), 'route/pure guard violation');
for (const micros of [0, 1, 2, 1000000]) {
  const r = computeLapOdometer({ ...base, telemetry: Array(3).fill(telemetry[0]), costRows: [{ ...costRows[0], spend_estimated_usd: micros / 1e6 }] });
  expect(`O-10: conserve ${micros} micro-USD`, r.unallocatedSpendUsd === 0 && r.hops.every(h => h.allocatedSpendUsd !== null && h.allocatedSpendUsd >= 0) && r.hops.reduce((s,h) => s + Math.round(h.allocatedSpendUsd * 1e6),0) === micros, r.unallocatedSpendUsd);
}

console.log(failures === 0 ? '\nlap-odometer: all checks passed' : `\nlap-odometer: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
