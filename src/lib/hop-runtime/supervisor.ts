/**
 * supervisor.ts — v0.0.73: the walk survives the app (detached supervisor).
 *
 * THE SPECIMEN: every campaign walked inside the Next server process. When
 * the server died — a rebuild, a crash, the user closing the window — the
 * walker died with it mid-hop. The disk carried the campaign (state, plan,
 * telemetry), but nothing brought the walk back, and the user saw a campaign
 * frozen at "in flight" with no process behind it.
 *
 * The supervisor is a DETACHED process per lane:
 *
 *   - `startDetachedWalk()` spawns `tsx scripts/walk-lane.ts` with its own
 *     session (detached), its own log (`~/.olympus/supervisor/<slug>.log`)
 *     and its own state (`~/.olympus/supervisor/<slug>.json`);
 *   - the runner takes the lane lock (one campaign per lane, unchanged),
 *     walks the plan and marks the state finished/failed;
 *   - the app only READS the state and the hop telemetry — killing the app
 *     does not kill the walk;
 *   - `resumeOrphanedSupervisors()` runs at boot: a state marked running
 *     whose pid is dead is resumed once (bounded), with the reason written.
 *
 * The walker itself is unchanged; this is the process boundary it was
 * missing. No new surface, no new tokens.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { killProcessGroup } from '../process-group';
import { isPaused, pauseReason } from '../atlas-pause';
import { heavyWorkBlocked, serialHost } from '../memory-pressure';
import { bootIdOf, liveWalkLocks, readWalkLock } from './walk-lock';
import { findOlympusRoot } from '../opencode-spawn';
import { loadHopState } from './hop-state';
import { readHibernationPlan } from '../hibernation';
import { computeProjectLimit } from '../project-limit';
import { readMultiProject } from '../multi-project';
import { spendGuardBlockForProject } from '../spend-guard';
import { budgetGuardBlock } from '../budget-guard';
import { effectiveProjectStrategy } from '../project-strategies';

export interface SupervisorState {
  slug: string;
  laneRoot: string;
  pid: number;
  bootId: string;
  startedAt: string;
  logFile: string;
  /** Resume the walk once if this process dies (the crash contract). */
  autoResume: boolean;
  status: 'running' | 'finished' | 'failed';
  finishedAt?: string;
  /** The runner's honest last word: walked/parked/summary. */
  outcome?: string;
  /** How many times a resume was attempted for this lane (bounded). */
  resumeAttempts?: number;
}

export interface SupervisorView {
  state: SupervisorState | null;
  alive: boolean;
  ageMs: number;
}

// v0.0.92 — a long autonomous window survives more than two crashes. The
// recovery ledger is scoped per campaign, so this is the crash budget, not a
// lifetime park budget; the plan's `until` is the real wall.
const MAX_RESUME_ATTEMPTS = 8;

function homeDir(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

export function supervisorDir(): string {
  return path.join(homeDir(), 'supervisor');
}

export function supervisorStatePath(slug: string): string {
  return path.join(supervisorDir(), `${slug.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`);
}

export function supervisorLogPath(slug: string): string {
  return path.join(supervisorDir(), `${slug.replace(/[^a-zA-Z0-9._-]/g, '_')}.log`);
}

/** v0.0.98-9.1 — the user's explicit "keep this campaign walking" opt-in.
 *  Read directly (the warden imports this module; a reverse import would
 *  create a cycle). A stale `autoResume: true` is NOT permission. */
function hasExplicitOptIn(slug: string): boolean {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(homeDir(), 'atlas-optin.json'), 'utf-8'));
    return Boolean(raw?.[slug]);
  } catch { return false; }
}

function pidAlive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e: any) { return e?.code === 'EPERM'; }
}

function readState(slug: string): SupervisorState | null {
  try {
    return JSON.parse(fs.readFileSync(supervisorStatePath(slug), 'utf-8')) as SupervisorState;
  } catch { return null; }
}

