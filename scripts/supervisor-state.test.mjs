#!/usr/bin/env node
/**
 * supervisor-state.test.mjs — v0.2.14: truthful supervisor and lock state.
 *
 * A supervisor that says `running` with a dead pid is reconciled once to
 * `failed`; a stale walk lock is removed while a live holder is untouched.
 * Hermetic: temp OLYMPUS_HOME and temp lane, no vault, no credentials.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpBase = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const HOME = fs.mkdtempSync(path.join(tmpBase, 'olympus-supervisor-state-home-'));
const LANE = fs.mkdtempSync(path.join(tmpBase, 'olympus-supervisor-state-lane-'));
const previousHome = process.env.OLYMPUS_HOME;
process.env.OLYMPUS_HOME = HOME;

try {
  const {
    reconcileSupervisor, readSupervisor, supervisorDir, supervisorStatePath,
  } = await import('../src/lib/hop-runtime/supervisor.ts');
  const {
    acquireWalkLock, bootIdOf, clearStaleWalkLock, readWalkLock, walkLockPath,
  } = await import('../src/lib/hop-runtime/walk-lock.ts');

  fs.mkdirSync(supervisorDir(), { recursive: true });
  const writeState = (slug, patch = {}) => {
    const state = {
      slug,
      laneRoot: LANE,
      pid: process.pid,
      bootId: bootIdOf(),
      startedAt: new Date().toISOString(),
      logFile: path.join(supervisorDir(), `${slug}.log`),
      autoResume: false,
      status: 'running',
      resumeAttempts: 0,
      ...patch,
    };
    fs.writeFileSync(supervisorStatePath(slug), JSON.stringify(state));
    return state;
  };

  // Dead pid: readSupervisor says not alive, reconcile persists failed + pid.
  writeState('dead', { pid: 999999 });
  assert.equal(readSupervisor('dead').alive, false);
  const reconciled = reconcileSupervisor('dead');
  assert.equal(reconciled.alive, false);
  assert.equal(reconciled.state?.status, 'failed', 'dead running state is reconciled to failed');
  assert.match(String(reconciled.state?.outcome), /pid 999999 is not alive/);
  assert.ok(reconciled.state?.finishedAt, 'reconciled state records finishedAt');
  assert.equal(readSupervisor('dead').state?.status, 'failed', 'reconciled state is persisted on disk');

  // Live pid + same boot: untouched.
  writeState('alive');
  const alive = reconcileSupervisor('alive');
  assert.equal(alive.alive, true);
  assert.equal(alive.state?.status, 'running', 'live supervisor stays running');
  assert.equal(alive.state?.outcome, undefined, 'live supervisor is not rewritten');

  // Stale lock (dead pid) is cleared; a live lock is not.
  const staleLane = fs.mkdtempSync(path.join(tmpBase, 'olympus-stale-lock-'));
  try {
    fs.writeFileSync(walkLockPath(staleLane), JSON.stringify({
      pid: 999999, bootId: bootIdOf(), campaignId: 'cmp_stale', slug: 'stale',
      startedAt: new Date().toISOString(),
    }));
    assert.equal(readWalkLock(staleLane).alive, false);
    assert.equal(clearStaleWalkLock(staleLane), true, 'stale lock removed');
    assert.equal(fs.existsSync(walkLockPath(staleLane)), false, 'stale lock file is gone');
    assert.equal(clearStaleWalkLock(staleLane), false, 'second clear is a no-op');
  } finally {
    fs.rmSync(staleLane, { recursive: true, force: true });
  }

  const liveLane = fs.mkdtempSync(path.join(tmpBase, 'olympus-live-lock-'));
  try {
    const handle = acquireWalkLock(liveLane, { slug: 'live' });
    assert.equal(handle.ok, true, 'live lock acquired');
    assert.equal(readWalkLock(liveLane).alive, true);
    assert.equal(clearStaleWalkLock(liveLane), false, 'live lock is never cleared');
    assert.equal(fs.existsSync(walkLockPath(liveLane)), true, 'live lock file remains');
    if (handle.ok) handle.release();
    assert.equal(fs.existsSync(walkLockPath(liveLane)), false, 'release removes the live lock');
  } finally {
    fs.rmSync(liveLane, { recursive: true, force: true });
  }
} finally {
  if (previousHome === undefined) delete process.env.OLYMPUS_HOME;
  else process.env.OLYMPUS_HOME = previousHome;
  fs.rmSync(HOME, { recursive: true, force: true });
  fs.rmSync(LANE, { recursive: true, force: true });
}

console.log('supervisor-state: stale supervisor + lock reconciliation PASS');
