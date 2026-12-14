#!/usr/bin/env node
/**
 * provider-entitlement.test.mjs — v0.1.46.
 *
 * Provider Registry + three-state Entitlement Ledger:
 *   - registry schema/hash is verified and tampering fails closed;
 *   - confirmed/estimated/unknown are the only states;
 *   - stale or missing source/limit degrades to unknown, never unlimited;
 *   - unknown blocks judgment routing and keeps numeric limits null;
 *   - remaining USD is only computed when limit and usage are both real;
 *   - the shipped prices/providers.json loads and has no invalid numbers.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildProviderRegistry,
  hashRegistry,
  parseProviderRegistry,
  resolvePlanWindow,
  loadProviderRegistry,
  STALE_AFTER_MS,
} from '../src/lib/provider-registry.ts';
import { evaluateEntitlements, entitlementTag } from '../src/lib/entitlement-ledger.ts';

let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!cond) failures++;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const now = Date.parse('2026-12-14T12:00:00.000Z');
const fresh = new Date(now - 3600_000).toISOString();
const stale = new Date(now - STALE_AFTER_MS - 1000).toISOString();
const source = { url: 'https://example.test/limits', fetchedAt: fresh, tag: 'SOURCE' };
const win = (limitUsd, extra = {}) => ({ limitUsd, limitTokens: null, ...extra });

// R-1: three valid states + hash round-trip
const registry = buildProviderRegistry([
  {
    id: 'prov-alpha',
    label: 'Provider Alpha',
    kind: 'subscription',
    plans: [
      {
        id: 'alpha-confirmed',
        label: 'Alpha Confirmed',
        priceUsd: 10,
        billingPeriod: 'month',
        state: 'confirmed',
        source,
        windows: { h5: win(20), d7: win(50), month: win(100) },
      },
      {
        id: 'alpha-estimated',
        label: 'Alpha Estimated',
        priceUsd: 20,
        billingPeriod: 'month',
        state: 'estimated',
        source,
        windows: { month: win(80) },
      },
      {
        id: 'alpha-unknown',
        label: 'Alpha Unknown',
        priceUsd: null,
        billingPeriod: 'month',
        state: 'unknown',
        source: null,
        windows: {},
      },
    ],
  },
  {
    id: 'prov-beta',
    label: 'Provider Beta',
    kind: 'api',
    plans: [
      {
        id: 'beta-stale',
        label: 'Beta Stale',
        priceUsd: 5,
        billingPeriod: 'month',
        state: 'confirmed',
        source: { ...source, fetchedAt: stale },
        windows: { month: win(30) },
      },
    ],
  },
], fresh);
const parsed = parseProviderRegistry(registry);
expect('R-1: registry hash verifies for a fresh build',
  parsed.hash === hashRegistry(parsed) && parsed.providers.length === 2, parsed.hash);
const tampered = JSON.parse(JSON.stringify(registry));
tampered.providers[0].plans[0].windows.month.limitUsd = 999;
let tamperThrew = false;
try { parseProviderRegistry(tampered); } catch { tamperThrew = true; }
expect('R-2: a tampered registry fails closed', tamperThrew, 'tamper accepted');

// E-1: three-state derivation
const alpha = parsed.providers[0].plans;
expect('E-1: confirmed window resolves with limit', resolvePlanWindow(alpha[0], 'month', now).state === 'confirmed'
  && resolvePlanWindow(alpha[0], 'month', now).limitUsd === 100, JSON.stringify(resolvePlanWindow(alpha[0], 'month', now)));
expect('E-2: estimated window resolves as estimated', resolvePlanWindow(alpha[1], 'month', now).state === 'estimated'
  && resolvePlanWindow(alpha[1], 'month', now).limitUsd === 80, JSON.stringify(resolvePlanWindow(alpha[1], 'month', now)));
const unknownResolved = resolvePlanWindow(alpha[2], 'month', now);
expect('E-3: unknown plan is unknown, null and never unlimited',
  unknownResolved.state === 'unknown' && unknownResolved.limitUsd === null && unknownResolved.limitTokens === null,
  JSON.stringify(unknownResolved));
const undeclared = resolvePlanWindow(alpha[0], 'd7', now);
expect('E-4: declared d7 window resolves; missing window stays unknown',
  undeclared.state === 'confirmed' && undeclared.limitUsd === 50
  && resolvePlanWindow(alpha[1], 'h5', now).state === 'unknown', JSON.stringify(undeclared));
const staleResolved = resolvePlanWindow(parsed.providers[1].plans[0], 'month', now);
expect('E-5: stale source degrades to unknown with a reason',
  staleResolved.state === 'unknown' && staleResolved.reason === 'source-stale', JSON.stringify(staleResolved));

// L-1: summary rows, usage and judgment gate
const summary = evaluateEntitlements({
  registry: parsed,
  now,
  usage: {
    'prov-alpha:alpha-confirmed:month': { usedUsd: 40, usedTokens: 1000 },
    'prov-alpha:alpha-estimated:month': { usedUsd: 10 },
  },
  judgmentPlans: ['alpha-confirmed'],
});
const monthConfirmed = summary.rows.find((r) => r.key === 'prov-alpha:alpha-confirmed:month');
expect('L-1: confirmed remaining USD is computed from real limit + usage',
  monthConfirmed.remainingUsd === 60 && monthConfirmed.usedUsd === 40 && monthConfirmed.state === 'confirmed',
  JSON.stringify(monthConfirmed));
const monthEstimated = summary.rows.find((r) => r.key === 'prov-alpha:alpha-estimated:month');
expect('L-2: estimated remaining USD is tagged and computed',
  monthEstimated.remainingUsd === 70 && entitlementTag(monthEstimated) === 'SOURCE',
  JSON.stringify(monthEstimated));
const h5Unknown = summary.rows.find((r) => r.key === 'prov-alpha:alpha-confirmed:h5');
expect('L-3: a window without usage keeps remaining null, not zero',
  h5Unknown.remainingUsd === null && h5Unknown.usedUsd === null, JSON.stringify(h5Unknown));
expect('L-4: unknown rows are listed and carry no limit/remaining',
  summary.unknown.includes('prov-alpha:alpha-unknown:month')
  && summary.rows.filter((r) => r.state === 'unknown').every((r) => r.limitUsd === null && r.remainingUsd === null),
  JSON.stringify(summary.unknown.slice(0, 4)));
expect('L-5: judgment is denied when the judgment plan is unknown',
  evaluateEntitlements({ registry: parsed, now, judgmentPlans: ['alpha-unknown'] }).canRouteJudgment === false,
  'unknown plan allowed judgment');
expect('L-6: judgment is allowed only with a confirmed month limit',
  summary.canRouteJudgment === true
  && evaluateEntitlements({ registry: parsed, now, judgmentPlans: ['alpha-estimated'] }).canRouteJudgment === false,
  JSON.stringify({ ok: summary.canRouteJudgment, est: evaluateEntitlements({ registry: parsed, now, judgmentPlans: ['alpha-estimated'] }).canRouteJudgment }));

// S-1: shipped weekly data is valid and finite
const file = path.join(ROOT, 'prices', 'providers.json');
const shipped = loadProviderRegistry(file);
expect('S-1: shipped prices/providers.json has a verified hash and 14 providers',
  shipped.providers.length === 14 && /^sha256:[0-9a-f]{64}$/.test(shipped.hash), `${shipped.providers.length} providers`);
const shippedSummary = evaluateEntitlements({ registry: shipped, now });
expect('S-2: shipped registry values are finite or null, never NaN/Infinity',
  shippedSummary.rows.every((r) => [r.limitUsd, r.limitTokens, r.usedUsd, r.usedTokens, r.remainingUsd, r.remainingTokens]
    .every((v) => v === null || Number.isFinite(v))), 'non-finite value');
expect('S-3: shipped data keeps all three state names valid',
  shippedSummary.rows.every((r) => ['confirmed', 'estimated', 'unknown'].includes(r.state)), 'bad state');
expect('S-4: the builder is deterministic for the same inputs',
  hashRegistry(buildProviderRegistry(registry.providers, fresh)) === hashRegistry(parsed), 'hash drift');

if (failures > 0) {
  console.error(`\nprovider-entitlement: ${failures} FAIL`);
  process.exit(1);
}
console.log(`\nprovider-entitlement: ${shippedSummary.rows.length} rows · ${shippedSummary.unknown.length} unknown · all assertions passed`);
