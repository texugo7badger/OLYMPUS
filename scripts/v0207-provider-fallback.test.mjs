#!/usr/bin/env node
/** v0.2.7 — automatic provider ladder (ChatGPT → Cloudflare Workers AI) and Global quota clarity. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { routeGodModel, resolveGuardedModelRoute, AUTO_FALLBACK_LADDER } from '../src/lib/agent-model.ts';
import { assessGoQuotaSnapshot } from '../src/lib/go-quota.ts';

// Deterministic fixture: never read the user's real lane-health or write the
// real decision ledger. A future retryUntil in the live file would otherwise
// make the fixed `now` below look like a dead GO lane.
const testHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0207-'));
process.env.OLYMPUS_HOME = testHome;
process.env.OLYMPUS_DECISION_LEDGER = '0';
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

// Cloudflare lane is explicitly supported and gated by connection evidence.
const cf = routeGodModel('apollo', CF, { now, cloudflareQuota: cfAvailable });
assert.equal(cf?.blocked, false);
assert.equal(cf?.chosen, CF);
assert.equal(routeGodModel('apollo', CF, { now, cloudflareQuota: cfUnknown })?.blocked, true);
assert.equal(routeGodModel('apollo', CF, { now })?.blocked, true);

// GO exhausted → strongest verified fallback wins, with a visible degradation.
const ladder = await resolveGuardedModelRoute('apollo', GO, {
  now, goQuota: goExhausted, chatgptQuota: gptUnknown, cloudflareQuota: cfAvailable,
});
assert.equal(ladder?.blocked, false);
assert.equal(ladder?.chosen, CF);
assert.equal(ladder?.degradation?.from, GO);
assert.equal(ladder?.degradation?.to, CF);
assert.match(ladder?.reason ?? '', /^degraded:/);
assert.ok(ladder?.evidenceTags.includes('DESIGN-MATH'));

// ChatGPT wins when its fresh subscription quota is positive.
const gpt = await resolveGuardedModelRoute('apollo', GO, {
  now, goQuota: goExhausted, chatgptQuota: gptAvailable, cloudflareQuota: cfAvailable,
});
assert.equal(gpt?.chosen, AUTO_FALLBACK_LADDER[0]);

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
