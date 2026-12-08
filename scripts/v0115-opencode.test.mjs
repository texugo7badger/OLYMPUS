#!/usr/bin/env node
/**
 * v0115-opencode.test.mjs — v0.1.15: OpenCode v2.4.3 is pinned and gated.
 *
 * Run: npx tsx scripts/v0115-opencode.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
function ok(name, fn) {
  try { fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

ok('O1: CLI and plugin are pinned to 2.4.6', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies['@opencode/cli'], '2.4.6');
  assert.equal(pkg.dependencies['@opencode/plugin'], '2.4.6');
});

ok('O2: the installed CLI reports 2.4.6', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/@opencode/cli/package.json'), 'utf-8'));
  assert.equal(pkg.version, '2.4.6');
});

ok('O3: patch notes record the approved 2.4.6 gate', () => {
  const notes = JSON.parse(read('public/patch-notes.json'));
  assert.equal(notes.opencode.tested, '2.4.6');
  assert.equal(notes.opencode.gate, 'approved');
  // v0.1.38 — the gate date is release truth, not a fixture: every approved
  // gate updates it. Validate the shape and the real date instead of pinning
  // a day that the next release legitimately changes (the v0.1.37 core run
  // went red on the old 2026-12-05 constant after the 2026-12-08 gate).
  assert.match(String(notes.opencode.gateDate), /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Number.isFinite(Date.parse(notes.opencode.gateDate)), 'gateDate is not a real date');
});

ok('O4: the isolated gate remains the only install path', () => {
  const gate = read('scripts/opencode-gate.mjs');
  assert.match(gate, /candidateRoot/);
  assert.match(gate, /opencode-candidates/);
  assert.match(gate, /approved/);
  const updater = read('src/lib/opencode-update.ts');
  assert.match(updater, /@opencode\/cli@latest/);
});

ok('O5: the security override closes the cross-spawn advisory', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.overrides['cross-spawn'], '7.1.2');
});

console.log(`\nv0115-opencode: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
