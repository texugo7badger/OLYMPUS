/**
 * warm-server.ts — a per-lane `opencode serve` for the hop runtime (#241).
 *
 * The old path spawned `opencode run` per hop (~1.1s cold start + a process
 * per hop). This module keeps ONE warm HTTP server per project lane:
 *
 *   - `POST /session` (v1) / `POST /api/session` (v2) creates a fresh session
 *     per hop (sessions are lanes; the disk carries the campaign);
 *   - `POST /session/:id/message` (v1) / `POST /api/session/:id/prompt` (v2)
 *     runs the turn;
 *   - `GET /event` (v1) / `GET /api/event` (v2) is watched for first-byte,
 *     rolling silence, errors and permission asks (auto-approved `once`);
 *   - the server is idle-killed after 2 minutes and on process exit.
 *
 * Every failure is NAMED; the transport wrapper falls back to spawn in
 * `auto` mode. No orphan `opencode serve` survives a campaign.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnOpencode } from '@/lib/opencode-spawn';
import { symlinkSync, mkdirSync as mkdirSyncFs, existsSync as existsSyncFs, statSync } from 'node:fs';
import { classifyDestructiveCommand } from '@/lib/destructive-guard';
import { suspendCovers } from '@/lib/power-suspend';
import {
  readLaneLifecycle,
  activeProjectSlug,
  shouldSleepLane,
  reapIdlePreviews,
  type LaneLifecycleConfig,
} from '@/lib/lane-lifecycle';
import { decideCeiling, hardCeilingMs } from './progress';

export interface WarmServerInfo {
  port: number;
  password: string;
  protocol: 'v1' | 'v2';
  child: ReturnType<typeof spawnOpencode>;
  laneRoot: string;
  lastUsed: number;
  /** Turns currently running on this server — the idle sweeper must not kill it. */
  activeTurns: number;
  logFile: string;
  /**
   * `opencode.json` mtime when this server was spawned. The server loads its
   * config ONCE; a lane rewrite (strategy change, new `<god>-hop` agents) left
   * a warm server that answered `Agent not found: "athena-hop"` for 13 minutes
   * (AIME r2/q1/r1, 2026-11-01) while the file on disk was correct.
   */
  configMtimeMs: number;
}

export class WarmTransportUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WarmTransportUnavailable';
  }
}

const SERVERS = new Map<string, WarmServerInfo>();
const IDLE_MS = 2 * 60_000;
const MAX_SERVER_AGE_MS = 2 * 60 * 60_000;
let sweeper: ReturnType<typeof setInterval> | null = null;
let exitHookInstalled = false;

/**
 * v0.0.31 (R31-03) — THE HOP-SERVER REGISTRY.
 *
 * Hop servers are spawned `detached` so a Next request cannot kill them
 * mid-hop. The cost: when the owning process dies (or the walk is abandoned),
 * the child survives forever with a full MCP fleet — the 2026-11-01 specimen
 * was a 57-minute-old `opencode serve` on :41741 holding 8 MCP servers.
 *
 * Every hop server registers `{pid, port, lane, appPid, startedAt}`; the app
 * reaps entries whose owner is dead, whose pid is gone, or that outlive the
 * hard age. The reaper verifies the target is an `opencode serve` before
 * killing (no pid-reuse accidents).
 */
interface HopServerRegistryEntry {
  pid: number;
  port: number;
  lane: string;
  appPid: number;
  startedAt: string;
  /** Last time the owner touched this server (ISO). Missing on legacy rows. */
  lastUsed?: string;
  /** Turns currently running on this server (0 = idle). */
  activeTurns?: number;
}

function hopRegistryPath(): string {
  return path.join(olympusHome(), 'hop-servers.json');
}

function readHopRegistry(): HopServerRegistryEntry[] {
  try {
    const raw = fs.readFileSync(hopRegistryPath(), 'utf-8');
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((e) => Number.isFinite(Number(e?.pid))) : [];
  } catch {
    return [];
  }
}

function writeHopRegistry(entries: HopServerRegistryEntry[]): void {
  try {
    fs.mkdirSync(olympusHome(), { recursive: true });
    fs.writeFileSync(hopRegistryPath(), JSON.stringify(entries, null, 2) + '\n', 'utf-8');
  } catch { /* diagnostics only — never kill a hop for a registry write */ }
}

function registerHopServer(info: WarmServerInfo): void {
  if (!info.child.pid) return;
  const entries = readHopRegistry().filter((e) => e.pid !== info.child.pid);
  entries.push({
    pid: info.child.pid,
    port: info.port,
    lane: info.laneRoot,
    appPid: process.pid,
    startedAt: new Date().toISOString(),
    lastUsed: new Date().toISOString(),
    activeTurns: 0,
  });
  writeHopRegistry(entries);
}

function unregisterHopServer(pid: number | undefined): void {
  if (!pid) return;
  writeHopRegistry(readHopRegistry().filter((e) => e.pid !== pid));
}

function isPidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

/** Linux-only cmdline guard against pid reuse; permissive elsewhere. */
function looksLikeOpencodeServe(pid: number): boolean {
  if (process.platform !== 'linux') return true;
  try {
    const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf-8');
    return /opencode/i.test(cmd) && /serve/i.test(cmd);
  } catch {
    return false;
  }
}

/**
 * Pure decision (test seam). A hop server is reaped when:
 *   - its pid is gone;
 *   - its owner is gone; or
 *   - it is IDLE (no active turn) for longer than the grace window, even if
 *     the owner is alive — the Next dev HMR can drop the in-memory SERVERS
 *     map and leave detached children behind (the 2026-11-01 3-orphan
 *     specimen: 27/13 minutes idle, ports 33553/46651).
 * A live pid that is NOT an opencode serve is never killed (pid reuse).
 */
export function shouldReapHopServer(
  entry: HopServerRegistryEntry,
  now: number,
  opts: { alive: (pid: number) => boolean; looksLikeServe: (pid: number) => boolean; idleGraceMs?: number },
): boolean {
  const idleGrace = opts.idleGraceMs ?? 5 * 60_000;
  if (!opts.alive(entry.pid)) return true;
  if (!opts.alive(entry.appPid)) return true;
  if ((entry.activeTurns ?? 0) > 0) return false;
  const last = Date.parse(entry.lastUsed ?? entry.startedAt);
  if (!Number.isFinite(last)) return true;
  if (now - last <= idleGrace) return false;
  return opts.looksLikeServe(entry.pid);
}

