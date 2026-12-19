import assert from 'node:assert/strict';
import { evaluateQuotaEvidence } from '../src/lib/quota-evidence.ts';

const now = 1_800_000_000_000;
const valid = {
  enabled: true,
  connectionId: 'active-connection',
  evidence: {
    connectionId: 'active-connection',
    source: 'provider',
    observedAt: now - 1000,
    windows: [
      { id: 'five-hour', remainingPct: 40, resetAt: now + 1000 },
      { id: 'weekly', remainingPct: 20, resetAt: now + 1000 },
    ],
  },
  requiredWindows: ['five-hour', 'weekly'],
  now,
  maxAgeMs: 30_000,
};

assert.equal(evaluateQuotaEvidence(valid).state, 'positive');
assert.equal(evaluateQuotaEvidence({ ...valid, enabled: false }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, connectionId: 'other' }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, evidence: { ...valid.evidence, source: 'manual' } }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, evidence: { ...valid.evidence, observedAt: now - 30_001 } }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, evidence: { ...valid.evidence, observedAt: now + 1 } }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, requiredWindows: ['five-hour', 'weekly', 'monthly'] }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, requiredWindows: [] }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, maxAgeMs: Infinity }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, evidence: { ...valid.evidence, windows: [{ id: 'five-hour', remainingPct: 0, resetAt: now + 1000 }, { id: 'weekly', remainingPct: 20, resetAt: now + 1000 }] } }).state, 'exhausted');
assert.equal(evaluateQuotaEvidence({ ...valid, evidence: { ...valid.evidence, windows: [{ id: 'five-hour', remainingPct: 40, resetAt: now + 1000 }, { id: 'five-hour', remainingPct: 40, resetAt: now + 1000 }, { id: 'weekly', remainingPct: 20, resetAt: now + 1000 }] } }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, evidence: { ...valid.evidence, windows: [{ id: 'five-hour', remainingPct: NaN, resetAt: now + 1000 }, { id: 'weekly', remainingPct: 20, resetAt: now + 1000 }] } }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, evidence: { ...valid.evidence, windows: [{ id: 'five-hour', remainingPct: 40, resetAt: now }, { id: 'weekly', remainingPct: 20, resetAt: now + 1000 }] } }).state, 'unknown');
assert.equal(evaluateQuotaEvidence({ ...valid, evidence: { ...valid.evidence, windows: [{ id: 'five-hour', remainingPct: 40, resetAt: null }, { id: 'weekly', remainingPct: 20, resetAt: now + 1000 }] } }).state, 'unknown');
console.log('quota evidence: 14 assertions passed');
