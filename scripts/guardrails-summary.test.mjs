#!/usr/bin/env node
/**
 * guardrails-summary.test.mjs — v0.2.14: visible guardrails snapshot.
 * Hermetic temp OLYMPUS_HOME; no vault, no providers, no writes outside it.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpBase = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const HOME = fs.mkdtempSync(path.join(tmpBase, 'olympus-guardrails-'));
const previousHome = process.env.OLYMPUS_HOME;
process.env.OLYMPUS_HOME = HOME;

try {
  const { buildGuardrailsSummary } = await import('../src/lib/guardrails-summary.ts');
  const { writeOwnerPaygConsent } = await import('../src/lib/owner-consents.ts');

  const initial = buildGuardrailsSummary({ now: 1_800_000_000_000, home: HOME });
  assert.equal(initial.burn.active, false, 'BURN is off by default');
  assert.equal(initial.burn.allowed, false);
  assert.equal(initial.burn.killSwitch, false);
  assert.equal(typeof initial.burn.blockedReason, 'string');
  assert.equal(initial.astra.granted, false, 'Astra requires explicit permission');
  assert.equal(initial.payg.shared, false, 'PAYG is off by default');
  assert.equal(initial.costCaps.ok, true);
  assert.deepEqual(initial.ledger, { rows: 0, rows24h: 0, spend24hUsd: 0, tokens24h: 0 }, 'empty ledger is reported honestly');
  assert.equal(initial.ok, true);
  assert.equal(initial.at, new Date(1_800_000_000_000).toISOString());

  // Read-only 24h ledger summary: recent row counted, older row excluded.
  const metricsDir = path.join(HOME, 'metrics');
  fs.mkdirSync(metricsDir, { recursive: true });
  fs.writeFileSync(path.join(metricsDir, 'cost.jsonl'), [
    JSON.stringify({ ts: new Date(1_800_000_000_000).toISOString(), model: 'test', spend_estimated_usd: 1.25, input_tokens: 100, output_tokens: 50 }),
    JSON.stringify({ ts: new Date(1_800_000_000_000 - 25 * 60 * 60_000).toISOString(), model: 'old', spend_estimated_usd: 9.99, input_tokens: 999, output_tokens: 999 }),
    '',
  ].join('\n'));
  const withLedger = buildGuardrailsSummary({ now: 1_800_000_000_000, home: HOME });
  assert.deepEqual(withLedger.ledger, { rows: 2, rows24h: 1, spend24hUsd: 1.25, tokens24h: 150 });

  writeOwnerPaygConsent(true, 1_800_000_000_000, HOME);
  const paygOn = buildGuardrailsSummary({ now: 1_800_000_000_000, home: HOME });
  assert.equal(paygOn.payg.workers, true);
  assert.equal(paygOn.payg.opencode, true);
  assert.equal(paygOn.payg.shared, true);

  writeOwnerPaygConsent(false, 1_800_000_000_000, HOME);
  const paygOff = buildGuardrailsSummary({ now: 1_800_000_000_000, home: HOME });
  assert.equal(paygOff.payg.shared, false, 'revoking PAYG is reflected immediately');

  const lib = fs.readFileSync(path.join(ROOT, 'src/lib/model-pulse.ts'), 'utf8');
  assert.match(lib, /buildGuardrailsSummary/);
  assert.match(lib, /guards: buildGuardrailsSummary/);
  const ui = fs.readFileSync(path.join(ROOT, 'src/components/olympus/model-pulse.tsx'), 'utf8');
  assert.match(ui, /data-guardrails-pill/);
  assert.match(ui, /data-burn-active=/);
  assert.match(ui, /data-astra-granted=/);
  assert.match(ui, /data-payg-shared=/);
  assert.match(ui, /data-cost-caps-ok=/);
  assert.match(ui, /data-ledger-spend24h=/);
  assert.match(ui, /ledger 24h:/);
} finally {
  if (previousHome === undefined) delete process.env.OLYMPUS_HOME;
  else process.env.OLYMPUS_HOME = previousHome;
  fs.rmSync(HOME, { recursive: true, force: true });
}

console.log('guardrails-summary: BURN/Astra/PAYG/cost-cap visibility PASS');
