#!/usr/bin/env node
/** Subscription fallback and fail-closed Workers AI inference. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { routeGodModel, resolveGuardedModelRoute, AUTO_FALLBACK_LADDER } from '../src/lib/agent-model.ts';
import { assessGoQuotaSnapshot } from '../src/lib/go-quota.ts';
import { evaluateFreeCandidate } from '../src/lib/free-routing.ts';

// Deterministic fixture: never read the user's real lane-health or write the
// real decision ledger. A future retryUntil in the live file would otherwise
// make the fixed `now` below look like a dead GO lane.
const testHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0207-'));
process.env.OLYMPUS_HOME = testHome;
process.env.OLYMPUS_DECISION_LEDGER = '0';
delete process.env.OLYMPUS_PHASE_ROUTING;
delete process.env.OLYMPUS_AUTO_PROVIDER_FALLBACK;
process.on('exit', () => { try { fs.rmSync(testHome, { recursive: true, force: true }); } catch {} });

const now = Date.parse('2026-12-21T23:45:00Z');
const fresh = new Date(now).toISOString();
const CF = 'cloudflare-workers-ai/@cf/deepseek-ai/deepseek-v4.1-flash-1214';
const GO = 'opencode-go/deepseek-v4.1-flash';

const goExhausted = { state: 'exhausted', reason: 'usage-window-monthly-exhausted', checkedAt: fresh };
const goAvailable = { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: fresh };
const cfAvailable = { state: 'available', reason: 'workers-ai-token-verified', checkedAt: fresh };
const cfUnknown = { state: 'unknown', reason: 'usage-credential-missing', checkedAt: null };
const gptAvailable = { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: fresh };
const gptUnknown = { state: 'unknown', reason: 'usage-http-401', checkedAt: fresh };

// Connection and local estimates do not guarantee zero paid overage.
const cf = routeGodModel('apollo', CF, { now, cloudflareQuota: cfAvailable });
assert.equal(cf?.blocked, true);
assert.equal(cf?.reason, 'cloudflare-zero-overage-unverified');
assert.equal(cf?.chosen, null);
assert.equal(routeGodModel('apollo', CF, { phase: 'plan', now, cloudflareQuota: cfAvailable })?.reason, 'free-lane-cannot-plan-review-or-judge');
assert.equal(routeGodModel('apollo', CF, { now, cloudflareQuota: cfUnknown })?.blocked, true);
assert.equal(routeGodModel('apollo', CF, { now })?.blocked, true);

// GO exhausted and GPT unknown: no estimate-only Workers AI fallback.
const ladder = await resolveGuardedModelRoute('apollo', GO, {
  now, goQuota: goExhausted, chatgptQuota: gptUnknown, cloudflareQuota: cfAvailable,
});
assert.equal(ladder?.blocked, true);
assert.equal(ladder?.chosen, null);

// ChatGPT wins when its fresh subscription quota is positive.
const gpt = await resolveGuardedModelRoute('apollo', GO, {
  now, goQuota: goExhausted, chatgptQuota: gptAvailable, cloudflareQuota: cfAvailable,
});
assert.equal(gpt?.chosen, AUTO_FALLBACK_LADDER[0]);
assert.equal(gpt?.degradation?.from, GO);
assert.equal(gpt?.degradation?.to, AUTO_FALLBACK_LADDER[0]);
assert.match(gpt?.reason ?? '', /^degraded:/);
assert.ok(gpt?.evidenceTags.includes('DESIGN-MATH'));

const freeCandidate = {
  id: 'fixture', model: 'openrouter/example/test:free', lane: 'openrouter/example/test:free',
  provider: 'openrouter', tier: 'A', training: 'yes', canary: 'passed', roles: ['write'],
  quota: { unit: 'requests', day: 50, state: 'confirmed' },
  checkedAt: fresh, expiresAt: new Date(now + 60_000).toISOString(),
  gateGreenRate: 1, failStreak: 0, source: 'free-lanes',
};
const freeInput = { now, phase: 'write', mode: 'eco', freeActive: true, providersAvailable: { openrouter: true } };
assert.equal(evaluateFreeCandidate(freeCandidate, freeInput).reason, 'free-training-blocked-for-internal');
assert.equal(evaluateFreeCandidate(freeCandidate, { ...freeInput, dataClass: 'public' }).reason, 'free-quota-unknown');
assert.equal(evaluateFreeCandidate(freeCandidate, {
  ...freeInput, dataClass: 'public', quotaUsed: { openrouter: 0 },
}).usable, true);
assert.equal(routeGodModel('apollo', freeCandidate.model, { phase: 'plan', now })?.blocked, true);

// Healthy preferred lane is never replaced.
const preferred = await resolveGuardedModelRoute('apollo', GO, {
  now, goQuota: goAvailable, chatgptQuota: gptAvailable, cloudflareQuota: cfAvailable,
});
assert.equal(preferred?.blocked, false);
assert.equal(preferred?.chosen, GO);
assert.equal(preferred?.degradation, null);

// No verified alternative → blocked, never PAYG/BURN.
const none = await resolveGuardedModelRoute('apollo', GO, {
  now, goQuota: goExhausted, chatgptQuota: gptUnknown, cloudflareQuota: cfUnknown,
});
assert.equal(none?.blocked, true);
assert.equal(none?.chosen, null);

// Explicit kill switch preserves the old fail-closed behaviour.
process.env.OLYMPUS_AUTO_PROVIDER_FALLBACK = '0';
const disabled = await resolveGuardedModelRoute('apollo', GO, {
  now, goQuota: goExhausted, chatgptQuota: gptUnknown, cloudflareQuota: cfAvailable,
});
delete process.env.OLYMPUS_AUTO_PROVIDER_FALLBACK;
assert.equal(disabled?.blocked, true);

// Monthly exhaustion is named precisely (5h/weekly are not blamed).
const monthly = assessGoQuotaSnapshot({
  fetchedAt: fresh,
  go: {
    id: 'opencode-go', status: 'rate-limited', source: 'live-api',
    windows: [
      { id: 'h5', status: 'ok', remainingPct: 100 },
      { id: 'weekly', status: 'ok', remainingPct: 100 },
      { id: 'monthly', status: 'rate-limited', remainingPct: 0 },
    ],
  },
}, now);
assert.deepEqual(monthly, { state: 'exhausted', reason: 'usage-window-monthly-exhausted', checkedAt: fresh });

// Global console hides legacy queue chips and explains quota blocks.
const consoleSrc = fs.readFileSync(new URL('../src/components/olympus/global-console.tsx', import.meta.url), 'utf-8');
assert.match(consoleSrc, /data-turn-legacy/);
assert.match(consoleSrc, /data-quota-hint/);
assert.match(consoleSrc, /m\.queued\.length > 0 && m\.status/);
assert.match(consoleSrc, /Cloudflare Workers AI/);

console.log('PASS automatic provider ladder, quota window naming and Global quota clarity');
