#!/usr/bin/env node
/**
 * host-guard.test.mjs — v0.1.39 flight recorder.
 *
 * Proves the recorder writes a usable sample (memory/swap/load/cgroup/top)
 * and that OLYMPUS_HOST_GUARD=off disables it. Run with:
 *   npx tsx scripts/host-guard.test.mjs
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-host-'));
process.env.OLYMPUS_HOME = TMP;
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 300)}`);
  if (!cond) failures++;
}

async function main() {
  const { sampleHost, startHostGuard, stopHostGuard } = await import(ROOT + '/src/lib/host-guard.ts');
  const sample = sampleHost(3);
  expect('sample has total/available memory', sample.memTotalMb > 0 && sample.memAvailableMb > 0 && sample.memAvailableMb <= sample.memTotalMb, JSON.stringify(sample));
  expect('sample has swap numbers', sample.swapTotalMb >= 0 && sample.swapFreeMb >= 0 && sample.swapFreeMb <= sample.swapTotalMb, JSON.stringify(sample));
  expect('sample has load + top processes', Number.isFinite(sample.load1) && Array.isArray(sample.top) && sample.top.length > 0, JSON.stringify(sample.top));
  expect('cgroup memory is a plausible MB value', sample.cgroupMemoryMb === null || (sample.cgroupMemoryMb > 0 && sample.cgroupMemoryMb < 1024 * 1024), String(sample.cgroupMemoryMb));

  const started = startHostGuard({ intervalMs: 5_000 });
  expect('the guard starts and names the flight file', started.started && started.file.endsWith('host.jsonl'), JSON.stringify(started));
  await new Promise((r) => setTimeout(r, 2_600));
  stopHostGuard();
  const file = path.join(TMP, 'perf', 'host.jsonl');
  const lines = fs.readFileSync(file, 'utf-8').trim().split('\n').filter(Boolean);
  expect('the flight file has at least one JSON line', lines.length >= 1, String(lines.length));
  const parsed = JSON.parse(lines[lines.length - 1]);
  expect('the line carries the contract fields', parsed.ts && parsed.memTotalMb > 0 && Array.isArray(parsed.top), lines[0]);

  process.env.OLYMPUS_HOST_GUARD = 'off';
  const off = startHostGuard({ intervalMs: 5_000 });
  expect('OLYMPUS_HOST_GUARD=off disables the guard', off.started === false, JSON.stringify(off));

  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* best effort */ }
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => { console.error(err); process.exit(1); });
