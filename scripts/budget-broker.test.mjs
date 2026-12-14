#!/usr/bin/env node
/**
 * budget-broker.test.mjs — v0.1.47.
 *
 * Chamber of Limits + Budget Broker:
 *   - 15/55/30 phase reserve;
 *   - the 30% review reserve is protected from plan/write spending;
 *   - breaker at 80% activates Economy Mode and degrades non-eco strategies;
 *   - local/free/eco lanes keep working inside the reserved ceiling;
 *   - no cap = honest no-cap snapshot, never a fake zero or unlimited;
 *   - read-only snapshot from cost-caps + ledger;
 *   - spendGuardBlockForProject enforces the broker additively.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BROKER_BREAKER_PCT,
  BROKER_PHASE_RESERVE,
  budgetBrokerBlock,
  evaluateBudgetBroker,
  evaluateCurrentBudgetBroker,
  readCurrentBudget,
} from '../src/lib/budget-broker.ts';

let failures = 0;
const expect = (name, cond, detail) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!cond) failures++;
};
const now = Date.parse('2026-12-14T12:00:00.000Z');

// B-1: reserve shape
expect('B-1: reserve weights are 15/55/30', BROKER_PHASE_RESERVE.plan === 0.15 && BROKER_PHASE_RESERVE.write === 0.55 && BROKER_PHASE_RESERVE.review === 0.30, JSON.stringify(BROKER_PHASE_RESERVE));
const base = evaluateBudgetBroker({ cap: 40, spent: 0, phase: 'plan', now, strategy: 'go-balanced' });
expect('B-2: cap 40 allocates 6/22/12 by phase', base.allocations.plan === 6 && base.allocations.write === 22 && base.allocations.review === 12, JSON.stringify(base.allocations));
expect('B-3: non-review ceiling is 70% of cap', base.nonReviewCeiling === 28 && base.capKnown === true && base.ok === true, JSON.stringify({ ceiling: base.nonReviewCeiling, ok: base.ok }));

// B-4/B-5: review reserve protected from write; review phase can use it
const edge = evaluateBudgetBroker({ cap: 100, spent: 71, phase: 'write', nextEstimate: 0, now, strategy: 'go-balanced' });
expect('B-4: write phase stops at the 70% review-reserve line', edge.blocked === true && edge.reason === 'review-reserve-protected', JSON.stringify(edge));
const review = evaluateBudgetBroker({ cap: 100, spent: 70, phase: 'review', nextEstimate: 5, now, strategy: 'go-balanced' });
expect('B-5: review phase can spend from its reserve below the breaker', review.ok === true && review.economyMode === false, JSON.stringify(review));

// B-6/B-7: 80% breaker and Economy Mode
const breaker = evaluateBudgetBroker({ cap: 100, spent: 80, phase: 'review', now, strategy: 'go-balanced' });
expect('B-6: 80% trips the breaker and activates Economy Mode', BROKER_BREAKER_PCT === 80 && breaker.breakerTripped === true && breaker.economyMode === true, JSON.stringify({ pct: breaker.pctUsed, eco: breaker.economyMode }));
expect('B-7: non-eco strategy is blocked in Economy Mode', breaker.blocked === true && breaker.reason === 'economy-mode' && breaker.effectiveStrategy === 'eco', JSON.stringify({ blocked: breaker.blocked, reason: breaker.reason, eff: breaker.effectiveStrategy }));
const ecoAtBreaker = evaluateBudgetBroker({ cap: 100, spent: 82, phase: 'review', now, strategy: 'go-eco' });
expect('B-8: eco strategy is not blocked by the breaker itself', ecoAtBreaker.ok === true && ecoAtBreaker.economyMode === true, JSON.stringify(ecoAtBreaker));
const local = evaluateBudgetBroker({ cap: 100, spent: 99, phase: 'write', now, strategy: 'local' });
expect('B-9: local lane still respects hard cap but not strategy degradation', local.blocked === true && local.reason === 'review-reserve-protected', JSON.stringify(local));

// B-10: cap exceeded
const over = evaluateBudgetBroker({ cap: 100, spent: 99, phase: 'review', nextEstimate: 2, now, strategy: 'go-eco' });
expect('B-10: projected spend above the cap is blocked', over.blocked === true && over.reason === 'cap-exceeded', JSON.stringify(over));

// B-11: per-phase overspend when phaseSpent is known
const phase = evaluateBudgetBroker({ cap: 100, spent: 50, phase: 'write', phaseSpent: { write: 50 }, nextEstimate: 10, now, strategy: 'go-balanced' });
expect('B-11: write phase over its 55% allocation is blocked', phase.blocked === true && phase.reason === 'phase-reserve-exceeded', JSON.stringify(phase));

// B-12: no cap is honest, not zero/unlimited
const none = evaluateBudgetBroker({ strategy: 'go-balanced', now });
expect('B-12: no cap is capKnown=false with null allocations', none.ok === true && none.capKnown === false && none.cap === null && none.allocations.plan === null && none.degradation === 'no-cap', JSON.stringify(none));

// B-13: invalid numbers never throw / never become Infinity
const bad = evaluateBudgetBroker({ cap: Number.NaN, spent: Number.POSITIVE_INFINITY, nextEstimate: -5, now });
expect('B-13: NaN/Infinity inputs stay finite/null', bad.capKnown === false && bad.cap === null && bad.spent === null && bad.nextEstimate === 0, JSON.stringify({ cap: bad.cap, spent: bad.spent, est: bad.nextEstimate }));

// B-14..B-16: read-only snapshot from cost-caps + ledger
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-broker-'));
process.env.OLYMPUS_HOME = HOME;
fs.mkdirSync(path.join(HOME, 'metrics'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'cost-caps.json'), JSON.stringify({ global: { monthlyUsd: 40 } }));
const row = { ts: new Date(now - 3600_000).toISOString(), model: 'opencode-go/deepseek-v4.1-flash', spend_estimated_usd: 32, input_tokens: 100, output_tokens: 20 };
fs.writeFileSync(path.join(HOME, 'metrics', 'cost.jsonl'), JSON.stringify(row) + '\n');
const snap = readCurrentBudget(HOME, now);
expect('B-14: current budget picks the tightest configured window', snap?.window === 'monthly' && snap?.unit === 'usd' && snap?.cap === 40 && snap?.spent === 32, JSON.stringify(snap));
const current = evaluateCurrentBudgetBroker({ home: HOME, now, strategy: 'go-balanced', phase: 'write' });
expect('B-15: 80% of monthly cap activates Economy Mode from real files', current.breakerTripped === true && current.economyMode === true && current.blocked === true, JSON.stringify({ pct: current.pctUsed, reason: current.reason }));
expect('B-16: budgetBrokerBlock returns a named reason', /budget-broker:/.test(String(budgetBrokerBlock('go-balanced', { home: HOME, now }))), budgetBrokerBlock('go-balanced', { home: HOME, now }));

// B-17: spend guard surface enforces the broker additively (walker hook untouched)
const spend = await import('../src/lib/spend-guard.ts');
const block = spend.spendGuardBlockForProject('demo');
expect('B-17: spendGuardBlockForProject carries the broker block', /^budget-broker:/.test(String(block)), block);

// B-18: no cap + spend guard enabled does not block
fs.rmSync(path.join(HOME, 'cost-caps.json'));
const noCapBlock = spend.spendGuardBlockForProject('demo');
expect('B-18: no cap configured leaves the campaign free of broker blocks', noCapBlock === null, noCapBlock);

fs.rmSync(HOME, { recursive: true, force: true });
if (failures > 0) { console.error(`\nbudget-broker: ${failures} FAIL`); process.exit(1); }
console.log('\nbudget-broker: all assertions passed');
