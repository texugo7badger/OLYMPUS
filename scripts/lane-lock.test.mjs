#!/usr/bin/env node
/**
 * lane-lock.test.mjs — v0.1.39: the cross-process test lane.
 *
 * Proves the AIME cure:
 *   1. a lane is exclusive for a DIFFERENT command from the same pid;
 *   2. a retry of the SAME command is re-entrant (no self-deadlock);
 *   3. release is owner+command checked; a stale lock is reclaimed;
 *   4. `run` refuses a second concurrent command with exit 3;
 *   5. cleanup --dry-run sees a Playwright test process but never kills it;
 *   6. cleanup --dry-run keeps an MCP fleet under OLYMPUS_ROOT (this session).
 *
 * Run: node scripts/lane-lock.test.mjs   (exit 0 = pass)
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK = path.join(ROOT, 'scripts', 'lane-lock.mjs');
const CLEANUP = path.join(ROOT, 'scripts', 'olympus-cleanup.mjs');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-lane-'));
const HOME = path.join(TMP, 'home');
const TEST_CWD = path.join(TMP, 'project');
fs.mkdirSync(HOME, { recursive: true });
fs.mkdirSync(TEST_CWD, { recursive: true });
const env = { ...process.env, OLYMPUS_HOME: HOME, OLYMPUS_TEST_SCOPE: 'off', OLYMPUS_MEMORY_SCOPE: 'off' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 300)}`);
  if (!cond) failures++;
}
function run(args, extra = {}) {
  return spawnSync(process.execPath, [LOCK, ...args], { env, encoding: 'utf-8', ...extra });
}
function json(r) {
  try { return JSON.parse(r.stdout); } catch { return {}; }
}
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function main() {
  const lane = `test-${process.pid}`;

  // 1. exclusive for a different command from the same pid
  const a = run(['acquire', '--lane', lane, '--pid', String(process.pid), '--cmd', 'playwright test a', '--json']);
  expect('first acquire succeeds', a.status === 0 && json(a).ok === true, a.stdout + a.stderr);
  const b = run(['acquire', '--lane', lane, '--pid', String(process.pid), '--cmd', 'playwright test b', '--json']);
  expect('a different command is refused (exit 3)', b.status === 3 && json(b).ok === false, b.stdout);
  const c = run(['acquire', '--lane', lane, '--pid', String(process.pid), '--cmd', 'playwright test a', '--json']);
  expect('the same command retry is re-entrant', c.status === 0 && json(c).ok === true, c.stdout);

  // 2. release checks owner + command
  const wrong = run(['release', '--lane', lane, '--pid', String(process.pid), '--cmd', 'playwright test b', '--json']);
  expect('release with another command fails', wrong.status !== 0 && json(wrong).ok === false, wrong.stdout);
  const ok = run(['release', '--lane', lane, '--pid', String(process.pid), '--cmd', 'playwright test a', '--json']);
  expect('release with the holder command succeeds', ok.status === 0 && json(ok).released === true, ok.stdout);

  // 3. a stale lock (dead pid) is reclaimed
  fs.mkdirSync(path.join(HOME, 'locks'), { recursive: true });
  fs.writeFileSync(path.join(HOME, 'locks', `${lane}.lock`), JSON.stringify({
    lane, pid: 999999, startedAt: new Date(0).toISOString(), ttlSeconds: 1, command: 'gone',
  }));
  const stale = run(['acquire', '--lane', lane, '--pid', String(process.pid), '--cmd', 'fresh', '--json']);
  expect('a dead holder is reclaimed', stale.status === 0 && json(stale).ok === true, stale.stdout);
  run(['release', '--lane', lane, '--pid', String(process.pid), '--cmd', 'fresh', '--force']);

  // 4. `run` refuses a second concurrent command
  const first = spawn(process.execPath, [LOCK, 'run', '--lane', lane, '--pid', String(process.pid), '--', 'sleep', '2'], { env, stdio: 'ignore' });
  await sleep(350);
  const second = run(['run', '--lane', lane, '--pid', String(process.pid), '--', 'sleep', '1']);
  expect('a concurrent run is refused (exit 3)', second.status === 3, second.stdout);
  first.kill('SIGTERM');
  await sleep(200);
  expect('the first run exits after the signal', !alive(first.pid));

  // 5. cleanup --dry-run sees the Playwright test lane but does not kill it
  const fake = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)', 'playwright'], {
    cwd: TEST_CWD, env, stdio: 'ignore',
  });
  await sleep(350);
  const dry = spawnSync(process.execPath, [CLEANUP, '--dry-run', '--tests', '--json'], {
    env: { ...env, OLYMPUS_ROOT: path.join(TMP, 'app-root') }, encoding: 'utf-8',
  });
  const census = json(dry);
  expect('dry-run reports the Playwright test process', Array.isArray(census.details)
    && census.details.some((d) => d.pid === fake.pid && String(d.reason).startsWith('test')), dry.stdout);
  expect('dry-run kills nothing', census.killed === 0 && alive(fake.pid), `killed=${census.killed} alive=${alive(fake.pid)}`);
  fake.kill('SIGKILL');

  // 6. an MCP fleet under OLYMPUS_ROOT is this session's fleet (kept)
  const appRoot = path.join(TMP, 'app-root');
  fs.mkdirSync(appRoot, { recursive: true });
  const mcp = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)', 'mcp-craft-launch.mjs'], {
    cwd: appRoot, env, stdio: 'ignore',
  });
  await sleep(350);
  const kept = spawnSync(process.execPath, [CLEANUP, '--dry-run', '--mcp', '--json'], {
    env: { ...env, OLYMPUS_ROOT: appRoot }, encoding: 'utf-8',
  });
  const keptCensus = json(kept);
  expect('an MCP fleet under OLYMPUS_ROOT is not targeted', !(keptCensus.details || []).some((d) => d.pid === mcp.pid), kept.stdout);
  expect('the fake MCP process is still alive', alive(mcp.pid));

  // 7. the same fleet outside OLYMPUS_ROOT is targeted
  const idle = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)', 'mcp-craft-launch.mjs'], {
    cwd: TEST_CWD, env, stdio: 'ignore',
  });
  await sleep(350);
  const idleCensus = json(spawnSync(process.execPath, [CLEANUP, '--dry-run', '--mcp', '--json'], {
    env: { ...env, OLYMPUS_ROOT: appRoot }, encoding: 'utf-8',
  }));
  expect('an idle MCP fleet outside the app root is targeted', (idleCensus.details || []).some((d) => d.pid === idle.pid), JSON.stringify(idleCensus.details));
  idle.kill('SIGKILL');
  mcp.kill('SIGKILL');

  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* best effort */ }
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => { console.error(err); process.exit(1); });
