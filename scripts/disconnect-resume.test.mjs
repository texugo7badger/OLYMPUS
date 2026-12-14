#!/usr/bin/env node
/**
 * disconnect-resume.test.mjs — v0.1.49.
 *
 * Provider disconnection mid-campaign, deterministic harness (no network/LLM):
 *   - hop A completes and writes its artifact exactly once;
 *   - provider disconnects before hop B (dispatcher returns exhausted +
 *     lane-health marks the lane dead); the campaign pauses with named state;
 *   - task-router degrades B to a live fallback lane (visible degradation,
 *     never BURN-only);
 *   - resume completes B without re-running A, without rewriting A's artifact
 *     and without duplicate ledger spend; total spend stays within the cap;
 *   - walk lock acquired/released cleanly on pause and resume;
 *   - walker/gates/kernel are NOT edited — only public walker APIs + fixtures.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-disconnect-'));
process.env.OLYMPUS_HOME = HOME;
process.env.OLYMPUS_ROOT = ROOT;

let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 300)}`);
  if (!cond) failures++;
}
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const walk = await import('../src/lib/hop-runtime/walker.ts');
const lock = await import('../src/lib/hop-runtime/walk-lock.ts');
const laneHealth = await import('../src/lib/lane-health.ts');
const { routeGodModel } = await import('../src/lib/agent-model.ts');

const LANE = 'opencode-go/deepseek-v4.1-flash';
const laneRoot = path.join(HOME, 'lane-disconnect');
fs.mkdirSync(laneRoot, { recursive: true });
fs.mkdirSync(path.join(HOME, 'metrics'), { recursive: true });
const CAP_USD = 0.5;
fs.writeFileSync(path.join(HOME, 'cost-caps.json'), JSON.stringify({ global: { monthlyUsd: CAP_USD } }));
const ledgerFile = path.join(HOME, 'metrics', 'cost.jsonl');
const addSpend = (usd, model = LANE) => fs.appendFileSync(ledgerFile, JSON.stringify({
  ts: new Date().toISOString(), model, spend_estimated_usd: usd, input_tokens: 10, output_tokens: 10,
}) + '\n');

const plan = {
  version: 1,
  laneRoot,
  hops: [
    { id: 'a', god: 'apollo', prompt: 'A', artifacts: ['a.md'], verify: { review: 'deterministic', checks: ['file-exists:a.md', 'file-contains:a.md::## Result'] } },
    { id: 'b', god: 'athena', prompt: 'B', artifacts: ['b.md'], after: ['a'], verify: { review: 'deterministic', checks: ['file-exists:b.md', 'file-contains:b.md::## Result'] } },
  ],
};

const writes = { a: 0, b: 0 };
const bAttempts = { count: 0 };
let disconnected = true;
let resumeLane = null;

const dispatcher = async (hop) => {
  if (hop.id === 'a') {
    writes.a++;
    addSpend(0.1);
    fs.writeFileSync(path.join(laneRoot, 'a.md'), '# a\n\n## Result\n\nDelivered by A.\n');
    return { ok: true, exitCode: 0, output: 'ok', tokensIn: 100, tokensOut: 20, retriesAbsorbed: 0, exhausted: false, lane: LANE };
  }
  // hop B
  bAttempts.count++;
  if (disconnected) {
    disconnected = false;
    // Simulated provider disconnect: the lane goes dead and the hop pauses.
    laneHealth.markLaneDead(LANE, 'provider.no-route', 60_000, 'simulated provider disconnect', path.join(HOME, 'lane-health.json'));
    addSpend(0.05); // a failed attempt may still bill a little
    return {
      ok: false, exitCode: 1, output: '', tokensIn: null, tokensOut: null, retriesAbsorbed: 0, exhausted: true,
      error: 'provider disconnected (simulated)', errorClass: 'provider.no-route', lane: LANE,
    };
  }
  if (!resumeLane) throw new Error('resume called without a routed lane');
  writes.b++;
  addSpend(0.1, resumeLane);
  fs.writeFileSync(path.join(laneRoot, 'b.md'), '# b\n\n## Result\n\nDelivered by B after resume.\n');
  return { ok: true, exitCode: 0, output: 'ok', tokensIn: 100, tokensOut: 20, retriesAbsorbed: 0, exhausted: false, lane: resumeLane };
};

// ── D-1..D-4: first walk pauses with named state; A written once ────────────
const lock1 = lock.acquireWalkLock(laneRoot, { slug: 'lane-disconnect', campaignId: 'cmp-disconnect-1' });
expect('D-1: walk lock acquired before the campaign', lock1.ok === true && fs.existsSync(lock.walkLockPath(laneRoot)), JSON.stringify(lock1));
const result1 = await walk.walkPlan({ plan, dispatcher, stateDir: laneRoot });
if (lock1.ok) lock1.release();
const aPath = path.join(laneRoot, 'a.md');
const aBefore = fs.readFileSync(aPath);
const aHash = sha(aBefore);
const aMtime = fs.statSync(aPath).mtimeMs;
const state1 = JSON.parse(fs.readFileSync(path.join(laneRoot, '.olympus-hop-state.json'), 'utf-8'));

expect('D-2: walk pauses on hop B with named state (A complete, B parked)', result1.completed.includes('a') && !result1.completed.includes('b') && result1.parked?.hopId === 'b' && /retry-exhausted|dispatch-failed/.test(String(result1.parked?.reason)) && /disconnect/i.test(String(result1.parked?.error)), JSON.stringify({ completed: result1.completed, parked: result1.parked }));
expect('D-3: state on disk carries completed A, parked B and the cause', Array.isArray(state1.completed) && state1.completed.includes('a') && state1.parked?.hopId === 'b' && state1.parked?.error?.includes('disconnected'), JSON.stringify({ completed: state1.completed, parked: state1.parked }));
expect('D-4: A wrote its artifact once; B did not write on the failed attempt', writes.a === 1 && writes.b === 0 && bAttempts.count === 1 && !fs.existsSync(path.join(laneRoot, 'b.md')), JSON.stringify({ writes, bAttempts }));

// ── D-5..D-6: disconnected lane is dead in lane-health; router degrades ─────
const health = laneHealth.readLaneHealth(path.join(HOME, 'lane-health.json')).lanes;
expect('D-5: simulated disconnect marked the lane dead in lane-health', health[LANE]?.status === 'no-route' && laneHealth.isLaneAvailable(LANE, health, Date.now()) === false, JSON.stringify(health[LANE]));
const routed = routeGodModel('athena', LANE);
resumeLane = routed?.chosen ?? null;
expect('D-6: task-router degrades to a live non-BURN fallback with visible reason', routed?.blocked === false && Boolean(resumeLane) && resumeLane !== LANE && routed?.degradation?.from === LANE && routed?.degradation?.reason === 'lane-health:no-route' && routed?.degradation?.tag === 'DESIGN-MATH' && routed?.chosen !== 'opencode-go/hy3' && routed?.chosen !== 'opencode-go/kimi-k3.1-pro', JSON.stringify(routed));

// ── D-7..D-10: resume without duplicate writes or budget excess ─────────────
expect('D-7: walk lock released cleanly on pause (no stale lock file)', lock1.ok === true && !fs.existsSync(lock.walkLockPath(laneRoot)), fs.readdirSync(laneRoot).join(','));
const lock2 = lock.acquireWalkLock(laneRoot, { slug: 'lane-disconnect', campaignId: 'cmp-disconnect-2' });
expect('D-8: lock can be re-acquired for resume', lock2.ok === true, JSON.stringify(lock2));
const result2 = await walk.walkPlan({ plan, dispatcher, stateDir: laneRoot, resume: true });
if (lock2.ok) lock2.release();
const state2 = JSON.parse(fs.readFileSync(path.join(laneRoot, '.olympus-hop-state.json'), 'utf-8'));

expect('D-9: resume completes both hops and clears the park', result2.completed.includes('a') && result2.completed.includes('b') && result2.parked === null && state2.parked === null && fs.existsSync(path.join(laneRoot, 'b.md')), JSON.stringify({ completed: result2.completed, parked: result2.parked }));
const aAfter = fs.readFileSync(aPath);
const aMtimeAfter = fs.statSync(aPath).mtimeMs;
expect('D-10: hop A is not re-run or rewritten on resume (write count 1, same hash)', writes.a === 1 && sha(aAfter) === aHash && aMtimeAfter === aMtime, JSON.stringify({ hashBefore: aHash.slice(0, 12), hashAfter: sha(aAfter).slice(0, 12), writes, mtimeSame: aMtimeAfter === aMtime }));

const rows = fs.readFileSync(ledgerFile, 'utf-8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const spent = Math.round(rows.reduce((sum, r) => sum + (Number(r.spend_estimated_usd) || 0), 0) * 10000) / 10000;
const aCharges = rows.filter((r) => (Number(r.spend_estimated_usd) || 0) === 0.1).length;
expect('D-11: ledger shows no duplicate A charge and total spend within the cap', rows.length === 3 && writes.a === 1 && aCharges === 2 && spent === 0.25 && spent <= CAP_USD, JSON.stringify({ rows: rows.length, spent, cap: CAP_USD, aCharges }));
expect('D-12: final state is consistent (resume ran only B) and the walk lock is clean', result2.rows.length === 1 && result2.rows[0]?.hop === 'b' && !fs.existsSync(lock.walkLockPath(laneRoot)), JSON.stringify({ rows: result2.rows.length, hop: result2.rows[0]?.hop, lockExists: fs.existsSync(lock.walkLockPath(laneRoot)) }));

console.log(failures === 0 ? '\ndisconnect-resume: all checks passed' : `\ndisconnect-resume: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
