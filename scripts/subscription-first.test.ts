/**
 * subscription-first.test.ts — v0.1.57 offline tests for the subscription-first
 * wallet: fresh quota evidence, named parking, BURN/PAYG guards, per-god pins,
 * the free-API radar (training warning + staleness/expiry) and quota-stop
 * classification. No network, no real model calls.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
process.env.OLYMPUS_ROOT = ROOT;

const { assessGoQuotaSnapshot, readGoQuotaAssessment, GO_QUOTA_MAX_AGE_MS } = await import('../src/lib/go-quota.ts');
const { assessChatGptQuotaSnapshot, readChatGptQuotaAssessment, CHATGPT_QUOTA_MAX_AGE_MS } = await import('../src/lib/chatgpt-quota.ts');
const { resolveSubscriptionFirstRoute, providerForLane, SUBSCRIPTION_RESERVE_BUDGET } = await import('../src/lib/subscription-first.ts');
const { validateFreeRadar, assessFreeRadarLane, radarSummary, FREE_RADAR_SCHEMA } = await import('../src/lib/free-api-radar.ts');
const { readFreeRadar } = await import('../src/lib/free-api-radar-store.ts');
const { validateModelPins, readModelPins, writeModelPins, pinnedModelForGod, resolvePinnedModelPrecedence, MODEL_PINS_SCHEMA } = await import('../src/lib/model-pins.ts');
const { isModelId, pinnedModelArgs, modelPinFailure } = await import('../src/lib/model-pinning.ts');
const { isProviderQuotaFailure, quotaParkInfo } = await import('../src/lib/quota-stop.ts');

const NOW = Date.parse('2026-12-19T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const fresh = iso(NOW - 5_000);

// ── go-quota assessment ─────────────────────────────────────────────────────
const goSnapshot = (over: any = {}) => ({
  fetchedAt: fresh,
  providers: [{
    id: 'opencode-go', status: 'live', source: 'live-api',
    windows: [
      { id: 'h5', remainingPct: 80 },
      { id: 'weekly', remainingPct: 90 },
      { id: 'monthly', remainingPct: 40 },
    ],
    ...over,
  }],
});
assert.equal(GO_QUOTA_MAX_AGE_MS, 30_000);
assert.deepEqual(assessGoQuotaSnapshot(goSnapshot(), NOW), { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: fresh });
assert.equal(assessGoQuotaSnapshot(null, NOW).state, 'unknown');
assert.equal(assessGoQuotaSnapshot(null, NOW).reason, 'usage-evidence-missing');
assert.equal(assessGoQuotaSnapshot({ providers: [] }, NOW).reason, 'usage-evidence-missing');
assert.equal(assessGoQuotaSnapshot({ fetchedAt: iso(NOW - 30_001), providers: goSnapshot().providers }, NOW).reason, 'usage-evidence-stale');
assert.equal(assessGoQuotaSnapshot({ fetchedAt: iso(NOW + 1), providers: goSnapshot().providers }, NOW).reason, 'usage-evidence-stale');
assert.deepEqual(assessGoQuotaSnapshot(goSnapshot({ status: 'rate-limited' }), NOW), { state: 'exhausted', reason: 'provider-reports-rate-limited', checkedAt: fresh });
assert.deepEqual(assessGoQuotaSnapshot(goSnapshot({ windows: [{ id: 'h5', remainingPct: 0 }, { id: 'weekly', remainingPct: 90 }, { id: 'monthly', remainingPct: 40 }] }), NOW), { state: 'exhausted', reason: 'usage-window-h5-exhausted', checkedAt: fresh });
assert.deepEqual(assessGoQuotaSnapshot(goSnapshot({ windows: [{ id: 'h5', remainingPct: 80 }, { id: 'weekly', remainingPct: 90 }] }), NOW), { state: 'unknown', reason: 'usage-window-monthly-unknown', checkedAt: fresh });
assert.equal(assessGoQuotaSnapshot(goSnapshot({ windows: [{ id: 'h5', remainingPct: 101 }, { id: 'weekly', remainingPct: 90 }, { id: 'monthly', remainingPct: 40 }] }), NOW).state, 'unknown');
assert.equal(assessGoQuotaSnapshot(goSnapshot({ status: 'auth-expired' }), NOW).reason, 'usage-auth-expired');
// the legacy snapshot field `go` is accepted too
assert.equal(assessGoQuotaSnapshot({ fetchedAt: fresh, go: goSnapshot().providers[0] }, NOW).state, 'available');

// ── chatgpt-quota assessment ────────────────────────────────────────────────
const chatSnapshot = (over: any = {}) => ({
  fetchedAt: fresh,
  providers: [{
    id: 'chatgpt', status: 'live', source: 'live-api',
    windows: [{ id: 'primary', remainingPct: 70 }, { id: 'secondary', remainingPct: 50 }],
    ...over,
  }],
});
assert.equal(CHATGPT_QUOTA_MAX_AGE_MS, 30_000);
assert.deepEqual(assessChatGptQuotaSnapshot(chatSnapshot(), NOW), { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: fresh });
assert.equal(assessChatGptQuotaSnapshot({ providers: [] }, NOW).reason, 'usage-evidence-missing');
assert.equal(assessChatGptQuotaSnapshot({ fetchedAt: iso(NOW - 30_001), providers: chatSnapshot().providers }, NOW).reason, 'usage-evidence-stale');
assert.equal(assessChatGptQuotaSnapshot(chatSnapshot({ status: 'rate-limited' }), NOW).state, 'exhausted');
assert.equal(assessChatGptQuotaSnapshot(chatSnapshot({ windows: [] }), NOW).reason, 'usage-windows-missing');
assert.deepEqual(assessChatGptQuotaSnapshot(chatSnapshot({ windows: [{ id: 'primary', remainingPct: 0 }] }), NOW), { state: 'exhausted', reason: 'usage-window-primary-exhausted', checkedAt: fresh });

// ── live quota readers (injected fetch, no network) ─────────────────────────
const prevEnv = {
  go: process.env.OPENCODE_GO_API_KEY,
  gpt: process.env.CHATGPT_ACCESS_TOKEN,
  gptAlt: process.env.OPENAI_CODEX_ACCESS_TOKEN,
  auth: process.env.OPENCODE_AUTH_CONTENT,
  home: process.env.HOME,
};
const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-sub-home-'));
process.env.HOME = emptyHome;
process.env.OPENCODE_AUTH_CONTENT = '{}';
delete process.env.OPENCODE_GO_API_KEY;
delete process.env.CHATGPT_ACCESS_TOKEN;
delete process.env.OPENAI_CODEX_ACCESS_TOKEN;

const missingGo = await readGoQuotaAssessment(async () => { throw new Error('must not fetch without credential'); }, NOW);
assert.deepEqual(missingGo, { state: 'unknown', reason: 'usage-credential-missing', checkedAt: null });
const missingChat = await readChatGptQuotaAssessment(async () => { throw new Error('must not fetch'); }, NOW);
assert.deepEqual(missingChat, { state: 'unknown', reason: 'usage-credential-missing', checkedAt: null });

process.env.OPENCODE_GO_API_KEY = 'test-go-key';
const goPayload = {
  rolling: { percent: 20, reset_after_seconds: 3600 },
  weekly: { percent: 10, reset_after_seconds: 7200 },
  monthly: { percent: 60, reset_after_seconds: 9000 },
};
let seenUrl = '';
let seenAuth = '';
const okFetch = (payload: any) => (async (url: any, init: any) => {
  seenUrl = String(url);
  seenAuth = String(init?.headers?.Authorization ?? '');
  return { ok: true, status: 200, json: async () => payload } as any;
});
assert.deepEqual(await readGoQuotaAssessment(okFetch(goPayload), NOW), { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: iso(NOW) });
assert.equal(seenUrl, 'https://opencode.ai/zen/go/v1/usage');
assert.equal(seenAuth, 'Bearer test-go-key');
assert.deepEqual(await readGoQuotaAssessment((async () => ({ ok: false, status: 429, json: async () => ({}) })) as any, NOW), { state: 'exhausted', reason: 'provider-reports-rate-limited', checkedAt: iso(NOW) });
assert.deepEqual(await readGoQuotaAssessment((async () => ({ ok: false, status: 503, json: async () => ({}) })) as any, NOW), { state: 'unknown', reason: 'usage-http-503', checkedAt: iso(NOW) });
assert.deepEqual(await readGoQuotaAssessment((async () => { throw new Error('offline'); }) as any, NOW), { state: 'unknown', reason: 'usage-read-failed', checkedAt: null });
assert.equal((await readGoQuotaAssessment(okFetch({ rolling: { percent: 100 }, weekly: { percent: 10 }, monthly: { percent: 10 } }), NOW)).reason, 'usage-window-h5-exhausted');

process.env.CHATGPT_ACCESS_TOKEN = 'test-gpt-token';
const gptPayload = {
  plan_type: 'plus',
  rate_limit: {
    primary_window: { used_percent: 30, limit_window_seconds: 18000, reset_after_seconds: 100 },
    secondary_window: { used_percent: 50, limit_window_seconds: 604800, reset_after_seconds: 100 },
  },
};
seenUrl = '';
assert.deepEqual(await readChatGptQuotaAssessment(okFetch(gptPayload), NOW), { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: iso(NOW) });
assert.equal(seenUrl, 'https://chatgpt.com/backend-api/wham/usage');
assert.equal((await readChatGptQuotaAssessment((async () => ({ ok: false, status: 429, json: async () => ({}) })) as any, NOW)).state, 'exhausted');

if (prevEnv.go === undefined) delete process.env.OPENCODE_GO_API_KEY; else process.env.OPENCODE_GO_API_KEY = prevEnv.go;
if (prevEnv.gpt === undefined) delete process.env.CHATGPT_ACCESS_TOKEN; else process.env.CHATGPT_ACCESS_TOKEN = prevEnv.gpt;
if (prevEnv.gptAlt === undefined) delete process.env.OPENAI_CODEX_ACCESS_TOKEN; else process.env.OPENAI_CODEX_ACCESS_TOKEN = prevEnv.gptAlt;
if (prevEnv.auth === undefined) delete process.env.OPENCODE_AUTH_CONTENT; else process.env.OPENCODE_AUTH_CONTENT = prevEnv.auth;
if (prevEnv.home !== undefined) process.env.HOME = prevEnv.home;

// ── free-API radar ──────────────────────────────────────────────────────────
const loadedRadar = readFreeRadar(ROOT);
assert.equal(loadedRadar.ok, true, JSON.stringify(loadedRadar.problems));
assert.equal(loadedRadar.doc?.schema, FREE_RADAR_SCHEMA);
assert.ok((loadedRadar.doc?.entries.length ?? 0) >= 3);
assert.ok(loadedRadar.doc!.entries.some((e: any) => e.lane.includes('deepseek') && e.trainingOnData === true));
assert.ok(loadedRadar.doc!.entries.some((e: any) => e.lane.includes('glm') && e.trainingOnData === true));
assert.ok(validateFreeRadar({ ...loadedRadar.doc, entries: [{ ...loadedRadar.doc!.entries[0], trainingOnData: 'yes' }] }).some((p: string) => p.includes('trainingOnData')));
assert.ok(validateFreeRadar({ ...loadedRadar.doc, entries: [{ ...loadedRadar.doc!.entries[0], provenanceUrl: 'http://x' }] }).some((p: string) => p.includes('provenanceUrl')));
assert.ok(validateFreeRadar({ ...loadedRadar.doc, entries: [{ ...loadedRadar.doc!.entries[0], confidence: 'GUESS' }] }).some((p: string) => p.includes('confidence')));
assert.ok(validateFreeRadar({ ...loadedRadar.doc, entries: [{ ...loadedRadar.doc!.entries[0], checkedAt: 'not-a-date' }] }).some((p: string) => p.includes('checkedAt')));
assert.ok(validateFreeRadar({ ...loadedRadar.doc, notice: '' }).length > 0);
assert.equal(readFreeRadar(fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-radar-'))).ok, false);

const entries = loadedRadar.doc!.entries;
const freshEntry = { ...entries[0], checkedAt: iso(NOW - 1000), expiresAt: iso(NOW + 60 * 86_400_000), maxAgeDays: 14, trainingOnData: true };
const radarAt = (lane: string, now = NOW) => assessFreeRadarLane([freshEntry], lane, now);
const freshAssess = radarAt(freshEntry.lane);
assert.equal(freshAssess.usable, true);
assert.equal(freshAssess.status, 'fresh');
assert.match(freshAssess.trainingWarning ?? '', /Data-training warning/);
assert.equal(radarAt(freshEntry.lane, NOW + 15 * 86_400_000).status, 'stale');
assert.equal(radarAt(freshEntry.lane, NOW + 15 * 86_400_000).usable, false);
assert.equal(assessFreeRadarLane([{ ...freshEntry, expiresAt: iso(NOW - 1000) }], freshEntry.lane, NOW).status, 'expired');
assert.equal(radarAt('openrouter/not/listed:free').status, 'missing');
assert.equal(radarAt('openrouter/not/listed:free').usable, false);
const paidEntry = { ...freshEntry, lane: 'opencode/gpt-5.3-codex', priceStatus: 'paid' };
assert.equal(assessFreeRadarLane([paidEntry], paidEntry.lane, NOW).status, 'not-free');
assert.equal(assessFreeRadarLane([{ ...freshEntry, trainingOnData: false }], freshEntry.lane, NOW).trainingWarning, null);
const summary = radarSummary([freshEntry, { ...freshEntry, id: 'old', lane: 'openrouter/old:free', checkedAt: iso(NOW - 30 * 86_400_000) }], NOW);
assert.equal(summary.total, 2);
assert.equal(summary.fresh, 1);
assert.equal(summary.stale, 1);
assert.equal(summary.trainingWarnings, 2);

// ── subscription-first decision policy ──────────────────────────────────────
assert.equal(providerForLane('opencode-go/deepseek-v4.1-flash'), 'go');
assert.equal(providerForLane('openai/gpt-5.3-codex'), 'chatgpt');
assert.equal(providerForLane('opencode/gpt-5.3-codex'), 'payg');
assert.equal(providerForLane('local/qwen3'), 'local');
assert.equal(providerForLane('openrouter/thinkingmachines/inkling:free'), 'free');
assert.equal(providerForLane('nvidia/foo'), 'unknown');
assert.deepEqual(SUBSCRIPTION_RESERVE_BUDGET, { planPct: 15, writePct: 55, reviewPct: 30 });

const baseInput = {
  god: 'athena', phase: 'write' as const, strategy: 'go-balanced',
  strategyModel: 'opencode-go/deepseek-v4.1-flash',
  availableSubscriptions: ['go_plus'],
  goQuota: { state: 'available' as const, reason: 'fresh-live-windows-positive', checkedAt: fresh },
  now: NOW,
};
const decide = (over: any = {}) => resolveSubscriptionFirstRoute({ ...baseInput, ...over });

const goOnly = decide();
assert.equal(goOnly.chosen, true);
assert.equal(goOnly.model, 'opencode-go/deepseek-v4.1-flash');
assert.equal(goOnly.provider, 'go');
assert.equal(goOnly.reason, 'subscription-first-go-lane');
assert.equal(goOnly.parkingCause, null);
assert.equal(goOnly.quotaCheckedAt, fresh);

// Go Plus + ChatGPT Plus: judgment pin goes to ChatGPT Plus, writing stays on Go.
const wallet = ['go_plus', 'chatgpt_plus'];
const judgePin = decide({
  god: 'zeus', phase: 'judge', availableSubscriptions: wallet,
  pin: 'openai/gpt-5.3-codex',
  chatgptQuota: { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: fresh },
});
assert.equal(judgePin.chosen, true);
assert.equal(judgePin.provider, 'chatgpt');
assert.equal(judgePin.modelSource, 'pin');
assert.equal(judgePin.reason, 'subscription-first-chatgpt-lane');
const writeStillGo = decide({ availableSubscriptions: wallet, pin: 'opencode-go/deepseek-v4.1-flash' });
assert.equal(writeStillGo.provider, 'go');

// quota missing / unknown / stale / exhausted => parked with named cause, no model.
assert.equal(decide({ goQuota: null }).blocked, true);
assert.equal(decide({ goQuota: null }).reason, 'quota-evidence-missing');
assert.equal(decide({ goQuota: { state: 'unknown', reason: 'usage-credential-missing', checkedAt: null } }).reason, 'quota-evidence-unknown:usage-credential-missing');
assert.equal(decide({ goQuota: { state: 'available', reason: 'x', checkedAt: iso(NOW - 30_001) } }).reason, 'quota-evidence-stale');
assert.equal(decide({ goQuota: { state: 'available', reason: 'x', checkedAt: iso(NOW + 1) } }).reason, 'quota-evidence-stale');
assert.equal(decide({ goQuota: { state: 'exhausted', reason: 'usage-window-h5-exhausted', checkedAt: fresh } }).reason, 'quota-exhausted:usage-window-h5-exhausted');
assert.equal(decide({ goQuota: { state: 'exhausted', reason: 'usage-window-h5-exhausted', checkedAt: fresh } }).chosen, false);
assert.equal(decide({ availableSubscriptions: ['chatgpt_plus'] }).reason, 'subscription-missing:go');

// Go Plus-only wallet can never run a ChatGPT pin; no silent fallback to Go.
const chatWithoutWallet = decide({ availableSubscriptions: ['go_plus'], pin: 'openai/gpt-5.3-codex' });
assert.equal(chatWithoutWallet.blocked, true);
assert.equal(chatWithoutWallet.reason, 'subscription-missing:chatgpt_plus');
assert.equal(chatWithoutWallet.model, 'openai/gpt-5.3-codex');
const chatNoQuota = decide({ availableSubscriptions: wallet, pin: 'openai/gpt-5.3-codex' });
assert.equal(chatNoQuota.reason, 'quota-evidence-missing');
const chatExhausted = decide({
  availableSubscriptions: wallet, pin: 'openai/gpt-5.3-codex',
  chatgptQuota: { state: 'exhausted', reason: 'usage-window-primary-exhausted', checkedAt: fresh },
});
assert.equal(chatExhausted.reason, 'quota-exhausted:usage-window-primary-exhausted');

// BURN (go-ultra) is blocked unless explicitly confirmed.
assert.equal(decide({ strategy: 'go-ultra' }).reason, 'burn-guard:not-confirmed');
assert.equal(decide({ strategy: 'go-ultra', burnConfirmed: true }).chosen, true);
assert.equal(decide({ strategy: 'go-ultra', burnConfirmed: true }).strategy, 'go-ultra');

// PAYG is never automatic; requires explicit approval.
assert.equal(decide({ explicitModel: 'opencode/gpt-5.3-codex' }).reason, 'payg-not-authorized');
assert.equal(decide({ explicitModel: 'opencode/gpt-5.3-codex' }).blocked, true);
assert.equal(decide({ explicitModel: 'opencode/gpt-5.3-codex', paygApproved: true }).chosen, true);
assert.equal(decide({ explicitModel: 'opencode/gpt-5.3-codex', paygApproved: true }).reason, 'explicit-payg-approved');

// Local only when explicit.
assert.equal(decide({ strategyModel: 'local/qwen3' }).reason, 'local-not-explicit');
assert.equal(decide({ explicitModel: 'local/qwen3' }).chosen, true);
assert.equal(decide({ explicitModel: 'local/qwen3' }).provider, 'local');

// Free lanes: fresh + visible training warning; stale/unlisted/unknown provider blocked.
const free = decide({
  explicitModel: freshEntry.lane,
  freeRadar: [freshEntry],
  availableSubscriptions: wallet,
});
assert.equal(free.chosen, true);
assert.equal(free.provider, 'free');
assert.match(free.trainingWarning ?? '', /Data-training warning/);
assert.equal(decide({ explicitModel: freshEntry.lane, freeRadar: [], availableSubscriptions: wallet }).reason, 'free-lane-unlisted');
assert.equal(decide({ explicitModel: freshEntry.lane, freeRadar: [freshEntry], availableSubscriptions: wallet, now: NOW + 20 * 86_400_000 }).reason, 'free-lane-stale');
assert.equal(decide({ explicitModel: 'nvidia/unknown-lane' }).reason, 'quota-evidence-unsupported-provider');
assert.equal(decide({ explicitModel: 'not a model' }).reason, 'invalid-model-id');
assert.equal(decide({ strategyModel: null }).reason, 'no-model-configured');
assert.equal(decide({ explicitModel: 'openai/gpt-5.3-codex', availableSubscriptions: wallet, chatgptQuota: { state: 'available', reason: 'x', checkedAt: fresh } }).modelSource, 'explicit');
// determinism with injected clock
assert.deepEqual(decide(), decide());

// ── model pins + pinning helpers ────────────────────────────────────────────
assert.equal(isModelId('opencode-go/deepseek-v4.1-flash'), true);
assert.equal(isModelId('openrouter/thinkingmachines/inkling:free'), true);
assert.equal(isModelId('opencode/gpt-5.3-codex#high'), true);
assert.equal(isModelId('no-slash'), false);
assert.equal(isModelId('-bad/x'), false);
assert.equal(isModelId(''), false);
assert.equal(isModelId(null), false);
assert.deepEqual(pinnedModelArgs('opencode-go/hy4-flash'), ['--model', 'opencode-go/hy4-flash']);
assert.equal(pinnedModelArgs('bad model'), null);
assert.equal(modelPinFailure({ model: 'opencode-go/hy4-flash', protocol: 'v2', status: 200 }), null);
assert.equal(modelPinFailure({ model: null }), 'explicit-model-required');
assert.equal(modelPinFailure({ model: 'opencode-go/hy4-flash', protocol: 'v1' }), 'protocol-does-not-support-model-selection');
assert.equal(modelPinFailure({ model: 'opencode-go/hy4-flash', transportFailed: true }), 'model-selection-unverified');
assert.equal(modelPinFailure({ model: 'opencode-go/hy4-flash', status: 400 }), 'model-selection-rejected-http-400');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-pins-'));
assert.deepEqual(readModelPins(home), { pins: {}, error: null });
assert.equal(pinnedModelForGod('zeus', home), null);
const wrote = writeModelPins({ zeus: 'openai/gpt-5.3-codex', athena: 'opencode-go/deepseek-v4.1-flash' }, { home, now: NOW });
assert.equal(wrote.ok, true);
assert.equal(wrote.state?.schema, MODEL_PINS_SCHEMA);
assert.equal((fs.statSync(path.join(home, 'model-pins.json')).mode & 0o777), 0o600);
assert.equal(pinnedModelForGod('zeus', home), 'openai/gpt-5.3-codex');
assert.equal(pinnedModelForGod('ZEUS', home), 'openai/gpt-5.3-codex');
assert.equal(pinnedModelForGod('unknown-god', home), null);
assert.equal(writeModelPins({ zeus: 'not-a-model' }, { home }).ok, false);
assert.equal(writeModelPins({ 'Bad God': 'opencode-go/hy4-flash' }, { home }).ok, false);
fs.writeFileSync(path.join(home, 'model-pins.json'), '{broken');
assert.deepEqual(readModelPins(home), { pins: {}, error: 'model-pins-unreadable' });
fs.writeFileSync(path.join(home, 'model-pins.json'), JSON.stringify({ schema: MODEL_PINS_SCHEMA, version: 1, pins: { zeus: 'nope' }, updatedAt: iso(NOW) }));
assert.deepEqual(readModelPins(home), { pins: {}, error: 'model-pins-invalid' });
assert.ok(validateModelPins({ schema: 'wrong', version: 2, pins: [], updatedAt: 'x' }).length >= 4);

assert.deepEqual(resolvePinnedModelPrecedence({
  explicit: 'opencode-go/hy4-flash', projectOverride: 'opencode-go/hy3', pin: 'opencode-go/hy4', strategy: 'opencode-go/deepseek-v4.1-flash',
}), { model: 'opencode-go/hy4-flash', source: 'explicit' });
assert.deepEqual(resolvePinnedModelPrecedence({ pin: 'openai/gpt-5.3-codex', strategy: 'opencode-go/deepseek-v4.1-flash' }), { model: 'openai/gpt-5.3-codex', source: 'pin' });
assert.deepEqual(resolvePinnedModelPrecedence({ pin: 'invalid', strategy: 'opencode-go/deepseek-v4.1-flash' }), { model: 'opencode-go/deepseek-v4.1-flash', source: 'strategy' });
assert.deepEqual(resolvePinnedModelPrecedence({ explicit: 'bad', pin: 'openai/gpt-5.3-codex' }), { model: 'openai/gpt-5.3-codex', source: 'pin' });
assert.deepEqual(resolvePinnedModelPrecedence({}), { model: null, source: null });

// ── quota-stop classification ───────────────────────────────────────────────
assert.equal(isProviderQuotaFailure('HTTP 429 Too Many Requests'), true);
assert.equal(isProviderQuotaFailure('provider.quota exhausted'), true);
assert.equal(isProviderQuotaFailure('insufficient_quota'), true);
assert.equal(isProviderQuotaFailure('402 Payment Required'), true);
assert.equal(isProviderQuotaFailure('socket hang up'), false);
assert.equal(isProviderQuotaFailure(null), false);
assert.deepEqual(quotaParkInfo('429 rate limit'), { park: true, reason: 'quota-exhausted:provider-reports-rate-limited' });
assert.deepEqual(quotaParkInfo('payment required'), { park: true, reason: 'quota-exhausted:provider-reports-payment-required' });
assert.deepEqual(quotaParkInfo('usage limit reached'), { park: true, reason: 'quota-exhausted:provider-reports-quota-exhausted' });
assert.deepEqual(quotaParkInfo('all good'), { park: false, reason: '' });

console.log('subscription-first: all checks passed');
