/**
 * resource-governor.ts — v0.0.39 (R39-01): admission control for the machine.
 *
 * OLYMPUS can spawn a chat server, a lane hop server, MCP fleets, a dev server
 * per project and a browser preview. Two campaigns plus a dev server on a
 * 16 GB laptop is how the app starts swapping. The governor reads the HOST's
 * own memory (not a guess), classifies the pressure and refuses a new heavy
 * workload when it would leave the machine below a safe floor.
 *
 * Read-only except for the explicit `reclaim` action in the route. Linux uses
 * /proc/meminfo + /proc/<pid>; other platforms fall back to os.freemem() and
 * skip the process census.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import os from 'node:os';
import fs from 'node:fs';

export type ResourceVerdict = 'green' | 'amber' | 'red';

export interface ResourceSnapshot {
  /** Wall-clock sample time (ISO). */
  at: string;
  totalMb: number;
  availableMb: number;
  usedPct: number;
  load1: number;
  cores: number;
  /** OLYMPUS-owned processes (electron/node/opencode/next) and their RSS. */
  processCount: number;
  olympusRssMb: number;
  verdict: ResourceVerdict;
  /** The honest reason when amber/red; null when green. */
  reason: string | null;
}

export interface Admission {
  ok: boolean;
  snapshot: ResourceSnapshot;
  /** Present when refused: the human sentence the UI shows. */
  reason?: string;
}

/** Below this much available memory, a new heavy spawn is refused.
 *  v0.0.85 — OLYMPUS_MEMORY_FLOOR_MB is the constrained-host escape hatch
 *  (the battery/CI runner shares RAM with a live preview). The default stays
 *  1200 MB; a real workstation keeps the guard. */
export const MEMORY_FLOOR_MB = (() => {
  const raw = Number(process.env.OLYMPUS_MEMORY_FLOOR_MB);
  return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 1200;
})();
/** At or above this used share, the machine is red even with free pages. */
const RED_USED_PCT = 94;
const AMBER_USED_PCT = 88;
const AMBER_AVAILABLE_MB = 2200;

function readMeminfo(): { totalMb: number; availableMb: number } | null {
  try {
    const text = fs.readFileSync('/proc/meminfo', 'utf-8');
    const total = Number((/^MemTotal:\s+(\d+)\s+kB/m.exec(text) ?? [])[1]);
    const avail = Number((/^MemAvailable:\s+(\d+)\s+kB/m.exec(text) ?? [])[1]);
    if (!Number.isFinite(total) || total <= 0) return null;
    return {
      totalMb: Math.round(total / 1024),
      availableMb: Number.isFinite(avail) && avail > 0 ? Math.round(avail / 1024) : Math.round(os.freemem() / 1024 / 1024),
    };
  } catch {
    return null;
  }
}

function isOlympusProcess(cmdline: string): boolean {
  return /(electron|opencode|next-server|olympus|node .*next|node .*runner)/i.test(cmdline);
}

/**
 * v0.1.38 — ASYNC CENSUS. The sync version read /proc for every process on
 * the Next event loop (2.29s for 546 bytes under load). This one uses
 * fs.promises with a bounded concurrency pool and never blocks a request.
 */
async function processCensusAsync(): Promise<{ count: number; rssMb: number }> {
  let entries: string[] = [];
  try {
    entries = await fs.promises.readdir('/proc');
  } catch {
    return { count: 0, rssMb: 0 };
  }
  const pids = entries.filter((entry) => /^\d+$/.test(entry));
  let count = 0;
  let rssKb = 0;
  const CONCURRENCY = 64;
  for (let i = 0; i < pids.length; i += CONCURRENCY) {
    const batch = pids.slice(i, i + CONCURRENCY);
    await Promise.all(batch.map(async (entry) => {
      try {
        const cmd = (await fs.promises.readFile(`/proc/${entry}/cmdline`, 'utf-8')).replace(/\0/g, ' ').trim();
        if (!cmd || !isOlympusProcess(cmd)) return;
        const status = await fs.promises.readFile(`/proc/${entry}/status`, 'utf-8');
        const rss = Number((/^VmRSS:\s+(\d+)\s+kB/m.exec(status) ?? [])[1]);
        count += 1;
        if (Number.isFinite(rss)) rssKb += rss;
      } catch { /* process vanished mid-census */ }
    }));
  }
  return { count, rssMb: Math.round(rssKb / 1024) };
}

let cached: { at: number; snapshot: ResourceSnapshot } | null = null;
let refreshPromise: Promise<ResourceSnapshot> | null = null;

