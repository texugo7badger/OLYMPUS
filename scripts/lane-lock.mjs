#!/usr/bin/env node
/**
 * lane-lock.mjs — v0.1.39: one heavy lane at a time.
 *
 * The host OOM of 2026-12-08 came from two Playwright runs + `next dev`
 * (workers:1 each) starting concurrently in the same project. Workers:1
 * protects one run; it cannot protect the host from a second run. This is the
 * cross-process lock: a lane (`test`, `preview`, `build`, ...) is acquired by
 * one live pid, and every other claimant is refused with the holder's details.
 *
 * The lock is a JSON file in ~/.olympus/locks/<lane>.lock, created with `wx`
 * (atomic) and released explicitly. A lock is STALE when its holder pid is
 * gone or its TTL expired, so a crashed run never blocks the lane forever.
 *
 * Usage:
 *   node scripts/lane-lock.mjs status  --lane test [--json]
 *   node scripts/lane-lock.mjs acquire --lane test [--ttl 3600] [--pid N] [--cmd "..."] [--json]
 *   node scripts/lane-lock.mjs release --lane test [--pid N] [--force]
 *   node scripts/lane-lock.mjs run     --lane test [--scope olympus-tests.slice] -- <command...>
 *
 * Exit codes: 0 acquired/free, 3 busy, 2 usage/error.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const LOCK_DIR = path.join(HOME, 'locks');
const DEFAULT_TTL_S = 3600;
const JSON_OUT = process.argv.includes('--json');

function argValue(name, fallback = '') {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
function laneName(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 64) || 'default';
}
function lockFile(lane) {
  return path.join(LOCK_DIR, `${laneName(lane)}.lock`);
}
function alive(pid) {
  if (!Number.isFinite(pid) || pid <= 1) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function readLock(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return null; }
}
function ageMs(lock) {
  const started = Date.parse(String(lock?.startedAt || ''));
  return Number.isFinite(started) ? Date.now() - started : Infinity;
}
function ttlMs(lock) {
  const secs = Number(lock?.ttlSeconds);
  return (Number.isFinite(secs) && secs > 0 ? secs : DEFAULT_TTL_S) * 1000;
}
function staleReason(lock) {
  if (!lock) return 'unreadable';
  if (!alive(Number(lock.pid))) return `holder ${lock.pid} is gone`;
  if (ageMs(lock) > ttlMs(lock)) return `TTL ${Math.round(ttlMs(lock) / 1000)}s expired`;
  return '';
}
function out(payload, human) {
  if (JSON_OUT) console.log(JSON.stringify(payload, null, 2));
  else console.log(human);
}
function status(lane) {
  const file = lockFile(lane);
  const lock = readLock(file);
  if (!lock) return { lane: laneName(lane), free: true };
  const stale = staleReason(lock);
  return { lane: laneName(lane), free: Boolean(stale), stale: stale || null, lock };
}
function acquire(lane, opts = {}) {
  fs.mkdirSync(LOCK_DIR, { recursive: true, mode: 0o700 });
  const file = lockFile(lane);
  const pid = Number(opts.pid) || process.pid;
  if (!alive(pid)) return { ok: false, reason: `holder pid ${pid} is not running` };
  const ttlSeconds = Number(opts.ttl) > 0 ? Number(opts.ttl) : DEFAULT_TTL_S;
  for (let attempt = 0; attempt < 2; attempt++) {
    const now = new Date().toISOString();
    const payload = {
      lane: laneName(lane),
      pid,
      startedAt: now,
      ttlSeconds,
      command: String(opts.cmd || '').slice(0, 300),
      cwd: process.cwd(),
    };
    try {
      const fd = fs.openSync(file, 'wx', 0o600);
      fs.writeFileSync(fd, JSON.stringify(payload, null, 2) + '\n');
      fs.closeSync(fd);
      return { ok: true, lock: payload };
    } catch (err) {
      if (err?.code !== 'EEXIST') return { ok: false, reason: err?.message || String(err) };
      const current = readLock(file);
      const stale = staleReason(current);
      if (!stale) {
        // A retry of the SAME command from the SAME session is not a second
        // run: keep the lock and let it through. A different command (the
        // double-Playwright specimen) is refused even from the same pid.
        const sameCommand = String(current?.command || '') === String(opts.cmd || '').slice(0, 300);
        if (Number(current?.pid) === pid && sameCommand) return { ok: true, lock: current, reused: true };
        return { ok: false, reason: `lane busy: pid ${current.pid} since ${current.startedAt}`, holder: current };
      }
      try { fs.unlinkSync(file); } catch { /* raced */ }
    }
  }
  return { ok: false, reason: 'lane busy (race)' };
}
function release(lane, opts = {}) {
  const file = lockFile(lane);
  const current = readLock(file);
  if (!current) return { ok: true, released: false, reason: 'free' };
  if (!opts.force && Number(current.pid) !== Number(opts.pid) && opts.pid) {
    return { ok: false, reason: `held by pid ${current.pid}` };
  }
  if (!opts.force && opts.cmd && String(current.command || '') !== String(opts.cmd).slice(0, 300)) {
    return { ok: false, reason: 'held by another command in this session' };
  }
  try { fs.unlinkSync(file); return { ok: true, released: true }; }
  catch (err) { return { ok: false, reason: err?.message || String(err) }; }
}
function systemdScopeArgs(scope) {
  if (!scope || process.platform !== 'linux' || process.env.OLYMPUS_TEST_SCOPE === 'off') return null;
  const probe = spawnSync('systemd-run', ['--user', '--scope', '--quiet', '--collect', 'true'], { stdio: 'ignore', timeout: 3000 });
  if (probe.status !== 0) return null;
  const high = process.env.OLYMPUS_TEST_MEMORY_HIGH || '3G';
  const max = process.env.OLYMPUS_TEST_MEMORY_MAX || '4G';
  const swap = process.env.OLYMPUS_TEST_MEMORY_SWAP_MAX || '1G';
  return [
    'systemd-run', '--user', '--scope', '--quiet', '--collect',
    `--slice=${scope}`,
    '-p', `MemoryHigh=${high}`, '-p', `MemoryMax=${max}`, '-p', `MemorySwapMax=${swap}`,
    '-p', 'ManagedOOMMemoryPressure=auto', '-p', 'ManagedOOMMemoryPressureLimit=60%',
    '--',
  ];
}

