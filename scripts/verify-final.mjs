#!/usr/bin/env node
/**
 * verify-final.mjs — v0.1.14: the final gate outside the model.
 *
 * A finalize hop must not spend 10–20 minutes inside an LLM tool loop running
 * tsc/lint/build. This script runs the deterministic gates in the target lane,
 * with a hard timeout per step, and writes evidence/final-gate.json.
 *
 * Usage: node scripts/verify-final.mjs --lane /path/to/project [--timeout 600000]
 * Exit 0 = all gates green; 1 = a gate failed (the JSON names it).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const lane = path.resolve(arg('lane', process.cwd()));
const timeout = Math.max(30_000, Math.min(20 * 60_000, Number(arg('timeout', '600000')) || 600_000));
const steps = [
  { id: 'typecheck', cmd: 'npx', argv: ['tsc', '--noEmit'] },
  { id: 'lint', cmd: 'npm', argv: ['run', 'lint'] },
  { id: 'build', cmd: 'npm', argv: ['run', 'build'] },
];
const started = Date.now();
const results = [];
for (const step of steps) {
  const t0 = Date.now();
  const r = spawnSync(step.cmd, step.argv, {
    cwd: lane,
    encoding: 'utf-8',
    timeout,
    env: { ...process.env, CI: '1', NEXT_TELEMETRY_DISABLED: '1' },
  });
  const tail = `${r.stdout || ''}\n${r.stderr || ''}`.trim().slice(-4000);
  const ok = r.status === 0;
  results.push({ id: step.id, ok, ms: Date.now() - t0, status: r.status, tail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step.id} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  if (!ok) break;
}
const passed = results.length === steps.length && results.every((r) => r.ok);
const evidence = {
  version: 1,
  lane,
  passed,
  startedAt: new Date(started).toISOString(),
  finishedAt: new Date().toISOString(),
  durationMs: Date.now() - started,
  steps: results,
};
try {
  const dir = path.join(lane, 'evidence');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'final-gate.json'), JSON.stringify(evidence, null, 2) + '\n');
} catch { /* evidence is best effort */ }
console.log(`verify-final: ${passed ? 'GREEN' : 'FAILED'} — ${results.filter((r) => r.ok).length}/${steps.length} gates`);
process.exit(passed ? 0 : 1);
