#!/usr/bin/env node
/**
 * battery-select.test.mjs — v0.2.14: --list/--only filtering for the battery.
 * Pure helper; never spawns a suite.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { parseBatteryArgs, selectBatterySuites } = await import('./lib/battery-select.mjs');

assert.deepEqual(parseBatteryArgs([]), { list: false, only: [], help: false });
assert.deepEqual(parseBatteryArgs(['--list']), { list: true, only: [], help: false });
assert.deepEqual(parseBatteryArgs(['--help']), { list: false, only: [], help: true });
assert.deepEqual(parseBatteryArgs(['--only', 'Docs-Check,host-pressure']).only, ['docs-check', 'host-pressure']);
assert.deepEqual(parseBatteryArgs(['--only=guardrails', '--suite', 'voice']).only, ['guardrails', 'voice']);
assert.throws(() => parseBatteryArgs(['--only']), /requires a suite name/);
assert.throws(() => parseBatteryArgs(['--only', '--list']), /requires a suite name/);
assert.throws(() => parseBatteryArgs(['--nope']), /unknown battery argument/);

const all = [
  'docs-check.test.mjs',
  'host-pressure.test.mjs',
  'guardrails-summary.test.mjs',
  'guardrails-gates.test.mjs',
  'voice-fallback.test.mjs',
];
assert.deepEqual(selectBatterySuites(all, []), all, 'no filter keeps every suite');
assert.deepEqual(selectBatterySuites(all, ['docs-check']), ['docs-check.test.mjs']);
assert.deepEqual(selectBatterySuites(all, ['docs-check.test.mjs']), ['docs-check.test.mjs'], 'exact filename works');
assert.deepEqual(selectBatterySuites(all, ['guardrails']), ['guardrails-summary.test.mjs', 'guardrails-gates.test.mjs'], 'substring selects a family');
assert.deepEqual(selectBatterySuites(all, ['GUARDRAILS-GATES']), ['guardrails-gates.test.mjs'], 'case-insensitive');
assert.deepEqual(selectBatterySuites(all, ['missing']), [], 'unknown selector yields empty');
assert.deepEqual(selectBatterySuites([], ['docs-check']), []);

const battery = fs.readFileSync(path.join(ROOT, 'scripts/battery.mjs'), 'utf8');
assert.match(battery, /parseBatteryArgs\(process\.argv\.slice\(2\)\)/);
assert.match(battery, /selectBatterySuites\(allSuites, cli\.only\)/);
assert.match(battery, /if \(cli\.list\)/);
assert.match(battery, /no suite matches --only/);
assert.match(battery, /battery: filter/);

console.log('battery-select: --list/--only filtering PASS');
