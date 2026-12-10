/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

/**
 * dev-server-manager — #86 (MADRUGA-SERVE-1 Batch A): the DURABLE
 * dev-server manager. The thing the user asked Apollo ("start my dev
 * server") and that the interactive lane cannot be (#105's lesson, proven
 * 3x): the bash tool kills the foreground server on timeout, and captured
 * output text is never a live server. This module is the single source of
 * truth for managed dev servers:
 *
 *   - start(slug, port?) spawns DETACHED (detached: true + unref) in the
 *     PROJECT'S LANE DIRECTORY (#99 — never inside the repo), stdio to a
 *     log file, preferred port = the vault note's livePreviewPort (parity
 *     with the Live Preview panel) with an honest ephemeral fallback.
 *   - status(slug|port) is the ONLY legitimate source of the phrase
 *     "running" — it re-probes the port with the #102 dual-stack probe
 *     (probeDevServer); a state file with a dead pid is the honest
 *     "down (stale state, pid dead)" and self-heals. #105: captured output
 *     text is never a source.
 *   - stop(slug) SIGTERMs the process GROUP, verifies death (SIGKILL the
 *     disclosed last resort), verifies the port free, removes the state.
 *   - list() probes every known lane.
 *
 * State (the durable truth, one JSON per slug):
 *   ~/.local/share/olympus/dev-servers/<slug>.json
 *     { pid, port, host, projectPath, startedAt, logFile, lastProbe }
 *
 * The panel<->manager UI integration is #100's design night (AFTER the
 * user's UAT); tonight the manager is the lib surface the next routes ride.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import {
  existsSync, mkdirSync, openSync, readFileSync, readdirSync, unlinkSync, writeFileSync, appendFileSync, closeSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { admitWorkload } from '@/lib/resource-governor';
import { join, resolve } from 'node:path';
import net from 'node:net';
import { probeDevServer, type DevServerProbe } from './dev-server-probe';
import { workspaceLaneDir, findOlympusRoot } from './opencode-spawn';
import { getProject, getActiveProjectSlug, reconcileProjectPath } from './project-context';

export interface DevServerState {
  /** The spawned process's pid (the process-group leader — detached). */
  pid: number;
  /** The port the dev server was asked to serve on. */
  port: number;
  /** The loopback stack the last green probe answered on. */
  host: 'ipv4' | 'ipv6' | null;
  /** The lane project directory the server runs in (never the repo). */
  projectPath: string;
  /** ISO timestamp of the spawn. */
  startedAt: string;
  /** The detached stdio sink (npm + server output). */
  logFile: string;
  /** The last probe this manager ran + when. */
  lastProbe: { at: string; running: boolean } | null;
  /** v0.0.86 — the listener was already serving the project when the manager
   *  looked; it ADOPTED it after verifying the pid's cwd, instead of refusing
   *  a healthy preview as a stranger. */
  adopted?: boolean;
  /** v0.1.40 fix — how the preview is served and whether a start rebuilds. */
  source?: 'npm-preview' | 'npm-dev' | 'bun-dev' | 'cargo' | 'shell' | 'static' | 'daemon';
  command?: string;
  rebuild?: boolean;
  /** The project's own .preview.pid (7badger daemon), when adopted. */
  pidFile?: string;
}

export type DevServerLifecycle = 'running' | 'starting' | 'down' | 'down-stale' | 'none';

export interface DevServerStatus {
  slug: string;
  state: DevServerLifecycle;
  /** PROBE truth — the only legitimate source of the phrase "running" (#105). */
  running: boolean;
  pid: number | null;
  pidAlive: boolean;
  port: number | null;
  host: 'ipv4' | 'ipv6' | null;
  url: string | null;
  responseTimeMs: number | null;
  projectPath: string | null;
  startedAt: string | null;
  logFile: string | null;
  /** true when this call removed a stale state file (the dead-pid self-heal). */
  staleCleared: boolean;
  /** v0.0.94 — resident memory of the managed server (Linux /proc), MB. */
  rssMB: number | null;
  /** The honest human sentence — what the caller may quote. */
  note: string;
}

/**
 * v0.1.38 — the preview budget. A user with four projects could keep four
 * Next dev servers alive (each 0.5–4 GB); the resource governor refused only
 * at red, after the machine was already under pressure. The manager now caps
 * the fleet (default 4, env OLYMPUS_MAX_PREVIEWS) and evicts the oldest
 * INACTIVE preview. The active project and a live hop's preview are never
 * victims: the cap is a soft guard, not a campaign cutter.
 */
const MAX_PREVIEWS = (() => {
  const raw = Number(process.env.OLYMPUS_MAX_PREVIEWS);
  return Number.isFinite(raw) && raw > 0 ? Math.min(8, Math.round(raw)) : 4;
})();

/** v0.1.38 — a preview's V8 heap is bounded (v0.1.40: default 1.5 GB). */
const PREVIEW_HEAP_MB = (() => {
  const raw = Number(process.env.OLYMPUS_PREVIEW_HEAP_MB);
  return Number.isFinite(raw) && raw > 0 ? Math.min(4096, Math.round(raw)) : 1536;
})();