/** Read one supervisor. `alive` requires the pid AND the same boot. */
export function readSupervisor(slug: string): SupervisorView {
  const state = readState(slug);
  if (!state) return { state: null, alive: false, ageMs: 0 };
  let ageMs = 0;
  try { ageMs = Date.now() - fs.statSync(supervisorStatePath(slug)).mtimeMs; } catch { /* gone */ }
  const sameBoot = state.bootId === bootIdOf();
  return { state, alive: state.status === 'running' && sameBoot && pidAlive(state.pid), ageMs };
}

/**
 * v0.2.14 — reconcile a state that claims `running` while its pid is gone.
 * The UI must never render a dead walker as running: the state becomes
 * `failed` with the dead pid named, once, and the returned view reflects it.
 * A live supervisor (pid + same boot) is never touched.
 */
export function reconcileSupervisor(slug: string): SupervisorView {
  const view = readSupervisor(slug);
  if (!view.state || view.state.status !== 'running' || view.alive) return view;
  const state = markSupervisor(slug, {
    status: 'failed',
    finishedAt: new Date().toISOString(),
    outcome: `stale supervisor: pid ${view.state.pid} is not alive`,
  });
  return { ...view, state: state ?? view.state };
}

/** Every supervisor on disk, newest first. */
export function listSupervisors(): SupervisorView[] {
  let files: string[] = [];
  try { files = fs.readdirSync(supervisorDir()).filter((f) => f.endsWith('.json')); } catch { return []; }
  const out: SupervisorView[] = [];
  for (const file of files) {
    const slug = file.replace(/\.json$/, '');
    const view = readSupervisor(slug);
    if (view.state) out.push(view);
  }
  return out.sort((a, b) => String(b.state?.startedAt).localeCompare(String(a.state?.startedAt)));
}

