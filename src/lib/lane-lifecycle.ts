/**
 * lane-lifecycle.ts — v0.1.27: idle lanes sleep, active lanes stay warm.
 *
 * A lane is a project's runtime: the per-project `opencode serve` used by the
 * hop runtime and (optionally) the project's preview server. Multi-project
 * work used to leave every lane warm forever, which costs RAM and keeps CPU
 * caches hot long after the user moved on.
 *
 * The lifecycle is deliberately conservative:
 *   - a lane with a RUNNING turn is never touched (`activeTurns > 0`);
 *   - a lane whose walk supervisor is alive is never touched (a hop between
 *     turns still owns the campaign);
 *   - the ACTIVE project gets a long grace (default 10 min);
 *   - background lanes sleep after a short grace (default 2 min);
 *   - the warm-lane cap retires the oldest idle background lane first;
 *   - a sleeping lane wakes on demand — `ensureHopServer` respawns it, so the
 *     user only pays a cold start when they actually return.
 *
 * Config lives in ~/.olympus/lane-lifecycle.json (0600) and can be overridden
 * per field with OLYMPUS_LANE_* env vars.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface LaneLifecycleConfig {
  /** Master switch. Off = the pre-v0.1.27 behavior (idle kill only). */
  enabled: boolean;
  /** Idle grace for a background project's warm lane server. */
  backgroundIdleMs: number;
  /** Longer grace for the project the user is looking at. */
  activeIdleMs: number;
  /** How many lane servers may stay warm at once. */
  maxWarmLanes: number;
  /** Stop a background project's preview after this much inactivity. */
  previewIdleMs: number;
  /** Stop idle preview servers at all (some users keep them for screenshots). */
  stopPreviewWhenIdle: boolean;
  updatedAt: string;
}

const HOME = () => process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const FILE = () => path.join(HOME(), 'lane-lifecycle.json');

const DEFAULTS: Omit<LaneLifecycleConfig, 'updatedAt'> = {
  enabled: true,
  backgroundIdleMs: 2 * 60_000,
  activeIdleMs: 10 * 60_000,
  maxWarmLanes: 2,
  previewIdleMs: 15 * 60_000,
  stopPreviewWhenIdle: true,
};

function envMs(name: string): number | undefined {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw >= 0 ? raw : undefined;
}

function envBool(name: string): boolean | undefined {
  const raw = String(process.env[name] ?? '').trim().toLowerCase();
  if (raw === '1' || raw === 'true' || raw === 'on') return true;
  if (raw === '0' || raw === 'false' || raw === 'off') return false;
  return undefined;
}

function clampInt(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.floor(n)));
}

/** Read the config, applying env overrides on top of the file + defaults. */
export function readLaneLifecycle(): LaneLifecycleConfig {
  let raw: any = {};
  try { raw = JSON.parse(fs.readFileSync(FILE(), 'utf-8')); } catch { /* defaults */ }
  const pickMs = (value: unknown, fallback: number, envName: string): number => {
    const env = envMs(envName);
    if (env !== undefined) return env;
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : fallback;
  };
  return {
    enabled: envBool('OLYMPUS_LANE_LIFECYCLE') ?? (raw?.enabled !== false),
    backgroundIdleMs: pickMs(raw?.backgroundIdleMs, DEFAULTS.backgroundIdleMs, 'OLYMPUS_LANE_IDLE_MS'),
    activeIdleMs: pickMs(raw?.activeIdleMs, DEFAULTS.activeIdleMs, 'OLYMPUS_LANE_ACTIVE_IDLE_MS'),
    maxWarmLanes: clampInt(
      envMs('OLYMPUS_LANE_MAX_WARM') ?? (Number.isFinite(Number(raw?.maxWarmLanes)) ? Number(raw.maxWarmLanes) : DEFAULTS.maxWarmLanes),
      1,
      8,
    ),
    previewIdleMs: pickMs(raw?.previewIdleMs, DEFAULTS.previewIdleMs, 'OLYMPUS_PREVIEW_IDLE_MS'),
    stopPreviewWhenIdle: envBool('OLYMPUS_PREVIEW_IDLE_STOP') ?? (raw?.stopPreviewWhenIdle !== false),
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
  };
}

export function writeLaneLifecycle(patch: Partial<LaneLifecycleConfig>): LaneLifecycleConfig {
  const current = readLaneLifecycle();
  const next: LaneLifecycleConfig = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    backgroundIdleMs: Number.isFinite(patch.backgroundIdleMs as number) ? clampInt(Number(patch.backgroundIdleMs), 0, 24 * 3600_000) : current.backgroundIdleMs,
    activeIdleMs: Number.isFinite(patch.activeIdleMs as number) ? clampInt(Number(patch.activeIdleMs), 0, 24 * 3600_000) : current.activeIdleMs,
    maxWarmLanes: Number.isFinite(patch.maxWarmLanes as number) ? clampInt(Number(patch.maxWarmLanes), 1, 8) : current.maxWarmLanes,
    previewIdleMs: Number.isFinite(patch.previewIdleMs as number) ? clampInt(Number(patch.previewIdleMs), 0, 24 * 3600_000) : current.previewIdleMs,
    stopPreviewWhenIdle: typeof patch.stopPreviewWhenIdle === 'boolean' ? patch.stopPreviewWhenIdle : current.stopPreviewWhenIdle,
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  return next;
}

