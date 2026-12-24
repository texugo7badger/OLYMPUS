#!/usr/bin/env node
/**
 * host-pressure.test.mjs — v0.2.14: the battery's memory/swap admission.
 *
 * Pure meminfo fixtures; no real waiting and no host dependency.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {
  parseMeminfo, pressureFromMeminfo, pressureLabel, readHostPressure, waitForHostRoom,
} = await import('./lib/host-pressure.mjs');

const MB = 1024 * 1024;
const info = (availableMB, swapTotalMB, swapUsedPct) => ({
  MemAvailable: availableMB * MB,
  SwapTotal: swapTotalMB * MB,
  SwapFree: Math.round(swapTotalMB * (100 - swapUsedPct) / 100) * MB,
});

const parsed = parseMeminfo('MemTotal:       16384000 kB\nMemAvailable:    8192000 kB\nSwapTotal:       8192000 kB\nSwapFree:        4096000 kB\n');
assert.equal(parsed.MemAvailable, 8192000 * 1024);
assert.equal(parsed.SwapFree, 4096000 * 1024);

assert.equal(pressureFromMeminfo(info(2048, 8192, 0)).pressure, true, 'low available RAM is pressure');
assert.equal(pressureFromMeminfo(info(8192, 8192, 90)).pressure, true, '90% swap is pressure');
assert.equal(pressureFromMeminfo(info(4096, 8192, 80)).pressure, true, '80% swap + low available is pressure');
assert.equal(pressureFromMeminfo(info(6144, 8192, 80)).pressure, false, '80% swap with plenty of RAM is allowed');
assert.equal(pressureFromMeminfo(info(4096, 8192, 79)).pressure, false, '79% swap with 4 GB available is allowed');
assert.equal(pressureFromMeminfo(info(8192, 0, 0)).pressure, false, 'no swap configured is allowed');
assert.match(pressureLabel({ availableMB: 1024, swapUsedPct: 95 }), /available 1024 MB · swap 95%/);

// Wait loop: pressure clears on the third sample; timeout 0 returns the first sample.
const samples = [
  { pressure: true, availableMB: 1024, swapUsedPct: 95 },
  { pressure: true, availableMB: 2048, swapUsedPct: 92 },
  { pressure: false, availableMB: 6000, swapUsedPct: 40 },
];
let reads = 0;
const cleared = await waitForHostRoom({ timeoutMs: 5000, pollMs: 1, read: () => samples[Math.min(reads++, samples.length - 1)], sleep: async () => {} });
assert.equal(cleared.pressure, false, 'pressure clears after waiting');
assert.equal(reads, 3, 'polls until pressure clears');
assert.equal(cleared.availableMB, 6000);
const stuck = await waitForHostRoom({ timeoutMs: 0, pollMs: 1, read: () => samples[0], sleep: async () => {} });
assert.equal(stuck.pressure, true, 'timeout 0 keeps the pressure report');
assert.equal(stuck.waitedMs >= 0, true);

const live = readHostPressure();
assert.equal(typeof live.pressure, 'boolean');
assert.equal(typeof live.availableMB, 'number');
assert.equal(typeof live.swapUsedPct, 'number');

// The battery consults the gate before every suite and reports pressure skips honestly.
const battery = fs.readFileSync(path.join(ROOT, 'scripts/battery.mjs'), 'utf8');
assert.match(battery, /waitForHostRoom/);
assert.match(battery, /pressure-unverified/);
assert.match(battery, /unverified/);

console.log('host-pressure: battery memory/swap admission PASS');