/** Kill the server AND its MCP children (the detached group). */
function killHopServerGroup(pid: number): void {
  try { process.kill(-pid, 'SIGTERM'); return; } catch { /* not a group */ }
  try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ }
}

/**
 * A live walk supervisor owns its lane across an APP restart. The hop server
 * is detached, so when the Next process is replaced its registry row names a
 * dead `appPid` — the old reaper killed the lane and cut a running hop. The
 * boot reaper now ADOPTS that server instead: same project, same campaign,
 * same in-flight turn, new owner pid.
 *
 * Boot-id checked so a machine reboot never adopts a reused pid.
 */
function walkSupervisorAlive(slug: string): boolean {
  try {
    const stateFile = path.join(olympusHome(), 'supervisor', `${slug}.json`);
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf-8'));
    if (state?.status !== 'running' || !Number.isFinite(Number(state?.pid))) return false;
    try {
      const boot = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf-8').trim();
      if (state.bootId && boot && state.bootId !== boot) return false;
    } catch { /* non-Linux: the pid check below is the fallback */ }
    process.kill(Number(state.pid), 0);
    return true;
  } catch {
    return false;
  }
}

/** Refresh lastUsed/activeTurns in the registry for one server. */
function touchHopServer(pid: number | undefined, patch: { activeTurns?: number } = {}): void {
  if (!pid) return;
  const entries = readHopRegistry();
  const entry = entries.find((e) => e.pid === pid);
  if (!entry) return;
  entry.lastUsed = new Date().toISOString();
  if (patch.activeTurns !== undefined) entry.activeTurns = patch.activeTurns;
  writeHopRegistry(entries);
}

/**
 * Kill every hop server whose owner is gone, whose pid is gone, that is idle
 * beyond the grace, or that is older than the hard cap.
 *
 * v0.1.27 — when a lane-lifecycle config is supplied the grace is dynamic:
 * the ACTIVE project gets a long grace, background lanes a short one, and a
 * warm-lane cap retires the oldest idle background lane first. The legacy
 * behavior (5 min + hard age) remains the default for callers that do not
 * pass a config.
 */
export function reapOrphanHopServers(
  now = Date.now(),
  opts: { config?: LaneLifecycleConfig; activeSlug?: string | null; warmCount?: number } = {},
): number[] {
  const entries = readHopRegistry();
  const keep: HopServerRegistryEntry[] = [];
  const reaped: number[] = [];
  const cfg = opts.config;
  const activeSlug = opts.activeSlug ?? null;
  let warmCount = opts.warmCount ?? entries.length;
  for (const e of entries) {
    const age = Number.isFinite(Date.parse(e.startedAt)) ? now - Date.parse(e.startedAt) : Infinity;
    const pidAlive = isPidAlive(e.pid);
    const ownerAlive = isPidAlive(e.appPid);
    let reap: boolean;
    let reason = 'legacy-idle';
    if (!pidAlive) {
      reap = true;
      reason = 'dead-pid';
    } else if (!ownerAlive) {
      // v0.1.27 — APP RESTART ≠ CAMPAIGN DEATH. A detached walk supervisor
      // outlives the Next process; adopt its detached lane server instead of
      // cutting the in-flight hop. The old behavior killed the lane on every
      // app restart.
      const slug = path.basename(String(e.lane || ''));
      if (looksLikeOpencodeServe(e.pid) && walkSupervisorAlive(slug)) {
        e.appPid = process.pid;
        e.lastUsed = new Date().toISOString();
        keep.push(e);
        console.log(`[lane-lifecycle] adopted ${slug} lane ${e.pid} — its walk is alive across the app restart`);
        continue;
      }
      reap = true;
      reason = 'dead-owner';
    } else if (age > MAX_SERVER_AGE_MS) {
      reap = true;
      reason = 'max-age';
    } else if (cfg) {
      const decision = shouldSleepLane(e, now, {
        alive: pidAlive,
        activeSlug,
        warmCount,
        config: cfg,
      });
      reap = decision.sleep;
      reason = decision.reason;
    } else {
      reap = shouldReapHopServer(e, now, {
        alive: isPidAlive,
        looksLikeServe: looksLikeOpencodeServe,
      });
    }
    if (!reap) { keep.push(e); continue; }
    if (pidAlive && looksLikeOpencodeServe(e.pid)) {
      killHopServerGroup(e.pid);
      reaped.push(e.pid);
      warmCount = Math.max(1, warmCount - 1);
      console.log(`[lane-lifecycle] sleeping ${path.basename(String(e.lane || 'lane'))} (${reason})`);
      const killTimer = setTimeout(() => {
        try { if (isPidAlive(e.pid)) process.kill(-e.pid, 'SIGKILL'); } catch { try { if (isPidAlive(e.pid)) process.kill(e.pid, 'SIGKILL'); } catch { /* gone */ } }
      }, 1_500);
      killTimer.unref?.();
    } else if (pidAlive) {
      keep.push(e); // pid reused by something else — never kill it
      continue;
    }
  }
  if (keep.length !== entries.length) writeHopRegistry(keep);
  return reaped;
}

function olympusHome(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

function basicAuth(password: string): string {
  return 'Basic ' + Buffer.from(`opencode:${password}`).toString('base64');
}

function httpRequest(
  port: number,
  password: string,
  method: string,
  pathname: string,
  body?: unknown,
  timeoutMs = 30_000,
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const headers: Record<string, string> = {
      Authorization: basicAuth(password),
    };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(payload));
    }
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, (res) => {
      let text = '';
      res.setEncoding('utf-8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`timeout after ${timeoutMs}ms`)));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function installExitHook(): void {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  process.once('exit', () => {
    for (const info of SERVERS.values()) {
      try { info.child.kill('SIGTERM'); } catch { /* gone */ }
    }
  });
}

/**
 * Retire the oldest idle background lanes until the warm cap is satisfied.
 * Used before a new lane spawns so a burst of projects cannot stack servers.
 */