function previewNodeOptions(): string {
  const base = String(process.env.NODE_OPTIONS || '')
    .replace(/--max-old-space-size=\d+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${base} --max-old-space-size=${PREVIEW_HEAP_MB}`.trim();
}

async function enforcePreviewCap(currentSlug: string): Promise<string[]> {
  const servers = await list();
  const active = (() => { try { return getActiveProjectSlug(); } catch { return null; } })();
  const running = servers.filter((s) => s.slug !== currentSlug
    && s.slug !== active
    && (s.state === 'running' || s.state === 'starting' || s.running));
  if (running.length < MAX_PREVIEWS) return [];
  const oldest = [...running].sort((a, b) => String(a.startedAt || '').localeCompare(String(b.startedAt || '')));
  const excess = running.length - MAX_PREVIEWS + 1;
  const evicted: string[] = [];
  for (const server of oldest.slice(0, excess)) {
    try {
      const result = await stop(server.slug);
      if (result.ok) evicted.push(server.slug);
    } catch { /* one stubborn preview must not block the new one */ }
  }
  return evicted;
}

export interface DevServerStartResult {
  ok: boolean;
  /** true when a live managed server already owns the port — no second spawn. */
  alreadyRunning: boolean;
  slug: string;
  pid: number | null;
  port: number | null;
  projectPath: string | null;
  state: DevServerState | null;
  error?: string;
}

export interface DevServerStopResult {
  ok: boolean;
  alreadyStopped: boolean;
  slug: string;
  pid: number | null;
  port: number | null;
  portFree: boolean;
  escalatedToSigkill: boolean;
  error?: string;
}

/** The manager's state directory (one <slug>.json per managed server). */
export function devServersDir(): string {
  return join(homedir(), '.local', 'share', 'olympus', 'dev-servers');
}

function stateFilePath(slug: string): string {
  return join(devServersDir(), `${slug}.json`);
}

function readStateFile(slug: string): DevServerState | null {
  try {
    const p = stateFilePath(slug);
    if (!existsSync(p)) return null;
    const s = JSON.parse(readFileSync(p, 'utf-8'));
    if (typeof s?.pid !== 'number' || typeof s?.port !== 'number') return null;
    return s as DevServerState;
  } catch { return null; }
}

function writeStateFile(slug: string, state: DevServerState): void {
  mkdirSync(devServersDir(), { recursive: true });
  writeFileSync(stateFilePath(slug), JSON.stringify(state, null, 2), 'utf-8');
}

/** The #99 never-the-repo guard: no managed spawn ever lands in the working tree. */
function insideOlympusRoot(p: string): boolean {
  const root = findOlympusRoot();
  return !!p && !!root && (p === root || p.startsWith(root + '/'));
}

// ─── #118 (PLANO-MASTER-1 B4): the dignity step — deps BEFORE the spawn ─────

/** The install ceiling, env-tunable (the #107/R3 knob family). Default
 *  300s: a cold next + Tailwind fits; a stuck registry dies at the bound. */
export const DEFAULT_DEPS_TIMEOUT_MS = 300_000;
export function resolveDepsTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number.parseInt(env.OLYMPUS_DEPS_TIMEOUT_MS ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_DEPS_TIMEOUT_MS;
}

interface DepsStepResult {
  ok: boolean;
  skipped: boolean;
  detail?: string;
}

/**
 * #118: THE DIGNITY STEP. The user's UAT died on its absence verbatim
 * (s0 log: `next dev -p 3011` -> `sh: 1: next: not found` — the spawn ran
 * with the deps never installed, and the terminal saw 15s of silence
 * instead of the death). Deterministic (0 LLM), BOUNDED
 * (OLYMPUS_DEPS_TIMEOUT_MS), LOGGED to the same trigger log; an install
 * failure is the HONEST REFUSAL naming the step — never a silent probe
 * over a corpse. Skips when node_modules already exists (idempotent) and
 * when the project declares zero dependencies (nothing to install — npm
 * would not even create the dir; verified empirically on this box).
 */
function ensureProjectDeps(projectPath: string, outFd: number, contract: PreviewContract): Promise<DepsStepResult> {
  if (existsSync(join(projectPath, 'node_modules'))) {
    return Promise.resolve({ ok: true, skipped: true, detail: 'node_modules present — install skipped' });
  }
  // A Rust lane installs via cargo during `cargo run`; npm has nothing to do.
  if (existsSync(join(projectPath, 'Cargo.toml')) || !existsSync(join(projectPath, 'package.json'))) {
    return Promise.resolve({ ok: true, skipped: true, detail: 'no npm deps — Cargo/static lane' });
  }
  let pkg: { dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> } | null = null;
  try {
    pkg = JSON.parse(readFileSync(join(projectPath, 'package.json'), 'utf-8'));
  } catch {
    return Promise.resolve({ ok: false, skipped: false, detail: 'package.json unreadable — the deps step cannot even attempt an install' });
  }
  const depCount = Object.keys({ ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) }).length;
  if (depCount === 0) {
    return Promise.resolve({ ok: true, skipped: true, detail: 'no dependencies declared — nothing to install' });
  }
  return new Promise<DepsStepResult>((resolveStep) => {
    const installer = contract.mode === 'bun-dev' ? resolveBin('bun') : resolveBin('npm');
    const installArgs = contract.mode === 'bun-dev' ? ['install'] : ['install', '--no-audit', '--no-fund'];
    const child = spawn(installer, installArgs, {
      cwd: projectPath,
      stdio: ['ignore', outFd, outFd],
    });
    let settled = false;
    const ceilingMs = resolveDepsTimeoutMs();
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
      resolveStep({ ok: false, skipped: false, detail: `deps install exceeded ${ceilingMs}ms (OLYMPUS_DEPS_TIMEOUT_MS) — the installer was killed` });
    }, ceilingMs);
    child.on('error', (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveStep({ ok: false, skipped: false, detail: `deps install failed to start: ${e.message}` });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolveStep({ ok: true, skipped: false, detail: 'npm install exit 0' });
      else resolveStep({ ok: false, skipped: false, detail: `deps install failed (npm install exit ${code}) — the dev server is NOT spawned` });
    });
  });
}

/**
 * #112 follow-on (PREVIEW-2 live garnish): the port argv must match the dev
 * server's CLI. The vite class rejects the next-class's bare `-p` (vite's
 * CACError killed the first live preview — served-dir, right lane, dead
 * argv); `--strictPort` additionally keeps vite on the PROBED port (without
 * it vite silently hops on a busy port and the probe would name a lie).
 * The next class (`next dev`) and bare `node` fixtures keep `-p`.
 */
export function devServerPortArgs(devScript: string, port: number): string[] {
  // Evidence-bounded: only the vite class is PROVEN to need the long flag
  // (tonight's CACError); every other dev script keeps the SERVE-1 shape
  // (`-p`) — unproven flag dialects are not invented here (the PORT env is
  // also threaded at spawn as the vendor-neutral channel).
  if (/\bvite\b/.test(devScript)) return ['--port', String(port), '--strictPort'];
  // v0.1.27 — the Bun class rejects `-p` (subalchemy: "Opção desconhecida:
  // -p" → the spawned server died before binding :3031). Bun apps read the
  // PORT env, which the manager already threads at spawn, so the honest argv
  // is NO invented flag. This is a LIVE specimen, not a guess.
  if (/\bbun\b/.test(devScript)) return [];
  return ['-p', String(port)];
}

function isPidAlive(pid: number | null | undefined): boolean {
  if (typeof pid !== 'number' || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (e: any) { return e?.code === 'EPERM'; }
}

/** v0.0.94 — the managed server's RSS in MB (Linux /proc; null elsewhere). */
function readPidRssMB(pid: number | null | undefined): number | null {
  if (typeof pid !== 'number' || pid <= 0) return null;
  try {
    const status = readFileSync(`/proc/${pid}/status`, 'utf-8');
    const m = status.match(/^VmRSS:\s+(\d+)\s+kB/m);
    if (!m) return null;
    return Math.round((Number(m[1]) / 1024) * 10) / 10;
  } catch { return null; }
}

/** An honest ephemeral port (bind 0, read, release) for the no-note fallback. */
function freeEphemeralPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

function findStateByPort(port: number): { slug: string; state: DevServerState } | null {
  try {
    for (const f of readdirSync(devServersDir())) {
      if (!f.endsWith('.json')) continue;
      const slug = f.slice(0, -'.json'.length);
      const st = readStateFile(slug);
      if (st && st.port === port) return { slug, state: st };
    }
  } catch {}
  return null;
}

function probeState(state: DevServerState): Promise<DevServerProbe> {
  return probeDevServer(state.port, 1500);
}

function baseStatus(slug: string): DevServerStatus {
  return {
    slug, state: 'none', running: false, pid: null, pidAlive: false, port: null,
    host: null, url: null, responseTimeMs: null, projectPath: null, startedAt: null,
    logFile: null, rssMB: null, staleCleared: false,
    note: `no managed dev server for "${slug}"`,
  };
}

/**
 * start(slug, port?) — spawn the project's dev server DETACHED in its lane
 * directory. Idempotent: a live managed server answers "already running"
 * with the SAME state (never a second spawn on the same port); a busy port
 * this manager does not own is an honest refusal, never a double-spawn.
 */
/**
 * v0.1.35 — Eleventy (and similar static generators) serve their DEV server on
 * an internal port (11ty hardcodes 8080), while the Live Preview expects the
 * lane port (7badger: 3046). Running `npm run dev` then probing 3046 produced
 * the "spawned dev server died" card even when it was healthy on 8080. A
 * project with a root index.html and Eleventy/preview:static is served by the
 * manager's own static server on the lane port instead.
 */
function isStaticPreviewLane(root: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8'));
    const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
    const hasEleventy = Boolean(deps['@11ty/eleventy']) || String(pkg?.scripts?.dev ?? '').includes('eleventy');
    const hasStaticScript = typeof pkg?.scripts?.['preview:static'] === 'string';
    return (hasEleventy || hasStaticScript) && existsSync(join(root, 'index.html'));
  } catch {
    return false;
  }
}

/**
 * v0.1.40 fix — ONE resolver for every preview runtime.
 *
 * The v0.1.39 manager always spawned `npm run dev`. That broke the two real
 * projects on this host:
 *   - 7badger is Eleventy + Node and owns `scripts/preview` (build then serve
 *     on :3046). `isStaticPreviewLane` saw `index.html` first, started the
 *     static server (stale build) and fought the project's daemon.
 *   - subalchemy is Bun; `npm run dev` executed `bun --watch`, but the Next
 *     process PATH has no ~/.bun/bin -> `sh: 1: bun: not found`.
 *
 * Precedence: note.previewCommand > scripts.preview > scripts.dev (with the
 * project's package manager) > Cargo.toml > static HTML. The contract also
 * says whether a start rebuilds (preview scripts/Cargo) or watches (dev).
 */
export type PreviewMode = 'npm-preview' | 'npm-dev' | 'bun-dev' | 'cargo' | 'shell' | 'static';
export interface PreviewContract {
  kind: 'command' | 'static';
  mode: PreviewMode;
  bin: string;
  args: string[];
  command: string;
  rebuild: boolean;
  label: string;
  devScript?: string;
}

function previewPathValue(): string {
  const extras = [
    join(homedir(), '.bun', 'bin'),
    join(homedir(), '.cargo', 'bin'),
    join(homedir(), '.local', 'bin'),
    '/usr/local/bin',
  ];
  return [...extras, process.env.PATH || ''].filter(Boolean).join(':');
}

function resolveBin(name: string): string {
  try {
    const found = execSync(`command -v ${name}`, { encoding: 'utf-8', timeout: 2500, env: { ...process.env, PATH: previewPathValue() } }).trim();
    if (found) return found;
  } catch { /* fall through */ }
  const candidates = name === 'bun'
    ? [join(homedir(), '.bun', 'bin', 'bun'), '/usr/local/bin/bun', '/usr/bin/bun']
    : name === 'cargo'
      ? [join(homedir(), '.cargo', 'bin', 'cargo'), '/usr/local/bin/cargo', '/usr/bin/cargo']
      : name === 'npm'
        ? [join(homedir(), '.nvm', 'versions', 'node', process.version, 'bin', 'npm'), '/usr/local/bin/npm', '/usr/bin/npm']
        : [];
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  return name;
}

function isBunProject(root: string, pkg?: any): boolean {
  try {
    if (String(pkg?.packageManager || '').startsWith('bun')) return true;
    return existsSync(join(root, 'bun.lock')) || existsSync(join(root, 'bun.lockb'));
  } catch { return false; }
}

export function resolvePreviewContract(
  root: string,
  note?: { previewCommand?: string; previewRebuild?: boolean } | null,
): PreviewContract {
  // 1. The project's explicit contract wins.
  if (note?.previewCommand && note.previewCommand.trim()) {
    return {
      kind: 'command', mode: 'shell', bin: '/bin/bash', args: ['-lc', note.previewCommand.trim()],
      command: note.previewCommand.trim(), rebuild: note.previewRebuild !== false,
      label: 'project preview command',
    };
  }

  let pkg: any = null;
  try { pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')); } catch { /* no package */ }
  const scripts = pkg?.scripts ?? {};
  const bun = isBunProject(root, pkg);

  // 2. `preview` is the canonical build-and-serve contract (7badger).
  if (typeof scripts.preview === 'string' && scripts.preview.trim()) {
    const pm = bun ? resolveBin('bun') : resolveBin('npm');
    return {
      kind: 'command', mode: bun ? 'bun-dev' : 'npm-preview', bin: pm,
      args: bun ? ['run', 'preview'] : ['run', 'preview'],
      command: `${bun ? 'bun' : 'npm'} run preview`, rebuild: true,
      label: 'project preview script',
    };
  }

  // 3. The dev script with the project's own package manager.
  if (typeof scripts.dev === 'string' && scripts.dev.trim()) {
    const script = String(scripts.dev);
    if (bun) {
      return {
        kind: 'command', mode: 'bun-dev', bin: resolveBin('bun'), args: ['run', 'dev'],
        command: 'bun run dev', rebuild: false, label: 'Bun dev server', devScript: script,
      };
    }
    return {
      kind: 'command', mode: 'npm-dev', bin: resolveBin('npm'), args: [],
      command: 'npm run dev', rebuild: false, label: 'dev server', devScript: script,
    };
  }

  // 4. A Rust project (the 7badger refactor target) serves via cargo.
  if (existsSync(join(root, 'Cargo.toml'))) {
    return {
      kind: 'command', mode: 'cargo', bin: resolveBin('cargo'), args: ['run'],
      command: 'cargo run', rebuild: true, label: 'Cargo preview',
    };
  }

  // 5. A real static deliverable.
  if (existsSync(join(root, 'index.html')) || existsSync(join(root, 'atlas.html'))) {
    return {
      kind: 'static', mode: 'static', bin: process.execPath, args: [],
      command: 'static preview', rebuild: false, label: 'static HTML',
    };
  }

  // 6. Nothing previewable — keep the old npm dev refusal shape.
  return {
    kind: 'command', mode: 'npm-dev', bin: resolveBin('npm'), args: [],
    command: 'npm run dev', rebuild: false, label: 'dev server (no package.json)', devScript: '',
  };
}

export function previewArgs(contract: PreviewContract, port: number): string[] {
  if (contract.mode === 'npm-dev') return ['run', 'dev', '--', ...devServerPortArgs(contract.devScript || '', port)];
  return contract.args;
}


export async function start(projectSlug: string, port?: number, rootOverride?: string | null): Promise<DevServerStartResult> {
  const laneDirRoot = workspaceLaneDir();
  // #112 (PREVIEW-2): the lane-aware truth. The #110 autonomous intake
  // registers projects at 02_Projects/<slug> (the user's pinned directive);
  // a workspaceLaneDir()-only derivation refused ALL of them (SMOKE-1's
  // live refusal, reproduced in the A13 fixture). reconcileProjectPath()
  // answers the ONLY acceptable spawn dir per the #99/#103 doctrine: the
  // note path when alive outside the repo, the lane copy when present, the
  // lane (never the repo) when the note points inside the root. A note-less
  // slug keeps the legacy derivation; reconcile's lane-ROOT placeholder
  // answer (inside-repo note + no lane copy) NEVER hands a spawn the bare
  // workspace root — that shape degrades to the legacy refusal below.
  const reconciled = reconcileProjectPath(projectSlug);
  const legacyPath = join(laneDirRoot, projectSlug);
  // #ONE-HOME (the AIME specimen, 2026-10-24): the GATE validated a lane root
  // (it read package.json / index.html there), but the slug-derived path could
  // be a DIFFERENT directory — the stale 'aime-uploaded-files-aime' note home
  // with nothing in it. The caller now passes the root it gated on, and that
  // root wins: the manager must spawn where the evidence came from.
  const projectPath = (rootOverride && existsSync(rootOverride))
    ? rootOverride
    : (reconciled && reconciled.path !== laneDirRoot ? reconciled.path : legacyPath);
  if (!existsSync(projectPath)) {
    return {
      ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: null,
      projectPath: null, state: null,
      error: `no lane project directory at ${projectPath} — the manager spawns dev servers only in a real project lane (the workspace lane, or the reconciled project note path for intake-registered projects — #99/#112), never the repo`,
    };
  }
  // The #99 incident shape, defense in depth: even a misresolved lane can
  // never put a managed spawn inside the working tree.
  if (insideOlympusRoot(projectPath)) {
    return {
      ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: null,
      projectPath: null, state: null,
      error: `refusing to spawn inside the OLYMPUS root (${projectPath}) — the never-the-repo guard (#99)`,
    };
  }

  // v0.1.40 fix — resolve the preview contract BEFORE any static shortcut.
  // 7badger has index.html AND scripts.preview: static-first served a stale
  // build and fought the project's daemon on :3046.
  const note = getProject(projectSlug);
  const contract = resolvePreviewContract(projectPath, note);
  const hintPort = port ?? note?.livePreviewPort ?? null;
  if (contract.kind === 'static') {
    return startStatic(projectSlug, port, projectPath);
  }

  // Adopt the project's own daemon (.preview.pid) when it is already serving.
  // This is the 7badger preview.sh lifecycle; stopping it is manager-owned now.
  if (existsSync(join(projectPath, '.preview.pid'))) {
    try {
      const pid = Number(readFileSync(join(projectPath, '.preview.pid'), 'utf-8').trim());
      if (pid > 1 && isPidAlive(pid)) {
        const probe = hintPort ? await probeDevServer(hintPort, 1500) : null;
        if (probe?.running) {
          const now = new Date().toISOString();
          const adopted: DevServerState = {
            pid, port: hintPort!, host: probe.host, projectPath,
            startedAt: now,
            logFile: join(projectPath, '.preview.log'),
            lastProbe: { at: now, running: true },
            adopted: true, source: 'daemon', command: contract.command,
            rebuild: contract.rebuild, pidFile: join(projectPath, '.preview.pid'),
          };
          writeStateFile(projectSlug, adopted);
          return { ok: true, alreadyRunning: true, slug: projectSlug, pid, port: hintPort!, projectPath, state: adopted };
        }
        // The daemon is alive but still building/binding — report starting so
        // a second preview is never spawned on top of it.
        if (hintPort) {
          const starting: DevServerState = {
            pid, port: hintPort, host: null, projectPath,
            startedAt: new Date().toISOString(),
            logFile: join(projectPath, '.preview.log'),
            lastProbe: null, adopted: true, source: 'daemon',
            command: contract.command, rebuild: contract.rebuild,
            pidFile: join(projectPath, '.preview.pid'),
          };
          writeStateFile(projectSlug, starting);
          return { ok: true, alreadyRunning: true, slug: projectSlug, pid, port: hintPort, projectPath, state: starting };
        }
      }
    } catch { /* no daemon pidfile */ }
  }

  // R39-01 (v0.0.39) — the resource governor. A dev server is a heavy
  // optional workload (Next + its compiler + browser); starting it while the
  // host is already red is how the machine starts swapping. The refusal names
  // the real numbers and the reclaim path.
  const admission = admitWorkload(900, `dev server for '${projectSlug}'`);
  if (!admission.ok) {
    return {
      ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: null,
      projectPath: null, state: null,
      error: admission.reason || 'the resource governor refused the dev server',
    };
  }

  // Idempotence + the honest port owner check.
  const existing = readStateFile(projectSlug);
  if (existing && isPidAlive(existing.pid)) {
    const p = await probeState(existing);
    if (p.running) {
      const state = { ...existing, host: p.host, lastProbe: { at: new Date().toISOString(), running: true } };
      writeStateFile(projectSlug, state);
      return { ok: true, alreadyRunning: true, slug: projectSlug, pid: state.pid, port: state.port, projectPath: state.projectPath, state };
    }
    // pid alive but the port is not bound yet: the honest "starting" — a
    // second spawn would double-own the project; the SAME state answers.
    return { ok: true, alreadyRunning: true, slug: projectSlug, pid: existing.pid, port: existing.port, projectPath: existing.projectPath, state: existing };
  }
  if (existing && !isPidAlive(existing.pid)) {
    // the crash-orphan shape: heal the file before any fresh spawn
    try { unlinkSync(stateFilePath(projectSlug)); } catch {}
  }

  // v0.1.38 — the preview budget. Evict the oldest INACTIVE preview before a
  // new one starts; the active project is never a victim.
  const evicted = await enforcePreviewCap(projectSlug);
  if (evicted.length > 0) console.log(`[dev-server] preview cap ${MAX_PREVIEWS}: stopped ${evicted.join(', ')}`);

  // Port resolution: explicit > the note's livePreviewPort (panel parity)
  // > an honest ephemeral fallback.
  let resolvedPort = hintPort ?? null;
  if (resolvedPort === null || resolvedPort === undefined) {
    resolvedPort = await freeEphemeralPort();
  }

  // A busy port this manager does not own: adopt it when the listener is
  // PROVABLY this project's server (pid cwd === projectPath), otherwise
  // refuse — never a double-spawn, never a claim on a stranger process (#105).
  const pre = await probeDevServer(resolvedPort, 1000);
  if (pre.running) {
    const ownerPid = findPortOwnerPid(resolvedPort);
    let ownerCwd: string | null = null;
    if (ownerPid) {
      try { ownerCwd = fs.readlinkSync(`/proc/${ownerPid}/cwd`); } catch { ownerCwd = null; }
    }
    const sameProject = Boolean(ownerPid && ownerCwd && resolve(ownerCwd) === resolve(projectPath));
    if (ownerPid && sameProject) {
      const now = new Date().toISOString();
      const adopted: DevServerState = {
        pid: ownerPid,
        port: resolvedPort,
        host: (pre as any).host ?? null,
        projectPath,
        startedAt: now,
        logFile: '',
        lastProbe: { at: now, running: true },
        adopted: true, source: contract.mode, command: contract.command,
        rebuild: contract.rebuild,
      };
      writeStateFile(projectSlug, adopted);
      return {
        ok: true, alreadyRunning: true, slug: projectSlug, pid: ownerPid, port: resolvedPort,
        projectPath, state: adopted,
      };
    }
    return {
      ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: resolvedPort,
      projectPath, state: null,
      error: `port ${resolvedPort} is busy by a process this manager does not own (probe running, ${ownerPid ? `pid ${ownerPid} cwd ${ownerCwd ?? '?'}` : 'owner unknown'}) — refusing to double-spawn; stop it or pass another port`,
    };
  }

  const logDir = join(devServersDir(), 'logs');
  mkdirSync(logDir, { recursive: true });
  const logFile = join(logDir, `${projectSlug}-${Date.now()}.log`);
  const outFd = openSync(logFile, 'a');

  // #118 (PLANO-MASTER-1 B4): THE DIGNITY STEP — deps BEFORE the spawn.
  // Deterministic (0 LLM), bounded (OLYMPUS_DEPS_TIMEOUT_MS), logged to
  // this trigger log; a failed install = the honest refusal naming the
  // step + the log — never a spawned corpse, never a silent probe.
  const depsStep = await ensureProjectDeps(projectPath, outFd, contract);
  if (!depsStep.ok) {
    try { closeSync(outFd); } catch { /* already closed */ }
    return {
      ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: resolvedPort,
      projectPath, state: null,
      error: `deps step failed: ${depsStep.detail ?? 'unknown install failure'} — see ${logFile}`,
    };
  }

  // v0.1.40 fix — spawn the RESOLVED contract with an enriched PATH.
  // Bun lives in ~/.bun/bin and Cargo in ~/.cargo/bin; the Next process PATH
  // lacks both (the subalchemy `sh: 1: bun: not found` specimen).
  const spawnDev = (fd: number) => {
    const args = previewArgs(contract, resolvedPort);
    return spawn(contract.bin, args, {
      cwd: projectPath,
      detached: true,          // the durable lane: a new process group, immune to the spawning session's death
      stdio: ['ignore', fd, fd],
      env: {
        ...process.env,
        PATH: previewPathValue(),
        PORT: String(resolvedPort),
        PREVIEW_PORT: String(resolvedPort), // 7badger preview.sh reads this
        ...(contract.mode === 'cargo' ? {} : { NODE_OPTIONS: previewNodeOptions() }),
      },
    });
  };
  let child = spawnDev(outFd);

  if (typeof child.pid !== 'number') {
    return {
      ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: resolvedPort,
      projectPath, state: null,
      error: `spawn failed for "${projectSlug}" (npm run dev did not produce a pid) — see ${logFile}`,
    };
  }
  child.unref();             // the manager's session does not wait for the server

  // v0.0.94 — Next 16.4.x's security nudge stops the FIRST `next dev` once and
  // tells the operator to retry. A single click must be enough: if the npm
  // parent is already gone, spawn once more before declaring the start.
  const logHasSecurityNudge = () => {
    try {
      return /stopped to show the upgrade recommendation|next upgrade --agent=security/.test(readFileSync(logFile, 'utf-8'));
    } catch { return false; }
  };
  // Next 16.4.x prints the nudge and exits; it writes a 5-minute retry receipt
  // first. Watch the boot window (up to 5s) for the nudge OR a ready probe, so
  // a normal start returns as soon as it is live and the nudge is caught
  // before we report a false success.
  let nudge = false;
  const bootDeadline = Date.now() + 5000;
  while (Date.now() < bootDeadline) {
    nudge = logHasSecurityNudge();
    if (nudge || !isPidAlive(child.pid)) break;
    const early = await probeDevServer(resolvedPort, 500);
    if (early.running) break;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
  }
  if (nudge && isPidAlive(child.pid)) {
    // The nudge prints before the command exits; let it stop itself so the
    // retry does not race a dying process. If it lingers, end its group.
    for (let i = 0; i < 15 && isPidAlive(child.pid); i++) {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
    }
    if (isPidAlive(child.pid)) {
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 300));
    }
  }
  if (nudge || !isPidAlive(child.pid)) {
    try { closeSync(outFd); } catch { /* already closed */ }
    const retryFd = openSync(logFile, 'a');
    child = spawnDev(retryFd);
    if (typeof child.pid !== 'number') {
      try { closeSync(retryFd); } catch { /* already closed */ }
      return {
        ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: resolvedPort,
        projectPath, state: null,
        error: `spawn failed for "${projectSlug}" (npm run dev did not produce a pid) — see ${logFile}`,
      };
    }
    child.unref();
    try { closeSync(retryFd); } catch { /* the child owns its dup */ }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 2500));
    if (!isPidAlive(child.pid)) {
      try { closeSync(retryFd); } catch { /* already closed */ }
      let tail = '';
      try { tail = readFileSync(logFile, 'utf-8').split('\n').slice(-6).join(' ').slice(-600); } catch { /* no log */ }
      return {
        ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: resolvedPort,
        projectPath, state: null,
        error: `no probe evidence — the spawned dev server died immediately; log tail: ${tail} — see ${logFile}`,
      };
    }
  } else {
    try { closeSync(outFd); } catch { /* the child owns its dup */ }
  }

  const state: DevServerState = {
    pid: child.pid,
    port: resolvedPort,
    host: null,
    projectPath,
    startedAt: new Date().toISOString(),
    logFile,
    lastProbe: null,
    source: contract.mode,
    command: contract.command,
    rebuild: contract.rebuild,
  };
  mkdirSync(devServersDir(), { recursive: true });
  writeFileSync(stateFilePath(projectSlug), JSON.stringify(state, null, 2), 'utf-8');

  return { ok: true, alreadyRunning: false, slug: projectSlug, pid: state.pid, port: state.port, projectPath, state };
}


