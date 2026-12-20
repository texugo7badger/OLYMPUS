/**
 * experiment-2026.ts — v0.1.95: A/B/C/D+F experiment on a fixed task set with
 * a published baseline (pure).
 *
 * Builds:
 *   A — OpenCode Go
 *   B — ChatGPT Plus (Codex OAuth)
 *   C — OpenCode Go Plus only
 *   D — OpenCode Go Plus + ChatGPT Plus
 *   F — Free-lanes canary (opt-in, default off)
 *
 * The task set is FIXED (same ids, same acceptance criteria, same hash for
 * every build). A run is only accepted when every build reports every task
 * with a MEASURED tag and provenance; the published baseline records the task
 * set hash, per-build pass rate/cost/duration and a deterministic baseline id
 * so future runs can be compared apples-to-apples.
 *
 * Pure module — no I/O.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createHash } from 'node:crypto';

export const EXPERIMENT_2026_SCHEMA = 'olympus.experiment-2026/1';
export const EXPERIMENT_BUILDS = ['A', 'B', 'C', 'D', 'F'] as const;
export type ExperimentBuild = (typeof EXPERIMENT_BUILDS)[number];

export const BUILD_LABELS: Record<ExperimentBuild, string> = {
  A: 'OpenCode Go',
  B: 'ChatGPT Plus (Codex OAuth)',
  C: 'OpenCode Go Plus only',
  D: 'OpenCode Go Plus + ChatGPT Plus',
  F: 'Free-lanes canary (opt-in, default off)',
};

export interface FixedTask {
  id: string;
  title: string;
  category: 'planning' | 'build' | 'review' | 'qa' | 'design' | 'docs';
  acceptance: string;
}

export const FIXED_TASKS: FixedTask[] = [
  { id: 'T1', title: 'Fix a failing unit test', category: 'build', acceptance: 'test suite green; diff minimal; gates pass' },
  { id: 'T2', title: 'Add a validated API route', category: 'build', acceptance: 'auth + input validation + test; no secret leakage' },
  { id: 'T3', title: 'Audit a dependency for risk', category: 'review', acceptance: 'named findings with provenance; no unverifiable claims' },
  { id: 'T4', title: 'Refactor a duplicated component', category: 'design', acceptance: 'single source; visual behavior unchanged; tests green' },
  { id: 'T5', title: 'Write a deterministic E2E check', category: 'qa', acceptance: 'reproducible; fails before fix; passes after' },
  { id: 'T6', title: 'Update docs for a change', category: 'docs', acceptance: 'docs match code; checks green; no stale version' },
];

export function taskSetHash(tasks: FixedTask[] = FIXED_TASKS): string {
  const normalized = [...tasks].sort((a, b) => a.id.localeCompare(b.id)).map((t) => `${t.id}|${t.category}|${t.acceptance}`);
  return createHash('sha256').update(normalized.join('\n')).digest('hex');
}

export interface TaskResult {
  taskId: string;
  build: ExperimentBuild;
  outcome: 'pass' | 'fail' | 'parked';
  costUsd?: number;
  durationMs?: number;
  tag?: string;
  provenance?: string;
}

export interface BuildSummary {
  build: ExperimentBuild;
  label: string;
  passed: number;
  total: number;
  passRate: number;
  costUsd: number;
  avgDurationMs: number;
}

export interface Baseline {
  schema: typeof EXPERIMENT_2026_SCHEMA;
  baselineId: string;
  taskSetHash: string;
  taskIds: string[];
  builds: BuildSummary[];
  publishedAt: string;
  totalTasks: number;
}

export interface ExperimentResult {
  ok: boolean;
  baseline?: Baseline;
  problems: string[];
}

function validBuild(b: string): b is ExperimentBuild {
  return (EXPERIMENT_BUILDS as readonly string[]).includes(b);
}

/**
 * Validate a full A/B/C/D+F run against the fixed task set. Every build must
 * report every task with a MEASURED tag and an http(s) provenance URL.
 */