function enforceWarmCap(cfg: LaneLifecycleConfig, activeSlug: string | null, needed = 1): number {
  if (!cfg.enabled) return 0;
  let toSleep = Math.max(0, SERVERS.size + needed - cfg.maxWarmLanes);
  if (toSleep === 0) return 0;
  let slept = 0;
  const ordered = [...SERVERS.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  for (const [key, info] of ordered) {
    if (slept >= toSleep) break;
    if (info.activeTurns > 0) continue;
    const slug = path.basename(key);
    if (activeSlug && slug === activeSlug) continue;
    // A just-started sibling gets 30s to accept its first turn.
    if (Date.now() - info.lastUsed < 30_000) continue;
    try { info.child.kill('SIGTERM'); } catch { /* gone */ }
    unregisterHopServer(info.child.pid);
    SERVERS.delete(key);
    slept++;
    console.log(`[lane-lifecycle] sleeping ${slug} (warm-cap ${cfg.maxWarmLanes})`);
  }
  return slept;
}

function startSweeper(): void {
  if (sweeper) return;
  sweeper = setInterval(() => {
    const now = Date.now();
    const cfg = readLaneLifecycle();
    const activeSlug = activeProjectSlug();
    if (!cfg.enabled) {
      // Legacy: short in-memory idle, longer orphan grace.
      for (const [key, info] of SERVERS) {
        if (info.activeTurns > 0) continue;
        if (now - info.lastUsed < IDLE_MS) continue;
        try { info.child.kill('SIGTERM'); } catch { /* gone */ }
        unregisterHopServer(info.child.pid);
        SERVERS.delete(key);
      }
      try { reapOrphanHopServers(now); } catch { /* never kill the sweeper */ }
      return;
    }
    // In-memory servers: dynamic grace + the warm cap.
    let warmCount = SERVERS.size;
    const ordered = [...SERVERS.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [key, info] of ordered) {
      const decision = shouldSleepLane(
        {
          lane: key,
          activeTurns: info.activeTurns,
          lastUsed: new Date(info.lastUsed).toISOString(),
          startedAt: new Date(info.lastUsed).toISOString(),
        },
        now,
        { alive: true, activeSlug, warmCount, config: cfg },
      );
      if (!decision.sleep) continue;
      console.log(`[lane-lifecycle] sleeping ${path.basename(key)} (${decision.reason}, idle ${Math.round(decision.idleMs / 1000)}s)`);
      try { info.child.kill('SIGTERM'); } catch { /* gone */ }
      unregisterHopServer(info.child.pid);
      SERVERS.delete(key);
      warmCount = Math.max(1, warmCount - 1);
    }
    // R31-03 — the registry also catches servers this process no longer
    // tracks (a dead owner, a crashed map, an app restart).
    try {
      reapOrphanHopServers(now, { config: cfg, activeSlug, warmCount: SERVERS.size });
    } catch { /* never kill the sweeper */ }
    // v0.1.27 — idle background previews are part of the same lifecycle.
    // Never awaited: a slow probe must not delay the lane sweep.
    void reapIdlePreviews(now).catch(() => { /* best effort */ });
  }, 60_000);
  sweeper.unref?.();
}

/** The lane config mtime (`opencode.json`), or 0 when the lane has none. */
function laneConfigMtime(laneRoot: string): number {
  try {
    return statSync(path.join(laneRoot, 'opencode.json')).mtimeMs;
  } catch {
    return 0;
  }
}

/** Kill a cached server and forget it (pid-safe: only the child we spawned). */
function invalidateHopServer(info: WarmServerInfo): void {
  try { info.child.kill('SIGTERM'); } catch { /* gone */ }
  unregisterHopServer(info.child.pid);
  SERVERS.delete(path.resolve(info.laneRoot));
}

/** Ensure one warm server for the lane; throws WarmTransportUnavailable on failure. */
export async function ensureHopServer(laneRoot: string): Promise<WarmServerInfo> {
  const key = path.resolve(laneRoot);
  const cached = SERVERS.get(key);
  if (cached) {
    // R31-09 — THE SERVER LOADS `opencode.json` ONCE. A lane rewrite (new
    // strategy, new `<god>-hop` agents) must invalidate the cached server,
    // or it keeps answering `Agent not found: "athena-hop"` for the whole
    // campaign. The config mtime is the cheap, truthful signal.
    const currentMtime = laneConfigMtime(key);
    if (currentMtime !== cached.configMtimeMs) {
      // v0.0.86 (#335) — a config change is deferred to the hop boundary.
      // The walker runs up to 3 hops on one lane; rewriting opencode.json for
      // hop B used to kill the warm server under hop A mid-turn. Keep the
      // stale server for the running hop(s); the next hop after settle sees
      // the same mtime mismatch and respawns then.
      if ((cached.activeTurns ?? 0) > 0) {
        console.log(`[hop-runtime] lane config changed (was ${cached.configMtimeMs}, now ${currentMtime}) while ${cached.activeTurns} hop(s) run — deferring the respawn to the hop boundary`);
        cached.lastUsed = Date.now();
        touchHopServer(cached.child.pid);
        return cached;
      }
      console.log(`[hop-runtime] lane config changed (was ${cached.configMtimeMs}, now ${currentMtime}) — respawning the warm server`);
      invalidateHopServer(cached);
    } else {
      try {
        const probe = await httpRequest(cached.port, cached.password, 'GET', '/config', undefined, 5_000);
        if (probe.status > 0 && probe.status < 500) {
          cached.lastUsed = Date.now();
          touchHopServer(cached.child.pid);
          return cached;
        }
      } catch { /* dead — respawn below */ }
      invalidateHopServer(cached);
    }
  }

  installExitHook();
  startSweeper();
  // v0.1.27 — never stack a new lane above the warm cap. A background lane
  // that is already idle sleeps first; the active project keeps its warmth.
  try { enforceWarmCap(readLaneLifecycle(), activeProjectSlug()); } catch { /* the spawn is the source of truth */ }
  // R31-03 — clear hop servers whose owner died before spawning a new one.
  try {
    const reaped = reapOrphanHopServers();
    if (reaped.length) console.log(`[hop-runtime] reaped ${reaped.length} orphan hop server(s): ${reaped.join(', ')}`);
  } catch { /* the spawn below is the source of truth */ }

  const port = await freePort();
  const password = randomBytes(16).toString('hex');
  // The hop server gets its OWN OpenCode data dir. Reusing the chat's shared
  // DB hit "Database is not empty and has no session table" (the chat and a
  // standalone serve raced the same schema). The auth file is symlinked so
  // every provider the user registered stays available.
  const hopData = path.join(olympusHome(), 'hop-data');
  const hopDataOpencode = path.join(hopData, 'opencode');
  try {
    mkdirSyncFs(hopDataOpencode, { recursive: true });
    const authSrc = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'opencode', 'auth.json');
    const authDst = path.join(hopDataOpencode, 'auth.json');
    if (existsSyncFs(authSrc) && !existsSyncFs(authDst)) {
      try { symlinkSync(authSrc, authDst); } catch { /* copy fallback */ }
    }
  } catch { /* the server still starts; auth may be missing */ }
  const logFile = path.join(olympusHome(), `hop-server-${port}.log`);
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const logFd = fs.openSync(logFile, 'a');
  let child: ReturnType<typeof spawnOpencode>;
  const spawnConfigMtime = laneConfigMtime(key);
  try {
    child = spawnOpencode(['serve', '--port', String(port)], {
      cwd: key,
      extraEnv: {
        OPENCODE_SERVER_PASSWORD: password,
        OPENCODE_DISABLE_AUTOUPDATE: '1',
        XDG_DATA_HOME: hopData,
        // v0.1.27 — the hop lane is a PROJECT lane. The cost ledger and the
        // benchmark flush can now attribute rows without guessing from the
        // globally active tab; the chat warm server leaves this unset and the
        // persisted conversation map supplies the project instead.
        OLYMPUS_ACTIVE_PROJECT: path.basename(key),
        OLYMPUS_HOP_LANE: '1',
      },
      stdio: ['ignore', logFd, logFd] as const,
      detached: true,
    });
    child.unref();
  } catch (e: any) {
    try { fs.closeSync(logFd); } catch { /* ignore */ }
    throw new WarmTransportUnavailable(`could not spawn opencode serve: ${e?.message || e}`);
  }

  const deadline = Date.now() + 60_000;
  for (;;) {
    if (child.exitCode !== null || child.signalCode !== null) {
      try { fs.closeSync(logFd); } catch { /* ignore */ }
      throw new WarmTransportUnavailable(`opencode serve exited early (code ${child.exitCode ?? 'signal'}) — ${logFile}`);
    }
    try {
      const probe = await httpRequest(port, password, 'GET', '/config', undefined, 3_000);
      if (probe.status > 0 && probe.status < 500) break;
    } catch { /* not ready */ }
    if (Date.now() > deadline) {
      try { child.kill('SIGKILL'); } catch { /* gone */ }
      try { fs.closeSync(logFd); } catch { /* ignore */ }
      throw new WarmTransportUnavailable(`opencode serve did not become ready on :${port} within 60s — ${logFile}`);
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  // v0.0.29 — #266 CURED. opencode 2.2.5 removed `POST /session` (405) and
  // serves the v2 API instead: `POST /api/session` 200, and the per-session
  // `/api/session/:id/agent` + `/model` selectors answer 204. The old
  // assumption below ("v1 is present, v2 cannot select an agent/model") was
  // true of an older build and kept every hop on the spawn fallback. Probe
  // `GET /api/session` once (a 2xx read, no garbage session): that is the
  // protocol. Older builds keep v1.
  let protocol: 'v1' | 'v2' = 'v1';
  try {
    const api = await httpRequest(port, password, 'GET', '/api/session', undefined, 4_000);
    if (api.status >= 200 && api.status < 300) protocol = 'v2';
  } catch { /* older build — keep v1 */ }

  const server: WarmServerInfo = { port, password, protocol, child, laneRoot: key, lastUsed: Date.now(), activeTurns: 0, logFile, configMtimeMs: spawnConfigMtime };
  SERVERS.set(key, server);
  registerHopServer(server);
  return server;
}

/** The prompt POST path (v2 differs from the message GET path). */
function promptPath(server: WarmServerInfo, sessionId: string): string {
  return server.protocol === 'v2' ? `/api/session/${sessionId}/prompt` : `/session/${sessionId}/message`;
}

function v2Path(server: WarmServerInfo, v1: string): string {
  if (server.protocol !== 'v2') return v1;
  if (v1 === '/session') return '/api/session';
  if (v1 === '/event') return '/api/event';
  return v1
    // GET message stays `message`; the PROMPT post has its own path below.
    .replace(/^\/session\/([^/]+)\/message$/, '/api/session/$1/message')
    .replace(/^\/session\/([^/]+)\/abort$/, '/api/session/$1/interrupt')
    .replace(/^\/session\//, '/api/session/');
}

interface SseWatch {
  close: () => void;
  firstByte: () => boolean;
  errors: string[];
  permissionIds: string[];
}

function openSse(server: WarmServerInfo, onEvent: (ev: any) => void): SseWatch {
  const state = { bytes: 0, errors: [] as string[], permissionIds: [] as string[] };
  let closed = false;
  let req: http.ClientRequest | null = null;
  const pathname = v2Path(server, '/event');
  try {
    req = http.request({
      host: '127.0.0.1',
      port: server.port,
      path: pathname,
      method: 'GET',
      headers: { Authorization: basicAuth(server.password), Accept: 'text/event-stream' },
    }, (res) => {
      res.setEncoding('utf-8');
      let buf = '';
      res.on('data', (chunk) => {
        state.bytes += chunk.length;
        buf += chunk;
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data:')) continue;
          const payload = t.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const ev = JSON.parse(payload);
            if (ev?.type === 'error') {
              state.errors.push(typeof ev.error === 'string' ? ev.error : JSON.stringify(ev.error ?? ev).slice(0, 400));
            }
            const pid = ev?.properties?.permissionID ?? ev?.permissionID ?? ev?.properties?.id;
            if ((ev?.type === 'permission.updated' || ev?.type === 'permission.asked') && pid) {
              state.permissionIds.push(String(pid));
            }
            onEvent(ev);
          } catch { /* not JSON */ }
        }
      });
      res.on('error', () => { closed = true; });
    });
    req.on('error', () => { closed = true; });
    req.end();
  } catch { closed = true; }

  return {
    close: () => {
      closed = true;
      try { req?.destroy(); } catch { /* gone */ }
    },
    firstByte: () => state.bytes > 0,
    errors: state.errors,
    permissionIds: state.permissionIds,
  };
}

function collectParts(obj: any, out: { text: string; reasoning: string; tokensIn: number; tokensOut: number; sessionId: string | null }) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) { for (const v of obj) collectParts(v, out); return; }
  const type = obj.type;
  if (type === 'text' && typeof obj.text === 'string') out.text += obj.text;
  else if (type === 'reasoning' && typeof obj.text === 'string') out.reasoning += (out.reasoning ? '\n' : '') + obj.text;
  else if (type === 'step-finish' || type === 'step_finish') {
    const t = obj.tokens ?? obj.usage;
    if (t && typeof t === 'object') {
      out.tokensIn += Number(t.input) || 0;
      out.tokensOut += Number(t.output) || 0;
    }
  }
  const sid = obj.sessionID ?? obj.sessionId;
  if (typeof sid === 'string' && sid && !out.sessionId) out.sessionId = sid;
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'tokens' || k === 'usage') continue;
    if (v && typeof v === 'object') collectParts(v, out);
  }
}

