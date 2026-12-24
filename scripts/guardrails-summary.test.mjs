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
  assert.equal(initial.ok, true);
  assert.equal(initial.at, new Date(1_800_000_000_000).toISOString());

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
} finally {
  if (previousHome === undefined) delete process.env.OLYMPUS_HOME;
  else process.env.OLYMPUS_HOME = previousHome;
  fs.rmSync(HOME, { recursive: true, force: true });
}

console.log('guardrails-summary: BURN/Astra/PAYG/cost-cap visibility PASS');