/** W-V: find the PID listening on a TCP port (lsof first, ss as the
 *  fallback — the opencode-session precedent). */
function findPortOwnerPid(port: number): number | null {
  try {
    const out = execSync(`lsof -t -i :${port} -sTCP:LISTEN 2>/dev/null`, { timeout: 3000 }).toString().trim();
    const pid = parseInt(out.split('\n')[0] || '', 10);
    if (Number.isFinite(pid) && pid > 0) return pid;
  } catch {}
  try {
    const out = execSync(`ss -ltnp "sport = :${port}" 2>/dev/null`, { timeout: 3000 }).toString();
    const m = out.match(/pid=(\d+)/);
    if (m) {
      const pid = parseInt(m[1], 10);
      if (Number.isFinite(pid) && pid > 0) return pid;
    }
  } catch {}
  return null;
}

/**
 * W-S STATIC-PREVIEW: start the tiny static file server for an HTML lane
 * (atlas.html / index.html / any root *.html, no package.json needed).
 * Shares the dev server's whole durable lane — the state file, the probe,
 * the panel's port — the Live Preview panel goes green for static
 * deliverables exactly like it does for npm-run-dev projects. Idempotent:
 * an already-running server returns alreadyRunning:true.
 */
export async function startStatic(projectSlug: string, port?: number, rootOverride?: string | null): Promise<DevServerStartResult> {
  const reconciled = reconcileProjectPath(projectSlug);
  const legacyPath = join(workspaceLaneDir(), projectSlug);
  const projectPath = (rootOverride && existsSync(rootOverride))
    ? rootOverride
    : (reconciled && reconciled.path !== workspaceLaneDir() ? reconciled.path : legacyPath);
  if (!existsSync(projectPath)) {
    return { ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: null, projectPath: null, state: null, error: `no lane project directory at ${projectPath}` };
  }
  if (insideOlympusRoot(projectPath)) {
    return { ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: null, projectPath: null, state: null, error: `refusing to spawn inside the OLYMPUS root (${projectPath}) — the never-the-repo guard (#99)` };
  }

  // Idempotence: a live static server answers as-is.
  const existing = readStateFile(projectSlug);
  if (existing && isPidAlive(existing.pid)) {
    const p = await probeState(existing);
    if (p.running) {
      return { ok: true, alreadyRunning: true, slug: projectSlug, pid: existing.pid, port: existing.port, projectPath: existing.projectPath, state: existing };
    }
  }
  if (existing && !isPidAlive(existing.pid)) {
    try { unlinkSync(stateFilePath(projectSlug)); } catch {}
  }

  // v0.1.38 — the same preview budget for the static lane.
  const evicted = await enforcePreviewCap(projectSlug);
  if (evicted.length > 0) console.log(`[dev-server] preview cap ${MAX_PREVIEWS}: stopped ${evicted.join(', ')}`);

  // The entry: the note's entry, else index.html, else atlas.html, else
  // the first root *.html — the honest static deliverable.
  let resolvedPort = port ?? null;
  if (resolvedPort === null || resolvedPort === undefined) {
    resolvedPort = await freeEphemeralPort();
  }
  const pre = await probeDevServer(resolvedPort, 1000);
  if (pre.running) {
    // W-V ORPHAN-STATIC (the 14:30 specimen): a static server from a
    // DELETED project held the port with a dead cwd (every request 404ed)
    // while the adopt branch called it "already serving". An adopt requires
    // the manager's OWN state file; a stateless port owner that is one of
    // OUR static-preview-server processes is an ORPHAN — kill it, wait,
    // and re-probe (the never-kill-a-foreign-process law intact: the /proc
    // cmdline must name static-preview-server).
    if (!existing) {
      try {
        const ownerPid = findPortOwnerPid(resolvedPort);
        if (ownerPid) {
          const cmdline = fs.readFileSync(`/proc/${ownerPid}/cmdline`, 'utf-8');
          if (cmdline.includes('static-preview-server')) {
            console.log(`[dev-server-manager] killing ORPHAN static preview (pid ${ownerPid}) on port ${resolvedPort} — a stale server from a deleted project`);
            try { process.kill(ownerPid, 'SIGTERM'); } catch { /* already gone */ }
            await new Promise((r) => setTimeout(r, 1500));
            const re = await probeDevServer(resolvedPort, 1000);
            if (!re.running) {
              const retried = await startStatic(projectSlug, resolvedPort);
              return retried;
            }
          }
        }
      } catch { /* the orphan cure is best-effort — the refusal below stays honest */ }
    }
    return { ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: resolvedPort, projectPath, state: null, error: `port ${resolvedPort} is busy by a process this manager does not own — refusing to double-spawn` };
  }

  const entry = detectStaticEntry(projectPath);
  if (!entry) {
    return { ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: resolvedPort, projectPath, state: null, error: `no HTML entry in ${projectPath}` };
  }

  const logDir = join(devServersDir(), 'logs');
  mkdirSync(logDir, { recursive: true });
  const logFile = join(logDir, `${projectSlug}-static-${Date.now()}.log`);
  const outFd = openSync(logFile, 'a');
  const serverScript = join(findOlympusRoot(), 'scripts', 'static-preview-server.mjs');
  const child = spawn(process.execPath, [serverScript, String(resolvedPort), projectPath, entry], {
    cwd: projectPath,
    detached: true,
    stdio: ['ignore', outFd, outFd],
  });
  child.unref();
  try { closeSync(outFd); } catch { /* the detached child holds it */ }

  if (typeof child.pid !== 'number') {
    return { ok: false, alreadyRunning: false, slug: projectSlug, pid: null, port: resolvedPort, projectPath, state: null, error: `spawn failed for the static preview of "${projectSlug}" — see ${logFile}` };
  }

  const state: DevServerState = {
    pid: child.pid,
    port: resolvedPort,
    host: null,
    projectPath,
    startedAt: new Date().toISOString(),
    logFile,
    lastProbe: null,
    source: 'static',
    command: 'static preview',
    rebuild: false,
  };
  mkdirSync(devServersDir(), { recursive: true });
  writeFileSync(stateFilePath(projectSlug), JSON.stringify(state, null, 2), 'utf-8');
  return { ok: true, alreadyRunning: false, slug: projectSlug, pid: state.pid, port: state.port, projectPath, state };
}