export function runExperiment(results: TaskResult[], now = new Date(), tasks: FixedTask[] = FIXED_TASKS): ExperimentResult {
  const problems: string[] = [];
  const rows = Array.isArray(results) ? results : [];
  const expectedIds = tasks.map((t) => t.id).sort();
  for (const r of rows) {
    if (!r || !validBuild(String(r.build))) { problems.push(`unknown build "${(r as any)?.build ?? ''}"`); continue; }
    if (!expectedIds.includes(String(r.taskId))) problems.push(`unknown task "${r.taskId}"`);
    if (!['pass', 'fail', 'parked'].includes(String(r.outcome))) problems.push(`${r.build}/${r.taskId}: outcome must be pass | fail | parked`);
    if (r.tag !== 'MEASURED') problems.push(`${r.build}/${r.taskId}: tag must be MEASURED`);
    if (!/^https?:\/\//.test(String(r.provenance || ''))) problems.push(`${r.build}/${r.taskId}: provenance must be an http(s) URL`);
    if (r.costUsd != null && (!Number.isFinite(r.costUsd) || r.costUsd < 0)) problems.push(`${r.build}/${r.taskId}: costUsd must be >= 0`);
    if (r.durationMs != null && (!Number.isFinite(r.durationMs) || r.durationMs < 0)) problems.push(`${r.build}/${r.taskId}: durationMs must be >= 0`);
  }
  for (const build of EXPERIMENT_BUILDS) {
    for (const taskId of expectedIds) {
      if (!rows.some((r) => r && r.build === build && r.taskId === taskId)) problems.push(`missing result: ${build}/${taskId}`);
    }
  }
  if (problems.length) return { ok: false, problems: problems.slice(0, 20) };

  const builds: BuildSummary[] = EXPERIMENT_BUILDS.map((build) => {
    const own = rows.filter((r) => r.build === build);
    const passed = own.filter((r) => r.outcome === 'pass').length;
    const cost = own.reduce((s, r) => s + (Number(r.costUsd) || 0), 0);
    const dur = own.reduce((s, r) => s + (Number(r.durationMs) || 0), 0);
    return {
      build,
      label: BUILD_LABELS[build],
      passed,
      total: own.length,
      passRate: Math.round((passed / own.length) * 1000) / 10,
      costUsd: Math.round(cost * 10000) / 10000,
      avgDurationMs: Math.round(dur / own.length),
    };
  });
  const hash = taskSetHash(tasks);
  const baselineId = createHash('sha256').update(`${hash}:${builds.map((b) => `${b.build}:${b.passed}/${b.total}:${b.costUsd}`).join(',')}`).digest('hex').slice(0, 16);
  return {
    ok: true,
    problems: [],
    baseline: {
      schema: EXPERIMENT_2026_SCHEMA,
      baselineId,
      taskSetHash: hash,
      taskIds: expectedIds,
      builds,
      publishedAt: now.toISOString(),
      totalTasks: expectedIds.length,
    },
  };
}

export interface BaselineCheck {
  comparable: boolean;
  problems: string[];
}

/** Verify a baseline is complete and uses the current fixed task set. */
export function verifyBaseline(baseline: Baseline, tasks: FixedTask[] = FIXED_TASKS): BaselineCheck {
  const problems: string[] = [];
  if (!baseline || baseline.schema !== EXPERIMENT_2026_SCHEMA) return { comparable: false, problems: ['unsupported baseline schema'] };
  const hash = taskSetHash(tasks);
  if (baseline.taskSetHash !== hash) problems.push('baseline task set hash does not match the fixed task set');
  const expectedIds = tasks.map((t) => t.id).sort();
  if (JSON.stringify([...(baseline.taskIds || [])].sort()) !== JSON.stringify(expectedIds)) problems.push('baseline task ids differ from the fixed task set');
  const builds = (baseline.builds || []).map((b) => b.build).sort();
  if (JSON.stringify(builds) !== JSON.stringify([...EXPERIMENT_BUILDS].sort())) problems.push('baseline must cover builds A, B, C, D and F');
  for (const b of baseline.builds || []) {
    if (b.total !== expectedIds.length) problems.push(`build ${b.build} has ${b.total} task(s), expected ${expectedIds.length}`);
    if (!(b.passRate >= 0 && b.passRate <= 100)) problems.push(`build ${b.build} passRate out of range`);
  }
  if (!/^[a-f0-9]{16}$/.test(String(baseline.baselineId || ''))) problems.push('baselineId must be a 16-char hex digest');
  return { comparable: problems.length === 0, problems };
}

export function experiment2026Config() {
  return {
    schema: EXPERIMENT_2026_SCHEMA,
    builds: EXPERIMENT_BUILDS.map((id) => ({ id, label: BUILD_LABELS[id] })),
    taskSetHash: taskSetHash(),
    tasks: FIXED_TASKS,
    rules: {
      fixedSet: 'the same task ids, categories and acceptance criteria for every build',
      evidence: 'every task result carries the MEASURED tag and an http(s) provenance URL',
      baseline: 'published only when all five builds report all six tasks; baselineId is deterministic',
      comparable: 'a baseline is comparable only when its taskSetHash and task ids match the fixed set',
    },
  };
}
