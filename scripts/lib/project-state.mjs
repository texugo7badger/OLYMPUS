/**
 * project-state.mjs — v0.2.14: one read-only inventory per project.
 *
 * The v0.2.13 friction audit found dirty worktrees, degraded campaigns and
 * stale supervisors with no single view. This module reads git status, the
 * dispatch plan, hop state, supervisor state and walk lock without writing
 * anything.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function olympusHome(env = process.env) {
  return env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

export function vaultRoot(env = process.env) {
  if (env.OLYMPUS_VAULT) return path.resolve(env.OLYMPUS_VAULT);
  if (env.OLYMPUS_VAULT_DIR) return path.resolve(env.OLYMPUS_VAULT_DIR);
  try {
    const raw = fs.readFileSync(path.join(olympusHome(env), 'vault-root.txt'), 'utf-8').trim();
    if (raw) return path.resolve(raw);
  } catch { /* default below */ }
  return path.join(os.homedir(), 'OLYMPUS-VAULT');
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return null; }
}

function pidAlive(pid) {
  if (!Number.isFinite(Number(pid)) || Number(pid) <= 0) return false;
  try { process.kill(Number(pid), 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

function gitInfo(laneRoot) {
  if (!fs.existsSync(path.join(laneRoot, '.git'))) return { repo: false };
  try {
    const opts = { cwd: laneRoot, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] };
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], opts).trim();
    const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], opts).trim();
    const rows = execFileSync('git', ['status', '--porcelain'], opts).split('\n').filter(Boolean);
    return {
      repo: true,
      branch,
      head,
      dirty: rows.filter((line) => !line.startsWith('??')).length,
      untracked: rows.filter((line) => line.startsWith('??')).length,
    };
  } catch (error) {
    return { repo: true, error: String(error?.message || error).slice(0, 160) };
  }
}

export function inspectProject(slug, laneRoot, { home = olympusHome() } = {}) {
  const plan = readJson(path.join(laneRoot, 'dispatch-plan.json'));
  const next = fs.existsSync(path.join(laneRoot, 'dispatch-plan.next.json'));
  const hop = readJson(path.join(laneRoot, '.olympus-hop-state.json'));
  const sup = readJson(path.join(home, 'supervisor', `${slug}.json`));
  const lock = readJson(path.join(laneRoot, '.olympus-walk.lock'));
  const hops = Array.isArray(plan?.hops) ? plan.hops.map((h) => String(h?.id ?? '')).filter(Boolean) : [];
  const completed = Array.isArray(hop?.completed) ? hop.completed.map(String).filter((id) => hops.includes(id)) : [];
  return {
    slug,
    laneRoot,
    git: gitInfo(laneRoot),
    plan: { hops: hops.length, next, generation: plan?.generation ?? null },
    hopState: hop ? {
      generation: hop.generation ?? null,
      completed: completed.length,
      total: hops.length,
      parked: hop.parked?.hopId ?? null,
      inFlight: Array.isArray(hop.inFlight) ? hop.inFlight.length : 0,
      updatedAt: hop.updatedAt ?? null,
    } : null,
    supervisor: sup ? {
      status: sup.status ?? null,
      pid: sup.pid ?? null,
      alive: sup.status === 'running' && pidAlive(sup.pid),
      outcome: sup.outcome ?? null,
    } : null,
    lock: lock?.pid ? { pid: lock.pid, alive: pidAlive(lock.pid) } : null,
  };
}

export function listProjectStates({ vault = vaultRoot(), home = olympusHome() } = {}) {
  const projectsDir = path.join(vault, '02_Projects');
  let entries = [];
  try { entries = fs.readdirSync(projectsDir, { withFileTypes: true }); } catch { return []; }
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => inspectProject(entry.name, path.join(projectsDir, entry.name), { home }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

/** v0.2.14 — one-line health counts for the read-only inventory. */
export function summarizeProjectStates(rows) {
  const list = Array.isArray(rows) ? rows : [];
  return {
    total: list.length,
    dirty: list.filter((row) => row.git?.repo && ((row.git.dirty ?? 0) > 0 || (row.git.untracked ?? 0) > 0)).length,
    noGit: list.filter((row) => !row.git?.repo).length,
    staleSupervisors: list.filter((row) => row.supervisor?.status === 'running' && !row.supervisor.alive).length,
    parked: list.filter((row) => Boolean(row.hopState?.parked)).length,
    withNext: list.filter((row) => Boolean(row.plan?.next)).length,
    withPendingHops: list.filter((row) => row.hopState && row.hopState.completed < row.hopState.total).length,
  };
}

export function formatProjectStates(rows) {
  if (!rows.length) return '(no projects)';
  return rows.map((row) => {
    const git = row.git?.repo
      ? (row.git.error ? `git error` : `git ${row.git.branch}@${row.git.head} dirty=${row.git.dirty} untracked=${row.git.untracked}`)
      : 'no-git';
    const hops = row.hopState
      ? `hops ${row.hopState.completed}/${row.hopState.total} gen=${row.hopState.generation ?? '—'}${row.hopState.parked ? ` parked=${row.hopState.parked}` : ''}${row.hopState.inFlight ? ` inFlight=${row.hopState.inFlight}` : ''}`
      : `plan ${row.plan.hops} hop(s)`;
    const next = row.plan.next ? ' next=yes' : '';
    const sup = row.supervisor
      ? `supervisor ${row.supervisor.status}/${row.supervisor.alive ? 'alive' : 'dead'}${row.supervisor.status === 'running' && !row.supervisor.alive ? ' STALE' : ''}`
      : 'supervisor none';
    const lock = row.lock ? `lock pid=${row.lock.pid}/${row.lock.alive ? 'alive' : 'dead'}` : 'lock none';
    return `${row.slug} · ${git} · ${hops}${next} · ${sup} · ${lock}`;
  }).join('\n');
}
