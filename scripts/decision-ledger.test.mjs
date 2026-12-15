#!/usr/bin/env node
/**
 * decision-ledger.test.mjs — v0.1.51.
 *
 * Append-only hash-chained Decision Ledger:
 *   - seq + prevHash + hash chain verifies; tampering/reordering/seq gap is
 *     detected at a named seq;
 *   - appends are mode 0600, leave no lock/tmp, and use canonical JSON;
 *   - router decisions are recorded from guardedModelForGod (safe fields only,
 *     degradation tagged DESIGN-MATH, no prompts/credentials);
 *   - the read API route is read-only, guarded by requireReadAuth and exposes
 *     no secret/source fields.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-dledger-'));
process.env.OLYMPUS_HOME = HOME;
process.env.OLYMPUS_ROOT = ROOT;

let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 280)}`);
  if (!cond) failures++;
}

const lib = await import('../src/lib/decision-ledger.ts');
const { guardedModelForGod } = await import('../src/lib/agent-model.ts');

const T0 = Date.parse('2026-12-15T10:00:00.000Z');
const baseInput = {
  kind: 'router', god: 'athena', phase: 'write', strategy: 'go-balanced',
  chosen: 'opencode-go/deepseek-v4.1-flash', blocked: false, reason: 'degraded:lane-health:auth',
  degradation: { from: 'opencode-go/qwen3.8-flash', to: 'opencode-go/deepseek-v4.1-flash', reason: 'lane-health:auth', avoidedCostUsd: null, tag: 'DESIGN-MATH' },
  evidenceTags: ['DESIGN-MATH', 'SOURCE'],
};

// D-1..D-2: append + chain
const e1 = lib.appendDecision(baseInput, { home: HOME, now: T0 });
const e2 = lib.appendDecision({ ...baseInput, chosen: 'opencode-go/glm-5.3-flash', reason: 'requested-lane', degradation: null }, { home: HOME, now: T0 + 1000 });
const file = lib.decisionLedgerFile(HOME);
expect('D-1: first append is seq 1 with empty prevHash and a 64-hex hash', e1.seq === 1 && e1.prevHash === '' && /^[0-9a-f]{64}$/.test(e1.hash) && e1.schema === 'olympus.decision-ledger/1' && e1.degradation?.tag === 'DESIGN-MATH', JSON.stringify(e1));
expect('D-2: second append chains prevHash to the first hash; file is 0600 and no lock/tmp left', e2.seq === 2 && e2.prevHash === e1.hash && e2.hash !== e1.hash && (fs.statSync(file).mode & 0o777) === 0o600 && fs.readdirSync(HOME).filter((f) => f.includes('.tmp') || f.endsWith('.lock')).length === 0, JSON.stringify({ p: e2.prevHash, h1: e1.hash }));

// D-3..D-4: read + pure verification + tamper detection
const read = lib.readDecisionLedger({ home: HOME });
expect('D-3: readDecisionLedger returns count 2, chainValid true, tailHash e2.hash', read.count === 2 && read.invalidLines === 0 && read.chainValid === true && read.brokenSeq === null && read.tailHash === e2.hash && read.entries.length === 2, JSON.stringify({ count: read.count, valid: read.chainValid, tail: read.tailHash }));
const tamperedEntries = JSON.parse(JSON.stringify(read.entries));
tamperedEntries[0].reason = 'edited after the fact';
const pureTamper = lib.verifyDecisionChain(tamperedEntries);
expect('D-4: editing a stored reason breaks verification at seq 1 (hash-mismatch)', pureTamper.valid === false && pureTamper.brokenSeq === 1 && pureTamper.reason === 'hash-mismatch', JSON.stringify(pureTamper));

// D-5: on-disk tamper + malformed line
const HOME_TAMPER = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-dledger-tamper-'));
lib.appendDecision(baseInput, { home: HOME_TAMPER, now: T0 });
lib.appendDecision({ ...baseInput, reason: 'second' }, { home: HOME_TAMPER, now: T0 + 1000 });
const tf = lib.decisionLedgerFile(HOME_TAMPER);
const lines = fs.readFileSync(tf, 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
lines[0].reason = 'tampered on disk';
fs.writeFileSync(tf, lines.map((l) => JSON.stringify(l)).join('\n') + '\nnot-json-line\n');
const tamperRead = lib.readDecisionLedger({ home: HOME_TAMPER });
expect('D-5: on-disk tamper + malformed line → chainValid false, brokenSeq 1, invalidLines 1', tamperRead.chainValid === false && tamperRead.brokenSeq === 1 && tamperRead.chainReason === 'hash-mismatch' && tamperRead.invalidLines === 1, JSON.stringify({ valid: tamperRead.chainValid, broken: tamperRead.brokenSeq, reason: tamperRead.chainReason, invalid: tamperRead.invalidLines }));

// D-6: reordered/deleted entry breaks sequence/prevHash
const HOME_ORDER = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-dledger-order-'));
lib.appendDecision(baseInput, { home: HOME_ORDER, now: T0 });
lib.appendDecision({ ...baseInput, reason: 'second' }, { home: HOME_ORDER, now: T0 + 1000 });
const all = lib.readDecisionLedger({ home: HOME_ORDER }).entries;
const gap = lib.verifyDecisionChain([all[1]]);
const swapped = lib.verifyDecisionChain([all[1], all[0]]);
expect('D-6: missing first line (seq starts at 2) and swapped lines are rejected', gap.valid === false && gap.reason?.startsWith('seq-out-of-order') && swapped.valid === false && swapped.reason?.startsWith('seq-out-of-order'), JSON.stringify({ gap, swapped }));

// D-7: normalization — only safe fields, degradation tag fixed, tags deduped
const normalized = lib.normalizeDecisionInput({ ...baseInput, reason: 'x'.repeat(600), evidenceTags: ['SOURCE', 'SOURCE', 'MEASURED'], secret: 'sk-should-not-be-stored' });
const e3 = lib.appendDecision({ ...baseInput, evidenceTags: ['SOURCE', 'SOURCE', 'MEASURED'], secret: 'sk-should-not-be-stored' }, { home: HOME, now: T0 + 2000 });
const stored = fs.readFileSync(file, 'utf-8');
expect('D-7: only safe fields are stored; tags deduped; arbitrary/secret fields are dropped', normalized.reason.length === 400 && normalized.evidenceTags.join(',') === 'SOURCE,MEASURED' && e3.evidenceTags.join(',') === 'SOURCE,MEASURED' && !stored.includes('sk-should-not-be-stored') && !stored.includes('secret'), JSON.stringify({ tags: e3.evidenceTags }));

// D-8: router decision conversion + integration with guardedModelForGod
const HOME_INT = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-dledger-int-'));
fs.mkdirSync(HOME_INT, { recursive: true });
fs.writeFileSync(path.join(HOME_INT, 'lane-health.json'), JSON.stringify({
  version: 1,
  lanes: { 'opencode-go/qwen3.8-flash': { status: 'auth', at: T0, error: 'requires an API key' } },
  updatedAt: new Date(T0).toISOString(),
}));
const prevHome = process.env.OLYMPUS_HOME;
process.env.OLYMPUS_HOME = HOME_INT;
let picked = null;
try { picked = guardedModelForGod('athena', 'opencode-go/qwen3.8-flash'); } finally { process.env.OLYMPUS_HOME = prevHome; }
const intLedger = lib.readDecisionLedger({ home: HOME_INT });
const routerEntry = intLedger.entries.find((e) => e.kind === 'router' && e.god === 'athena');
expect('D-8: guardedModelForGod appends a hash-chained router decision (fallback + DESIGN-MATH degradation)', picked === 'opencode-go/deepseek-v4.1-flash' && intLedger.chainValid === true && routerEntry?.chosen === 'opencode-go/deepseek-v4.1-flash' && routerEntry?.degradation?.from === 'opencode-go/qwen3.8-flash' && routerEntry?.degradation?.tag === 'DESIGN-MATH' && routerEntry?.blocked === false, JSON.stringify({ picked, entry: routerEntry }));

// D-9: ledger read route is read-only + requireReadAuth + no secret fields
const routeSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'api', 'olympus', 'ledger', 'decisions', 'route.ts'), 'utf-8');
const policySrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'api', 'olympus', 'policy', 'route.ts'), 'utf-8');
const modelSrc = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'agent-model.ts'), 'utf-8');
expect('D-9: API route GET-only + requireReadAuth + no writes/secrets; policy route records burn decisions; model records router decisions',
  /export async function GET/.test(routeSrc) && !/export async function POST|export async function PUT|export async function DELETE/.test(routeSrc)
  && /requireReadAuth\(req\)/.test(routeSrc) && !/writeFile|appendFile|atomicWrite|withFileLock|unlink/.test(routeSrc)
  && !/sourceUrl|apiKey|api_key|sessionToken|session-token|token\b/.test(routeSrc)
  && /appendDecision/.test(policySrc) && /recordBurn\(/.test(policySrc)
  && /appendDecision/.test(modelSrc) && /OLYMPUS_DECISION_LEDGER/.test(modelSrc), 'route/policy/model wire missing');

// D-10: empty/unreadable ledger is honest (count 0, valid, no entries)
const HOME_EMPTY = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-dledger-empty-'));
const empty = lib.readDecisionLedger({ home: HOME_EMPTY });
expect('D-10: absent ledger returns count 0, chainValid true, no entries', empty.count === 0 && empty.entries.length === 0 && empty.chainValid === true && empty.tailHash === '' && empty.invalidLines === 0, JSON.stringify(empty));

console.log(failures === 0 ? '\ndecision-ledger: all checks passed' : `\ndecision-ledger: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