export function markSupervisor(slug: string, patch: Partial<SupervisorState>): SupervisorState | null {
  const current = readState(slug);
  if (!current) return null;
  const next = { ...current, ...patch };
  try {
    fs.mkdirSync(supervisorDir(), { recursive: true });
    fs.writeFileSync(supervisorStatePath(slug), JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  } catch { return null; }
  return next;
}

export interface StartResult {
  ok: boolean;
  pid?: number;
  logFile?: string;
  reason?: string;
}

/**
 * Spawn the detached runner for a lane. Idempotent: a live supervisor for the
 * same slug is returned as `already-running`, never duplicated (the lane lock
 * would refuse the second walk anyway — this fails earlier and cheaper).
 */
interface WalkStartOptions {
  turnId?: string;
  slug: string;
  laneRoot: string;
  autoResume?: boolean;
  /** v0.0.85 — the boot auto-resume keeps the quarantine; a human start
   *  retries the parked hops (the docs' contract). */
  keepQuarantine?: boolean;
  /** v0.0.84 edit — retry ONLY the last parked hop (overnight/boot). */
  retryParkedHop?: boolean;
  /** v0.0.98 — retry these quarantined dependencies (the real parks behind
   *  a blocked gate), never the blocked gate itself. */
  retryHopIds?: string[];
  /** v0.1.26 — explicit user Start clears a pause; an automatic resume does not. */
  resume?: boolean;
}

export function checkWalkStart(opts: WalkStartOptions): StartResult {
  // v0.1.26 — a paused project never auto-starts. Only an explicit Resume
  // (clearPaused + resume:true) may start a new walk.
  if (isPaused(opts.slug) && opts.resume !== true) {
    return { ok: false, reason: `paused-by-user: ${pauseReason(opts.slug) ?? 'paused'}` };
  }
  if (!fs.existsSync(opts.laneRoot)) {
    return { ok: false, reason: 'project-directory-unavailable' };
  }
  const existing = readSupervisor(opts.slug);
  if (existing.alive) return { ok: false, reason: 'already-running', pid: existing.state?.pid, logFile: existing.state?.logFile };
  // v0.0.84 edit — THE LANE LOCK IS THE TRUTH, not the supervisor file. A
  // detached walk survives an app restart, so its supervisor state can be
  // stale/clobbered while the lock is live. Starting a duplicate spawned a
  // walker that found the lock, exited no-walk, and overwrote the REAL state
  // with failed (the mobile "resume" that lost the campaign).
  const laneLock = readWalkLock(opts.laneRoot);
  if (laneLock.holder && laneLock.alive) {
    return { ok: false, reason: 'already-running', pid: laneLock.holder.pid, logFile: existing.state?.logFile };
  }

  // v0.1.28 — the spend guard is checked BEFORE the project ceiling. A GO
  // campaign cannot start/resume while the provider window or the forward
  // allowance is over its hard line; local/free lanes bypass it. The user can
  // start a time-boxed trial to explore a richer strategy within the caps.
  const projectStrategy = effectiveProjectStrategy(opts.slug).strategy;
  const budgetBlock = budgetGuardBlock(projectStrategy, opts.slug);
  if (budgetBlock) return { ok: false, reason: budgetBlock };
  const spendBlock = spendGuardBlockForProject(opts.slug);
  if (spendBlock) return { ok: false, reason: spendBlock };

  // v0.1.27 — the smart project limit: the MINIMUM of the user's hardware
  // and the GO quota. Existing campaigns (a plan or supervisor state) may
  // always resume; only a brand-new campaign must fit the ceiling. This is
  // what keeps three overnight projects alive while a fourth cannot start
  // on a machine/account that is already at its honest limit.
  const hasExistingCampaign = fs.existsSync(path.join(opts.laneRoot, 'dispatch-plan.json'))
    || fs.existsSync(supervisorStatePath(opts.slug));
  // v0.1.40 — the manual mode is the user's explicit release. The old
  // project-limit check is advisory there; only the resource floor can still
  // refuse, and the start path reports it honestly.
  const multi = readMultiProject();
  if (heavyWorkBlocked()) return { ok: false, reason: 'memory-pressure: wait for free RAM and swap' };
  if (serialHost() && (listSupervisors().some(v => v.alive && v.state?.slug !== opts.slug)
    || liveWalkLocks(process.env.OLYMPUS_VAULT || path.dirname(path.dirname(opts.laneRoot))).length > 0)) {
    return { ok: false, reason: 'project-limit: another campaign is running' };
  }
  if (!hasExistingCampaign && multi.mode !== 'manual') {
    const activeWalks = listSupervisors().filter((v) => v.alive && v.state?.slug !== opts.slug).length;
    const limit = computeProjectLimit(activeWalks, { multi });
    if (limit.blocked || activeWalks >= limit.maxConcurrentWalks) {
      return { ok: false, reason: `project-limit: ${limit.reason}` };
    }
  }

  return { ok: true };
}

export interface WalkerLaunch {
  ok: true;
  command: string;
  prefix: string[];
  runner: string;
}
export type WalkerLaunchResult = WalkerLaunch | { ok: false; reason: string };

/**
 * v0.2.10 — packaged apps prefer the esbuild-bundled walker and need no tsx
 * or TypeScript sources at runtime. Source checkouts keep the tsx path.
 */
export function resolveWalkerLaunch(root: string): WalkerLaunchResult {
  const bundled = path.join(root, 'scripts', 'walk-lane.cjs');
  if (fs.existsSync(bundled)) {
    return { ok: true, command: process.execPath, prefix: [], runner: bundled };
  }
  const runner = path.join(root, 'scripts', 'walk-lane.ts');
  if (!fs.existsSync(runner)) return { ok: false, reason: `runner not found: ${runner}` };
  const tsx = path.join(root, 'node_modules', '.bin', 'tsx');
  const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (fs.existsSync(tsx)) return { ok: true, command: tsx, prefix: [], runner };
  if (fs.existsSync(tsxCli)) return { ok: true, command: process.execPath, prefix: [tsxCli], runner };
  return { ok: false, reason: `tsx not found: ${tsx}` };
}

export function startDetachedWalk(opts: WalkStartOptions): StartResult {
  const admission = checkWalkStart(opts);
  if (!admission.ok) return admission;
  const root = findOlympusRoot();
  const launch = resolveWalkerLaunch(root);
  if (!launch.ok) return { ok: false, reason: launch.reason };

  fs.mkdirSync(supervisorDir(), { recursive: true });
  const logFile = supervisorLogPath(opts.slug);
  const fd = fs.openSync(logFile, 'a');
  let child;
  try {
    const command = launch.command;
    const args = [
      ...launch.prefix,
      launch.runner, '--lane', opts.laneRoot, '--slug', opts.slug,
      ...(opts.keepQuarantine ? ['--keep-quarantine'] : []),
      ...(opts.retryParkedHop ? ['--retry-parked'] : []),
      ...(opts.retryHopIds?.length ? ['--retry-hops', opts.retryHopIds.join(',')] : []),
    ];
    child = spawn(command, args, {
      cwd: root,
      detached: true,
      stdio: ['ignore', fd, fd],
      env: { ...process.env, OLYMPUS_DETACHED_WALK: '1', OLYMPUS_VISIBLE_TURN: opts.turnId },
    });
  } catch (e: any) {
    try { fs.closeSync(fd); } catch { /* gone */ }
    return { ok: false, reason: e?.message || String(e) };
  } finally {
    try { fs.closeSync(fd); } catch { /* the child owns the duplicate */ }
  }
  if (!child.pid) return { ok: false, reason: 'spawn returned no pid' };
  child.unref();

  const state: SupervisorState = {
    slug: opts.slug,
    laneRoot: opts.laneRoot,
    pid: child.pid,
    bootId: bootIdOf(),
    startedAt: new Date().toISOString(),
    logFile,
    // v0.0.81 — ASK, don't auto-continue. A restart is a decision point:
    // the state says `interrupted` and the UI offers resume; only an explicit
    // `autoResume: true` (a user choice) adopts the lane on boot.
    autoResume: opts.autoResume === true,
    status: 'running',
    resumeAttempts: 0,
  };
  fs.writeFileSync(supervisorStatePath(opts.slug), JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  return { ok: true, pid: child.pid, logFile };
}

/** Stop a detached walk (SIGTERM, then the state says why). */
export function stopSupervisor(slug: string, reason = 'stopped by the user'): { ok: boolean; reason?: string } {
  const view = readSupervisor(slug);
  if (!view.state) return { ok: false, reason: 'no supervisor for this lane' };
  if (!view.alive) {
    markSupervisor(slug, { status: 'failed', finishedAt: new Date().toISOString(), outcome: reason });
    return { ok: true };
  }
  // v0.1.26 — kill the WHOLE process group, not just the supervisor pid. A
  // detached walker owns its children; signaling only the leader left the
  // hop (and its model spend) alive. The lane lock is the second truth: a
  // stale supervisor file may point at a dead pid while the real walker runs.
  const pids = new Set<number>([view.state.pid]);
  try {
    const lock = readWalkLock(view.state.laneRoot);
    if (lock.holder?.pid && lock.holder.pid !== view.state.pid) pids.add(lock.holder.pid);
  } catch { /* the state pid is still the primary target */ }
  for (const pid of pids) {
    if (!killProcessGroup(pid, 'SIGTERM')) {
      try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
    }
  }
  // Escalate after the grace period; unref so a CLI stop never waits.
  const escalate = setTimeout(() => {
    for (const pid of pids) killProcessGroup(pid, 'SIGKILL');
  }, 4_000);
  escalate.unref?.();
  markSupervisor(slug, { status: 'failed', finishedAt: new Date().toISOString(), outcome: reason });
  return { ok: true };
}

/**
 * Boot adoption: a state says `running` but the process is gone (the app or
 * the machine died). Resume it once — bounded — with the reason on disk.
 * Only lanes that opted into `autoResume` are touched; a lane the user
 * stopped on purpose says `failed` and is never resumed.
 */
export function resumeOrphanedSupervisors(): Array<{ slug: string; resumed: boolean; reason: string }> {
  const out: Array<{ slug: string; resumed: boolean; reason: string }> = [];
  for (const view of listSupervisors()) {
    const state = view.state;
    if (!state) continue;
    if (isPaused(state.slug)) {
      out.push({ slug: state.slug, resumed: false, reason: 'paused-by-user' });
      continue;
    }
    // v0.0.84 edit — a parked walk that finished before hibernate/boot is not
    // an orphan `running` process; the old adoption skipped it, so waking the
    // app left the campaign parked forever. If the user's hibernate plan says
    // autoResume, retry ONLY the last park (bounded), keeping older quarantine.
    if (state.status === 'finished' && !view.alive) {
      const plan = readHibernationPlan();
      if (!plan?.autoResume && !hasExplicitOptIn(state.slug)) {
        out.push({ slug: state.slug, resumed: false, reason: 'autoResume is off (window expired and no explicit opt-in)' });
        continue;
      }
      let parked: string | null = null;
      try { parked = loadHopState(state.laneRoot)?.parked?.hopId ?? null; } catch { /* no state */ }
      if (!parked) { out.push({ slug: state.slug, resumed: false, reason: 'finished with no parked hop' }); continue; }
      const attempts = Number(state.resumeAttempts) || 0;
      if (attempts >= MAX_RESUME_ATTEMPTS) {
        markSupervisor(state.slug, { status: 'failed', finishedAt: new Date().toISOString(), outcome: `parked resume budget exhausted (${attempts}/${MAX_RESUME_ATTEMPTS})` });
        out.push({ slug: state.slug, resumed: false, reason: 'parked resume budget exhausted' });
        continue;
      }
      const started = startDetachedWalk({ slug: state.slug, laneRoot: state.laneRoot, autoResume: true, keepQuarantine: true, retryParkedHop: true });
      if (started.ok) {
        markSupervisor(state.slug, { resumeAttempts: attempts + 1, startedAt: new Date().toISOString(), outcome: `resumed parked hop '${parked}' after boot (attempt ${attempts + 1}/${MAX_RESUME_ATTEMPTS})` });
        out.push({ slug: state.slug, resumed: true, reason: `parked ${parked} · pid ${started.pid}` });
      } else {
        out.push({ slug: state.slug, resumed: false, reason: started.reason || 'parked spawn failed' });
      }
      continue;
    }
    if (state.status !== 'running' || view.alive) continue;
    if (!state.autoResume) { out.push({ slug: state.slug, resumed: false, reason: 'autoResume is off' }); continue; }
    // v0.0.98-9.1 — a crash inside an EXPIRED window is not permission to
    // start another walk. The window or the user's explicit opt-in must say so.
    if (!readHibernationPlan()?.autoResume && !hasExplicitOptIn(state.slug)) {
      out.push({ slug: state.slug, resumed: false, reason: 'resume window expired (no hibernation plan, no explicit opt-in)' });
      continue;
    }
    const attempts = Number(state.resumeAttempts) || 0;
    if (attempts >= MAX_RESUME_ATTEMPTS) {
      markSupervisor(state.slug, { status: 'failed', finishedAt: new Date().toISOString(), outcome: `resume budget exhausted (${attempts}/${MAX_RESUME_ATTEMPTS})` });
      out.push({ slug: state.slug, resumed: false, reason: 'resume budget exhausted' });
      continue;
    }
    const started = startDetachedWalk({ slug: state.slug, laneRoot: state.laneRoot, autoResume: true, keepQuarantine: true });
    if (started.ok) {
      markSupervisor(state.slug, { resumeAttempts: attempts + 1, startedAt: new Date().toISOString(), outcome: `resumed after the process died (attempt ${attempts + 1}/${MAX_RESUME_ATTEMPTS})` });
      out.push({ slug: state.slug, resumed: true, reason: `pid ${started.pid}` });
    } else {
      out.push({ slug: state.slug, resumed: false, reason: started.reason || 'spawn failed' });
    }
  }
  return out;
}
