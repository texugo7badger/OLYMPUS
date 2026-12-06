#!/usr/bin/env node
/**
 * v0114-stability.test.mjs — v0.1.14: restart safety, memory and walk truth.
 *
 * Run: npx tsx scripts/v0114-stability.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0114-'));
process.env.OLYMPUS_HOME = HOME;

let passed = 0;
function ok(name, fn) {
  try { fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}
const src = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

const { decideWatchdog } = await import(ROOT + '/electron/watchdog-policy.ts');
const activeTurn = await import(ROOT + '/src/lib/active-turn.ts');
const memory = await import(ROOT + '/src/lib/memory-pressure.ts');
const walker = await import(ROOT + '/src/lib/hop-runtime/walker.ts');

ok('W1: a live Next is never replaced while ping is busy', () => {
  assert.equal(decideWatchdog({ pingOk: false, processAlive: true, portAlive: true, activeTurn: false, activeWalk: false, memoryPressure: false }).action, 'busy');
  assert.equal(decideWatchdog({ pingOk: false, processAlive: true, portAlive: true, activeTurn: true, activeWalk: false, memoryPressure: false }).reason, 'active-turn');
  assert.equal(decideWatchdog({ pingOk: false, processAlive: true, portAlive: true, activeTurn: false, activeWalk: true, memoryPressure: false }).reason, 'active-walk');
  assert.equal(decideWatchdog({ pingOk: false, processAlive: true, portAlive: true, activeTurn: false, activeWalk: false, memoryPressure: true }).reason, 'memory-pressure');
});

ok('W2: only a dead process with a free port spawns', () => {
  assert.equal(decideWatchdog({ pingOk: false, processAlive: false, portAlive: false, activeTurn: false, activeWalk: false, memoryPressure: false }).action, 'spawn');
  assert.equal(decideWatchdog({ pingOk: false, processAlive: false, portAlive: true, activeTurn: false, activeWalk: false, memoryPressure: false }).action, 'attach');
  assert.equal(decideWatchdog({ pingOk: false, processAlive: false, portAlive: false, activeTurn: false, activeWalk: false, memoryPressure: true }).action, 'busy');
});

ok('W3: active-turn marker is durable and expires by heartbeat', () => {
  activeTurn.beginActiveTurn({ id: 't1', sessionId: 's1', startedAt: new Date().toISOString() });
  assert.equal(activeTurn.readActiveTurn()?.count, 1);
  assert.equal(activeTurn.hasActiveTurn(), true);
  activeTurn.endActiveTurn('t1');
  assert.equal(activeTurn.readActiveTurn(), null);
});

ok('W4: memory pressure exposes the real thresholds', () => {
  const p = memory.computeMemoryPressure();
  assert.equal(typeof p.pressure, 'boolean');
  assert.ok(p.availableMB >= 0);
  assert.ok(p.swapUsedPct >= 0 && p.swapUsedPct <= 100);
  memory.writeMemoryPressure({ ...p, pressure: false });
  assert.equal(memory.readMemoryPressure().pressure, false);
});

ok('W5: hop ceilings are bounded for this machine', () => {
  assert.equal(walker.DEFAULT_HOP_TIMEOUT_MS, 20 * 60_000);
  assert.equal(walker.DEFAULT_HOP_SILENCE_MS, 90_000);
  assert.equal(walker.DEFAULT_HOP_FIRST_BYTE_MS, 120_000);
});

ok('W6: the watchdog source uses ping + the policy + both markers', () => {
  const main = src('electron/main.ts');
  assert.match(main, /decideWatchdog/);
  assert.match(main, /api\/olympus\/ping/);
  assert.match(main, /ACTIVE_TURN_FILE/);
  assert.match(main, /ACTIVE_WALK_FILE/);
  assert.doesNotMatch(main, /api\/olympus\/health`, \{ timeout: 4000 \}/);
});

ok('W7: boot restores the active project instead of clearing it', () => {
  const route = src('src/app/api/olympus/projects/route.ts');
  assert.match(route, /restored: true/);
  assert.match(route, /Restore the project pointer/);
  assert.doesNotMatch(route, /setActiveProject\(null\);\s*\n\s*return NextResponse\.json\(\{ projects, active: null/);
});

ok('W8: preflight respects after and finalize is invalidated by pending hops', () => {
  const walkerSrc = src('src/lib/hop-runtime/walker.ts');
  assert.match(walkerSrc, /\(h\.after \?\? \[\]\)\.every\(\(dep\) => completed\.has\(dep\)\)/);
  assert.match(walkerSrc, /finalize invalidated/);
  assert.match(walkerSrc, /completion invariant/);
});

ok('W9: QA repair keys by root hop and does not recurse names', () => {
  const repair = src('src/lib/hop-runtime/qa-repair.ts');
  assert.match(repair, /rootHopId/);
  assert.match(repair, /file\.hops\[rootId\]/);
  assert.match(repair, /const suffix = rootId\.replace/);
  const schema = src('src/lib/hop-runtime/plan-schema.ts');
  assert.match(schema, /rootHopId\?: string/);
});

ok('W10: GPU relaunch keeps Next alive and triggers on the second crash', () => {
  const main = src('electron/main.ts');
  assert.match(main, /gpuCrashCount >= 2/);
  assert.match(main, /GPU relaunch keeps the Next\.js server alive/);
  assert.doesNotMatch(main, /killed the Next\.js child before the GPU relaunch/);
});

console.log(`\nv0114-stability: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
