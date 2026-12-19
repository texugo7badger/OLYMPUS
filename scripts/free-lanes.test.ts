#!/usr/bin/env node
/** v0.1.58 — free-lanes@1 radar seed: validation, expiry, training/dataClass gates, judgment invariant, Cloudflare Tier A. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {
  validateFreeLanes, effectiveTraining, trainingWarningFor, assessFreeLane, selectFreeLanes,
  radarSummaryV2, probePlan, FREE_LANES_SCHEMA, FREE_LANE_MAX_AGE_MS,
} = await import('../src/lib/free-lanes.ts');
const { readFreeLanes } = await import('../src/lib/free-lanes-store.ts');

const NOW = Date.parse('2026-12-20T12:00:00Z');
const loaded = readFreeLanes(ROOT);
assert.equal(loaded.ok, true, JSON.stringify(loaded.problems));
const doc = loaded.doc!;
assert.equal(doc.schema, FREE_LANES_SCHEMA);
assert.equal(doc.lanes.length, 22);
assert.equal(FREE_LANE_MAX_AGE_MS, 7 * 86_400_000);

const byId = (id: string) => doc.lanes.find((l: any) => l.id === id)!;
const cloudflare = byId('cloudflare-deepseek-v4.1-flash');
assert.equal(cloudflare.provider, 'cloudflare');
assert.equal(cloudflare.tier, 'A');
assert.equal(cloudflare.training, 'no');
assert.equal(cloudflare.dataClassMax, 'internal');
assert.match(cloudflare.notes, /works very well/);
assert.match(cloudflare.provenance, /^https:\/\/developers\.cloudflare\.com/);
assert.ok(doc.lanes.filter((l: any) => l.provider === 'cloudflare').length >= 4, 'Cloudflare Workers AI lanes seeded');

// Validator invariants
const clone = () => JSON.parse(JSON.stringify(doc));
let bad = clone(); bad.lanes[0].judgmentAllowed = true;
assert.ok(validateFreeLanes(bad).some((p: string) => p.includes('judgmentAllowed')));
bad = clone(); bad.lanes[0].lane = 'no-slash';
assert.ok(validateFreeLanes(bad).some((p: string) => p.includes('lane invalid')));
bad = clone(); bad.lanes[0].training = 'maybe';
assert.ok(validateFreeLanes(bad).some((p: string) => p.includes('training')));
bad = clone(); bad.lanes[0].dataClassMax = 'secret';
assert.ok(validateFreeLanes(bad).some((p: string) => p.includes('dataClassMax')));
bad = clone(); bad.lanes[0].expiresAt = bad.lanes[0].checkedAt;
assert.ok(validateFreeLanes(bad).some((p: string) => p.includes('expiresAt')));
bad = clone(); bad.lanes[0].provenance = 'http://x';
assert.ok(validateFreeLanes(bad).some((p: string) => p.includes('provenance')));
bad = clone(); bad.schema = 'free-lanes@2';
assert.ok(validateFreeLanes(bad).some((p: string) => p.includes('schema')));
bad = clone(); bad.lanes.push(JSON.parse(JSON.stringify(bad.lanes[0])));
assert.ok(validateFreeLanes(bad).some((p: string) => p.includes('duplicated')));
assert.deepEqual(validateFreeLanes(doc), []);

// Training unknown -> treated as YES
const zai = byId('zai-glm-4.7-flash');
assert.equal(zai.training, 'unknown');
assert.equal(effectiveTraining(zai), 'yes');
assert.match(trainingWarningFor(zai) ?? '', /unknown \(treated as YES\)/);
assert.equal(effectiveTraining(cloudflare), 'no');
assert.equal(trainingWarningFor(cloudflare), null);
const gemini = byId('gemini-3.8-flash');
assert.match(trainingWarningFor(gemini) ?? '', /Data-training warning/);

// Assessment gates
const pub = assessFreeLane(cloudflare, { now: NOW, dataClass: 'public' });
assert.equal(pub.usable, true);
assert.equal(pub.reason, 'free-lane-fresh');
assert.equal(pub.judgmentAllowed, false);
const internal = assessFreeLane(cloudflare, { now: NOW, dataClass: 'internal' });
assert.equal(internal.usable, true);
assert.equal(assessFreeLane(gemini, { now: NOW, dataClass: 'public' }).usable, true);
assert.match(assessFreeLane(gemini, { now: NOW, dataClass: 'public' }).trainingWarning ?? '', /Data-training warning/);
assert.equal(assessFreeLane(gemini, { now: NOW, dataClass: 'internal' }).reason, 'training-blocked-for-internal');
assert.equal(assessFreeLane(zai, { now: NOW, dataClass: 'internal' }).reason, 'training-blocked-for-internal');
assert.equal(assessFreeLane(cloudflare, { now: NOW, dataClass: 'secret' }).reason, 'data-class-secret-blocked');
assert.equal(assessFreeLane(gemini, { now: NOW, dataClass: 'secret' }).usable, false);
assert.equal(assessFreeLane(cloudflare, { now: Date.parse('2026-12-27T00:00:01Z'), dataClass: 'public' }).reason, 'lane-expired');
assert.equal(assessFreeLane(cloudflare, { now: Date.parse('2026-12-19T00:00:00Z'), dataClass: 'public' }).reason, 'lane-not-yet-checked');
const futureChecked = { ...cloudflare, checkedAt: '2026-12-20T00:00:00Z', expiresAt: '2026-12-30T00:00:00Z' };
assert.equal(assessFreeLane(futureChecked, { now: Date.parse('2026-12-28T00:00:00Z'), dataClass: 'public' }).reason, 'lane-expired');
const breakerOpen = { ...cloudflare, breaker: { failStreak: 3, cooldownUntil: null } };
assert.equal(assessFreeLane(breakerOpen, { now: NOW, dataClass: 'public' }).reason, 'lane-breaker-open');
const canaryFailed = { ...cloudflare, canary: { status: 'failed', gateGreenRate: 0.2, baselineDelta: -0.3 } };
assert.equal(assessFreeLane(canaryFailed, { now: NOW, dataClass: 'public' }).reason, 'lane-canary-failed');

// Selection order and data-class filtering
const selectedPublic = selectFreeLanes(doc.lanes, { now: NOW, dataClass: 'public' });
assert.ok(selectedPublic.length > 0);
assert.ok(selectedPublic.every((a: any) => a.judgmentAllowed === false));
assert.ok(selectedPublic.some((a: any) => a.id === 'cloudflare-deepseek-v4.1-flash'));
const selectedInternal = selectFreeLanes(doc.lanes, { now: NOW, dataClass: 'internal' });
assert.ok(selectedInternal.length > 0);
assert.ok(selectedInternal.every((a: any) => a.training === 'no'));
assert.ok(!selectedInternal.some((a: any) => a.id === 'zai-glm-4.7-flash'));
assert.deepEqual(selectFreeLanes(doc.lanes, { now: NOW, dataClass: 'secret' }), []);
const selectedAgain = selectFreeLanes(doc.lanes, { now: NOW, dataClass: 'public' });
assert.deepEqual(selectedPublic.map((a: any) => a.id), selectedAgain.map((a: any) => a.id), 'deterministic order');

// Summary
const summary = radarSummaryV2(doc.lanes, NOW);
assert.equal(summary.total, 22);
assert.equal(summary.judgmentAllowed, 0);
assert.equal(summary.tiers.A, 14);
assert.equal(summary.tiers.B, 5);
assert.equal(summary.tiers.watchlist, 3);
assert.ok(summary.trainingUnknown >= 1);
assert.ok(summary.usableInternal > 0 && summary.usableInternal < summary.usablePublic);

// Probe plan (opt-in, never in walks)
const probe = probePlan(byId('cerebras-gpt-120b') || byId('cerebras-gpt-oss-120b'));
assert.equal(probe.optIn, true);
assert.equal(probe.allowedInWalks, false);
assert.equal(probe.maxCompletionTokens, 2048);
assert.match(probe.modelsUrl ?? '', /\/models$/);
const cfProbe = probePlan(cloudflare);
assert.match(cfProbe.modelsUrl ?? '', /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/\{ACCOUNT_ID\}\/ai\/v1\/models$/);
assert.deepEqual(cfProbe.headers, ['CLOUDFLARE_API_TOKEN']);

// Missing/invalid store fails closed
assert.equal(readFreeLanes('/tmp/definitely-missing-olympus-root').ok, false);

// Pure module: no fs/network/clock/entropy imports
const pure = fs.readFileSync(path.join(ROOT, 'src/lib/free-lanes.ts'), 'utf8');
assert.equal(/from ['"](node:)?(fs|http|https|net)['"]|Date\.now|new Date\(|Math\.random/.test(pure), false, 'free-lanes.ts must stay pure');

console.log('free-lanes: validation, Cloudflare Tier A, training/dataClass gates and judgment invariant PASS');