function buildSnapshot(
  mem: { totalMb: number; availableMb: number },
  census: { count: number; rssMb: number },
): ResourceSnapshot {
  const usedPct = mem.totalMb > 0 ? Math.round(((mem.totalMb - mem.availableMb) / mem.totalMb) * 100) : 0;
  const load1 = os.loadavg()[0];
  const cores = Math.max(1, os.cpus().length);

  let verdict: ResourceVerdict = 'green';
  let reason: string | null = null;
  if (mem.availableMb < MEMORY_FLOOR_MB || usedPct >= RED_USED_PCT) {
    verdict = 'red';
    reason = mem.availableMb < MEMORY_FLOOR_MB
      ? `only ${mem.availableMb} MB available (floor ${MEMORY_FLOOR_MB} MB)`
      : `memory ${usedPct}% used (red at ${RED_USED_PCT}%)`;
  } else if (mem.availableMb < AMBER_AVAILABLE_MB || usedPct >= AMBER_USED_PCT) {
    verdict = 'amber';
    reason = `memory ${usedPct}% used, ${mem.availableMb} MB available`;
  }

  return {
    at: new Date().toISOString(),
    totalMb: mem.totalMb,
    availableMb: mem.availableMb,
    usedPct,
    load1: Math.round(load1 * 100) / 100,
    cores,
    processCount: census.count,
    olympusRssMb: census.rssMb,
    verdict,
    reason,
  };
}

function quickMemory(): { totalMb: number; availableMb: number } {
  return readMeminfo() ?? {
    totalMb: Math.round(os.totalmem() / 1024 / 1024),
    availableMb: Math.round(os.freemem() / 1024 / 1024),
  };
}

/** Refresh the cached snapshot; concurrent callers share one census. */
export async function refreshResourceCache(): Promise<ResourceSnapshot> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const mem = quickMemory();
    const census = await processCensusAsync();
    const snapshot = buildSnapshot(mem, census);
    cached = { at: Date.now(), snapshot };
    return snapshot;
  })().finally(() => { refreshPromise = null; });
  return refreshPromise;
}

/**
 * One bounded sample. Synchronous callers (admission, capacity) get the last
 * snapshot immediately; the async route gets the fresh one. A cold call
 * returns memory truth + a zero census and warms in the background — it
 * never blocks the event loop for seconds.
 */
export function sampleResources(opts: { cacheMs?: number } = {}): ResourceSnapshot {
  const cacheMs = opts.cacheMs ?? 10_000;
  const now = Date.now();
  if (cached && now - cached.at < cacheMs) return cached.snapshot;
  if (cached) {
    void refreshResourceCache().catch(() => { /* keep the last snapshot */ });
    return cached.snapshot;
  }
  const snapshot = buildSnapshot(quickMemory(), { count: 0, rssMb: 0 });
  cached = { at: now, snapshot };
  void refreshResourceCache().catch(() => { /* keep the quick snapshot */ });
  return snapshot;
}

/** Route-facing sample: awaits the async census (warm cache is instant). */
export async function sampleResourcesAsync(opts: { cacheMs?: number } = {}): Promise<ResourceSnapshot> {
  const cacheMs = opts.cacheMs ?? 10_000;
  const now = Date.now();
  if (cached && now - cached.at < cacheMs) return cached.snapshot;
  return refreshResourceCache();
}

/**
 * Admission control: may we add `estimatedMb` more? Refuses when the floor
 * would be crossed. The caller shows the snapshot in the refusal, so the
 * user sees the truth instead of a generic failure.
 */
export function admitWorkload(estimatedMb: number, kind = 'workload'): Admission {
  const snapshot = sampleResources();
  const projected = snapshot.availableMb - Math.max(0, estimatedMb);
  if (projected < MEMORY_FLOOR_MB) {
    return {
      ok: false,
      snapshot,
      reason: `refusing ${kind}: it needs ~${estimatedMb} MB and would leave ${Math.max(0, projected)} MB available (floor ${MEMORY_FLOOR_MB} MB; ${snapshot.usedPct}% used). Close a preview or run reclaim first.`,
    };
  }
  if (snapshot.verdict === 'red') {
    return {
      ok: false,
      snapshot,
      reason: `refusing ${kind}: the machine is under red memory pressure (${snapshot.reason}). Do not start another heavy process.`,
    };
  }
  return { ok: true, snapshot };
}

/** Test seam — the cache must not leak between assertions. */
export function resetResourceCache(): void {
  cached = null;
  refreshPromise = null;
}
