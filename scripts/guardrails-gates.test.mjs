#!/usr/bin/env node
/**
 * guardrails-gates.test.mjs — v0.2.14: BURN/Astra/PAYG guardrails at the
 * library and route level. Hermetic temp OLYMPUS_HOME; no providers.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const tmpBase = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const HOME = fs.mkdtempSync(path.join(tmpBase, 'olympus-guardrails-gates-'));
const previous = {
  OLYMPUS_HOME: process.env.OLYMPUS_HOME,
  OLYMPUS_VAULT: process.env.OLYMPUS_VAULT,
  OLYMPUS_DECISION_LEDGER: process.env.OLYMPUS_DECISION_LEDGER,
};
process.env.OLYMPUS_HOME = HOME;
process.env.OLYMPUS_VAULT = path.join(HOME, 'vault');
process.env.OLYMPUS_DECISION_LEDGER = '0';

try {
  const burn = await import('../src/lib/burn-guard.ts');
  const astra = await import('../src/lib/astra-permission.ts');
  const now = Date.parse('2026-12-24T18:00:00Z');

  // ── BURN: off by default, explicit confirmation, kill switch ──────────────
  assert.equal(burn.burnGuardStatus(now, { home: HOME }).allowed, false, 'BURN is blocked by default');
  assert.match(String(burn.burnGuardBlock('go-ultra', { home: HOME, now })), /burn-guard: not-confirmed/);
  const noConfirm = burn.activateBurn({}, { home: HOME, now });
  assert.equal(noConfirm.ok, false, 'BURN never activates without confirm: true');
  const activated = burn.activateBurn({ confirm: true, minutes: 10, ceilingUsd: 2, confirmedBy: 'test' }, { home: HOME, now });
  assert.equal(activated.ok, true, activated.error);
  assert.equal(burn.burnGuardStatus(now + 1000, { home: HOME }).allowed, true, 'explicit session allows BURN');
  assert.equal(burn.burnGuardBlock('go-ultra', { home: HOME, now: now + 1000 }), null);
  assert.equal(burn.burnGuardStatus(now + 11 * 60_000, { home: HOME }).allowed, false, 'expired session blocks BURN');
  burn.deactivateBurn({ home: HOME, now: now + 12 * 60_000 });
  assert.equal(burn.burnGuardStatus(now + 12 * 60_001, { home: HOME }).allowed, false);

  // ── Astra: never without explicit approval; revoke/expiry invalidate ──────
  assert.equal(astra.hasAstraPermission(now, HOME), false, 'Astra is blocked without permission');
  const pending = astra.createAstraPermissionRequest({ task: 'plan', phase: 'plan', nowMs: now }, HOME);
  assert.equal(pending.status, 'pending');
  assert.equal(astra.hasAstraPermission(now, HOME), false, 'pending request does not grant Astra');
  const approved = astra.approveAstraPermission(pending.id, { nowMs: now, ttlMs: 60_000, decidedBy: 'test' }, HOME);
  assert.equal(approved?.status, 'approved');
  assert.equal(astra.hasAstraPermission(now + 1, HOME), true);
  assert.equal(astra.hasAstraPermission(now + 60_001, HOME), false, 'expired grant blocks Astra');
  astra.approveAstraPermission(pending.id, { nowMs: now + 60_002, ttlMs: 60_000 }, HOME);
  assert.equal(astra.hasAstraPermission(now + 60_003, HOME), true);
  assert.equal(astra.revokeAstraPermissions(now + 60_004, HOME), 1);
  assert.equal(astra.hasAstraPermission(now + 60_005, HOME), false, 'revoked grant blocks Astra');

  // ── Strategy-controls route exposes the same guardrails ───────────────────
  const route = await import('../src/app/api/olympus/strategy-controls/route.ts');
  const headers = { host: '127.0.0.1:3737', origin: 'http://127.0.0.1:3737' };
  const get = () => route.GET(new NextRequest('http://127.0.0.1:3737/api/olympus/strategy-controls', { headers }));
  const initial = await get();
  assert.equal(initial.status, 200);
  const initialBody = await initial.json();
  assert.equal(initialBody.ok, true);
  assert.equal(initialBody.guards.burn.active, false);
  assert.equal(initialBody.guards.astra.granted, false);
  assert.equal(initialBody.guards.payg.shared, false);
  assert.equal(initialBody.guards.costCaps.ok, true);

  const enable = await route.POST(new NextRequest('http://127.0.0.1:3737/api/olympus/strategy-controls', {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'set-payg', enabled: true }),
  }));
  assert.equal(enable.status, 200, 'PAYG toggle is allowed while idle');
  const enableBody = await enable.json();
  assert.equal(enableBody.guards.payg.shared, true, 'POST response carries updated guards immediately');
  const after = await (await get()).json();
  assert.equal(after.payg.workers.granted, true);
  assert.equal(after.payg.opencode.granted, true);
  assert.equal(after.guards.payg.shared, true, 'route guards reflect the shared PAYG consent');

  const revoke = await route.POST(new NextRequest('http://127.0.0.1:3737/api/olympus/strategy-controls', {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'set-payg', enabled: false }),
  }));
  assert.equal(revoke.status, 200);
  const revokeBody = await revoke.json();
  assert.equal(revokeBody.guards.payg.shared, false, 'revoke POST response reflects PAYG off');
  const final = await (await get()).json();
  assert.equal(final.guards.payg.shared, false);
} finally {
  if (previous.OLYMPUS_HOME === undefined) delete process.env.OLYMPUS_HOME;
  else process.env.OLYMPUS_HOME = previous.OLYMPUS_HOME;
  if (previous.OLYMPUS_VAULT === undefined) delete process.env.OLYMPUS_VAULT;
  else process.env.OLYMPUS_VAULT = previous.OLYMPUS_VAULT;
  if (previous.OLYMPUS_DECISION_LEDGER === undefined) delete process.env.OLYMPUS_DECISION_LEDGER;
  else process.env.OLYMPUS_DECISION_LEDGER = previous.OLYMPUS_DECISION_LEDGER;
  fs.rmSync(HOME, { recursive: true, force: true });
}

console.log('guardrails-gates: BURN/Astra/PAYG gates + route visibility PASS');