/**
 * The W-S STATIC-PREVIEW entry detection — the honest HTML deliverable at
 * the project root (atlas.html class). Preference: index.html, then
 * atlas.html, then the first root *.html alphabetically.
 */
export function detectStaticEntry(projectPath: string): string | null {
  try {
    const entries = readdirSync(projectPath).filter((f) => f.toLowerCase().endsWith('.html'));
    if (entries.length === 0) return null;
    const lower = entries.map((f) => f.toLowerCase());
    if (lower.includes('index.html')) return 'index.html';
    if (lower.includes('atlas.html')) return 'atlas.html';
    if (lower.includes('dashboard.html')) return 'dashboard.html';
    return entries.sort()[0];
  } catch {
    return null;
  }
}

/**
 * status(slugOrPort) — the ONLY legitimate source of the phrase "running".
 * The state file is the durable claim; the probe is the live truth; the
 * two are reconciled honestly on every call:
 *   - probe green  → 'running' (running: true — probe-verified)
 *   - probe silent + pid alive → 'starting' (running: false — honest)
 *   - probe silent + pid dead  → 'down-stale' (the file self-heals; never a false "running")
 */
export async function status(slugOrPort: string | number): Promise<DevServerStatus> {
  let slug: string | null = null;
  let state: DevServerState | null = null;
  if (typeof slugOrPort === 'number') {
    const hit = findStateByPort(slugOrPort);
    if (hit) { slug = hit.slug; state = hit.state; }
    else {
      const s = baseStatus(String(slugOrPort));
      s.note = `no managed dev server on port ${slugOrPort}`;
      return s;
    }
  } else {
    slug = slugOrPort;
    state = readStateFile(slug);
  }
  if (!state) return baseStatus(slug);

  const probe = await probeState(state);
  const pidAlive = isPidAlive(state.pid);

  if (probe.running) {
    // v0.0.94 — THE PORT IS THE TRUTH. A managed pid can die while another
    // process (or an adopted child) keeps the port alive; the old state then
    // reported running with a dead pid, rssMB null, and stop/hibernate killed
    // nothing. Adopt the verified port owner (cwd must be the project).
    let effective = state;
    let effectiveAlive = pidAlive;
    if (!effectiveAlive) {
      const ownerPid = findPortOwnerPid(state.port);
      let ownerCwd: string | null = null;
      if (ownerPid) { try { ownerCwd = fs.readlinkSync(`/proc/${ownerPid}/cwd`); } catch { ownerCwd = null; } }
      if (ownerPid && ownerCwd && resolve(ownerCwd) === resolve(state.projectPath)) {
        effective = {
          ...state, pid: ownerPid, host: probe.host, startedAt: state.startedAt,
          lastProbe: { at: new Date().toISOString(), running: true }, adopted: true,
        };
        writeStateFile(slug, effective);
        effectiveAlive = true;
      }
    }
    const updated: DevServerState = { ...effective, host: probe.host, lastProbe: { at: new Date().toISOString(), running: true } };
    writeStateFile(slug, updated);
    return {
      slug, state: 'running', running: true, pid: effective.pid, pidAlive: effectiveAlive, port: effective.port,
      host: probe.host, url: probe.url, responseTimeMs: probe.responseTimeMs,
      rssMB: readPidRssMB(effective.pid), projectPath: effective.projectPath, startedAt: effective.startedAt, logFile: effective.logFile,
      staleCleared: false,
      note: `running (probe-verified on ${probe.host}, ${probe.responseTimeMs}ms) — pid ${effective.pid} on port ${effective.port}${effective.adopted ? ' (adopted port owner)' : ''}`,
    };
  }

  if (!pidAlive) {
    // the crash-orphan shape: the durable state outlived its process — the
    // honest "down (stale state, pid dead)" + the self-heal.
    try { unlinkSync(stateFilePath(slug)); } catch {}
    return {
      slug, state: 'down-stale', running: false, pid: state.pid, pidAlive: false, port: state.port,
      host: null, url: probe.url, responseTimeMs: probe.responseTimeMs,
      rssMB: readPidRssMB(state.pid), projectPath: state.projectPath, startedAt: state.startedAt, logFile: state.logFile,
      staleCleared: true,
      note: `down (stale state, pid dead) — the state file self-healed; port ${state.port} is silent`,
    };
  }

  const updated: DevServerState = { ...state, lastProbe: { at: new Date().toISOString(), running: false } };
  writeStateFile(slug, updated);
  return {
    slug, state: 'starting', running: false, pid: state.pid, pidAlive: true, port: state.port,
    host: null, url: probe.url, responseTimeMs: probe.responseTimeMs,
    rssMB: readPidRssMB(state.pid), projectPath: state.projectPath, startedAt: state.startedAt, logFile: state.logFile,
    staleCleared: false,
    note: `starting (pid ${state.pid} alive, port ${state.port} not listening yet — probe-verified silence)`,
  };
}