export interface WarmHopResult {
  code: number | null;
  stdout: string;
  stderr: string;
  transport: 'warm';
  sessionId: string | null;
}

/**
 * Read the session's cumulative token totals from the hop DB (R31-07).
 *
 * The synthesized stdout only carried the LAST assistant step's tokens, and
 * the v2 assistant message has no `step-finish` part at all — so every warm
 * hop reported null. The truth is in `session_v2.tokens_*` (cumulative for
 * the session). Read-only; never blocks the turn.
 */
export async function readSessionTotals(
  sessionId: string | null,
): Promise<{ input: number; output: number; cacheRead: number; reasoning: number } | null> {
  if (!sessionId) return null;
  // v0.0.88 — the warm hop session may live in the GLOBAL OpenCode DB (the
  // app's serve) while this reader only looked at the hop-data DB. That is
  // why 59.6% of the AIME rows had null tokens even after the ledger fix.
  const candidates = [
    path.join(olympusHome(), 'hop-data', 'opencode', 'opencode.db'),
    process.env.OPENCODE_DATA_DIR ? path.join(process.env.OPENCODE_DATA_DIR, 'opencode.db') : '',
    path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db'),
    path.join(olympusHome(), 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.config', 'opencode', 'opencode.db'),
  ].filter(Boolean);
  for (const dbPath of [...new Set(candidates)]) {
    if (!fs.existsSync(dbPath)) continue;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const mod: any = await import('better-sqlite3');
        const Database = mod?.default ?? mod;
        const db = new Database(dbPath, { readonly: true });
        try {
          const hasV2 = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='session_v2'").get();
          if (!hasV2) continue;
          const row = db
            .prepare('SELECT tokens_input, tokens_output, tokens_cache_read, tokens_reasoning FROM session_v2 WHERE id = ?')
            .get(sessionId) as any;
          if (row) {
            const input = Number(row.tokens_input) || 0;
            const output = Number(row.tokens_output) || 0;
            if (input > 0 || output > 0) {
              return {
                input,
                output,
                cacheRead: Number(row.tokens_cache_read) || 0,
                reasoning: Number(row.tokens_reasoning) || 0,
              };
            }
          }
        } finally {
          db.close();
        }
      } catch { /* native module or lock — retry, then give up honestly */ }
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  return null;
}

/** Read the session message list (v2 envelope normalized). */
async function readMessages(server: WarmServerInfo, sessionId: string): Promise<any[]> {
  const pathname = v2Path(server, `/session/${sessionId}/message`);
  const r = await httpRequest(server.port, server.password, 'GET', pathname, undefined, 10_000);
  if (r.status < 200 || r.status >= 300) return [];
  try {
    const parsed = JSON.parse(r.text);
    const arr = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed) ? parsed : [];
    return arr;
  } catch { return []; }
}