const action = process.argv[2] || 'status';
const lane = argValue('--lane', 'test');
const asJson = JSON_OUT;
const pid = Number(argValue('--pid', '0')) || process.pid;
const ttl = Number(argValue('--ttl', '0')) || DEFAULT_TTL_S;

if (action === 'status') {
  const st = status(lane);
  out(st, st.free ? `lane ${st.lane}: free${st.stale ? ` (stale lock cleaned on next acquire: ${st.stale})` : ''}`
    : `lane ${st.lane}: BUSY pid ${st.lock.pid} since ${st.lock.startedAt} — ${st.lock.command || '(no command)'}`);
  process.exit(0);
}

if (action === 'acquire') {
  const r = acquire(lane, { pid, ttl, cmd: argValue('--cmd') });
  out(r, r.ok ? `lane ${laneName(lane)}: acquired by pid ${pid} (ttl ${ttl}s)` : `lane ${laneName(lane)}: ${r.reason}`);
  process.exit(r.ok ? 0 : 3);
}

if (action === 'release') {
  const r = release(lane, { pid, cmd: argValue('--cmd'), force: process.argv.includes('--force') });
  out(r, r.ok ? `lane ${laneName(lane)}: ${r.released ? 'released' : 'already free'}` : `lane ${laneName(lane)}: ${r.reason}`);
  process.exit(r.ok ? 0 : 2);
}

if (action === 'run') {
  const sep = process.argv.indexOf('--');
  const command = sep >= 0 ? process.argv.slice(sep + 1) : [];
  if (command.length === 0) {
    console.error('usage: lane-lock.mjs run --lane test [--scope unit.slice] -- <command...>');
    process.exit(2);
  }
  const r = acquire(lane, { pid, ttl, cmd: command.join(' ') });
  if (!r.ok) {
    out(r, `lane ${laneName(lane)}: REFUSED — ${r.reason}`);
    process.exit(3);
  }
  const scope = argValue('--scope');
  const prefix = systemdScopeArgs(scope);
  const bin = prefix ? prefix[0] : command[0];
  const args = prefix ? [...prefix.slice(1), ...command] : command.slice(1);
  let child;
  let released = false;
  const releaseOnce = () => {
    if (released) return;
    released = true;
    release(lane, { pid, force: true });
  };
  const signal = (sig) => { try { child?.kill(sig); } catch { /* gone */ } };
  process.on('SIGINT', () => signal('SIGINT'));
  process.on('SIGTERM', () => { signal('SIGTERM'); releaseOnce(); });
  try {
    child = spawn(bin, args, { stdio: 'inherit', env: process.env });
    child.on('exit', (code, sig) => { releaseOnce(); process.exit(code ?? (sig ? 130 : 1)); });
    child.on('error', (err) => { releaseOnce(); console.error(`[lane-lock] spawn failed: ${err.message}`); process.exit(2); });
  } catch (err) {
    releaseOnce();
    console.error(`[lane-lock] ${err?.message || err}`);
    process.exit(2);
  }
} else {
  console.error(`unknown action: ${action}`);
  process.exit(2);
}
