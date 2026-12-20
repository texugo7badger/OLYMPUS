#!/usr/bin/env node
/**
 * v0190-features.test.mjs — v0.1.90: Callimachus composite score, daily
 * discovery, post-canary quick-circuits, benchmark intake, price ledger.
 *
 * Run: npx tsx scripts/v0190-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CALLIMACHUS_2026_SCHEMA, callimachus2026Config, compositeScore, dailyDiscovery,
  normalizeBenchmarkRow, normalizePriceEntry, priceLedgerRow, quickCircuitAfterCanary, sortPriceLedger,
} from '../src/lib/callimachus-2026.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

check('K1: config pins composite weights 50/20/15/15 and quick-circuit floors',
  CALLIMACHUS_2026_SCHEMA === 'olympus.callimachus-2026/1'
  && JSON.stringify(callimachus2026Config().compositeWeights) === JSON.stringify({ quality: 0.5, cost: 0.2, latency: 0.15, success: 0.15 })
  && callimachus2026Config().quickCircuitFloors.samples === 5 && callimachus2026Config().quickCircuitFloors.confidence === 0.85);
const top = compositeScore({ quality: 1, costUsd: 0, latencyMs: 0, successRate: 1 });
const low = compositeScore({ quality: 0.2, costUsd: 1, latencyMs: 60000, successRate: 0.1 });
check('K2: composite score is 0..100 with bands and cost/latency ceilings',
  top.score === 100 && top.band === 'excellent' && low.band === 'poor' && low.score < 25
  && compositeScore({ quality: 0.8, costUsd: 0.025, latencyMs: 15000, successRate: 0.9 }).band === 'good');
const now = new Date('2026-12-20T10:00:00Z');
const pool = [{ id: 'b', title: 'B' }, { id: 'a', title: 'A' }, { id: 'c', title: 'C' }];
const d1 = dailyDiscovery(pool, now);
const d2 = dailyDiscovery([...pool].reverse(), now);
const d3 = dailyDiscovery(pool, new Date('2026-12-21T10:00:00Z'));
check('K3: daily discovery is deterministic per UTC date and quarantined until approved',
  d1 && d1.date === '2026-12-20' && d1.pick.id === d2.pick.id && d1.seed === d2.seed
  && d1.quarantined === true && d1.approved === false && d1.alternatives.length === 2 && d1.date !== d3.date
  && dailyDiscovery([], now) === null);
check('K4: quick circuits only open after canary passed and floors met',
  !quickCircuitAfterCanary({ canaryStatus: 'pending', samples: 10, confidence: 0.99 }).allowed
  && !quickCircuitAfterCanary({ canaryStatus: 'failed', samples: 10, confidence: 0.99 }).allowed
  && !quickCircuitAfterCanary({ canaryStatus: 'passed', samples: 4, confidence: 0.99 }).allowed
  && !quickCircuitAfterCanary({ canaryStatus: 'passed', samples: 10, confidence: 0.8 }).allowed
  && quickCircuitAfterCanary({ canaryStatus: 'passed', samples: 5, confidence: 0.85 }).allowed);
const b = normalizeBenchmarkRow({ project: 'demo', god: 'athena', model: 'opencode-go/x', outcome: 'pass', durationMs: 1200, tokens: 500, provenance: 'https://olympus.7badger.com/mission/' });
check('K5: benchmark intake accepts valid rows with MEASURED tag and rejects missing provenance/model/outcome',
  b.ok && b.row?.tag === 'MEASURED' && b.row?.provenance.startsWith('https://')
  && !normalizeBenchmarkRow({ god: 'athena', model: 'm', outcome: 'pass', durationMs: 1, tokens: 1 }).ok
  && !normalizeBenchmarkRow({ god: 'athena', model: 'm', outcome: 'weird', durationMs: 1, tokens: 1, provenance: 'https://x.test' }).ok
  && !normalizeBenchmarkRow({ god: 'athena', model: 'm', outcome: 'pass', durationMs: 1, tokens: 1, provenance: 'https://x.test', tag: 'NARRATED' }).ok);
const p1 = normalizePriceEntry({ provider: 'opencode-go', model: 'deepseek-v4.1-flash', inputPerMUsd: 0.1, outputPerMUsd: 0.2, provenance: 'https://opencode.ai/', checkedAt: '2026-12-19T00:00:00Z', confidence: 'FONTE', ttlDays: 7 });
const pOld = normalizePriceEntry({ provider: 'x', model: 'y', inputPerMUsd: 1, outputPerMUsd: 4, provenance: 'https://x.test/', checkedAt: '2026-11-01T00:00:00Z', ttlDays: 7 });
check('K6: price entries require provenance, checkedAt, confidence, TTL and non-negative prices',
  p1.ok && p1.row?.inputPerMUsd === 0.1
  && !normalizePriceEntry({ provider: 'x', model: 'y', inputPerMUsd: -1, outputPerMUsd: 1, provenance: 'https://x.test/', checkedAt: '2026-12-19T00:00:00Z' }).ok
  && !normalizePriceEntry({ provider: 'x', model: 'y', inputPerMUsd: 1, outputPerMUsd: 1, provenance: 'nope', checkedAt: '2026-12-19T00:00:00Z' }).ok);
const nowMs = Date.parse('2026-12-20T00:00:00Z');
const row = priceLedgerRow(p1.row, nowMs);
const oldRow = priceLedgerRow(pOld.row, nowMs);
const sorted = sortPriceLedger([pOld.row, p1.row], nowMs);
check('K7: price ledger computes blended 3:1 cost, flags stale entries and sorts fresh/cheap first',
  row.stale === false && oldRow.stale === true && Math.abs(row.costPer1MBlendedUsd - 0.125) < 1e-9
  && sorted[0].provider === 'opencode-go' && sorted[1].stale === true);
const route = read('src/app/api/olympus/callimachus/score/route.ts');
check('K8: API is auth-gated, pure (no fs writes) and exposes all six operations',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && !/writeFileSync/.test(route)
  && ['composite', 'discovery', 'quick-circuit', 'benchmark', 'price', 'ledger'].every((a) => route.includes(`'${a}'`)));

console.log(failures ? `\nv0190-features: ${failures} failure(s)` : '\nv0190-features: all checks passed');
process.exit(failures ? 1 : 0);