function newestAssistant(messages: any[]): any | null {
  const assistants = messages.filter((m) => {
    const role = m?.info?.role ?? m?.role;
    return role === 'assistant';
  });
  if (assistants.length === 0) return null;
  return assistants.reduce((best, cur) => {
    const bt = Number(best?.info?.time?.created ?? best?.time?.created ?? 0);
    const ct = Number(cur?.info?.time?.created ?? cur?.time?.created ?? 0);
    return ct >= bt ? cur : best;
  });
}

/**
 * Run one hop turn on the lane's warm server. The returned stdout is the
 * same JSONL dialect `opencode run --format json` emits, so the walker's
 * existing parser/classifier work unchanged.
 */
export async function runWarmHop(opts: {
  laneRoot: string;
  agent: string;
  /** The model lane id, e.g. `opencode-go/deepseek-v4.1-flash`. */
  model?: string;
  text: string;
  timeoutMs: number;
  hardTimeoutMs?: number;
  /** v0.0.53 — max distinct tool calls before the turn is aborted. */
  toolBudget?: number;
  firstByteMs: number;
  silenceMs: number;
  onNotice?: (msg: string) => void;
  /** v0.1.57 — campaign-wide provider quota stop (checked before any prompt). */
  shouldStopForQuota?: () => boolean;
}): Promise<WarmHopResult> {
  const server = await ensureHopServer(opts.laneRoot);
  if (opts.shouldStopForQuota?.()) {
    return { code: 1, stdout: '', stderr: 'campaign stopped for provider quota before the warm turn', transport: 'warm', sessionId: null };
  }
  server.lastUsed = Date.now();
  server.activeTurns += 1;
  touchHopServer(server.child.pid, { activeTurns: server.activeTurns });
  try {

  // 1) session
  let sessionId: string | null = null;
  try {
    const created = await httpRequest(server.port, server.password, 'POST', v2Path(server, '/session'), { title: `hop-${Date.now().toString(36)}` }, 20_000);
    if (created.status < 200 || created.status >= 300) {
      throw new Error(`create session HTTP ${created.status}: ${created.text.slice(0, 200)}`);
    }
    const parsed = JSON.parse(created.text);
    sessionId = parsed?.id ?? parsed?.data?.id ?? parsed?.session?.id ?? null;
  } catch (e: any) {
    throw new WarmTransportUnavailable(`create session failed: ${e?.message || e}`);
  }
  if (!sessionId) throw new WarmTransportUnavailable('create session returned no id');

  // 1b) v2 selects the god and the model ON THE SESSION — the prompt body
  // does not carry an agent/model (the OpenAPI schema: {prompt:{text}}).
  if (server.protocol === 'v2') {
    const agentRes = await httpRequest(server.port, server.password, 'POST', `/api/session/${sessionId}/agent`, { agent: opts.agent }, 10_000);
    if (agentRes.status < 200 || agentRes.status >= 300) {
      throw new WarmTransportUnavailable(`select agent ${opts.agent} failed: HTTP ${agentRes.status} ${agentRes.text.slice(0, 200)}`);
    }
    if (opts.model && opts.model.includes('/')) {
      const idx = opts.model.indexOf('/');
      const providerID = opts.model.slice(0, idx);
      const modelID = opts.model.slice(idx + 1);
      const modelRes = await httpRequest(server.port, server.password, 'POST', `/api/session/${sessionId}/model`, { model: { providerID, id: modelID } }, 10_000);
      if (modelRes.status < 200 || modelRes.status >= 300) {
        throw new WarmTransportUnavailable(`select model ${opts.model} failed: HTTP ${modelRes.status} ${modelRes.text.slice(0, 200)}`);
      }
    }
  }

  // v0.1.57 — session and model setup can await while another hop hits quota.
  // Do not issue this hop's prompt once that campaign-wide stop is known.
  if (opts.shouldStopForQuota?.()) {
    return { code: 1, stdout: '', stderr: 'campaign stopped for provider quota before the warm prompt', transport: 'warm', sessionId };
  }

  // 2) SSE watch (first-byte, silence, errors, permissions)
  const errors: string[] = [];
  // v0.0.30 — pid -> the permission payload. The auto-approve must READ the
  // ask before saying yes; a destructive bash command is not a "once" yes.
  const permissions = new Map<string, string>();
  let sawFirstByte = false;
  let lastEventAt = Date.now();
  // v0.0.53 — the exploration budget. A hop that keeps listing files is not
  // working; it is burning the provider window. Count DISTINCT tool parts and
  // abort once, then let deterministic verify decide whether artifacts exist.
  const toolBudget = Math.max(1, opts.toolBudget ?? 60);
  const seenToolParts = new Set<string>();
  let toolBudgetHit = false;
  const abortTurn = () => {
    if (toolBudgetHit) return;
    toolBudgetHit = true;
    errors.push(`tool-budget-exceeded (OLYMPUS_HOP_TOOL_BUDGET ${toolBudget}): the turn kept calling tools without finishing — exploration is not progress; verify the artifacts or park`);
    try { void httpRequest(server.port, server.password, 'POST', v2Path(server, `/session/${sessionId}/abort`), undefined, 5_000).catch(() => { /* gone */ }); } catch { /* gone */ }
    opts.onNotice?.(`tool budget ${toolBudget} exceeded — aborting the exploration loop`);
  };
  const sse = openSse(server, (ev) => {
    if (!sawFirstByte) sawFirstByte = true;
    lastEventAt = Date.now();
    server.lastUsed = Date.now();
    if (ev?.type === 'message.part.updated' && ev?.properties?.part?.type === 'tool') {
      const partId = String(ev.properties.part.id ?? '');
      if (partId && !seenToolParts.has(partId)) {
        seenToolParts.add(partId);
        if (seenToolParts.size > toolBudget) abortTurn();
      }
    }
    if (ev?.type === 'error') {
      errors.push(typeof ev.error === 'string' ? ev.error : JSON.stringify(ev.error ?? ev).slice(0, 400));
    }
    const pid = ev?.properties?.permissionID ?? ev?.permissionID ?? ev?.properties?.id;
    if ((ev?.type === 'permission.updated' || ev?.type === 'permission.asked') && pid) {
      permissions.set(String(pid), JSON.stringify(ev).slice(0, 8000));
    }
  });

  // Auto-approve permission asks for hop sessions (unattended by design).
  const permissionTimer = setInterval(async () => {
    for (const [pid, payload] of [...permissions]) {
      permissions.delete(pid);
      // v0.0.30 (#C6) — a destructive ask is NEVER auto-approved in an
      // unattended hop. Abort the turn with a typed error the walker parks.
      const verdict = classifyDestructiveCommand(payload);
      if (verdict.destructive) {
        errors.push(`destructive-command-denied (${verdict.reason}): ${verdict.pattern ?? 'matched pattern'} — a hop may not run this unattended; the walker backs up first and parks for human approval`);
        try {
          await httpRequest(server.port, server.password, 'POST', v2Path(server, `/session/${sessionId}/abort`), undefined, 5_000);
        } catch { /* the ceiling still bounds the turn */ }
        opts.onNotice?.(`permission ${pid} DENIED (destructive: ${verdict.reason})`);
        continue;
      }
      try {
        const v1 = await httpRequest(server.port, server.password, 'POST', `/session/${sessionId}/permissions/${encodeURIComponent(pid)}`, { response: 'once' }, 5_000);
        if (v1.status < 200 || v1.status >= 300) {
          await httpRequest(server.port, server.password, 'POST', `/permission/${encodeURIComponent(pid)}/reply`, { reply: 'once' }, 5_000);
        }
        opts.onNotice?.(`permission ${pid} auto-approved (hop session)`);
      } catch { /* the ceiling still bounds the turn */ }
    }
  }, 500);
  permissionTimer.unref?.();

  let startedAt = Date.now();
  const firstByteTimer = setInterval(() => {
    if (sawFirstByte) return;
    // Epic N: the machine was asleep, not the provider.
    if (suspendCovers(startedAt, Date.now())) { startedAt = Date.now(); return; }
    if (Date.now() - startedAt > opts.firstByteMs) {
      errors.push(`hop-first-byte-timeout (OLYMPUS_HOP_FIRST_BYTE_MS ${opts.firstByteMs}ms): the turn produced ZERO output — the provider pool stalled before the first token`);
      try { void httpRequest(server.port, server.password, 'POST', v2Path(server, `/session/${sessionId}/abort`), undefined, 5_000).catch(() => { /* gone */ }); } catch { /* gone */ }
    }
  }, 1_000);
  const silenceTimer = setInterval(() => {
    if (!sawFirstByte) return;
    if (suspendCovers(lastEventAt, Date.now())) { lastEventAt = Date.now(); return; }
    if (Date.now() - lastEventAt > opts.silenceMs) {
      errors.push(`hop-first-byte-timeout (OLYMPUS_HOP_SILENCE_MS ${opts.silenceMs}ms rolling): the turn went SILENT mid-run after producing output — a step's provider request stalled`);
      try { void httpRequest(server.port, server.password, 'POST', v2Path(server, `/session/${sessionId}/abort`), undefined, 5_000).catch(() => { /* gone */ }); } catch { /* gone */ }
    }
  }, 2_000);

  // 3) prompt
  let code: number | null = null;
  let raw = '';
  try {
    // v0.0.28 — THE DIALECT IS PROBED, NOT ASSUMED (both lanes, one rule).
    // opencode 2.2.2 has shipped BOTH v2 bodies: `{ text }` and
    // `{ prompt: { text } }`. The 21:51 chat specimen died on
    // `Missing key at ["text"]` with the wrapped form; THIS lane hardcoded
    // the wrapped form and would die identically the moment the warm
    // transport actually serves a hop (#266's 405 on POST /session forces
    // the spawn fallback today, which masked it — a latent blocker).
    const modelRef = opts.model && opts.model.includes('/')
      ? { providerID: opts.model.slice(0, opts.model.indexOf('/')), modelID: opts.model.slice(opts.model.indexOf('/') + 1) }
      : undefined;
    const body = (dialect: 'text' | 'wrapped') => server.protocol === 'v2'
      ? (dialect === 'text' ? { text: opts.text } : { prompt: { text: opts.text } })
      : { parts: [{ type: 'text', text: opts.text }], agent: opts.agent, ...(modelRef ? { model: modelRef } : {}) };
    let dialect: 'text' | 'wrapped' = 'text';
    let res = await httpRequest(server.port, server.password, 'POST', promptPath(server, sessionId), body(dialect), opts.timeoutMs);
    if (server.protocol === 'v2' && !opts.shouldStopForQuota?.() && res.status === 400 && /Missing key[\s\S]{0,80}\["(prompt|text)"\]/.test(res.text)) {
      dialect = dialect === 'text' ? 'wrapped' : 'text';
      res = await httpRequest(server.port, server.password, 'POST', promptPath(server, sessionId), body(dialect), opts.timeoutMs);
    }
    raw = res.text;
    code = res.status >= 200 && res.status < 300 ? 0 : 1;
    if (res.status === 401 || res.status === 403) errors.push(`auth: HTTP ${res.status}`);
    if (res.status >= 400) errors.push(`HTTP ${res.status}: ${res.text.slice(0, 300)}`);

    if (code === 0 && server.protocol === 'v2') {
      // v2 POST is an ACK (the user message is queued); the assistant turn
      // arrives asynchronously. Poll the session until it completes, while
      // the SSE watcher keeps first-byte/silence/error truth.
      let deadline = startedAt + opts.timeoutMs;
      let hardDeadline = startedAt + (opts.hardTimeoutMs ?? hardCeilingMs(opts.timeoutMs));
      let done = false;
      while (!done) {
        // Epic N: a resume extends the budget; the freeze was not the hop's fault.
        if (suspendCovers(startedAt, Date.now())) {
          startedAt = Date.now();
          deadline = startedAt + opts.timeoutMs;
          hardDeadline = startedAt + (opts.hardTimeoutMs ?? hardCeilingMs(opts.timeoutMs));
        }
        if (Date.now() >= deadline) {
          // A turn that keeps emitting events is WORKING, not stuck — the
          // 2026-11-01 AIME v8/p3 specimen died at 25 min while listing
          // files. Extend toward the hard cap; a real stall is caught by the
          // first-byte/silence timers above.
          const decision = decideCeiling({
            deadline,
            hardDeadline,
            lastProgressAt: lastEventAt,
            now: Date.now(),
          });
          if (decision.kill) break;
          if (decision.extended) {
            deadline = decision.deadline;
            opts.onNotice?.(`hop still progressing (last event ${Math.round(decision.idleMs / 1000)}s ago) — ceiling extended +${Math.round((decision.deadline - Date.now()) / 1000)}s (hard cap in ${Math.max(0, Math.round((hardDeadline - Date.now()) / 1000))}s)`);
          }
        }
        await new Promise((r) => setTimeout(r, 1000));
        if (errors.length > 0 && errors.some((e) => /hop-first-byte-timeout|provider\.|auth:/i.test(e))) break;
        server.lastUsed = Date.now();
        const msgs = await readMessages(server, sessionId);
        const assistant = newestAssistant(msgs);
        if (!assistant) continue;
        const info = assistant?.info ?? assistant;
        if (info?.error) {
          errors.push(typeof info.error === 'string' ? info.error : JSON.stringify(info.error).slice(0, 400));
          break;
        }
        const completed = info?.time?.completed != null;
        if (completed) {
          raw = JSON.stringify(assistant);
          sawFirstByte = true;
          done = true;
        }
      }
      if (!done && errors.length === 0) {
        errors.push(`ceiling-kill (OLYMPUS_HOP_TIMEOUT_MS ${opts.timeoutMs}ms): the turn did not complete in time`);
        code = null;
      }
    }
  } catch (e: any) {
    const msg = e?.message || String(e);
    errors.push(/abort|timeout/i.test(msg) ? `ceiling-kill (OLYMPUS_HOP_TIMEOUT_MS ${opts.timeoutMs}ms): ${msg}` : `transport: ${msg}`);
    code = null;
    try { await httpRequest(server.port, server.password, 'POST', v2Path(server, `/session/${sessionId}/abort`), undefined, 5_000); } catch { /* gone */ }
  } finally {
    clearInterval(firstByteTimer);
    clearInterval(silenceTimer);
    clearInterval(permissionTimer);
    sse.close();
    server.lastUsed = Date.now();
  }

  // 3b) A STALL IS A FAILURE, EVEN WHEN THE POST RETURNED 200 (R31-01).
  //
  // The v2 prompt POST is an ACK: it returns 200 as soon as the message is
  // queued. When the SSE watcher later aborts the turn for first-byte/silence
  // (or the poll hits the ceiling), `code` was still 0 — so AutoTransport never
  // saw a failure and never failed over to spawn. The AIME `v8-back-nav` hop
  // parked twice on exactly this path (20m43s + 10m28s) while the spawn lane
  // was healthy. A typed stall now clears the ACK.
  const stalled = [...errors, ...sse.errors].some((e) =>
    /hop-first-byte-timeout|ceiling-kill|provider\.|SILENT/i.test(String(e)));
  if (stalled) code = null;

  // R31-09 — an unknown agent/model is a CONFIG error, not a hop failure.
  // The server cached the lane config from before the `<god>-hop` agents
  // existed and answered `Agent not found` while the file on disk was right.
  // Invalidate the server and let AutoTransport run the hop on spawn (which
  // reads the current config); never let it become an artifact rescue.
  const configError = [...errors, ...sse.errors].find((e) =>
    /agent not found|model not found/i.test(String(e)));
  if (configError) {
    invalidateHopServer(server);
    throw new WarmTransportUnavailable(
      `warm server rejected the lane selection (${String(configError).slice(0, 160)}) — respawning on the spawn transport`,
    );
  }

  // 4) synthetic stdout (the walker's existing parser reads this dialect)
  const acc = { text: '', reasoning: '', tokensIn: 0, tokensOut: 0, sessionId };
  try { collectParts(JSON.parse(raw), acc); } catch { /* not JSON */ }
  // The session row is the only truthful token source on v2 (R31-07).
  const totals = await readSessionTotals(sessionId);
  const cacheRead = totals?.cacheRead ?? 0;
  if (totals) { acc.tokensIn = totals.input; acc.tokensOut = totals.output; }
  const lines: string[] = [];
  if (acc.text) lines.push(JSON.stringify({ type: 'text', text: acc.text }));
  if (acc.reasoning) lines.push(JSON.stringify({ type: 'reasoning', text: acc.reasoning }));
  if (acc.tokensIn || acc.tokensOut) {
    lines.push(JSON.stringify({
      type: 'step-finish',
      tokens: {
        input: acc.tokensIn,
        output: acc.tokensOut,
        ...(cacheRead ? { cache: { read: cacheRead } } : {}),
      },
    }));
  }
  if (sessionId) lines.push(JSON.stringify({ sessionID: sessionId }));
  for (const err of [...new Set([...errors, ...sse.errors])]) lines.push(JSON.stringify({ type: 'error', error: { type: 'warm-transport', message: err } }));

  return {
    code,
    stdout: lines.join('\n'),
    stderr: [...new Set([...errors, ...sse.errors])].join('\n'),
    transport: 'warm',
    sessionId: acc.sessionId,
  };
  } finally {
    server.activeTurns = Math.max(0, server.activeTurns - 1);
    server.lastUsed = Date.now();
    touchHopServer(server.child.pid, { activeTurns: server.activeTurns });
  }
}

