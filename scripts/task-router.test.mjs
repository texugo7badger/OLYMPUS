#!/usr/bin/env node
/**
 * task-router.test.mjs — v0.1.49.
 *
 * Pure entitlement-aware Task Router:
 *   - deterministic with injected clock (same inputs => same decision + tags);
 *   - Broker / cost-caps / BURN guard evaluated BEFORE lane choice;
 *   - BURN-only lanes never chosen without an explicit allowed BURN session,
 *     never as fallback/upgrade even if they are the only healthy lane;
 *   - judgment phases block on unknown quota with a named reason (D2);
 *     unknown never becomes unlimited (limits/remaining null, tagged SEED);
 *   - known remaining <= 0 is skipped; degradation is explicit + tagged;
 *   - explicit local lane is the only judgment exception; never auto-local.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-router-'));
process.env.OLYMPUS_HOME = HOME;
process.env.OLYMPUS_ROOT = ROOT;

let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 280)}`);
  if (!cond) failures++;
}

const { routeTask, isRouterLaneAvailable, BURN_ONLY_LANES, TASK_ROUTER_SCHEMA } = await import('../src/lib/task-router.ts');
const { buildProviderRegistry } = await import('../src/lib/provider-registry.ts');
const { evaluateEntitlements } = await import('../src/lib/entitlement-ledger.ts');
const { guardedModelForGod, routeGodModel } = await import('../src/lib/agent-model.ts');

const NOW = Date.parse('2026-12-14T12:00:00.000Z');
const fresh = new Date(NOW - 3_600_000).toISOString();
const source = { url: 'https://example.test/limits', fetchedAt: fresh, tag: 'SOURCE' };
const plan = (state, limitUsd) => ({
  id: 'go_plus', label: 'GO Plus', priceUsd: 40, billingPeriod: 'month', state,
  source: state === 'unknown' ? null : source,
  windows: state === 'unknown' ? {} : {
    h5: { limitUsd: 20, limitTokens: null, state, source },
    d7: { limitUsd: 50, limitTokens: null, state, source },
    month: { limitUsd, limitTokens: null, state, source },
  },
});
const confirmedSummary = evaluateEntitlements({
  registry: buildProviderRegistry([{ id: 'go_plus', label: 'GO Plus', kind: 'subscription', plans: [plan('confirmed', 100)] }], fresh),
  usage: { 'go_plus:go_plus:month': { usedUsd: 10 } },
  now: NOW,
});
const unknownSummary = evaluateEntitlements({
  registry: buildProviderRegistry([{ id: 'go_plus', label: 'GO Plus', kind: 'subscription', plans: [plan('unknown', null)] }], fresh),
  now: NOW,
});
const exhaustedSummary = evaluateEntitlements({
  registry: buildProviderRegistry([{ id: 'go_plus', label: 'GO Plus', kind: 'subscription', plans: [plan('confirmed', 100)] }], fresh),
  usage: { 'go_plus:go_plus:month': { usedUsd: 100 } },
  now: NOW,
});

const base = {
  god: 'athena',
  phase: 'write',
  requested: 'opencode-go/qwen3.8-flash',
  candidates: ['opencode-go/qwen3.8-flash', 'opencode-go/deepseek-v4.1-flash', 'opencode-go/hy3'],
  strategy: 'go-balanced',
  laneHealth: { 'opencode-go/qwen3.8-flash': { status: 'auth', at: NOW - 1000, error: 'requires an API key' } },
  entitlements: confirmedSummary,
  goPlan: 'go-plus',
  burn: { allowed: false, blockedReason: 'not-confirmed' },
  broker: { blocked: false },
  costCaps: { ok: true, enabled: false },
  now: NOW,
};

// T-1: deterministic (same inputs => identical decision + tags), schema, injected clock
const d1 = routeTask(base);
const d2 = routeTask(JSON.parse(JSON.stringify(base)));
expect('T-1: same inputs produce the same decision and tags (injected clock)', d1.schema === TASK_ROUTER_SCHEMA && JSON.stringify(d1) === JSON.stringify(d2) && d1.decidedAt === new Date(NOW).toISOString() && d1.chosen === 'opencode-go/deepseek-v4.1-flash', JSON.stringify({ chosen: d1.chosen, eq: JSON.stringify(d1) === JSON.stringify(d2) }));

// T-2: dead lane falls back downward with explicit degradation + tags
expect('T-2: dead lane → live GO lane with explicit degradation and tags', d1.blocked === false && d1.degradation?.from === 'opencode-go/qwen3.8-flash' && d1.degradation?.to === 'opencode-go/deepseek-v4.1-flash' && d1.degradation?.reason === 'lane-health:auth' && d1.degradation?.avoidedCostUsd === null && d1.degradation?.tag === 'DESIGN-MATH' && d1.evidenceTags.includes('DESIGN-MATH') && d1.evidenceTags.includes('SOURCE'), JSON.stringify(d1.degradation));

// T-3: healthy requested lane is kept (no degradation)
const keep = routeTask({ ...base, requested: 'opencode-go/glm-5.3-flash', candidates: ['opencode-go/glm-5.3-flash', 'opencode-go/deepseek-v4.1-flash'], laneHealth: {} });
expect('T-3: healthy requested lane is kept with no degradation', keep.chosen === 'opencode-go/glm-5.3-flash' && keep.degradation === null && keep.reason === 'requested-lane', JSON.stringify(keep));

// T-4: BURN-only lane rejected when BURN is off; even if it is the only healthy lane
const onlyBurn = routeTask({ ...base, requested: 'opencode-go/hy3', candidates: ['opencode-go/hy3'], laneHealth: {}, burn: { allowed: false, blockedReason: 'not-confirmed' } });
expect('T-4: BURN-only lane rejected even as the only healthy lane', onlyBurn.chosen === null && onlyBurn.blocked === true && /burn-not-active/.test(onlyBurn.reason) && BURN_ONLY_LANES.includes('opencode-go/hy3'), JSON.stringify(onlyBurn));
const burnSessionBalanced = routeTask({ ...base, requested: 'opencode-go/deepseek-v4.1-flash', candidates: ['opencode-go/deepseek-v4.1-flash', 'opencode-go/hy3'], laneHealth: { 'opencode-go/deepseek-v4.1-flash': { status: 'quota', retryUntil: NOW + 60_000 } }, strategy: 'go-balanced', burn: { allowed: true } });
expect('T-5: active BURN session does not let BALANCED upgrade to a BURN-only lane', burnSessionBalanced.chosen === null && burnSessionBalanced.blocked === true && /no-eligible-lane/.test(burnSessionBalanced.reason), JSON.stringify(burnSessionBalanced));

// T-6: BURN strategy blocked before lane choice when session is off; allowed only when explicit session is active
const burnOff = routeTask({ ...base, strategy: 'go-ultra', requested: 'opencode-go/hy3', candidates: ['opencode-go/hy3'], laneHealth: {}, burn: { allowed: false, blockedReason: 'not-confirmed' } });
expect('T-6: go-ultra is blocked by burn-guard before any lane choice', burnOff.blocked === true && burnOff.chosen === null && burnOff.reason === 'burn-guard:not-confirmed' && burnOff.candidates.length === 0 && burnOff.prechecks.includes('burn-guard'), JSON.stringify({ reason: burnOff.reason, pre: burnOff.prechecks }));
const burnOn = routeTask({ ...base, strategy: 'go-ultra', requested: 'opencode-go/hy3', candidates: ['opencode-go/hy3'], laneHealth: {}, burn: { allowed: true } });
expect('T-7: go-ultra lane chosen only with an allowed explicit BURN session', burnOn.chosen === 'opencode-go/hy3' && burnOn.blocked === false && burnOn.degradation === null, JSON.stringify(burnOn));

// T-8: pre-lane order — Broker, cost-caps, BURN guard all run before lane selection
const brokerBlocked = routeTask({ ...base, requested: 'opencode-go/glm-5.3-flash', laneHealth: {}, broker: { blocked: true, reason: 'economy-mode' } });
expect('T-8: Broker blocks before lane choice (no candidates evaluated)', brokerBlocked.blocked === true && brokerBlocked.chosen === null && brokerBlocked.reason === 'budget-broker:economy-mode' && brokerBlocked.candidates.length === 0 && brokerBlocked.prechecks[0] === 'broker', JSON.stringify({ r: brokerBlocked.reason, c: brokerBlocked.candidates.length }));
const capsBlocked = routeTask({ ...base, requested: 'opencode-go/glm-5.3-flash', laneHealth: {}, costCaps: { ok: false, reason: 'cost-cap-exceeded:monthly' } });
expect('T-9: cost-caps blocks before lane choice', capsBlocked.blocked === true && capsBlocked.chosen === null && capsBlocked.reason === 'cost-caps:cost-cap-exceeded:monthly' && capsBlocked.candidates.length === 0, JSON.stringify(capsBlocked));
const orderBoth = routeTask({ ...base, strategy: 'go-ultra', burn: { allowed: false, blockedReason: 'not-confirmed' }, broker: { blocked: true, reason: 'cap' } });
expect('T-10: order is Broker → cost-caps → BURN guard', orderBoth.reason === 'budget-broker:cap' && orderBoth.prechecks.join(',') === 'broker', JSON.stringify(orderBoth.prechecks));

// T-11: judgment phases block on unknown quota with named reason (D2)
const judgmentUnknown = routeTask({ ...base, phase: 'judge', requested: 'opencode-go/deepseek-v4.1-flash', laneHealth: {}, entitlements: unknownSummary });
expect('T-11: judge phase blocks unknown entitlement with named reason', judgmentUnknown.blocked === true && judgmentUnknown.chosen === null && /^judgment-blocked:unknown:/.test(judgmentUnknown.reason), JSON.stringify({ reason: judgmentUnknown.reason }));
const reviewUnknown = routeTask({ ...base, phase: 'review', requested: 'opencode-go/deepseek-v4.1-flash', laneHealth: {}, entitlements: unknownSummary });
expect('T-12: review phase also blocks unknown entitlement', reviewUnknown.blocked === true && /^judgment-blocked:/.test(reviewUnknown.reason), reviewUnknown.reason);

// T-13: write phase allows unknown but never turns it into unlimited (limits null, SEED tag)
const writeUnknown = routeTask({ ...base, phase: 'write', requested: 'opencode-go/deepseek-v4.1-flash', laneHealth: {}, entitlements: unknownSummary });
const chosenCand = writeUnknown.candidates.find((c) => c.model === writeUnknown.chosen);
expect('T-13: write with unknown entitlement is allowed but stays unknown (never unlimited)', writeUnknown.chosen === 'opencode-go/deepseek-v4.1-flash' && writeUnknown.entitlementUnknown === true && chosenCand?.entitlement.state === 'unknown' && chosenCand?.entitlement.remainingUsd === null && chosenCand?.entitlement.remainingTokens === null && writeUnknown.evidenceTags.includes('SEED'), JSON.stringify({ chosen: writeUnknown.chosen, ent: chosenCand?.entitlement, tags: writeUnknown.evidenceTags }));

// T-14: judgment with confirmed entitlement routes normally
const judgmentConfirmed = routeTask({ ...base, phase: 'judge', requested: 'opencode-go/deepseek-v4.1-flash', laneHealth: {}, entitlements: confirmedSummary });
expect('T-14: judge phase routes with confirmed entitlement', judgmentConfirmed.blocked === false && judgmentConfirmed.chosen === 'opencode-go/deepseek-v4.1-flash' && judgmentConfirmed.entitlementUnknown === false && judgmentConfirmed.candidates[0]?.tags.includes('SOURCE'), JSON.stringify(judgmentConfirmed));

// T-15: known exhausted window (remaining 0) is skipped; never selected
const exhaustion = routeTask({ ...base, requested: 'opencode-go/deepseek-v4.1-flash', candidates: ['opencode-go/deepseek-v4.1-flash'], laneHealth: {}, entitlements: exhaustedSummary });
const exhaustionCand = routeTask({ ...base, requested: 'opencode-go/deepseek-v4.1-flash', candidates: ['opencode-go/deepseek-v4.1-flash', 'opencode-go/glm-5.3-flash'], laneHealth: {}, entitlements: exhaustedSummary });
expect('T-15: known exhausted entitlement is rejected (remaining <= 0)', exhaustion.blocked === true && /entitlement-exhausted/.test(exhaustion.reason) && exhaustionCand.candidates[0]?.reason === 'entitlement-exhausted', JSON.stringify({ r: exhaustion.reason, c: exhaustionCand.candidates[0] }));

// T-16: explicit local lane is the only judgment exception; automatic local is forbidden
const explicitLocal = routeTask({ ...base, phase: 'judge', requested: 'local/llama-3', candidates: ['local/llama-3', 'opencode-go/deepseek-v4.1-flash'], laneHealth: {}, entitlements: unknownSummary });
expect('T-16: explicit user-requested local lane can serve judgment (tagged LOCAL)', explicitLocal.blocked === false && explicitLocal.chosen === 'local/llama-3' && explicitLocal.explicitLocal === true && explicitLocal.evidenceTags.includes('LOCAL') && explicitLocal.degradation === null, JSON.stringify(explicitLocal));
const autoLocal = routeTask({ ...base, phase: 'judge', requested: 'opencode-go/deepseek-v4.1-flash', candidates: ['opencode-go/deepseek-v4.1-flash', 'local/llama-3'], laneHealth: {}, entitlements: unknownSummary });
expect('T-17: judgment never auto-falls back to local', autoLocal.blocked === true && autoLocal.chosen === null && /judgment-blocked/.test(autoLocal.reason), JSON.stringify(autoLocal));
const writeAutoLocal = routeTask({ ...base, phase: 'write', requested: 'opencode-go/deepseek-v4.1-flash', candidates: ['opencode-go/deepseek-v4.1-flash', 'local/llama-3'], laneHealth: { 'opencode-go/deepseek-v4.1-flash': { status: 'auth' } }, entitlements: unknownSummary });
expect('T-18: local lane is never an automatic write fallback', writeAutoLocal.blocked === true && writeAutoLocal.candidates.find((c) => c.model === 'local/llama-3')?.reason === 'local-not-explicit', JSON.stringify(writeAutoLocal.candidates));

// T-19: lane health mirror (injected clock)
expect('T-19: lane-health semantics with injected clock', isRouterLaneAvailable('x', { x: { status: 'auth' } }, NOW).available === false && isRouterLaneAvailable('x', { x: { status: 'quota', retryUntil: NOW + 1000 } }, NOW).available === false && isRouterLaneAvailable('x', { x: { status: 'quota', retryUntil: NOW - 1000 } }, NOW).available === true && isRouterLaneAvailable('x', null, NOW).available === true, 'lane-health mirror');

// T-20: integration — guardedModelForGod routes through the pure router
fs.writeFileSync(path.join(HOME, 'lane-health.json'), JSON.stringify({
  version: 1,
  lanes: { 'opencode-go/qwen3.8-flash': { status: 'auth', at: NOW, error: 'requires an API key' } },
  updatedAt: new Date(NOW).toISOString(),
}));
const routed = routeGodModel('athena', 'opencode-go/qwen3.8-flash', { now: NOW });
const keptIntegrated = guardedModelForGod('athena', 'opencode-go/glm-5.3-flash');
const burnOnlyBlocked = guardedModelForGod('atlas', 'opencode-go/hy3');
expect('T-20: guardedModelForGod uses the router (dead → fallback, healthy balanced kept, BURN-only blocked without session)', routed?.chosen === 'opencode-go/deepseek-v4.1-flash' && routed?.degradation?.reason === 'lane-health:auth' && keptIntegrated === 'opencode-go/glm-5.3-flash' && burnOnlyBlocked === 'opencode-go/deepseek-v4.1-flash', JSON.stringify({ routed: routed?.chosen, kept: keptIntegrated, burnOnlyBlocked }));

// T-21: router core is pure (no fs/network/clock/entropy in code)
const routerSrc = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'task-router.ts'), 'utf-8');
const routerCode = routerSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
expect('T-21: task-router core is pure (no node:fs, Date.now, new Date(), Math.random)', !/from ['"]node:fs['"]|require\(['"]node:fs['"]\)|Date\.now\(|new Date\(\)|Math\.random\(/.test(routerCode), 'impure token in router core');

// T-22: preview route is read-only, guarded by requireReadAuth, no secrets
const routeSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'api', 'olympus', 'router', 'preview', 'route.ts'), 'utf-8');
expect('T-22: preview route is read-only + requireReadAuth Host/Origin guard + no secret fields', /export async function GET/.test(routeSrc) && !/export async function POST/.test(routeSrc) && /requireReadAuth\(req\)/.test(routeSrc) && !/writeFile|atomicWrite|withFileLock|appendFile|unlink/.test(routeSrc) && !/sourceUrl|apiKey|api_key|sessionToken|session-token/.test(routeSrc), 'route guard/read-only violation');

console.log(failures === 0 ? '\ntask-router: all checks passed' : `\ntask-router: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
