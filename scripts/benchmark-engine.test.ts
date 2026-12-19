#!/usr/bin/env node
/** v0.1.58 — benchmark engine: source fingerprints, token coverage, event vs campaign separation. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {
  buildBenchmarkImport, eventMetricsFromHistory, campaignMetricsFromStates, fingerprintSources,
  BENCHMARK_IMPORT_SCHEMA,
} = await import('../src/lib/benchmark-engine.ts');

const history = {
  schema: 'olympus.hop-history/1',
  sourceSha256: 'abc123',
  events: 10,
  completed: 7,
  parked: 3,
  projectHopPairs: 5,
  withTokens: 6,
  tokensIn: 1000,
  tokensOut: 500,
  goEvents: 8,
  openaiEvents: 1,
  invalidRows: 2,
  durationCount: 8,
  p50Ms: 1200,
  p95Ms: 9000,
  measured: { projects: 2, files: 2, first: '2026-12-01', last: '2026-12-19' },
};
const states = [
  { slug: 'aime', completed: ['h1', 'h2'], parked: null, inFlight: [] },
  { slug: 'olympus', completed: ['h1'], parked: { reason: 'quota' }, inFlight: [{ hopId: 'h2' }] },
];

const ev = eventMetricsFromHistory(history);
assert.equal(ev.unit, 'event');
assert.equal(ev.events, 10);
assert.equal(ev.completed, 7);
assert.equal(ev.completionRate, 0.7);
assert.equal(ev.tokensTotal, 1500);
assert.equal(ev.tokenCoveragePct, 60);
assert.equal(ev.p50Ms, 1200);
assert.equal(ev.p95Ms, 9000);
assert.equal(eventMetricsFromHistory({ events: 0, completed: 0, parked: 0, withTokens: 0, tokensIn: 0, tokensOut: 0, invalidRows: 0 }).completionRate, null);
assert.equal(eventMetricsFromHistory({ events: 0, completed: 0, parked: 0, withTokens: 0, tokensIn: 0, tokensOut: 0, invalidRows: 0 }).tokenCoveragePct, null);

const camp = campaignMetricsFromStates(states);
assert.equal(camp.unit, 'campaign');
assert.equal(camp.campaigns, 2);
assert.equal(camp.completedHops, 3);
assert.equal(camp.inFlightHops, 1);
assert.equal(camp.parkedCampaigns, 1);
assert.equal(camp.averageCompletedHops, 1.5);
assert.equal(campaignMetricsFromStates([]).averageCompletedHops, null);

// Fingerprints are deterministic and order-independent.
const fp1 = fingerprintSources([{ name: 'b', content: 'two' }, { name: 'a', content: 'one' }]);
const fp2 = fingerprintSources([{ name: 'a', content: 'one' }, { name: 'b', content: 'two' }]);
assert.equal(fp1, fp2);
assert.match(fp1, /^[a-f0-9]{64}$/);
assert.notEqual(fp1, fingerprintSources([{ name: 'a', content: 'changed' }, { name: 'b', content: 'two' }]));

const imported = buildBenchmarkImport({ history, states });
assert.equal(imported.schema, BENCHMARK_IMPORT_SCHEMA);
assert.equal(imported.spendUsd, null);
assert.equal(imported.status, 'historical-candidate');
assert.equal(imported.tokenCoveragePct, 60);
assert.equal(imported.eventMetrics.events, 10);
assert.equal(imported.campaignMetrics.campaigns, 2);
assert.notEqual(imported.eventMetrics.events, imported.campaignMetrics.completedHops, 'event and campaign denominators stay separate');
assert.match(imported.sourceFingerprint, /^[a-f0-9]{64}$/);
assert.ok(imported.caveats.some((c: string) => /never summed/.test(c)));
assert.deepEqual(imported.tags, ['MEASURED', 'SOURCE']);
const again = buildBenchmarkImport({ history, states });
assert.equal(imported.sourceFingerprint, again.sourceFingerprint, 'deterministic import fingerprint');

// CLI is read-only and prints valid JSON with the import schema (empty or real vault).
const run = spawnSync('npx', ['tsx', path.join(ROOT, 'scripts', 'benchmark-import.mjs')], {
  cwd: ROOT, encoding: 'utf8', timeout: 60000,
  env: { ...process.env, OLYMPUS_VAULT: path.join(ROOT, '.missing-vault-for-test') },
});
assert.equal(run.status, 0, run.stderr);
const cli = JSON.parse(run.stdout);
assert.equal(cli.schema, BENCHMARK_IMPORT_SCHEMA);
assert.equal(cli.spendUsd, null);
assert.equal(cli.eventMetrics.unit, 'event');
assert.equal(cli.campaignMetrics.unit, 'campaign');
assert.equal(cli.eventMetrics.events, 0);
assert.equal(cli.campaignMetrics.campaigns, 0);
assert.match(fs.readFileSync(path.join(ROOT, 'scripts/benchmark-import.mjs'), 'utf8'), /Never writes files/);

console.log('benchmark-engine: fingerprints, token coverage, event vs campaign separation PASS');