/**
 * Start the lane-lifecycle sweeper at app boot, without waiting for a hop.
 * This is what reaps orphan lanes from a previous app run and stops idle
 * background previews even when the user never starts a new walk.
 */
export function startLaneLifecycleSweeper(): void {
  installExitHook();
  startSweeper();
}

/** Kill every warm hop server (tests / app exit). */
export function shutdownHopServers(): void {
  for (const info of SERVERS.values()) {
    try { info.child.kill('SIGTERM'); } catch { /* gone */ }
    unregisterHopServer(info.child.pid);
  }
  SERVERS.clear();
  if (sweeper) clearInterval(sweeper);
  sweeper = null;
}

/** Test/diagnostic snapshot. */
export function hopServerCount(): number {
  return SERVERS.size;
}

export interface WarmLaneView {
  pid: number;
  port: number;
  lane: string;
  slug: string;
  startedAt: string;
  lastUsed: string;
  activeTurns: number;
  source: 'memory' | 'registry';
}

/** The warm lanes this process knows about, plus detached registry rows. */
export function listWarmLanes(): WarmLaneView[] {
  const byPid = new Map<number, WarmLaneView>();
  for (const [lane, info] of SERVERS) {
    if (!info.child.pid) continue;
    byPid.set(info.child.pid, {
      pid: info.child.pid,
      port: info.port,
      lane,
      slug: path.basename(lane),
      startedAt: new Date(info.lastUsed).toISOString(),
      lastUsed: new Date(info.lastUsed).toISOString(),
      activeTurns: info.activeTurns,
      source: 'memory',
    });
  }
  for (const e of readHopRegistry()) {
    if (byPid.has(e.pid)) continue;
    byPid.set(e.pid, {
      pid: e.pid,
      port: e.port,
      lane: e.lane,
      slug: path.basename(String(e.lane || 'lane')),
      startedAt: e.startedAt,
      lastUsed: e.lastUsed ?? e.startedAt,
      activeTurns: e.activeTurns ?? 0,
      source: 'registry',
    });
  }
  return [...byPid.values()].sort((a, b) => a.lastUsed.localeCompare(b.lastUsed));
}

