#!/usr/bin/env node
/**
 * perf-process-tree.test.mjs — v0.1.38.
 *
 * The live specimen: an `opencode serve` plus three MCP fleets, every MCP
 * child its own process-group leader. `kill(-servePid)` reached the serve and
 * left 20+ children alive. This suite spawns a fake serve with detached
 * children and proves `terminateTree` kills the PPID tree and measures the
 * reclaim.
 *
 * Run: npx tsx scripts/perf-process-tree.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isAlive, killTree, listProcessTree, terminateTree } from '../src/lib/process-tree.ts';

if (process.platform !== 'linux') {
  console.log('SKIP perf-process-tree: /proc PPID tree is Linux-only');
  process.exit(0);
}

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log('PASS ', name);
    passed++;
  } catch (e) {
    console.log('FAIL ', name, '—', e?.message || e);
    process.exitCode = 1;
  }
}

const root = mkdtempSync(join(tmpdir(), 'olympus-tree-'));
const pidFile = join(root, 'children.json');
const script = join(root, 'fake-serve.cjs');
writeFileSync(script, `
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const kids = [];
for (let i = 0; i < 2; i++) {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
  child.unref();
  kids.push(child.pid);
}
fs.writeFileSync(process.argv[2], JSON.stringify(kids));
setInterval(() => {}, 1000);
`, 'utf-8');

const parent = spawn(process.execPath, [script, pidFile], { detached: true, stdio: 'ignore' });
parent.unref();

function readKids() {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    try {
      const kids = JSON.parse(readFileSync(pidFile, 'utf-8'));
      if (Array.isArray(kids) && kids.length === 2) return kids.map(Number);
    } catch { /* not written yet */ }
    // Bounded 50ms wait without leaving a timer handle behind.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
  throw new Error('fake serve did not write its children');
}

let kids = [];
try {
  kids = readKids();

  await test('the fake serve and its detached children are alive', () => {
    assert.ok(isAlive(parent.pid), 'parent is not alive');
    for (const pid of kids) assert.ok(isAlive(pid), `child ${pid} is not alive`);
  });

  await test('the census sees the children as descendants of the serve', () => {
    const table = listProcessTree();
    const tree = table.filter((p) => kids.includes(p.pid));
    assert.equal(tree.length, 2, `census found ${tree.length}/2 children`);
    for (const child of tree) assert.equal(child.ppid, parent.pid, `child ${child.pid} ppid ${child.ppid} != ${parent.pid}`);
  });

  await test('terminateTree kills the whole tree and reports gone', async () => {
    const result = await terminateTree(parent.pid, 2_000);
    assert.equal(result.gone, true, `survivors after SIGKILL; killed=${result.killed.join(',')}`);
    assert.ok(result.killed.length >= 3, `expected >=3 pids, got ${result.killed.length}`);
    assert.ok(result.freedMb >= 0, 'freedMb must be measured, never negative');
    assert.equal(isAlive(parent.pid), false, 'parent survived');
    for (const pid of kids) assert.equal(isAlive(pid), false, `child ${pid} survived`);
  });

  await test('terminateTree is a safe no-op on a dead tree', async () => {
    const result = await terminateTree(parent.pid, 300);
    assert.equal(result.gone, true);
    assert.equal(result.killed.length, 0);
  });
} finally {
  // Never leave a test process behind, even if an assertion failed.
  try { killTree(parent.pid, 'SIGKILL'); } catch { /* gone */ }
  for (const pid of kids) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
  rmSync(root, { recursive: true, force: true });
}

console.log(`\nperf-process-tree: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