/**
 * stop(slug) — SIGTERM the process GROUP (detached spawn = the pid is the
 * group leader, so npm AND the server die together — no orphans), verify
 * death, SIGKILL the disclosed last resort, verify the port free, remove
 * the state file.
 */
export async function stop(projectSlug: string, waitMs = 5000): Promise<DevServerStopResult> {
  const state = readStateFile(projectSlug);
  if (!state) {
    return { ok: true, alreadyStopped: true, slug: projectSlug, pid: null, port: null, portFree: true, escalatedToSigkill: false };
  }
  if (!isPidAlive(state.pid)) {
    // stale state: heal + answer honestly — nothing to kill.
    try { unlinkSync(stateFilePath(projectSlug)); } catch {}
    return { ok: true, alreadyStopped: true, slug: projectSlug, pid: state.pid, port: state.port, portFree: true, escalatedToSigkill: false };
  }

  const groupKill = (sig: 'SIGTERM' | 'SIGKILL') => {
    // An adopted listener is not our process-group leader; killing -pid could
    // take the app's group down. Kill the verified pid only.
    if (state.adopted) {
      try { process.kill(state.pid, sig); } catch {}
      return;
    }
    try { process.kill(-state.pid, sig); return; } catch {}
    try { process.kill(state.pid, sig); } catch {}
  };

  groupKill('SIGTERM');
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline && isPidAlive(state.pid)) {
    await new Promise(r => setTimeout(r, 100));
  }
  let escalated = false;
  if (isPidAlive(state.pid)) {
    groupKill('SIGKILL');
    escalated = true;
    try { appendFileSync(state.logFile, `\n[dev-server-manager] SIGKILL escalated at ${new Date().toISOString()} — SIGTERM did not end pid ${state.pid}\n`); } catch {}
    const hardDeadline = Date.now() + 3000;
    while (Date.now() < hardDeadline && isPidAlive(state.pid)) {
      await new Promise(r => setTimeout(r, 100));
    }
  }

  // the port must actually be free before the state goes — the probe decides.
  let portFree = false;
  for (let i = 0; i < 20; i++) {
    const p = await probeDevServer(state.port, 800);
    if (!p.running) { portFree = true; break; }
    await new Promise(r => setTimeout(r, 150));
  }

  try { unlinkSync(stateFilePath(projectSlug)); } catch {}
  // If the manager adopted the project's .preview.pid daemon, remove the
  // pidfile only when it still names the pid we just stopped.
  for (const pidFile of [state.pidFile, join(state.projectPath, '.preview.pid')].filter(Boolean) as string[]) {
    try {
      const recorded = Number(readFileSync(pidFile, 'utf-8').trim());
      if (!recorded || recorded === state.pid) unlinkSync(pidFile);
    } catch { /* no pidfile */ }
  }

  return {
    ok: true, alreadyStopped: false, slug: projectSlug, pid: state.pid, port: state.port,
    portFree, escalatedToSigkill: escalated,
  };
}

/** list() — every known managed lane + its probed state. */
export async function list(): Promise<DevServerStatus[]> {
  const out: DevServerStatus[] = [];
  try {
    for (const f of readdirSync(devServersDir())) {
      if (!f.endsWith('.json')) continue;
      out.push(await status(f.slice(0, -'.json'.length)));
    }
  } catch {}
  return out;
}