/**
 * Sleep one lane on demand (tab close, Settings, API). A running turn is
 * never cut: the caller gets `turn-running` and the next sweep retries.
 */
export function sleepLaneServer(slugOrRoot: string): { ok: boolean; reason: string; pid?: number } {
  const wanted = String(slugOrRoot || '').trim();
  if (!wanted) return { ok: false, reason: 'missing-slug' };
  const wantedRoot = wanted.includes('/') ? path.resolve(wanted) : null;
  const matches = (lane: string): boolean =>
    (wantedRoot !== null && path.resolve(lane) === wantedRoot) || path.basename(lane) === wanted;

  for (const [key, info] of [...SERVERS.entries()]) {
    if (!matches(key)) continue;
    if (info.activeTurns > 0) return { ok: false, reason: 'turn-running', ...(info.child.pid ? { pid: info.child.pid } : {}) };
    try { info.child.kill('SIGTERM'); } catch { /* gone */ }
    unregisterHopServer(info.child.pid);
    SERVERS.delete(key);
    return { ok: true, reason: 'sleeping', ...(info.child.pid ? { pid: info.child.pid } : {}) };
  }

  const entries = readHopRegistry();
  const entry = entries.find((e) => matches(String(e.lane || '')));
  if (!entry) return { ok: true, reason: 'not-warm' };
  if ((entry.activeTurns ?? 0) > 0) return { ok: false, reason: 'turn-running', pid: entry.pid };
  if (isPidAlive(entry.pid)) {
    if (!looksLikeOpencodeServe(entry.pid)) return { ok: false, reason: 'pid-not-serve', pid: entry.pid };
    killHopServerGroup(entry.pid);
  }
  writeHopRegistry(entries.filter((e) => e.pid !== entry.pid));
  return { ok: true, reason: 'sleeping', pid: entry.pid };
}