/** The project the user is looking at, or null on a cold start. */
export function activeProjectSlug(): string | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(HOME(), 'active-project.json'), 'utf-8'));
    const slug = String(raw?.slug ?? '').trim();
    return /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug) ? slug : null;
  } catch {
    return null;
  }
}

/** The idle grace a lane gets, based on whether it is the active project. */
export function laneIdleGraceMs(slug: string | null | undefined, activeSlug: string | null, cfg: LaneLifecycleConfig = readLaneLifecycle()): number {
  return slug && activeSlug && slug === activeSlug ? cfg.activeIdleMs : cfg.backgroundIdleMs;
}

export interface LaneReapEntry {
  lane: string;
  activeTurns?: number;
  lastUsed?: string;
  startedAt: string;
}

export interface LaneReapDecision {
  sleep: boolean;
  reason: string;
  idleMs: number;
  graceMs: number;
}

/**
 * Pure decision used by the sweeper and by tests.
 *
 * `warmCount` is the number of warm lane servers INCLUDING this one. A lane
 * above the cap is retired after a short 30s grace so a just-started sibling
 * is not killed before its first turn.
 */
export function shouldSleepLane(
  entry: LaneReapEntry,
  now: number,
  opts: {
    alive: boolean;
    activeSlug: string | null;
    warmCount: number;
    config?: LaneLifecycleConfig;
  },
): LaneReapDecision {
  const cfg = opts.config ?? readLaneLifecycle();
  const slug = path.basename(String(entry.lane || ''));
  const last = Date.parse(String(entry.lastUsed ?? entry.startedAt ?? ''));
  const idleMs = Number.isFinite(last) ? Math.max(0, now - last) : Number.POSITIVE_INFINITY;
  const graceMs = laneIdleGraceMs(slug, opts.activeSlug, cfg);
  if (!cfg.enabled) return { sleep: false, reason: 'disabled', idleMs, graceMs };
  if (!opts.alive) return { sleep: false, reason: 'already-dead', idleMs, graceMs };
  if ((entry.activeTurns ?? 0) > 0) return { sleep: false, reason: 'turn-running', idleMs, graceMs };
  if (opts.warmCount > cfg.maxWarmLanes && slug !== opts.activeSlug) {
    return { sleep: idleMs > 30_000, reason: idleMs > 30_000 ? 'warm-cap' : 'warm-cap-grace', idleMs, graceMs };
  }
  if (idleMs > graceMs) {
    return { sleep: true, reason: slug === opts.activeSlug ? 'active-idle' : 'background-idle', idleMs, graceMs };
  }
  return { sleep: false, reason: 'warm', idleMs, graceMs };
}

/** True when a hop supervisor is alive for this project (a walk owns the lane). */
export async function isWalkRunning(slug: string): Promise<boolean> {
  if (!slug) return false;
  try {
    const { readSupervisor } = await import('./hop-runtime/supervisor');
    const view = readSupervisor(slug);
    return Boolean(view?.alive);
  } catch {
    return false;
  }
}

export interface PreviewReapResult {
  slug: string;
  reason: string;
  stopped: boolean;
  error?: string;
}

let previewSweepRunning = false;

/**
 * Stop idle background previews. The active project, a running walk, and a
 * server with a live probe are never touched.
 *
 * This is intentionally best-effort: a preview that refuses to stop is left
 * alone (the next sweep retries), never forced. A slow `list()` probe must
 * not stack sweeps, so a second call returns immediately while one is active.
 */
export async function reapIdlePreviews(now = Date.now()): Promise<PreviewReapResult[]> {
  const cfg = readLaneLifecycle();
  if (!cfg.enabled || !cfg.stopPreviewWhenIdle) return [];
  if (previewSweepRunning) return [];
  previewSweepRunning = true;
  try {
    const active = activeProjectSlug();
    let list: Array<{ slug: string; running: boolean; startedAt: string | null; pid: number | null }> = [];
    try {
      const mod = await import('./dev-server-manager');
      list = await mod.list();
    } catch {
      return [];
    }
    const out: PreviewReapResult[] = [];
  for (const server of list) {
    if (!server.running || !server.pid) continue;
    if (active && server.slug === active) continue;
    if (await isWalkRunning(server.slug)) continue;
    // `lastProbe` is OUR OWN sweep probe — using it would reset the idle
    // clock every minute and the preview would never sleep. User activity is
    // the project's `last_active` (tab switch/prompt) plus the spawn time.
    let last = Date.parse(String(server.startedAt ?? ''));
    try {
      const { getProject } = await import('./project-context');
      const project = getProject(server.slug);
      const used = Date.parse(String(project?.last_active ?? ''));
      if (Number.isFinite(used)) last = Math.max(last, used);
    } catch { /* startedAt is the fallback */ }
    if (!Number.isFinite(last)) last = now;
    if (now - last <= cfg.previewIdleMs) continue;
    try {
      const mod = await import('./dev-server-manager');
      const res = await mod.stop(server.slug, 3_000);
      out.push({ slug: server.slug, reason: 'preview-idle', stopped: Boolean(res.ok), ...(res.error ? { error: res.error } : {}) });
    } catch (e: any) {
      out.push({ slug: server.slug, reason: 'preview-idle', stopped: false, error: e?.message || String(e) });
    }
  }
  return out;
  } finally {
    previewSweepRunning = false;
  }
}
