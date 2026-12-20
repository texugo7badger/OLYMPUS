#!/usr/bin/env node
/**
 * v0195-features.test.mjs — v0.1.95: A/B/C/D+F experiment fixed task set +
 * published baseline (completeness, provenance, determinism, comparability).
 *
 * Run: npx tsx scripts/v0195-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXPERIMENT_2026_SCHEMA, EXPERIMENT_BUILDS, FIXED_TASKS, experiment2026Config,
  runExperiment, taskSetHash, verifyBaseline,
} from '../src/lib/experiment-2026.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

check('E1: fixed task set has 6 tasks, 5 builds A/B/C/D/F and a stable hash',
  EXPERIMENT_2026_SCHEMA === 'olympus.experiment-2026/1' && FIXED_TASKS.length === 6
  && JSON.stringify(EXPERIMENT_BUILDS) === JSON.stringify(['A', 'B', 'C', 'D', 'F'])
  && taskSetHash() === taskSetHash([...FIXED_TASKS].reverse()) && taskSetHash().length === 64);
const results = [];
for (const build of EXPERIMENT_BUILDS) {
  for (const task of FIXED_TASKS) {
    results.push({ taskId: task.id, build, outcome: build === 'B' && task.id === 'T3' ? 'fail' : 'pass', costUsd: build === 'D' ? 0.02 : 0.01, durationMs: 1000 + task.id.charCodeAt(1), tag: 'MEASURED', provenance: 'https://olympus.7badger.com/mission/' });
  }
}
const now = new Date('2026-12-20T12:00:00Z');
const run = runExperiment(results, now);
check('E2: a complete A/B/C/D+F run produces a published baseline with per-build summaries',
  run.ok && run.baseline?.schema === EXPERIMENT_2026_SCHEMA && run.baseline.builds.length === 5
  && run.baseline.totalTasks === 6 && run.baseline.taskSetHash === taskSetHash()
  && run.baseline.builds.find((b) => b.build === 'B')?.passed === 5
  && run.baseline.builds.find((b) => b.build === 'B')?.passRate === 83.3
  && run.baseline.builds.find((b) => b.build === 'A')?.passRate === 100);
const run2 = runExperiment([...results].reverse(), new Date('2026-12-21T12:00:00Z'));
check('E3: baselineId is deterministic regardless of result order',
  run.baseline.baselineId === run2.baseline.baselineId && run.baseline.baselineId.length === 16);
check('E4: missing task, unknown build/task, non-MEASURED tag or missing provenance are refused',
  !runExperiment(results.filter((r) => !(r.build === 'C' && r.taskId === 'T2'))).ok
  && !runExperiment([...results.slice(1), { ...results[0], build: 'Z' }]).ok
  && !runExperiment([...results.slice(1), { ...results[0], taskId: 'T99' }]).ok
  && !runExperiment([...results.slice(1), { ...results[0], tag: 'NARRATED' }]).ok
  && !runExperiment([...results.slice(1), { ...results[0], provenance: 'nope' }]).ok);
check('E5: negative cost/duration are refused', !runExperiment([...results.slice(1), { ...results[0], costUsd: -1 }]).ok
  && !runExperiment([...results.slice(1), { ...results[0], durationMs: -5 }]).ok);
const base = run.baseline;
check('E6: verifyBaseline accepts the published baseline',
  base && verifyBaseline(base).comparable);
check('E7: verifyBaseline rejects tampered task set hash, missing build or wrong task ids',
  base && !verifyBaseline({ ...base, taskSetHash: '0'.repeat(64) }).comparable
  && base && !verifyBaseline({ ...base, builds: base.builds.filter((b) => b.build !== 'F') }).comparable
  && base && !verifyBaseline({ ...base, taskIds: ['T1', 'T2'] }).comparable
  && !verifyBaseline({ ...base, schema: 'x' }).comparable);
check('E8: config lists builds with labels, 6 tasks, hash and four rules',
  experiment2026Config().builds.length === 5 && experiment2026Config().tasks.length === 6
  && experiment2026Config().builds.find((b) => b.id === 'F')?.label.includes('opt-in')
  && Object.keys(experiment2026Config().rules).length === 4);
const route = read('src/app/api/olympus/experiment/route.ts');
check('E9: API is auth-gated, pure (no fs writes) and exposes run/verify',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && !/writeFileSync/.test(route)
  && /'run'/.test(route) && /'verify'/.test(route));

console.log(failures ? `\nv0195-features: ${failures} failure(s)` : '\nv0195-features: all checks passed');
process.exit(failures ? 1 : 0);