/** Sleep every warm lane that is not running a turn. */
export function sleepAllLaneServers(): { ok: true; slept: number[]; skipped: number[] } {
  const slept: number[] = [];
  const skipped: number[] = [];
  for (const lane of listWarmLanes()) {
    const res = sleepLaneServer(lane.slug);
    if (res.ok && res.pid) slept.push(res.pid);
    else if (!res.ok) skipped.push(lane.pid);
  }
  return { ok: true, slept, skipped };
}

/** Test seam: register a fake server without spawning opencode. */
export function __registerHopServerForTest(laneRoot: string, info: Omit<WarmServerInfo, 'lastUsed' | 'child' | 'laneRoot' | 'logFile' | 'configMtimeMs'>): void {
  const resolved = path.resolve(laneRoot);
  SERVERS.set(resolved, {
    ...info,
    laneRoot: resolved,
    lastUsed: Date.now(),
    activeTurns: 0,
    child: { kill: () => true, exitCode: null, signalCode: null } as any,
    logFile: '(test)',
    // The fake server is "current" for the lane; otherwise the new mtime
    // guard would respawn a real opencode and the test would lose its fixture.
    configMtimeMs: laneConfigMtime(resolved),
  });
}

/** Test seam: clear every cached server (no process kill). */
export function __clearHopServersForTest(): void {
  SERVERS.clear();
  if (sweeper) clearInterval(sweeper);
  sweeper = null;
}
