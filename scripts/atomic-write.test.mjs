#!/usr/bin/env node
/**
 * atomic-write.test.mjs — v0.1.49.
 *
 * MED-01 hardening: atomic JSON (temp + fsync + rename, 0600, no torn files)
 * AND lost-update protection (lock + re-read inside the lock). The key race:
 * burn-kill and burn-confirm concurrently — a confirm must NEVER resurrect
 * BURN after a kill; final state must be killed.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { atomicWriteJson, withFileLock, LockTimeoutError } from '../src/lib/atomic-json.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TSX = path.join(ROOT, 'node_modules', '.bin', 'tsx');
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 300)}`);
  if (!cond) failures++;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── A-1..A-3: atomic JSON mechanics ─────────────────────────────────────────
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-atomic-'));
const file = path.join(HOME, 'state.json');
atomicWriteJson(file, { version: 1, value: 'first' }, { mode: 0o600 });
expect('A-1: atomicWriteJson writes valid JSON with mode 0600', JSON.parse(fs.readFileSync(file, 'utf-8')).value === 'first' && (fs.statSync(file).mode & 0o777) === 0o600, 'content/mode');
atomicWriteJson(file, { version: 2, value: 'second' }, { mode: 0o600 });
const leftovers = fs.readdirSync(HOME).filter((f) => f.includes('.tmp'));
expect('A-2: rename replaces existing file and leaves no temp file behind', JSON.parse(fs.readFileSync(file, 'utf-8')).value === 'second' && leftovers.length === 0, leftovers.join(','));
const cyclic = {}; cyclic.self = cyclic;
let threw = false;
try { atomicWriteJson(file, cyclic); } catch { threw = true; }
expect('A-3: a failed serialization keeps the previous file intact', threw && JSON.parse(fs.readFileSync(file, 'utf-8')).value === 'second', 'old content lost');

// ── A-4..A-5: lock timeout + stale lock stealing ─────────────────────────────
const lockFile = path.join(HOME, 'x.lock');
fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { mode: 0o600 });
let timedOut = false;
try { withFileLock(lockFile, () => 'never', { timeoutMs: 60, staleMs: 60_000, retryMs: 5 }); }
catch (e) { timedOut = e instanceof LockTimeoutError; }
expect('A-4: a live lock is respected and times out (no silent concurrent entry)', timedOut && fs.existsSync(lockFile), 'lock timeout');
fs.unlinkSync(lockFile);
fs.writeFileSync(lockFile, JSON.stringify({ pid: 999999, at: new Date(0).toISOString() }), { mode: 0o600 });
const old = new Date(Date.now() - 60_000); fs.utimesSync(lockFile, old, old);
const stolen = withFileLock(lockFile, () => 'stolen-ok', { timeoutMs: 500, staleMs: 50, retryMs: 5 });
expect('A-5: a stale lock owned by a dead pid is safely stolen and released', stolen === 'stolen-ok' && !fs.existsSync(lockFile), 'stale lock');

// ── A-6..A-8: cross-process concurrency (RMW + kill/confirm race) ───────────
const helper = path.join(HOME, 'helper.mts');
fs.writeFileSync(helper, `
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, withFileLock } from ${JSON.stringify(path.join(ROOT, 'src', 'lib', 'atomic-json.ts'))};
const [mode, arg1, arg2] = process.argv.slice(2);
const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
if (mode === 'counter') {
  const file = arg1;
  for (let i = 0; i < 20; i++) {
    withFileLock(file + '.lock', () => {
      let value = 0;
      try { value = JSON.parse(fs.readFileSync(file, 'utf-8')).value || 0; } catch {}
      sleep(2);
      atomicWriteJson(file, { value: value + 1 }, { mode: 0o600 });
    }, { timeoutMs: 10000, retryMs: 2 });
  }
} else if (mode === 'burn-confirm') {
  const home = arg1;
  const root = ${JSON.stringify(ROOT)};
  const burn = await import(${JSON.stringify(path.join(ROOT, 'src', 'lib', 'burn-guard.ts'))});
  const now = ${Date.now()};
  for (let i = 0; i < 30; i++) {
    burn.activateBurn({ confirm: true }, { home, root, now: now + i });
    sleep(1);
  }
} else if (mode === 'burn-kill') {
  const home = arg1;
  const root = ${JSON.stringify(ROOT)};
  const burn = await import(${JSON.stringify(path.join(ROOT, 'src', 'lib', 'burn-guard.ts'))});
  const now = ${Date.now()};
  sleep(3);
  for (let i = 0; i < 30; i++) {
    burn.killBurn({ home, root, now: now + 100 + i });
    sleep(1);
  }
} else if (mode === 'plan-write') {
  const home = arg1; const root = ${JSON.stringify(ROOT)};
  const usage = await import(${JSON.stringify(path.join(ROOT, 'src', 'lib', 'go-usage.ts'))});
  for (let i = 0; i < 15; i++) {
    usage.writeGoPlan(i % 2 ? 'go' : 'go-plus', 1_800_000_000_000);
    sleep(1);
  }
} else if (mode === 'plan-sync') {
  const home = arg1; const root = ${JSON.stringify(ROOT)};
  const policy = await import(${JSON.stringify(path.join(ROOT, 'src', 'lib', 'policy.ts'))});
  for (let i = 0; i < 15; i++) {
    policy.syncPolicyHashToGoPlan({ home, root, now: 1_800_000_000_000 + i });
    sleep(1);
  }
}
`, { mode: 0o600 });

function run(mode, ...args) {
  return new Promise((resolve) => {
    const child = spawn(TSX, [helper, mode, ...args], {
      cwd: ROOT,
      env: { ...process.env, OLYMPUS_HOME: HOME, OLYMPUS_ROOT: ROOT },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let err = '';
    child.stderr.on('data', (d) => { err += String(d); });
    child.on('close', (code) => resolve({ code, err }));
  });
}

const counterFile = path.join(HOME, 'counter.json');
fs.writeFileSync(counterFile, JSON.stringify({ value: 0 }));
const [c1, c2] = await Promise.all([run('counter', counterFile), run('counter', counterFile)]);
let counter = 0;
try { counter = JSON.parse(fs.readFileSync(counterFile, 'utf-8')).value; } catch { /* invalid */ }
expect('A-6: lock + re-read prevents lost updates across processes (20+20 increments ⇒ 40)', c1.code === 0 && c2.code === 0 && counter === 40, JSON.stringify({ c1, c2, counter }));

const burnHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-atomic-burn-'));
const [confirmProc, killProc] = await Promise.all([run('burn-confirm', burnHome), run('burn-kill', burnHome)]);
const burnFile = path.join(burnHome, 'burn-guard.json');
let burnState = null; let burnValid = false;
try { burnState = JSON.parse(fs.readFileSync(burnFile, 'utf-8')); burnValid = true; } catch { /* torn/missing */ }
const burnMode = burnValid ? (fs.statSync(burnFile).mode & 0o777) : 0;
expect('A-7: concurrent kill/confirm NEVER resurrects BURN (final state killed, valid JSON, 0600)', confirmProc.code === 0 && killProc.code === 0 && burnValid && burnState.killSwitch === true && burnState.active === false && burnState.confirmed === false && burnMode === 0o600, JSON.stringify({ exit: [confirmProc.code, killProc.code], burnState, burnMode, err: [confirmProc.err.slice(0, 120), killProc.err.slice(0, 120)] }));
const burnLeftovers = fs.readdirSync(burnHome).filter((f) => f.includes('.tmp') || f.endsWith('.lock'));
expect('A-8: no lock or temp files remain after the burn race', burnLeftovers.length === 0, burnLeftovers.join(','));

const planHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-atomic-plan-'));
fs.writeFileSync(path.join(planHome, 'go-plan.json'), JSON.stringify({ plan: 'go', startedAt: '2026-12-01T00:00:00.000Z' }));
const [planW, planS] = await Promise.all([run('plan-write', planHome), run('plan-sync', planHome)]);
let planState = null; try { planState = JSON.parse(fs.readFileSync(path.join(planHome, 'go-plan.json'), 'utf-8')); } catch { /* torn */ }
const planLeftovers = fs.readdirSync(planHome).filter((f) => f.includes('.tmp') || f.endsWith('.lock'));
expect('A-9: concurrent writeGoPlan + syncPolicyHashToGoPlan keep valid JSON, policy hash and startedAt', planW.code === 0 && planS.code === 0 && Boolean(planState?.policy?.hash) && planState?.startedAt === '2026-12-01T00:00:00.000Z' && planLeftovers.length === 0, JSON.stringify({ exits: [planW.code, planS.code], planState, planLeftovers }));

// A-10: lock timeout is fail-closed for BURN confirm (no state written)
const { activateBurn, burnGuardFile } = await import('../src/lib/burn-guard.ts');
const lockHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-atomic-lock-'));
const burnLock = `${burnGuardFile(lockHome)}.lock`;
fs.writeFileSync(burnLock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { mode: 0o600 });
const timedOutConfirm = activateBurn({ confirm: true }, { home: lockHome, root: ROOT, now: Date.now(), lockTimeoutMs: 80, lockRetryMs: 5 });
const stateWritten = fs.existsSync(burnGuardFile(lockHome));
fs.unlinkSync(burnLock);
expect('A-10: busy lock → activateBurn fails closed (ok:false, no burn-guard.json written)', timedOutConfirm.ok === false && /could not persist BURN session/.test(String(timedOutConfirm.error)) && stateWritten === false, JSON.stringify({ result: timedOutConfirm, stateWritten }));

console.log(failures === 0 ? '\natomic-write: all checks passed' : `\natomic-write: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
