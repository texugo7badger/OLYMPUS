/**
 * Olympus — Electron Main Process
 *
 * Linux-only desktop application. Other platforms should use WSL.
 *
 * Responsibilities:
 *   1. Spawn the Next.js dev server (`next dev -p 3737`) as a child process.
 *      In production mode we spawn `next start -p 3737` (after `next build`).
 *   2. Poll `http://127.0.0.1:3737` until the server is ready.
 *   3. Create a BrowserWindow pointing at the Next.js URL.
 *   4. Wire up `<webview>` tag support so external HTTPS sites (GitHub, etc.)
 *      load directly — bypassing `X-Frame-Options` and `CSP: frame-ancestors`.
 *   5. Provide IPC handlers used by the preload script:
 *        - `olympus:open-external`     -> open URL in system default browser
 *        - `olympus:app-version`       -> read version from package.json
 *        - `olympus:execute-webview-js` -> execute JS in a webview by hostId
 *        - `olympus:window-minimize`   -> minimize the main window
 *        - `olympus:window-maximize-toggle` -> maximize/unmaximize
 *        - `olympus:window-close`      -> close the main window
 *        - `olympus:window-is-maximized` (sync) -> query maximized state
 *   6. Cleanly tear down the Next.js process when the app quits.
 *
 * Frameless window on Linux (frame: false). Custom window controls
 * are rendered in the StatusBar (electron-only).
 *
 * Security model:
 *   - contextIsolation: true
 *   - nodeIntegration: false
 *   - sandbox: true (renderer)
 *   - webviewTag: true (REQUIRED for embedded frames in custom-frames.tsx)
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { app, BrowserWindow, ipcMain, shell, session, dialog, clipboard, nativeImage, Tray, Menu, powerMonitor, Notification, screen, webContents } from 'electron';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, statSync, readFileSync, writeFileSync, mkdirSync, appendFileSync, unlinkSync, cpSync, renameSync, copyFileSync, chmodSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as nodeOs from 'node:os';
import http from 'node:http';
import { registerNativeTerminal } from './native-terminal.js';
import { updateAppImageLinks, repairLinksFromEnv } from './appimage-links.js';
import { resolveBootMode } from './boot-mode.js';
import { registerTerminalBridge, shutdownTerminalBridge } from './terminal-bridge.js';
import { ensureLinuxSandboxReady } from './linux-sandbox.js';
import { isPortListening } from './port-probe.js';
import { decideWatchdog } from './watchdog-policy.js';
import { BROWSER_SESSION_PARTITION, installBrowserBoxSecurity } from './browser-security.js';
import { NOTIFY_COLORS, NOTIFY_LABELS, isNotifyType, themeMarkPng, trayPng, decideNotification, initialNotifyOffset, EMPTY_NOTIFY_STATE, type NotifyType, type NotifyPolicyState } from './desktop-notify.js';
import { writeContentAddressedDesktopIcon } from './desktop-icon.js';

// __dirname / __filename are available natively in CommonJS (electron/tsconfig.json
// compiles with module: CommonJS). No need for the import.meta.url shim.

// ─── Constants ────────────────────────────────────────────────────────────────

// v0.0.85 — a dev lane can run beside the stable app on another port.
// `OLYMPUS_PORT=3747 OLYMPUS_HOME=~/.olympus-dev olympus dev` is isolated.
const PORT = (() => {
  const raw = Number(process.env.OLYMPUS_PORT || 3737);
  return Number.isInteger(raw) && raw > 0 && raw < 65536 ? raw : 3737;
})();
const BASE_URL = `http://127.0.0.1:${PORT}`;
// A crash-loop relaunch lands in SAFE mode: the terminal pane and decorative
// surfaces are off until the user re-enables them.
const SAFE_MODE = process.argv.includes('--olympus-safe-mode');
const APP_URL = `${BASE_URL}${SAFE_MODE ? '?safe=1' : ''}`;
const POLL_INTERVAL_MS = 400;
const POLL_TIMEOUT_MS = 60_000; // 1 minute to start (Next.js dev cold start)

// Olympus dark background — kept in sync with --color-olympus-bg
// in src/app/globals.css (#0A0E16).
const OLYMPUS_BG = '#0A0E16';
const OLYMPUS_GOLD = '#D4A574';

/**
 * DEV vs PRODUCTION — production is the DEFAULT (2026-10-24).
 *
 * THE SPECIMEN: the app ran `next dev` (Turbopack) for the whole UAT because
 * `isDev = !app.isPackaged`. With ~50 `dynamic(() => import(...))` panes and
 * `loading: () => null`, every first click on a dashboard triggered an
 * on-demand compile; under load the pane simply stayed BLANK with no spinner
 * ("vários dashboards não estão sendo abertos"). Production serves prebuilt
 * chunks — the same panels open in milliseconds.
 *
 * The rule now: a packaged app is always production; a SOURCE run is
 * production too WHEN a standalone build exists, and development only when
 * asked (`--dev` or OLYMPUS_DEV=1) or when no build exists (never brick the
 * app on a missing artifact — degrade to dev, loudly).
 */
const devFlag = process.argv.includes('--dev') || process.env.OLYMPUS_DEV === '1';
const prodFlag = process.argv.includes('--prod');
const sourceRoot = dirname(__dirname); // <project>/electron -> <project>
const packaged = app.isPackaged;
const standalonePath = packaged
  ? join(process.resourcesPath || '', 'next-standalone', 'server.js')
  : join(sourceRoot, '.next', 'standalone', 'server.js');
const hasStandalone = existsSync(standalonePath);

/**
 * A COMPLETE build, proven — never inferred from file existence.
 *
 * `scripts/electron-postcompile.js` (the LAST step of build:app) stamps
 * `.next/.olympus-build-complete`. If that stamp is missing, the chain never
 * finished — or a build is running RIGHT NOW — and `.next/standalone` may be
 * a partial copy. Serving it produced the 2026-10-24 "tela toda errada"
 * specimen (`olympus dev` while `olympus build` was mid-flight). A partial
 * build is worse than a slow one: it LOOKS like a different app.
 */
function buildIsComplete(): boolean {
  if (packaged) return hasStandalone;
  try {
    const stamp = JSON.parse(readFileSync(join(sourceRoot, '.next', '.olympus-build-complete'), 'utf-8'));
    if (!stamp?.completedAt) return false;
    // The stamp must describe the artifact we are about to serve.
    return hasStandalone && stamp.standalone === true;
  } catch {
    return false;
  }
}

const boot = resolveBootMode({
  packaged,
  devRequested: devFlag,
  prodRequested: prodFlag,
  hasStandalone,
  buildStamped: buildIsComplete(),
});
const isDev = boot.mode === 'development';
// Every source run says WHICH server it serves and WHY — the 2026-10-24
// specimen was undiagnosable precisely because nothing said it.
console.log(`[olympus:electron] mode: ${boot.mode.toUpperCase()} — ${boot.reason}`);
const appRoot = packaged
  ? dirname(process.execPath) // packaged: next to the executable
  : sourceRoot;

/**
 * A SOURCE run in production mode serves `.next/standalone` — which can be
 * STALER than the working tree (the classic "I changed the UI and nothing
 * moved"). We cannot afford a full source scan at boot, so we compare the
 * build id's mtime against a handful of load-bearing files and WARN LOUDLY
 * instead of silently serving old code.
 */
function standaloneStalenessWarn(): void {
  if (isDev || !hasStandalone) return;
  try {
    const buildId = join(sourceRoot, '.next', 'BUILD_ID');
    const buildAt = statSync(buildId).mtimeMs;
    const watch = [
      'src/app/page.tsx',
      'src/lib/olympus-store.ts',
      'src/components/olympus/interactive-terminal.tsx',
      'src/lib/hop-runtime/walker.ts',
    ];
    const newest = watch
      .map((f) => { try { return statSync(join(sourceRoot, f)).mtimeMs; } catch { return 0; } })
      .reduce((a, b) => Math.max(a, b), 0);
    if (newest > buildAt + 1_000) {
      safeConsole('error', '[olympus:electron] ⚠ the standalone build is OLDER than the source tree — this run serves STALE code.');
      safeConsole('error', `[olympus:electron]    build:  ${new Date(buildAt).toISOString()}`);
      safeConsole('error', `[olympus:electron]    source: ${new Date(newest).toISOString()}`);
      safeConsole('error', '[olympus:electron]    run `npm run build:app` (or `npm run dev` for hot reload).');
    } else {
      safeConsole('log', `[olympus:electron] serving the standalone build from ${new Date(buildAt).toISOString()} (production mode)`);
    }
  } catch { /* the warning is best-effort, never a boot gate */ }
}

// Linux setuid sandbox auto-fallback (see electron/linux-sandbox.ts).
// MUST run before app.requestSingleInstanceLock() below so the --no-sandbox switch
// is in place before the renderer/zygote process spawns.
ensureLinuxSandboxReady(appRoot, app.isPackaged);

// ─── Spawn Next.js ────────────────────────────────────────────────────────────

let nextProcess: ChildProcess | null = null;
let nextWasSpawnedExternally = false;
// v0.0.98-11 — the boot-health evidence the UI reads. One file, written on
// spawn/exit/watchdog events; no IPC coupling between Electron and Next.
const BOOT_HEALTH_FILE = join(nodeOs.homedir(), '.olympus', 'boot-health.json');
const ACTIVE_TURN_FILE = join(nodeOs.homedir(), '.olympus', 'active-turn.json');
const ACTIVE_WALK_FILE = join(nodeOs.homedir(), '.olympus', 'active-walk.json');
const MEMORY_PRESSURE_FILE = join(nodeOs.homedir(), '.olympus', 'memory-pressure.json');

function readJsonFile(file: string): any | null {
  try { return JSON.parse(readFileSync(file, 'utf-8')); } catch { return null; }
}
function freshJson(file: string, field: 'updatedAt' | 'at', ttlMs: number): any | null {
  const d = readJsonFile(file);
  if (!d) return null;
  const at = Date.parse(String(d[field] ?? ''));
  return Number.isFinite(at) && Date.now() - at <= ttlMs ? d : null;
}
function hasActiveTurnMarker(): boolean {
  const d = freshJson(ACTIVE_TURN_FILE, 'updatedAt', 120_000);
  return !!d && Number(d.count) > 0;
}
function hasActiveWalkMarker(): boolean {
  const d = freshJson(ACTIVE_WALK_FILE, 'at', 90_000);
  if (!d) return false;
  try { process.kill(Number(d.pid), 0); return true; } catch (e: any) { return e?.code === 'EPERM'; }
}
function globalQueueBusy(): boolean {
  // Older rows belong to a previous process. They require review, never automatic replay.
  const rows = readJsonFile(join(process.env.OLYMPUS_HOME || join(nodeOs.homedir(), '.olympus'), 'global-chat.json'))?.messages;
  const started = Date.now() - process.uptime() * 1000;
  return Array.isArray(rows) && rows.some(row => Date.parse(row?.ts) >= started &&
    (row?.status === 'running' || row?.status === 'queued'));
}
function memoryPressureNow(): { pressure: boolean; availableMB: number; swapFreeMB: number; swapUsedPct: number; at: string } {
  try {
    const info: Record<string, number> = {};
    for (const line of readFileSync('/proc/meminfo', 'utf-8').split('\n')) {
      const m = line.match(/^(\w+):\s+(\d+)\s+kB/i);
      if (m) info[m[1]] = Number(m[2]) * 1024;
    }
    const total = Number(info.MemTotal) || 0;
    const available = Number(info.MemAvailable) || (total ? total - (Number(info.MemFree) || 0) : 0);
    const swapTotal = Number(info.SwapTotal) || 0;
    const swapFree = Number(info.SwapFree) || 0;
    const availableMB = Math.round(available / 1024 / 1024);
    const swapFreeMB = Math.round(swapFree / 1024 / 1024);
    const swapUsedPct = swapTotal > 0 ? Math.round(((swapTotal - swapFree) / swapTotal) * 100) : 0;
    return { pressure: availableMB < 3072 || swapUsedPct >= 90 || (swapUsedPct >= 80 && availableMB < 4608), availableMB, swapFreeMB, swapUsedPct, at: new Date().toISOString() };
  } catch {
    return { pressure: false, availableMB: 0, swapFreeMB: 0, swapUsedPct: 0, at: new Date().toISOString() };
  }
}
function writeMemoryPressureProbe(): void {
  try {
    mkdirSync(dirname(MEMORY_PRESSURE_FILE), { recursive: true });
    writeFileSync(MEMORY_PRESSURE_FILE, JSON.stringify(memoryPressureNow()), { mode: 0o600 });
  } catch { /* best effort */ }
}
function memoryPressureMarker(): boolean {
  const d = freshJson(MEMORY_PRESSURE_FILE, 'at', 90_000);
  return !!d && d.pressure === true;
}
const BOOT_ID = `${Date.now().toString(36)}-${process.pid}`;
let watchdogRespawns = 0;
let lastRespawnAt: string | null = null;
let lastWatchdogAt: string | null = null;

function writeBootHealth(extra: Record<string, unknown> = {}): void {
  try {
    mkdirSync(dirname(BOOT_HEALTH_FILE), { recursive: true });
    const living = !!nextProcess && nextProcess.exitCode === null && nextProcess.signalCode === null;
    const payload = {
      at: new Date().toISOString(),
      bootId: BOOT_ID,
      appVersion: readAppVersion(),
      mode: isDev ? 'development' : 'production',
      port: PORT,
      electronPid: process.pid,
      nextPid: living ? nextProcess?.pid ?? null : null,
      nextExternal: nextWasSpawnedExternally,
      watchdogRespawns,
      lastRespawnAt,
      lastWatchdogAt,
      activeTurn: hasActiveTurnMarker(),
      activeWalk: hasActiveWalkMarker(),
      memoryPressure: memoryPressureMarker(),
      ...extra,
    };
    writeFileSync(BOOT_HEALTH_FILE, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
  } catch { /* boot evidence is best-effort */ }
}

// #177: the launching terminal can die (EIO on stdout/stderr). A console
// write must NEVER take the app down — safeConsole swallows the failure and
// the crash log (a FILE write) carries the evidence.
function safeConsole(kind: 'log' | 'error', ...args: any[]): void {
  try {
    (console[kind] as (...a: any[]) => void)(...args);
  } catch { /* the parent terminal is gone — the app stays alive */ }
}

// #177: after two GPU process crashes, persist a marker and relaunch with
// hardware acceleration disabled (Electron's documented recovery path —
// disableHardwareAcceleration() only takes effect before app ready).
let gpuCrashCount = 0;
// v0.0.61 — renderer crash-loop guard (the terminal/history specimen).
let rendererCrashTimes: number[] = [];
let safeRelaunching = false;

/**
 * Check whether a Next.js server is ALREADY listening on 127.0.0.1:3737.
 */
async function isNextAlreadyRunning(): Promise<boolean> {
  // v0.0.98-11 — TCP ownership first. The HTTP health route can be slow
  // under a walk; a listening socket is proof the port is not free. This is
  // the 174-EADDRINUSE cure: no second spawn on an occupied 3737.
  const tcpAlive = await isPortListening('127.0.0.1', PORT, 750);
  if (!tcpAlive) return false;
  const CHECK_TIMEOUT_MS = 6000; // an API ping under load; no static-shell fallback
  const start = Date.now();
  return new Promise((resolve) => {
    // v0.0.91 fix — the health route can be momentarily unavailable while a
    // server is booting; the root page is enough to prove a Next.js server is
    // listening. Alternate the two so an orphan that answers `/` is reused
    // instead of spawning a duplicate that dies with EADDRINUSE.
    // v0.1.36 — the API ping is the contract. A Next that serves `/` but
    // cannot answer `/api/olympus/ping` is the infinite-loading orphan; do
    // not attach to it (the boot cleanup now reaps it first).
    const urls = [`${BASE_URL}/api/olympus/ping`];
    let attemptIndex = 0;
    function attempt() {
      if (Date.now() - start > CHECK_TIMEOUT_MS) {
        resolve(false);
        return;
      }
      const url = urls[attemptIndex++ % urls.length];
      const req = http.get(
        url,
        { timeout: 1200 },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 500) {
            resolve(true);
          } else {
            setTimeout(attempt, 300);
          }
        },
      );
      req.on('error', () => setTimeout(attempt, 300));
      req.on('timeout', () => {
        req.destroy();
        setTimeout(attempt, 300);
      });
    }
    void attempt();
  });
}

/**
 * Resolve the address Next.js should bind (issue #33).
 *
 * Next binds 0.0.0.0 unless told otherwise — `next dev` with no -H, and the
 * standalone server.js via `process.env.HOSTNAME || '0.0.0.0'`. That made the
 * whole app reachable from the LAN in *every* network mode, including
 * 'local', which is documented as needing no token. auth.ts could not be
 * relied on to stop it: 44 of the 60 olympus API routes carry no
 * requireAuth/requireReadAuth gate at all, and in local mode the gate is
 * intended to be a no-op.
 *
 * So bind the socket instead of trusting every route to police itself:
 *   lan      → 0.0.0.0, the mode that exists to be reachable, and which
 *             requires a bearer token anyway.
 *   local    → loopback only. The documented meaning of local mode.
 *   tunnel   → loopback, matching its documented "127.0.0.1 bind + Tailscale
 *             or SSH"; the tunnel provides reachability, the port does not.
 *
 * Unset or unreadable mode file → 'local' (the same default auth.ts applies),
 * hence loopback. OLYMPUS_BIND overrides, for developers who need to reach a
 * dev server from another host deliberately.
 */
function resolveNextBind(): string {
  const override = (process.env.OLYMPUS_BIND || '').trim();
  if (override) return override;
  let mode = '';
  try {
    mode = readFileSync(join(nodeOs.homedir(), '.olympus', 'network-mode'), 'utf-8').trim();
  } catch {}
  return mode === 'lan' ? '0.0.0.0' : '127.0.0.1';
}

/**
 * Spawn the Next.js server.
 */
function spawnNext(): ChildProcess {
  const bind = resolveNextBind();
  let args: string[];
  let cwd: string;

  if (isDev) {
    const nextCli = join(appRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
    if (!existsSync(nextCli)) {
      console.error(`[olympus:electron] Next.js CLI not found at: ${nextCli}`);
      console.error(`[olympus:electron] Run "npm install" in ${appRoot} first.`);
      app.quit();
      process.exit(1);
    }
    // `next dev` ignores the HOSTNAME env var, so the bind must be explicit
    // (issue #33). Without -H it defaults to 0.0.0.0.
    args = [nextCli, 'dev', '-p', String(PORT), '-H', bind];
    cwd = appRoot;
  } else {
    // The standalone path was resolved at boot (standalonePath): packaged →
    // process.resourcesPath; source run → <project>/.next/standalone. isDev is
    // false only when that file exists, so this branch never hits a missing
    // server unless the artifact vanished between boot and spawn.
    if (!existsSync(standalonePath)) {
      console.error(`[olympus:electron] Standalone server not found at: ${standalonePath}`);
      console.error(`[olympus:electron] Run "npm run build:app" (or reinstall the packaged app).`);
      app.quit();
      process.exit(1);
    }
    // #STATIC-ASSETS (the 2026-10-24 'tela cortada' specimen): the standalone
    // server serves from .next/standalone/, which does NOT contain the
    // _next/static/ chunks (CSS, JS, fonts) — those live in .next/static/.
    // In a packaged build, electron-builder copies them via extraResources;
    // in a SOURCE run they are simply absent, so the page renders as raw
    // text on a black background with infinite spinners. Symlink them in
    // before spawn (idempotent — a stale link is replaced, a real directory
    // is left alone). The same for public/.
    if (!packaged) {
      const standaloneDir = dirname(standalonePath);
      const staticSrc = join(sourceRoot, '.next', 'static');
      const staticDst = join(standaloneDir, '.next', 'static');
      const publicSrc = join(sourceRoot, 'public');
      const publicDst = join(standaloneDir, 'public');
      // #STATIC-ASSETS (the 2026-10-24 'tela cortada' specimen): the
      // standalone server serves from .next/standalone/, which does NOT
      // contain _next/static/ (CSS, JS, fonts). In a packaged build,
      // electron-builder copies them via extraResources; in a SOURCE run
      // they are absent. Symlinks don't work (the server doesn't follow
      // them for security), so we COPY. Idempotent — skip if already present.
      try {
        mkdirSync(join(standaloneDir, '.next'), { recursive: true });
        if (!existsSync(staticDst)) {
          // Use cpSync (Node 16.7+) for a recursive copy.
          cpSync(staticSrc, staticDst, { recursive: true });
          console.log('[olympus:electron] copied .next/static → standalone/.next/static');
        }
      } catch (e: any) {
        console.warn('[olympus:electron] static copy failed:', e?.message);
      }
      try {
        if (!existsSync(publicDst)) {
          cpSync(publicSrc, publicDst, { recursive: true });
          console.log('[olympus:electron] copied public → standalone/public');
        }
      } catch (e: any) {
        console.warn('[olympus:electron] public copy failed:', e?.message);
      }
    }
    args = [standalonePath];
    cwd = dirname(standalonePath);
  }

  console.log(`[olympus:electron] spawning Next.js: node ${args.join(' ')}`);
  console.log(`[olympus:electron] bind: ${bind} (network mode: ${bind === '0.0.0.0' ? 'lan' : 'loopback-only'})`);
  console.log(`[olympus:electron] cwd: ${cwd}`);

  // Use the system node binary for the Next.js child process.
  // Using process.execPath (Electron binary) would run Next.js inside an
  // Electron-managed context, which requires --no-sandbox / ELECTRON_DISABLE_SANDBOX
  // workarounds that pollute process.argv or env. The actual node binary is
  // always available via PATH inherited from the terminal that launched dev.
  const child = spawn('node', args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(PORT),
      // v0.0.96 — the standalone cwd is .next/standalone; the strategy apply
      // must resolve the REAL app root (opencode.json + scripts + bin).
      OLYMPUS_ROOT: appRoot,
      // The standalone server.js reads process.env.HOSTNAME and falls back to
      // 0.0.0.0, so this is the only lever on the packaged app's bind
      // (issue #33). `next dev` needs -H instead; see spawnNext above.
      HOSTNAME: bind,
      NODE_ENV: isDev ? 'development' : 'production',
    },
  });

  const prefix = '[olympus:next]';
  child.stdout?.on('data', (chunk: Buffer) => {
    chunk
      .toString()
      .split('\n')
      .filter(Boolean)
      .forEach((line: string) => safeConsole('log', `${prefix} ${line}`));
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    chunk
      .toString()
      .split('\n')
      .filter(Boolean)
      .forEach((line: string) => safeConsole('error', `${prefix}! ${line}`));
  });
  // #177: a dead parent terminal makes the child pipes emit EIO. Without a
  // handler that is an uncaughtException (the app died three times at the
  // compiled main.js:234 pipe write). Detach and log to the crash file.
  const guardPipe = (stream: NodeJS.ReadableStream | null | undefined, label: string) => {
    if (!stream) return;
    stream.on('error', (err: any) => {
      const code = String(err?.code || '');
      if (code === 'EIO' || code === 'EPIPE') {
        try {
          stream.removeAllListeners('data');
          (stream as any).destroy?.();
        } catch { /* already detached */ }
        logError('next-pipe-detached', err, {
          stream: label,
          note: 'parent terminal gone — pipe detached, the app stays alive',
        });
        return;
      }
      logError('next-pipe-error', err, { stream: label });
    });
  };
  guardPipe(child.stdout, 'stdout');
  guardPipe(child.stderr, 'stderr');

  child.on('exit', (code, signal) => {
    console.log(`[olympus:electron] Next.js exited (code=${code} signal=${signal})`);
    if (nextProcess === child) nextProcess = null;
    writeBootHealth({ lastNextExit: { code, signal, at: new Date().toISOString() } });
  });

  writeBootHealth({ nextSpawnedAt: new Date().toISOString() });
  return child;
}

function waitForNext(): Promise<void> {
  // An external server owns the port; the boot path skips this, and any
  // legacy caller must not block on a busy health route.
  if (nextWasSpawnedExternally) return Promise.resolve();
  const start = Date.now();
  return new Promise((resolve, reject) => {
    // Listen for the 'Ready' message on the Next.js child process stdout.
    // This is faster than polling — Turbopack prints "✓ Ready in Xms" when
    // the dev server is accepting connections. We only use the health-poll
    // as fallback when the child process isn't available (external Next.js).
    if (nextProcess?.stdout) {
      const onReady = (chunk: Buffer) => {
        if (chunk.toString().includes('✓ Ready in')) {
          resolve();
        }
      };
      nextProcess.stdout.on('data', onReady);
      // If 10s pass without the "Ready" message, fall back to polling.
      setTimeout(() => nextProcess?.stdout?.off('data', onReady), 10_000);
    }

    async function attempt(): Promise<void> {
      const elapsed = Date.now() - start;
      if (elapsed > POLL_TIMEOUT_MS) {
        const alive = !!nextProcess && nextProcess.exitCode === null && nextProcess.signalCode === null;
        if (alive || (await isPortListening('127.0.0.1', PORT, 750))) {
          console.warn('[olympus:electron] next is alive but its HTTP lane is busy — opening the window without a respawn');
          resolve();
          return;
        }
        reject(new Error(`Next.js did not start within ${POLL_TIMEOUT_MS}ms`));
        return;
      }
      const req = http.get(
        `${BASE_URL}/api/olympus/ping`,
        { timeout: 3_000 },
        (res) => {
          res.resume();
          if (res.statusCode && res.statusCode < 500) {
            // v0.0.61 — warm the PAGE before the renderer loads. Loading `/`
            // while Turbopack is still compiling its client chunks was the
            // startup crash specimen (renderer SIGSEGV on first paint).
            const warm = http.get(`${BASE_URL}/`, { timeout: 20_000 }, (pageRes) => {
              pageRes.resume();
              setTimeout(resolve, 900);
            });
            warm.on('error', () => setTimeout(resolve, 900));
            warm.on('timeout', () => { warm.destroy(); setTimeout(resolve, 900); });
          } else {
            setTimeout(() => { void attempt(); }, POLL_INTERVAL_MS);
          }
        },
      );
      req.on('error', () => setTimeout(() => { void attempt(); }, POLL_INTERVAL_MS));
      req.on('timeout', () => {
        req.destroy();
        setTimeout(() => { void attempt(); }, POLL_INTERVAL_MS);
      });
    }
    attempt();
  });
}

// ─── Window ───────────────────────────────────────────────────────────────────

let mainWindow: BrowserWindow | null = null;
// v0.0.84 edit — the live hibernation HUD (a compact /m window, not the app).
let hudWindow: BrowserWindow | null = null;
/** v0.1.12 — the GO console lives in its own renderer, never the main window. */
let goConsoleWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let hibernating = false;
let hibernationWatch: ReturnType<typeof setInterval> | null = null;
const HIBERNATION_MARKER = join(nodeOs.homedir(), '.olympus', 'hibernation.json');
const HIBERNATION_PLAN = join(nodeOs.homedir(), '.olympus', 'hibernation-plan.json');
const HIBERNATION_DEVSERVERS = join(nodeOs.homedir(), '.olympus', 'hibernation-devservers.json');
const HIBERNATE_REQUEST = join(nodeOs.homedir(), '.olympus', 'hibernate-request.json');
const WAKE_REQUEST = join(nodeOs.homedir(), '.olympus', 'wake-request.json');
// Extend the app type to track quitting state.
declare global {
  // Declaration merging requires a namespace (the Electron App type).
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Electron {
    interface App {
      isQuitting?: boolean;
    }
  }
}

function resolveIcon(): Electron.NativeImage {
  // PNG is most compatible with GTK/Wayland taskbars on Linux.
  // We prioritize PNG > ICO > favicon (SVG is skipped — nativeImage
  // does not support it).
  //
  // Using readFileSync + createFromBuffer() instead of createFromPath()
  // because createFromPath() can silently return empty images on Linux
  // depending on Electron version and display server.
  const iconRoot = packaged ? join(process.resourcesPath || '', 'next-standalone') : sourceRoot;
  const candidates = [
    join(iconRoot, 'public', 'logo.png'),
    join(iconRoot, 'public', 'logo.ico'),
    join(iconRoot, 'public', 'favicon.ico'),
    join(appRoot, 'public', 'logo.png'),
    join(appRoot, 'public', 'logo.ico'),
    join(appRoot, 'public', 'favicon.ico'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) {
      try {
        const buf = readFileSync(c);
        if (buf.length === 0) continue;
        const img = nativeImage.createFromBuffer(buf);
        if (!img.isEmpty()) {
          console.log(`[olympus:electron] loaded icon: ${c} (${buf.length} bytes)`);
          return img;
        }
      } catch (err) {
        console.warn(`[olympus:electron] failed to load icon ${c}:`, err);
      }
    }
  }
  console.warn('[olympus:electron] no icon found — using fallback');
  return nativeImage.createEmpty();
}

/**
 * On Linux/GNOME (especially Wayland), the taskbar/dock icon comes from the
 * .desktop file, not from BrowserWindow.icon. This function writes a temporary
 * .desktop entry so OLYMPUS shows its logo instead of the generic gear icon.
 *
 * The StartupWMClass key must match Electron's WM_CLASS, which is derived from
 * the first executable basename. We set --class on the command line to ensure
 * it's 'olympus' regardless of how the app was launched.
 */
function ensureLinuxDesktopEntry(): void {
  if (process.platform !== 'linux') return;
  try {
    const appsDir = join(nodeOs.homedir(), '.local', 'share', 'applications');
    mkdirSync(appsDir, { recursive: true });

    // Pick the best icon path. Packaged: resources/next-standalone/public.
    const iconRoot = packaged ? join(process.resourcesPath || '', 'next-standalone') : sourceRoot;
    let iconPath = join(iconRoot, 'public', 'logo.png');
    if (!existsSync(iconPath)) iconPath = join(iconRoot, 'public', 'logo.svg');
    if (!existsSync(iconPath)) iconPath = join(appRoot, 'public', 'logo.png');
    if (!existsSync(iconPath)) iconPath = '';
    if (!iconPath) return;

    // v0.0.62 — CLICKING THE ICON MUST WORK. The old entry ran Electron
    // directly with NO --no-sandbox; on this Linux box chrome-sandbox is not
    // setuid-root, so Electron aborted before the app started (the endless
    // loading cursor). Prefer the installed launcher (the CLI adds the flag);
    // otherwise include the flag and the X11 backend explicitly.
    const launcher = join(nodeOs.homedir(), '.local', 'bin', 'olympus-desktop');
    const useLauncher = existsSync(launcher);
    // v0.0.84 edit — the source build is NOT a packaged AppImage: Electron
    // needs the app root as its argument. `isDev` was false for `olympus
    // start` (NODE_ENV=production in the packaged main), so the icon ran
    // `electron ... %F` with no app and opened the default Electron window.
    const wayland = process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY);
    const ozone = wayland ? '--ozone-platform=wayland --enable-features=UseOzonePlatform' : '--ozone-platform=x11';
    const execPath = useLauncher
      ? launcher
      : app.isPackaged
        ? `${process.execPath} --no-sandbox ${ozone} --class=olympus %F`
        : `${process.execPath} --no-sandbox ${ozone} --class=olympus ${appRoot}`;

    // v0.2.4 — the launcher icon follows the active theme too (violet, paper,
    // ...), never the static gold PNG. Write the themed PNG to the stable path
    // and let syncLinuxDesktopIcon point the .desktop at a content-addressed
    // copy after the entry is written.
    let themedPng: Buffer | null = null;
    try { themedPng = themeIconPng(); writeStableThemeIcon(themedPng); } catch { themedPng = null; }
    const stableIcon = join(nodeOs.homedir(), '.olympus', 'theme-icon.png');
    if (!existsSync(stableIcon)) {
      try {
        mkdirSync(dirname(stableIcon), { recursive: true });
        copyFileSync(iconPath, stableIcon);
      } catch { /* the mount icon is a fallback for this session */ }
    }
    const desktopIcon = existsSync(stableIcon) ? stableIcon : iconPath;
    const desktopPath = app.isPackaged ? nodeOs.homedir() : appRoot;
    const desktopFile = join(appsDir, 'olympus.desktop');
    const content = [
      '[Desktop Entry]',
      'Type=Application',
      'Name=OLYMPUS',
      `Exec=${execPath}`,
      `Path=${desktopPath}`,
      'StartupWMClass=olympus',
      `Icon=${desktopIcon}`,
      'Terminal=false',
      'Categories=Development;Utility;',
      'StartupNotify=true',
    ].join('\n') + '\n';

    // Only write if the file doesn't already exist, or if content changed.
    const existing = existsSync(desktopFile) ? readFileSync(desktopFile, 'utf-8') : '';
    if (existing !== content) {
      writeFileSync(desktopFile, content, 'utf-8');
      console.log(`[olympus:electron] wrote .desktop entry: ${desktopFile}`);
      console.log(`[olympus:electron] Icon path: ${iconPath}`);
      console.log(`[olympus:electron] To apply icon changes, run: update-desktop-database ~/.local/share/applications/`);
    }
    if (themedPng) {
      try { syncLinuxDesktopIcon(themedPng, readThemePalette()); } catch { /* content-addressed icon optional */ }
    }
  } catch (err) {
    // Non-fatal — the app still works, just with a generic taskbar icon.
    console.warn('[olympus:electron] could not write .desktop entry:', err);
  }
}

function buildWindowOptions(): Electron.BrowserWindowConstructorOptions {
  // v0.0.32 — the window/taskbar icon follows the Appearance palette.
  const themed = themedWindowIcon();
  const appIcon = themed && !themed.isEmpty() ? themed : resolveIcon();
  const palette = readThemePalette();
  const options: Electron.BrowserWindowConstructorOptions = {
    width: 1600,
    height: 1000,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: palette.bg,
    title: 'OLYMPUS',
    icon: appIcon.isEmpty() ? undefined : appIcon,
    show: true,
    autoHideMenuBar: true,
    frame: false,
    // v0.0.61 — WINDOWED is the stable default. Fullscreen on this Linux
    // stack SIGSEGVs the renderer (exit 139) with software rendering; it is
    // now opt-in via OLYMPUS_FULLSCREEN=1 until the crash is cured.
    fullscreen: process.env.OLYMPUS_FULLSCREEN === '1',
    webPreferences: {
      webviewTag: true,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: join(__dirname, 'preload.js'),
      backgroundThrottling: false,
    },
  };
  return options;
}

/* ──────────────────────────────────────────────────────────────────────────
 * Epic N — OS suspend/resume (v0.0.32).
 *
 * The main process must write the marker BEFORE the freeze (a Next request
 * would be frozen with it). The Next side reads the same file to tell a
 * provider stall from a sleeping machine; on resume it reconciles and the
 * tray notification names the campaign state.
 * ────────────────────────────────────────────────────────────────────────── */
const SUSPEND_MARKER = join(nodeOs.homedir(), '.olympus', 'suspend.json');

function writePowerMarker(phase: 'suspend' | 'resume'): void {
  try {
    mkdirSync(dirname(SUSPEND_MARKER), { recursive: true });
    let prev: any = {};
    try { prev = JSON.parse(readFileSync(SUSPEND_MARKER, 'utf-8')); } catch { /* first run */ }
    const now = new Date().toISOString();
    const next = phase === 'suspend'
      ? { suspendedAt: now, resumedAt: null, active: true }
      : { suspendedAt: typeof prev?.suspendedAt === 'string' ? prev.suspendedAt : null, resumedAt: now, active: false };
    writeFileSync(SUSPEND_MARKER, JSON.stringify(next, null, 2) + '\n', 'utf-8');
  } catch (e) {
    console.error('[olympus:power] marker write failed:', e);
  }
}

function postPower(action: 'suspend' | 'resume'): Promise<any> {
  return postJson('/api/olympus/power', { action });
}

const TRAY_RESET_MS = 20_000;
const NOTIFY_FILE = join(nodeOs.homedir(), '.olympus', 'desktop-notifications.jsonl');
let trayIcons: Map<NotifyType, Electron.NativeImage> | null = null;
let trayResetTimer: ReturnType<typeof setTimeout> | null = null;
let trayNotificationActive = false;
let notifyOffset = 0;
// v0.0.52 — the OS badge is an attention request, not a log. Keep the live
// native notifications so focusing the window can close them (and therefore
// clear the desktop's numeric badge), and coalesce repeats.
let notifyPolicy: NotifyPolicyState = { ...EMPTY_NOTIFY_STATE };
const activeNativeNotifications = new Set<Notification>();

function closeNativeNotifications(): void {
  for (const n of activeNativeNotifications) {
    try { n.close(); } catch { /* already closed */ }
  }
  activeNativeNotifications.clear();
  trayNotificationActive = false;
  if (trayResetTimer) { clearTimeout(trayResetTimer); trayResetTimer = null; }
  setTrayIndicator(null);
}

function defaultTrayImage(): Electron.NativeImage {
  // The base tray icon is the themed mark (the palette the user picked), not
  // a static gold logo. Notification colors still override it temporarily.
  const themed = themedWindowIcon();
  if (themed && !themed.isEmpty()) return themed.resize({ width: 16, height: 16 });
  const iconPath = existsSync(join(appRoot, 'public', 'logo-32x32.png'))
    ? join(appRoot, 'public', 'logo-32x32.png')
    : join(appRoot, 'public', 'logo.png');
  const img = nativeImage.createFromPath(iconPath);
  return img.isEmpty() ? img : img.resize({ width: 16, height: 16 });
}

/** Paint the tray dot for a notification type; null restores the logo. */
function setTrayIndicator(type: NotifyType | null): void {
  if (!tray) return;
  try {
    if (!type) {
      const img = defaultTrayImage();
      if (!img.isEmpty()) tray.setImage(img);
      tray.setToolTip('OLYMPUS — click to restore');
      return;
    }
    trayIcons ??= new Map();
    let img = trayIcons.get(type);
    if (!img || img.isEmpty()) {
      const palette = readThemePalette();
      img = nativeImage.createFromBuffer(trayPng(NOTIFY_COLORS[type], 32, palette.accent)).resize({ width: 16, height: 16 });
      trayIcons.set(type, img);
    }
    tray.setImage(img);
    tray.setToolTip(`OLYMPUS — ${NOTIFY_LABELS[type]}`);
  } catch { /* the tray is optional */ }
}

function flashTray(type: NotifyType): void {
  setTrayIndicator(type);
  trayNotificationActive = true;
  if (trayResetTimer) clearTimeout(trayResetTimer);
  // While the window is hidden the dot STAYS (the user must be able to see
  // that something happened from the tray); it clears when the window shows.
  if (mainWindow && !mainWindow.isVisible()) return;
  trayResetTimer = setTimeout(() => {
    trayResetTimer = null;
    trayNotificationActive = false;
    setTrayIndicator(null);
  }, TRAY_RESET_MS);
  trayResetTimer.unref?.();
}

/**
 * v0.0.32 (Epic M) — the type colours the tray dot and the notification, so
 * "ready" (green), "error" (red), "design" (purple), "walk" (cyan),
 * "compact" (orange) and "curate" (yellow) are distinguishable at a glance.
 */
function notifyDesktop(type: NotifyType, title: string, body: string): void {
  const focused = !!(mainWindow && mainWindow.isVisible() && mainWindow.isFocused());
  const decision = decideNotification({ type, title, body, now: Date.now(), focused, state: notifyPolicy });
  notifyPolicy = decision.state;
  if (!decision.show) return;
  flashTray(type);
  // v0.0.64 — the in-app toast follows the user's theme. A native toast is
  // painted by the OS (GNOME dark, etc.) and cannot carry theme.json; when
  // the window is visible, the renderer shows the themed card instead.
  if (mainWindow && mainWindow.isVisible()) {
    try {
      mainWindow.webContents.send('olympus:notify', { type, title, body, ts: new Date().toISOString() });
      return;
    } catch { /* fall through to native */ }
  }
  try {
    if (!Notification.isSupported()) return;
    const themed = themedWindowIcon();
    const iconPath = join(appRoot, 'public', 'logo-256x256.png');
    const n = new Notification({ title, body, ...(themed && !themed.isEmpty() ? { icon: themed } : existsSync(iconPath) ? { icon: iconPath } : {}) });
    activeNativeNotifications.add(n);
    const forget = () => { activeNativeNotifications.delete(n); };
    n.on('close', forget);
    n.on('failed', forget);
    n.on('click', () => {
      closeNativeNotifications();
      // v0.0.81 — a notification is a door, even while HIBERNATING. The
      // renderer is destroyed in hibernate, so `mainWindow` is null; the old
      // handler did nothing and the click felt dead. Recreate the window
      // first (createWindow also clears the hibernation marker), then focus.
      if (!mainWindow) createWindow();
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
        const openCenter = () => {
          try { mainWindow?.webContents.send('olympus:notify-open'); } catch { /* gone */ }
        };
        try {
          if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', openCenter);
          else openCenter();
        } catch { /* best effort */ }
      }
    });
    n.show();
  } catch { /* notifications are optional */ }
}

/**
 * The Next side appends one JSON line per event; the main tails the file so
 * every surface (routes, tools, walker) can notify the tray without IPC.
 */
function startNotifyTail(): void {
  // v0.0.52 — seed at the CURRENT size. The old offset=0 replayed the whole
  // history on every boot (21 lines → GNOME badge "18"). History is archive,
  // never an alert.
  try { notifyOffset = initialNotifyOffset(statSync(NOTIFY_FILE).size); } catch { notifyOffset = 0; }
  const timer = setInterval(() => {
    refreshThemeIfChanged();
    // v0.0.96 — the local request files (phone/CLI/drill) can drive the
    // hibernate/wake lifecycle without a GUI click. They are deleted before
    // the action so a crash cannot replay a stale request.
    try {
      if (existsSync(HIBERNATE_REQUEST)) {
        let forceFree = false;
        try { forceFree = JSON.parse(readFileSync(HIBERNATE_REQUEST, 'utf-8'))?.forceFree === true; } catch { /* plain request */ }
        unlinkSync(HIBERNATE_REQUEST);
        void hibernateNow(forceFree);
      }
      if (existsSync(WAKE_REQUEST)) {
        unlinkSync(WAKE_REQUEST);
        if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
        else createWindow();
      }
    } catch { /* a request file is optional */ }
    try {
      const buf = readFileSync(NOTIFY_FILE);
      if (buf.length < notifyOffset) notifyOffset = 0;
      if (buf.length === notifyOffset) return;
      const fresh = buf.subarray(notifyOffset).toString('utf-8');
      notifyOffset = buf.length;
      for (const line of fresh.split('\n')) {
        if (!line.trim()) continue;
        try {
          const ev = JSON.parse(line);
          if (!isNotifyType(ev?.type)) continue;
          notifyDesktop(ev.type, String(ev.title ?? 'OLYMPUS'), String(ev.body ?? ''));
        } catch { /* a torn line is ignored, never fatal */ }
      }
    } catch { /* no file yet */ }
  }, 2_000);
  timer.unref?.();
}


function writeHibernationMarker(active: boolean): void {
  try {
    mkdirSync(dirname(HIBERNATION_MARKER), { recursive: true });
    writeFileSync(HIBERNATION_MARKER, JSON.stringify({ active, at: new Date().toISOString() }, null, 2) + '\n', 'utf-8');
  } catch { /* diagnostics only */ }
}

/** v0.0.96 — X quits by default; the user can opt into close-to-hibernate. */
function readCloseToHibernate(): boolean {
  try {
    const raw = JSON.parse(readFileSync(join(nodeOs.homedir(), '.olympus', 'power-prefs.json'), 'utf-8'));
    return raw?.closeToHibernate === true;
  } catch {
    return false;
  }
}

/** Restore the preview servers the hibernate route stopped, after the wake. */
async function restoreHibernatedDevServers(): Promise<void> {
  let data: any = null;
  try { data = JSON.parse(readFileSync(HIBERNATION_DEVSERVERS, 'utf-8')); } catch { return; }
  const stopped: string[] = Array.isArray(data?.stopped) ? data.stopped.filter((s: unknown) => typeof s === 'string') : [];
  // v0.1.38 — lazy wake: the route records the active project in `restore`.
  // An explicit empty array means "restore none"; only an OLD file (no
  // `restore` key) falls back to every stopped server.
  const restore: string[] = Array.isArray(data?.restore)
    ? data.restore.filter((s: unknown) => typeof s === 'string')
    : stopped;
  try { unlinkSync(HIBERNATION_DEVSERVERS); } catch { /* already gone */ }
  for (const slug of restore) {
    // The start route can return ok when the npm parent spawned but the dev
    // server exited a moment later (the Next 16.4.x security nudge is the
    // specimen). Verify with the live-preview probe and retry once; never
    // claim "restored" from a spawn result.
    let restored = false;
    let lastError = '';
    for (let attempt = 0; attempt < 3 && !restored; attempt++) {
      const r = await postJson('/api/olympus/dev-server/start', { slug }, 120_000);
      if (!r?.ok) lastError = String(r?.result?.error || r?.error || 'start refused');
      await new Promise((resolve) => setTimeout(resolve, 2_500));
      const st = await getJson(`/api/olympus/live-preview?project=${encodeURIComponent(slug)}`);
      restored = st?.running === true;
      if (!restored && !lastError) lastError = 'the spawned server did not answer the probe';
    }
    console.log(`[olympus:hibernate] preview restore ${slug}: ${restored ? 'verified' : 'failed'}`);
    if (!restored) {
      try { notifyDesktop('error', 'Preview not restored', `${slug}: ${lastError || 'probe still red'} — open Live preview → start.`); } catch { /* optional */ }
    }
  }
}

function localApiHeaders(): Record<string, string> {
  const home = process.env.OLYMPUS_HOME || join(nodeOs.homedir(), '.olympus');
  try {
    const token = readFileSync(join(home, 'session-token'), 'utf-8').trim();
    return token ? { 'x-olympus-token': token } : {};
  } catch {
    return {}; // Local mode can run before the first pairing.
  }
}

function getJson(pathname: string): Promise<any> {
  return new Promise((resolve) => {
    const req = http.get(`${BASE_URL}${pathname}`, { timeout: 5_000, headers: localApiHeaders() }, (res) => {
      let text = '';
      res.on('data', (d) => { text += String(d); });
      res.on('end', () => { try { resolve(JSON.parse(text)); } catch { resolve(null); } });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

function postJson(pathname: string, body: unknown, timeoutMs = 5_000): Promise<any> {
  return new Promise((resolve) => {
    const payload = JSON.stringify(body ?? {});
    const req = http.request(`${BASE_URL}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), ...localApiHeaders() },
      timeout: timeoutMs,
    }, (res) => {
      let text = '';
      res.on('data', (d) => { text += String(d); });
      res.on('end', () => { try { resolve(JSON.parse(text)); } catch { resolve(null); } });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
    req.write(payload);
    req.end();
  });
}

/**
 * Hibernation: keep the campaign worker (Next/opencode hop lane) alive and
 * notifications on, but free the UI. The renderer is DESTROYED (not hidden);
 * the app chat server on :3777 is stopped. The live preview stays up unless
 * the user stops it (a visual hop may need it).
 */
async function hibernateNow(forceFree = false): Promise<void> {
  if (hibernating) return;
  hibernating = true;
  writeHibernationMarker(true);
  try { tray?.setToolTip('OLYMPUS — hibernating (campaign running; notifications on)'); } catch { /* tray gone */ }
  // v0.0.92 — hibernation without a valid plan used to become a silent
  // 60-minute attended walk. If the user did not set a window, authorize a
  // default 8h; if the old plan expired, replace it. The marker is written
  // first so the walker never sees a half-state.
  try {
    const raw = JSON.parse(readFileSync(HIBERNATION_PLAN, 'utf-8'));
    const until = Date.parse(String(raw?.until ?? ''));
    if (raw?.active !== true || !Number.isFinite(until) || until <= Date.now()) {
      await postJson('/api/olympus/power/hibernate-plan', { hours: 8, autoResume: true }, 10_000);
    }
  } catch {
    await postJson('/api/olympus/power/hibernate-plan', { hours: 8, autoResume: true }, 10_000);
  }

  // v0.0.96 — THE GATE. The route waits for active warm turns (up to 60s),
  // keeps a preview a live hop needs, and stops the idle ones. The renderer
  // is destroyed only after the route answers; a deferred hibernate keeps the
  // window and tells the user why instead of cutting a live answer.
  const result = await postJson('/api/olympus/chat/hibernate', { waitMs: 60_000, forceFree }, 70_000);
  if (!result || result.ok !== true) {
    hibernating = false;
    writeHibernationMarker(false);
    try { tray?.setToolTip('OLYMPUS'); } catch { /* tray gone */ }
    try {
      notifyDesktop('error', 'Hibernation postponed', result?.error || 'The chat turn did not settle; the window stays so nothing is cut.');
    } catch { /* optional */ }
    return;
  }

  if (mainWindow) {
    const win = mainWindow;
    mainWindow = null;
    // v0.0.81 — hide first, destroy on the next tick. Destroying a visible
    // renderer synchronously froze the Linux compositor long enough for the
    // window manager to paint "application is not responding". The hide is
    // an urgent paint; the destroy is cheap once the surface is gone.
    try { win.hide(); } catch { /* already gone */ }
    setTimeout(() => { try { win.destroy(); } catch { /* gone */ } }, 0);
  }
  startHibernationWatch();
  // v0.1.11 — hibernation lives in the Linux tray/statusbar only.
  // Never create a taskbar window: closing the window is not "open another".
  // v0.1.38 — the route returns the measured reclaim; show it honestly.
  const freedMb = Number(result?.freedMb) || 0;
  try {
    tray?.setToolTip('OLYMPUS — hibernating (campaign running; notifications on)');
    notifyDesktop('walk', 'OLYMPUS hibernating', `The window is closed; the campaign keeps running and you will be notified on done/park. Restore from the tray.${freedMb > 0 ? ` ${freedMb} MB reclaimed.` : ''}`);
  } catch { /* tray may be gone */ }
  console.log(`[olympus:hibernate] renderer destroyed; chat stopped; preview stopped=${(result.devServers || []).join(',') || 'none'} kept=${(result.kept || []).join(',') || 'none'}; freed=${freedMb}MB; campaign stays alive`);
}

/**
 * v0.0.84 edit — THE LIVE HIBERNATION HUD.
 *
 * Hibernation destroys the full renderer (low memory) but keeps the Next
 * server. This small, themed window loads the mobile companion `/m` with the
 * session token, so the user can see progress, spend and hops on the PC
 * without waking the app. The same `/m` is reachable from the phone.
 */
/** v0.2.4 — movable/dockable HUD: remember the user's last position/size. */
function hudBoundsFile(): string { return join(nodeOs.homedir(), '.olympus', 'hud-bounds.json'); }
function readHudBounds(): { x: number; y: number; width: number; height: number } | null {
  try {
    const raw = JSON.parse(readFileSync(hudBoundsFile(), 'utf-8'));
    if (!raw || ![raw.x, raw.y, raw.width, raw.height].every((n: any) => Number.isFinite(n))) return null;
    const width = Math.max(300, Math.min(900, Math.round(raw.width)));
    const height = Math.max(160, Math.min(1400, Math.round(raw.height)));
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return raw.x + width > a.x + 40 && raw.x < a.x + a.width - 40 && raw.y + 20 > a.y && raw.y < a.y + a.height - 40;
    });
    return visible ? { x: Math.round(raw.x), y: Math.round(raw.y), width, height } : null;
  } catch { return null; }
}
function saveHudBounds(): void {
  if (!hudWindow || hudWindow.isDestroyed()) return;
  try {
    const b = hudWindow.getBounds();
    const dir = join(nodeOs.homedir(), '.olympus');
    mkdirSync(dir, { recursive: true });
    writeFileSync(hudBoundsFile(), JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, compact: b.width <= 360, savedAt: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 });
  } catch { /* best effort */ }
}

function showHud(hibernateMode = false): void {
  if (hudWindow && !hudWindow.isDestroyed()) {
    try {
      hudWindow.setAlwaysOnTop(!hibernateMode, hibernateMode ? 'normal' : 'floating');
      hudWindow.setTitle(hibernateMode ? 'OLYMPUS — hibernating' : 'OLYMPUS — live status');
      hudWindow.showInactive();
    } catch { /* gone */ }
    return;
  }
  let token = '';
  try { token = readFileSync(join(nodeOs.homedir(), '.olympus', 'session-token'), 'utf-8').trim(); } catch { /* no token */ }
  let width = 420;
  let height = 720;
  let x: number | undefined;
  let y: number | undefined;
  try {
    const area = screen.getPrimaryDisplay().workArea;
    width = Math.min(420, area.width - 24);
    height = Math.min(720, area.height - 24);
    x = area.x + area.width - width - 12;
    y = area.y + area.height - height - 12;
  } catch { /* screen before ready — Electron centres it */ }
  const saved = readHudBounds();
  if (saved) { width = saved.width; height = saved.height; x = saved.x; y = saved.y; }
  hudWindow = new BrowserWindow({
    width, height: hibernateMode ? Math.min(440, height) : height, x, y,
    frame: false,
    resizable: true,
    alwaysOnTop: !hibernateMode,
    skipTaskbar: true,
    backgroundColor: '#0A0E16',
    title: hibernateMode ? 'OLYMPUS — hibernating' : 'OLYMPUS — live status',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: join(__dirname, 'hud-preload.js'),
      backgroundThrottling: false,
    },
  });
  try { hudWindow.setAlwaysOnTop(!hibernateMode, hibernateMode ? 'normal' : 'floating'); } catch { /* platform */ }
  const url = token ? `${BASE_URL}/m/widget#t=${encodeURIComponent(token)}&hud=1` : `${BASE_URL}/m/widget#hud=1`;
  const load = () => { try { void hudWindow?.loadURL(url).catch(() => { /* retry below */ }); } catch { /* gone */ } };
  load();
  hudWindow.webContents.on('did-fail-load', (_e, code, _desc, _url, isMain) => {
    if (!isMain || code === -3) return;
    setTimeout(load, 1500);
  });
  hudWindow.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') { try { hudWindow?.hide(); } catch { /* gone */ } }
  });
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleSave = () => { if (saveTimer) clearTimeout(saveTimer); saveTimer = setTimeout(() => { saveTimer = null; saveHudBounds(); }, 250); };
  hudWindow.on('moved', scheduleSave);
  hudWindow.on('resized', scheduleSave);
  hudWindow.on('close', () => saveHudBounds());
  hudWindow.on('closed', () => { if (saveTimer) clearTimeout(saveTimer); hudWindow = null; });
  try { hudWindow.showInactive(); } catch { /* the window may be gone */ }
}

function closeHud(): void {
  if (!hudWindow) return;
  try { hudWindow.destroy(); } catch { /* gone */ }
  hudWindow = null;
}

/** v0.0.96 — collapse/expand the HUD without recreating it. */
function setHudCompact(compact: boolean): void {
  if (!hudWindow || hudWindow.isDestroyed()) return;
  const width = compact ? 340 : 420;
  const height = compact ? 190 : 720;
  try {
    const cur = hudWindow.getBounds();
    const area = screen.getDisplayMatching(cur).workArea;
    // Keep the user's chosen spot (clamped into the display); never snap back to a corner.
    const x = Math.min(Math.max(cur.x, area.x), area.x + area.width - width);
    const y = Math.min(Math.max(cur.y, area.y), area.y + area.height - height);
    hudWindow.setBounds({ x, y, width, height }, true);
    saveHudBounds();
  } catch { /* window gone */ }
}

function startHibernationWatch(): void {
  if (hibernationWatch) return;
  let baseline = true;
  let lastKey = '';
  hibernationWatch = setInterval(async () => {
    const d = await getJson('/api/olympus/run-state');
    if (!d) return;
    const completed = d?.hops?.completed ?? 0;
    const total = d?.hops?.completed != null ? undefined : undefined;
    const parked = d?.hops?.parked ?? null;
    const key = `${d?.verdict ?? ''}|${completed}|${parked?.hopId ?? ''}`;
    if (baseline) { baseline = false; lastKey = key; return; }
    if (key === lastKey) return;
    const prev = lastKey.split('|');
    lastKey = key;
    // v0.0.85 — the walker appends hop done/park to the shared notification
    // file and the tail above already delivers it to the tray and the phone.
    // This poll only reports transitions that are not a hop event, so one
    // settle never rings twice.
    if (parked && parked.hopId !== prev[2]) {
      /* delivered by the file tail (the walker appended it) */
    } else if (completed > Number(prev[1] ?? 0)) {
      /* delivered by the file tail (the walker appended it) */
    } else {
      notifyDesktop('walk', 'OLYMPUS', d?.line ?? 'Campaign state changed.');
    }
  }, 15_000);
  hibernationWatch.unref?.();
}

function stopHibernationWatch(): void {
  if (hibernationWatch) clearInterval(hibernationWatch);
  hibernationWatch = null;
}


/**
 * v0.0.32 — the boot splash: the same pure-SVG loader the app uses, painted
 * while Next compiles. Without it the window was blank/white until the first
 * navigation answered.
 */

const THEME_FILE = join(nodeOs.homedir(), '.olympus', 'theme.json');
const DEFAULT_PALETTE = {
  accent: '#D4A574', purple: '#9B7BAE', cyan: '#6BAEB5', green: '#7BAE8E',
  amber: '#C4A265', red: '#C4756A', blue: '#6B8FB5', teal: '#6BAE9B',
  bg: '#0A0E16', text: '#B8B8B8',
};
let themeMtimeMs = 0;
let themedIcon: Electron.NativeImage | null = null;

/** The palette the user picked in Settings → Appearance (theme.json). */
/** The icon family the user picked (classic | orbit | peak | monogram). */
function readThemeIconId(): string {
  // v0.2.4 — follow the icon family saved in theme.json (classic by default).
  try {
    const raw = JSON.parse(readFileSync(THEME_FILE, 'utf-8'));
    const id = typeof raw?.iconId === 'string' ? raw.iconId : 'classic';
    return ['classic', 'orbit', 'peak', 'monogram'].includes(id) ? id : 'classic';
  } catch { return 'classic'; }
}

function readThemePalette(): typeof DEFAULT_PALETTE {
  try {
    const raw = JSON.parse(readFileSync(THEME_FILE, 'utf-8'));
    const p = raw?.palette ?? {};
    return {
      accent: typeof p.gold === 'string' ? p.gold : DEFAULT_PALETTE.accent,
      purple: typeof p.purple === 'string' ? p.purple : DEFAULT_PALETTE.purple,
      cyan: typeof p.cyan === 'string' ? p.cyan : DEFAULT_PALETTE.cyan,
      green: typeof p.green === 'string' ? p.green : DEFAULT_PALETTE.green,
      amber: typeof p.amberSoft === 'string' ? p.amberSoft : DEFAULT_PALETTE.amber,
      red: typeof p.red === 'string' ? p.red : DEFAULT_PALETTE.red,
      blue: typeof p.blue === 'string' ? p.blue : DEFAULT_PALETTE.blue,
      teal: typeof p.teal === 'string' ? p.teal : DEFAULT_PALETTE.teal,
      bg: typeof p.bg === 'string' ? p.bg : DEFAULT_PALETTE.bg,
      text: typeof p.text === 'string' ? p.text : DEFAULT_PALETTE.text,
    };
  } catch {
    return DEFAULT_PALETTE;
  }
}


/** v0.0.61 — the reconnect/error pages are OLYMPUS, not a bare Electron
 *  screen: the same animated peak, the live theme palette, no scrollbar. */
function brandPage(opts: { title: string; detail: string; hint?: string; button?: string }): string {
  const p = readThemePalette();
  const hex = p.bg.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16) || 0;
  const g = parseInt(hex.slice(2, 4), 16) || 0;
  const b = parseInt(hex.slice(4, 6), 16) || 0;
  const light = (r * 299 + g * 587 + b * 114) / 1000 > 140;
  const panel = light ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)';
  const line = light ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>OLYMPUS</title>
<meta name="theme-color" content="${p.bg}">
<style>
html,body{margin:0;height:100%;overflow:hidden;background:${p.bg};color:${p.text};font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;color-scheme:${light ? 'light' : 'dark'}}
.wrap{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:32px;box-sizing:border-box;text-align:center}
.mark{width:132px;height:132px}
.orbit{transform-origin:64px 64px;animation:spin 18s linear infinite}
.orbit.second{animation:tilt 24s linear infinite}
@keyframes tilt{from{transform:rotate(38deg)}50%{transform:rotate(-142deg) rotateX(55deg)}to{transform:rotate(-322deg)}}
@media(prefers-reduced-motion:reduce){.mark *{animation:none!important}}
.peak{transform-origin:64px 64px;animation:breathe 4.6s ease-in-out infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes breathe{0%,100%{transform:scale(.98);opacity:.94}50%{transform:scale(1.02);opacity:1}}
h1{color:${p.accent};font-size:13px;margin:0;font-weight:600;letter-spacing:.22em;text-transform:uppercase}
p{color:${p.text};opacity:.72;font-size:11px;margin:0;line-height:1.6;max-width:560px}
.hint{margin-top:6px;padding:12px 14px;border:1px solid ${line};background:${panel};border-radius:10px;text-align:left;font-size:10px;line-height:1.7;max-width:620px}
.hint strong{color:${p.accent};font-weight:600}
button{margin-top:4px;padding:8px 16px;background:${p.accent}22;color:${p.accent};border:1px solid ${p.accent}66;border-radius:8px;cursor:pointer;font-family:inherit;font-size:11px;letter-spacing:.08em}
button:hover{background:${p.accent}33}
</style></head><body><div class="wrap">
<svg class="mark" viewBox="0 0 128 128" role="img" aria-label="OLYMPUS">
  <ellipse class="orbit" cx="64" cy="64" rx="56" ry="22" transform="rotate(-24 64 64)" fill="none" stroke="${p.accent}" stroke-width="1.8" opacity=".62"/>
  <ellipse class="orbit second" cx="64" cy="64" rx="56" ry="22" transform="rotate(38 64 64)" fill="none" stroke="${p.cyan}" stroke-width="1.4" opacity=".48"/>
  <path class="peak" d="M64 37.5 L88 90.5 L75 90.5 L64 69.5 L53 90.5 L40 90.5 Z" fill="${p.accent}"/>
  <circle cx="64" cy="28" r="2.6" fill="${p.purple}"/><circle cx="112" cy="52.5" r="2.8" fill="${p.cyan}"/><circle cx="16" cy="82.5" r="2.6" fill="${p.green}"/>
</svg>
<h1>${opts.title}</h1>
<p>${opts.detail}</p>
${opts.hint ? `<div class="hint">${opts.hint}</div>` : ''}
${opts.button ? `<button onclick="location.reload()">${opts.button}</button>` : ''}
</div></body></html>`;
}

function syncLinuxDesktopIcon(png: Buffer, palette: typeof DEFAULT_PALETTE): void {
  if (process.platform !== 'linux') return;
  try {
    const home = nodeOs.homedir();
    let largePng: Buffer | undefined;
    try {
      const image = nativeImage.createFromBuffer(png);
      if (!image.isEmpty()) largePng = image.resize({ width: 512, height: 512 }).toPNG();
    } catch { /* keep the 256px copy in both hicolor sizes */ }
    writeContentAddressedDesktopIcon(
      png, home, join(home, '.local', 'share', 'applications', 'olympus.desktop'), JSON.stringify(palette), largePng,
    );
  } catch { /* icon caching is optional */ }
}

/** The themed OLYMPUS mark as a 256px PNG (classic or chosen icon family). */
function themeIconPng(): Buffer {
  const palette = readThemePalette();
  return themeMarkPng({
    accent: palette.accent, purple: palette.purple, bg: palette.bg,
    cyan: palette.cyan, green: palette.green, red: palette.red,
    amber: palette.amber, blue: palette.blue, teal: palette.teal,
  }, 256, readThemeIconId());
}

/** Keep ~/.olympus/theme-icon.png current (used by launchers that pin it). */
function writeStableThemeIcon(png: Buffer): string {
  const file = join(nodeOs.homedir(), '.olympus', 'theme-icon.png');
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    let current: Buffer | null = null;
    try { current = readFileSync(file); } catch { current = null; }
    if (!current || !current.equals(png)) {
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, png, { mode: 0o644 });
      renameSync(tmp, file);
    }
  } catch { /* best effort */ }
  return file;
}

/** The window/taskbar icon, generated in the user's palette. */
function themedWindowIcon(): Electron.NativeImage | null {
  try {
    const palette = readThemePalette();
    const png = themeIconPng();
    writeStableThemeIcon(png);
    themedIcon = nativeImage.createFromBuffer(png);
    syncLinuxDesktopIcon(png, palette);
    return themedIcon;
  } catch {
    return null;
  }
}

/** Re-read theme.json; repaint the window/tray when the user changed it. */
function refreshThemeIfChanged(): void {
  try {
    const st = statSync(THEME_FILE);
    if (st.mtimeMs === themeMtimeMs) return;
    themeMtimeMs = st.mtimeMs;
    const icon = themedWindowIcon();
    if (icon && mainWindow) {
      try { mainWindow.setIcon(icon); } catch { /* platform */ }
    }
    if (tray) {
      trayIcons = null; // the dots ring in the new accent
      if (!trayNotificationActive) setTrayIndicator(null);
      tray.setToolTip('OLYMPUS — click to restore');
    }
  } catch { /* no theme file */ }
}

function splashDataUrl(): string {
  try {
    const palette = readThemePalette();
    const svg = readFileSync(join(appRoot, 'public', 'olympus-loader.svg'), 'utf-8')
      .split('#D4A574').join(palette.accent)
      .split('#9B7BAE').join(palette.purple)
      .split('#6BAEB5').join(palette.cyan)
      .split('#7BAE8E').join(palette.green)
      .split('#C4A265').join(palette.amber)
      .split('#0B0B0D').join(palette.bg);
    const b64 = Buffer.from(svg, 'utf-8').toString('base64');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>OLYMPUS</title>
<style>html,body{margin:0;height:100%;background:${palette.bg};overflow:hidden}
body{display:flex;align-items:center;justify-content:center}
img{width:min(58vmin,420px);height:auto;filter:drop-shadow(0 0 24px ${palette.accent}2e)}</style>
</head><body><img src="data:image/svg+xml;base64,${b64}" alt="OLYMPUS — loading"></body></html>`;
    return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  } catch {
    return '';
  }
}

function createWindow() {
  closeHud();
  const wokeFromHibernate = hibernating;
  if (hibernating) {
    hibernating = false;
    writeHibernationMarker(false);
    stopHibernationWatch();
    try { tray?.setToolTip('OLYMPUS — click to restore'); } catch { /* tray gone */ }
    console.log('[olympus:hibernate] waking — window recreated');
  }
  mainWindow = new BrowserWindow(buildWindowOptions());

  // v0.0.61 — the fullscreen shortcut is disabled until the renderer SIGSEGV
  // is cured; OLYMPUS_FULLSCREEN=1 starts fullscreen explicitly.
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return;
    const isF11 = input.key === 'F11';
    const isChord = (input.control || input.meta) && input.shift && input.key.toLowerCase() === 'f';
    if ((isF11 || isChord) && process.env.OLYMPUS_FULLSCREEN === '1') {
      mainWindow?.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  // v0.0.52 — focusing the window acknowledges the desktop alerts. Closing
  // the native notifications is what clears the GNOME badge (the "18").
  mainWindow.on('focus', () => { closeNativeNotifications(); });
  mainWindow.on('show', () => { closeNativeNotifications(); });
  mainWindow.on('restore', () => { closeNativeNotifications(); });

  mainWindow.once('ready-to-show', () => {
    console.log('[olympus:electron] ready-to-show — showing the window');
    mainWindow?.show();
    mainWindow?.focus();
    trayNotificationActive = false;
    setTrayIndicator(null);
    if (isDev) {
      // Open DevTools automatically in dev mode for debugging.
      // mainWindow?.webContents.openDevTools({ mode: 'detach' });
    }
  });

  // Handle load failures explicitly — force window visible + show error page.
  // #146 AUTO-RECOVERY (the ERR_CONNECTION_REFUSED specimen, 2026-10-18):
  // a -102 at load time means the Next server is down (a cold start still
  // compiling, or the server died). The user manually closing/reopening
  // the app to babysit a cold start is a dead UX — the app now recovers
  // ITSELF: it respawns its own server when it owns it (the external-
  // server lane is now isolated from benches by the #146 port guard), then
  // probes + reloads automatically, up to 8 rounds (~2.5min) before the
  // honest error screen. The counter resets on a successful load.
  let loadFailCount = 0;
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMain) => {
    console.error(`[olympus:electron] did-fail-load: code=${errorCode} desc="${errorDescription}" url=${validatedURL} isMain=${isMain}`);
    if (!isMain) return; // Only handle main-frame failures.
    // v0.0.96 — -3 is ERR_ABORTED: a navigation superseded by another
    // loadURL (the wake splash → APP_URL, or the recovery page itself). It is
    // NOT a server failure; treating it as one created a self-sustaining
    // reload loop after hibernate wake.
    if (errorCode === -3) return;
    // Force-show the window so the user sees the recovery/error page.
    mainWindow?.show();

    if (errorCode === -102 && loadFailCount < 8) {
      loadFailCount++;
      const attempt = loadFailCount;
      const reconnectHtml = brandPage({ title: 'Reconnecting the workspace', detail: `Attempt ${attempt} of 8 — probing the server, respawning if needed, reloading on green…` });
      mainWindow?.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(reconnectHtml));
      void (async () => {
        // Respawn when the server is gone. v0.0.70 — the old check required
        // `nextProcess` to be non-null, but the exit handler NULLS it, so a
        // dead dev server could never respawn (the 2026-11-03 specimen: the
        // app sat on ERR_CONNECTION_REFUSED while the walk died with it).
        if (!nextProcess || nextProcess.exitCode !== null || nextProcess.signalCode !== null) {
          // v0.0.98-11 — if the port answers, reuse it; only spawn when free.
          if ((await isPortListening('127.0.0.1', PORT, 750)) || (await isNextAlreadyRunning())) {
            console.log('[olympus:electron] reconnect: port already answered — reusing it.');
            nextWasSpawnedExternally = true;
          } else {
            console.log('[olympus:electron] our Next server is gone — respawning…');
            try { nextProcess = spawnNext(); } catch (e) { console.error('[olympus:electron] respawn failed', e); }
          }
        }
        // Probe with bounded patience; reload on green (a failed reload
        // re-enters this handler → the next round, until 8).
        const start = Date.now();
        while (Date.now() - start < 20_000) {
          const ok = await isNextAlreadyRunning();
          if (ok) { loadFailCount = 0; console.log('[olympus:electron] server back — reloading.'); mainWindow?.loadURL(APP_URL); return; }
          await new Promise((r) => setTimeout(r, 2_000));
        }
        mainWindow?.loadURL(APP_URL);
      })();
      return;
    }
    if (errorCode === -102) {
      loadFailCount = 0; // exhausted — reset for the manual Reload click.
    }
    // Build an inline error page (data: URL) so we don't depend on Next.js.
    const html = brandPage({ title: 'OLYMPUS — failed to load the workspace', detail: `The server at ${BASE_URL} could not be loaded (error ${errorCode}: ${errorDescription}).`, hint: 'Wait 30 seconds and reload. If it persists, run <strong>node scripts/olympus-doctor.js</strong> and check the console output.', button: 'Reload' });
    mainWindow?.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  });

  // Forward maximize/unmaximize events to the renderer so the StatusBar's
  // custom maximize button can toggle its icon.
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('olympus:window-maximize-changed', true);
  });
  // v0.1.14 — THE SERVER WATCHDOG THAT NEVER REPLACES A LIVE PROCESS.
  // The health route can be busy during a planning turn, a walk or swap
  // pressure. Process liveness + /ping are the truth; a live Next is never
  // spawned over, and a turn/walk/memory-pressure is never cut.
  let healthMisses = 0;
  let nextWatchdogAt = 0;
  let watchdogBusy = false;
  writeMemoryPressureProbe();
  const memoryProbe = setInterval(writeMemoryPressureProbe, 15_000);
  memoryProbe.unref?.();
  const watchdog = setInterval(() => {
    if (!mainWindow || app.isQuitting) return;
    if (watchdogBusy) return;
    lastWatchdogAt = new Date().toISOString();
    writeBootHealth();
    if (Date.now() < nextWatchdogAt) return;
    const req = http.get(`${BASE_URL}/api/olympus/ping`, { timeout: 2_000 }, (res) => {
      res.resume();
      if (res.statusCode && res.statusCode < 500) { healthMisses = 0; return; }
      healthMisses += 1;
    });
    req.on('error', () => { healthMisses += 1; });
    req.on('timeout', () => { req.destroy(); healthMisses += 1; });
    if (healthMisses < 3) return;
    healthMisses = 0;
    watchdogBusy = true;
    void (async () => {
      try {
        const alive = !!nextProcess && nextProcess.exitCode === null && nextProcess.signalCode === null;
        const portAlive = alive ? true : await isPortListening('127.0.0.1', PORT, 750);
        const decision = decideWatchdog({
          pingOk: false,
          processAlive: alive,
          portAlive,
          activeTurn: hasActiveTurnMarker(),
          activeWalk: hasActiveWalkMarker(),
          memoryPressure: memoryPressureMarker(),
        });
        writeBootHealth({ watchdog: decision.action, watchdogReason: decision.reason });
        if (decision.action === 'healthy' || decision.action === 'busy') {
          // Keep the window and the campaign. A busy server is not a dead one.
          nextWatchdogAt = Date.now() + 30_000;
          return;
        }
        if (decision.action === 'attach') {
          nextWatchdogAt = Date.now() + 30_000;
          const current = (() => { try { return mainWindow?.webContents.getURL() || ''; } catch { return ''; } })();
          if (!current.startsWith(APP_URL)) {
            try { mainWindow?.loadURL(APP_URL); } catch { /* the error page owns it */ }
          }
          return;
        }
        // Only a dead process with a free port reaches here.
        watchdogRespawns += 1;
        lastRespawnAt = new Date().toISOString();
        console.log(`[olympus:electron] watchdog: spawning Next (${decision.reason}) (${watchdogRespawns})`);
        try {
          nextProcess = spawnNext();
          nextWatchdogAt = Date.now() + 60_000;
          writeBootHealth({ watchdog: 'respawn', watchdogReason: decision.reason });
        } catch (e) {
          console.error('[olympus:electron] watchdog respawn failed', e);
          nextWatchdogAt = Date.now() + 30_000;
          return;
        }
        const started = Date.now();
        while (Date.now() - started < 30_000) {
          if (await isNextAlreadyRunning()) {
            writeBootHealth({ watchdog: 'ready', watchdogReason: decision.reason });
            const current = (() => { try { return mainWindow?.webContents.getURL() || ''; } catch { return ''; } })();
            if (!current.startsWith(APP_URL)) {
              try { mainWindow?.loadURL(APP_URL); } catch { /* the error page owns it */ }
            }
            return;
          }
          await new Promise((r) => setTimeout(r, 1500));
        }
      } finally {
        watchdogBusy = false;
      }
    })();
  }, 10_000);
  watchdog.unref?.();
  mainWindow.on('closed', () => { clearInterval(watchdog); clearInterval(memoryProbe); });
  mainWindow.on('closed', () => clearInterval(watchdog));

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('olympus:window-maximize-changed', false);
  });

  // Open external links (target=_blank, window.open) in the system browser.
  // v0.0.4 (the user's directive): ONLY the app's own origin stays in-app —
  // every OTHER localhost port (the live preview's dev-server URL, the
  // ephemeral gates, anything on 127.0.0.1:<other-port>) opens in the
  // user's DEFAULT browser when clicked. The old rule lumped all 127.0.0.1
  // into in-app windows, so the live preview's "open ↗" opened an Electron
  // window instead of the browser.
  const isAppOrigin = (url: string): boolean =>
    url === BASE_URL || url.startsWith(BASE_URL + '/');
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAppOrigin(url)) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAppOrigin(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // v0.0.32 — show the branded splash first, then navigate when the server
  // actually answers. The in-app boot overlay takes over from there.
  const splash = splashDataUrl();
  if (splash) {
    void mainWindow.loadURL(splash).catch(() => {});
    void (async () => {
      for (let i = 0; i < 240; i += 1) {
        if (!mainWindow) return;
        try { if (await isNextAlreadyRunning()) break; } catch { /* keep waiting */ }
        await new Promise((r) => setTimeout(r, 500));
      }
      try {
        void mainWindow?.loadURL(APP_URL).then(() => {
          if (wokeFromHibernate) setTimeout(() => { void restoreHibernatedDevServers(); }, 1500);
        }).catch(() => { /* the error page owns it */ });
      } catch { /* the error page owns it */ }
    })();
  } else {
    void mainWindow.loadURL(BASE_URL).then(() => {
      if (wokeFromHibernate) setTimeout(() => { void restoreHibernatedDevServers(); }, 1500);
    }).catch(() => { /* the error page owns it */ });
  }

  mainWindow.on('show', () => {
    trayNotificationActive = false;
    setTrayIndicator(null);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    // v0.1.26 — the app must never be left as a preview-only shell. A
    // separate preview window (window.open) kept the process alive after the
    // main window closed; reopening OLYMPUS then showed only the project
    // site. Close the preview windows with the shell; a real quit follows.
    for (const win of BrowserWindow.getAllWindows()) {
      try {
        const url = win.webContents.getURL();
        if (url.includes('/preview-window') || url.includes('/share/')) win.close();
      } catch { /* already gone */ }
    }
  });

  // ─── SYSTEM TRAY — minimize to background ────────────────────────────────
  // The user wants to keep OLYMPUS running while playing games etc. without
  // it consuming the taskbar. The tray icon lives in the notification area;
  // closing the window hides it instead of quitting. Double-click restores.
  if (!tray) {
    try {
      // v0.0.34 — the tray opens with the ORIGINAL mark in the active
      // palette (not the static gold fallback); notifications still paint
      // their type color on top and restore this mark afterwards.
      const themed = defaultTrayImage();
      if (!themed.isEmpty()) {
        tray = new Tray(themed);
      } else {
        const iconPath = existsSync(join(appRoot, 'public', 'logo-32x32.png'))
          ? join(appRoot, 'public', 'logo-32x32.png')
          : join(appRoot, 'public', 'logo.png');
        const icon = nativeImage.createFromPath(iconPath);
        tray = new Tray(icon.resize({ width: 16, height: 16 }));
      }
      tray.setToolTip('OLYMPUS — click to restore');
      const contextMenu = Menu.buildFromTemplate([
        { label: 'Show OLYMPUS', click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } else createWindow(); } },
        { label: 'Hide to tray', click: () => { if (mainWindow) mainWindow.hide(); } },
        { label: 'Hibernate (low memory)', click: () => { void hibernateNow(); } },
        { label: 'Live status HUD', click: () => showHud() },
        { label: 'Hide HUD', click: () => closeHud() },
        { type: 'separator' },
        { label: 'Quit OLYMPUS', click: () => { app.isQuitting = true; app.quit(); } },
      ]);
      tray.setContextMenu(contextMenu);
      tray.on('double-click', () => {
        if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
        else createWindow();
      });
      console.log('[olympus:electron] system tray created');
    } catch (err: any) {
      console.warn('[olympus:electron] tray creation failed:', err?.message);
    }
  }

  // v0.0.61 — CLOSE MEANS CLOSE. The old handler hid every close to the tray;
  // the user clicked X and the app "refused to close" (it was in the tray).
  // Background work has its own explicit contract (hibernate). Only a
  // hibernating app keeps the window hidden on close; otherwise X quits.
  mainWindow.on('close', (event) => {
    if (app.isQuitting) return;
    // v0.1.5 — X means HIBERNATE by default: the campaign stays alive and
    // the tray Quit is the explicit exit. The closeToHibernate preference is
    // still honoured for users who prefer a hard quit.
    if (readCloseToHibernate()) {
      event.preventDefault();
      void hibernateNow();
      return;
    }
    app.isQuitting = true;
    // v0.1.36 — CLOSE MEANS QUIT. Setting the flag alone left the Electron
    // main + Next server alive when a hidden HUD/tray window kept
    // `window-all-closed` from firing (the 1.68 GB "closed" app specimen).
    setImmediate(() => { try { app.quit(); } catch { /* quitting */ } });
  });

  // A dead renderer must never leave a zombie window that cannot be closed.
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[olympus:electron] renderer gone:', details.reason);
    try { mainWindow?.destroy(); } catch { /* gone */ }
    mainWindow = null;
    // Three crashes in two minutes is a loop, not a hiccup: the global
    // handler relaunches in safe mode. Do not recreate here.
    if (rendererCrashTimes.filter((t) => Date.now() - t < 120_000).length >= 3) return;
    if (!app.isQuitting && !hibernating) {
      setTimeout(() => { if (!mainWindow) createWindow(); }, 900);
    }
  });

  // When restored from tray, notify the renderer to resume full polling.
  mainWindow.on('show', () => {
    mainWindow?.webContents.send('olympus:background-mode', false);
  });
}

// ─── IPC handlers ─────────────────────────────────────────────────────────────

// Async handlers (invoke/handle) -------------------------------------------------

ipcMain.handle('olympus:open-external', (_e, url: string) => {
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return;
  shell.openExternal(url);
});

/**
 * v0.1.12 — open the authenticated GO console in an isolated BrowserWindow.
 * A renderer crash there cannot reload or kill the main OLYMPUS window. The
 * window uses the default session, so the existing console login is kept.
 */
async function openGoConsoleWindow(url: string, hidden = false): Promise<boolean> {
  if (typeof url !== 'string' || !/^https:\/\/opencode\.ai\/console/i.test(url)) return false;
  if (goConsoleWindow && !goConsoleWindow.isDestroyed()) {
    // v0.1.19.1 — a hidden background sync must stay hidden; only an explicit
    // user open (hidden=false) raises and focuses the window.
    if (!hidden) {
      try { goConsoleWindow.show(); goConsoleWindow.focus(); } catch { /* gone */ }
    }
    return true;
  }
  const win = new BrowserWindow({
    width: 1100,
    height: 820,
    minWidth: 720,
    minHeight: 520,
    backgroundColor: '#0A0E16',
    title: 'OLYMPUS — GO console',
    autoHideMenuBar: true,
    show: !hidden,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: join(__dirname, 'go-console-preload.js'),
      backgroundThrottling: false,
    },
  });
  goConsoleWindow = win;
  win.on('closed', () => { if (goConsoleWindow === win) goConsoleWindow = null; });
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error(`[olympus:go-console] renderer gone (${details.reason}); main window untouched`);
  });
  try { await win.loadURL(url); } catch (err: any) {
    console.error(`[olympus:go-console] load failed: ${err?.message || err}`);
    return false;
  }
  return true;
}

ipcMain.handle('olympus:open-go-console', (_e, url: string, hidden?: boolean) => openGoConsoleWindow(url, hidden === true));

ipcMain.on('olympus:go-console-text', (_e, text: unknown) => {
  if (typeof text !== 'string' || !text.trim()) return;
  void postJson('/api/olympus/go-usage/console/raw', { text: text.slice(0, 500_000) }, 15_000)
    .then((res) => {
      if (!res?.ok) { console.warn(`[olympus:go-console] sync skipped: ${res?.error || 'no anchor'}`); return; }
      // v0.1.16 — the main renderer must learn about the anchor immediately.
      try { mainWindow?.webContents.send('olympus:go-console-synced', res.anchor ?? null); } catch { /* gone */ }
    });
});

ipcMain.handle('olympus:is-electron', () => true);

// v0.0.60 — the renderer's pairing dialog needs the SAME bearer token the
// LAN API trusts. It is read from the 0600 file in the main process and
// handed to the renderer over IPC; never exposed as an HTTP response.
ipcMain.handle('olympus:session-token', () => {
  try {
    return readFileSync(join(nodeOs.homedir(), '.olympus', 'session-token'), 'utf-8').trim() || null;
  } catch { return null; }
});

ipcMain.handle('olympus:is-dev-async', () => isDev);

ipcMain.handle('olympus:app-version-async', () => readAppVersion());

// ─── Window control handlers (frameless window) ───────────────────────────

ipcMain.on('olympus:restore-from-hud', () => {
  closeHud();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
  } else {
    createWindow();
  }
});

ipcMain.on('olympus:window-minimize', () => {
  mainWindow?.minimize();
});

ipcMain.handle('olympus:window-maximize-toggle', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.on('olympus:window-close', () => {
  mainWindow?.close();
});

// Sync — needed at startup so the renderer can render the correct
// maximize/restore icon on first paint.
ipcMain.on('olympus:window-is-maximized', (e) => {
  e.returnValue = mainWindow ? mainWindow.isMaximized() : false;
});

// Sync handlers (sendSync/on + returnValue) ------------------------------------

ipcMain.on('olympus:is-dev', (e) => {
  e.returnValue = isDev;
});

ipcMain.on('olympus:app-version', (e) => {
  e.returnValue = readAppVersion();
});

// Sync OS info for the xterm.js `windowsPty` option.
// Linux is the only supported platform.
ipcMain.on('olympus:get-os-info', (e) => {
  e.returnValue = { platform: 'linux', windowsBuildNumber: 0 };
});

function readAppVersion(): string {
  try {
    const pkgPath = join(appRoot, 'package.json');
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
      return pkg.version || '0.0.0';
    }
  } catch {}
  return app.getVersion();
}

/**
 * Spawn the user's configured external editor (Zed, VSCode, VSCodium, Cursor,
 * etc.) on the active project path. The renderer passes the resolved binary
 * path + args; we just spawn it detached so it survives OLYMPUS quitting.
 *
 * Replaces the old /api/olympus/vscodium/launch
 * flow that spawned code-server. Now we launch the user's NATIVE editor
 * binary directly (no embedded web view), which works on Wayland, Zed, and
 * every other editor that doesn't have a `--web` mode.
 */
ipcMain.handle(
  'olympus:spawn-external-editor',
  (_e, payload: { bin: string; args: string[]; cwd?: string }) => {
    if (!payload || typeof payload.bin !== 'string') {
      return { ok: false, error: 'Missing bin path.' };
    }
    try {
      const child = spawn(payload.bin, payload.args, {
        cwd: payload.cwd || undefined,
        detached: true,
        stdio: 'ignore',
      });
      child.on('error', (err) => {
        console.error(`[olympus:electron] editor spawn error: ${err.message}`);
      });
      // unref so OLYMPUS can quit without waiting for the editor to close.
      child.unref();
      return { ok: true, pid: child.pid ?? null };
    } catch (err: any) {
      return { ok: false, error: err.message || String(err) };
    }
  },
);

/**
 * Focus the OLYMPUS BrowserWindow. Used by IDE extensions' "Open in OLYMPUS"
 * button to bring the Electron app to the foreground.
 *
 * Some Wayland compositors ignore focus() from a non-foreground app.
 */
ipcMain.handle('olympus:focus-window', () => {
  try {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    return true;
  } catch (err: any) {
    console.error(`[olympus:electron] focus-window failed: ${err.message}`);
    return false;
  }
});

/**
 * v0.1.13 — find the guest webContents behind a URL hint. Prefer a real
 * <webview>; fall back to any matching contents so the preview keeps working
 * if Electron reports a different type.
 */
function findWebContents(urlHint: string, preferredType?: string): any | null {
  const { webContents } = require('electron');
  let fallback: any = null;
  for (const wc of webContents.getAllWebContents()) {
    try {
      const u = wc.getURL();
      if (!u || !urlMatches(u, urlHint)) continue;
      if (!preferredType || wc.getType() === preferredType) return wc;
      if (!fallback) fallback = wc;
    } catch { /* contents gone */ }
  }
  return fallback;
}

function captureRect(rect: any): { x: number; y: number; width: number; height: number } | undefined {
  const x = Number(rect?.x), y = Number(rect?.y), width = Number(rect?.width), height = Number(rect?.height);
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return undefined;
  return {
    x: Math.max(0, Math.round(x)),
    y: Math.max(0, Math.round(y)),
    width: Math.min(10_000, Math.round(width)),
    height: Math.min(10_000, Math.round(height)),
  };
}

/**
 * Execute JavaScript inside a <webview> identified by the URL it currently
 * displays.
 */
ipcMain.handle(
  'olympus:execute-webview-js',
  async (_e, urlHint: string, code: string) => {
    const { webContents } = require('electron');
    const all = webContents.getAllWebContents();
    for (const wc of all) {
      try {
        const u = wc.getURL();
        if (!u) continue;
        if (urlMatches(u, urlHint)) {
          return await wc.executeJavaScript(code, true);
        }
      } catch {}
    }
    return undefined;
  },
);

/**
 * Reload a <webview> by URL hint.
 */
/**
 * v0.2.5 — intelligent browser / live-preview power.
 * The renderer tells main whether a guest webview is currently live on screen.
 * Live guests run unthrottled (60 FPS target); sleeping guests are throttled
 * and muted. In dynamic mode the renderer also unmounts hidden guests, which
 * destroys their renderer process and frees RAM for the visible surface.
 */
ipcMain.on('olympus:set-webview-power', (_event, payload: unknown) => {
  try {
    const data = payload as { id?: unknown; live?: unknown } | null;
    const id = Number(data?.id);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const guest = webContents.fromId(id);
    if (!guest || guest.isDestroyed()) return;
    const live = data?.live === true;
    guest.setBackgroundThrottling(!live);
    try { guest.setAudioMuted(!live); } catch { /* older Electron */ }
  } catch { /* best effort — power policy never breaks a page */ }
});

ipcMain.handle('olympus:reload-webview', async (_e, urlHint: string) => {
  const wc = findWebContents(urlHint);
  if (!wc) return false;
  try { wc.reload(); return true; } catch { return false; }
});

/**
 * v0.1.13 — capture the visible preview surface as PNG. The rect is the
 * preview's CSS viewport (marks already use those coordinates); no page data
 * or cookie leaves the guest.
 */
ipcMain.handle('olympus:capture-webview', async (_e, urlHint: string, rect: any) => {
  const wc = findWebContents(urlHint, 'webview');
  if (!wc) return null;
  try {
    const image = await wc.capturePage(captureRect(rect));
    if (!image || image.isEmpty()) return null;
    const size = image.getSize();
    return {
      dataUrl: `data:image/png;base64,${image.toPNG().toString('base64')}`,
      width: size.width,
      height: size.height,
    };
  } catch { return null; }
});

/**
 * v0.1.13 — a short visual sample (2 fps JPEG) for motion/animation bugs.
 * The server assembles the frames into WebM with ffmpeg; if that fails, the
 * frames remain an auditable fallback. The loop is bounded to 10s.
 */
ipcMain.handle('olympus:record-webview', async (_e, urlHint: string, rect: any, durationMs: number) => {
  const wc = findWebContents(urlHint, 'webview');
  if (!wc) return null;
  const duration = Math.max(3_000, Math.min(10_000, Number(durationMs) || 6_000));
  const started = Date.now();
  const frames: string[] = [];
  try {
    while (Date.now() - started < duration) {
      const image = await wc.capturePage(captureRect(rect));
      if (image && !image.isEmpty()) frames.push(`data:image/jpeg;base64,${image.toJPEG(72).toString('base64')}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } catch { /* keep the frames already captured */ }
  return frames.length ? { frames, durationMs: Date.now() - started } : null;
});

function urlMatches(actual: string, hint: string): boolean {
  if (!hint) return false;
  if (actual === hint) return true;
  const normalize = (u: string) =>
    u
      .replace('://127.0.0.1:', '://localhost:')
      .replace('://localhost:', '://localhost:')
      .split('#')[0]
      .split('?')[0]
      .replace(/\/$/, '');
  return normalize(actual).startsWith(normalize(hint));
}

// ─── Crash / Error Telemetry ───────────────────────────────────────────────
//
// Catches unhandled errors + renderer crashes + native module load failures
// and logs them to ~/.olympus/errors.log. The renderer's "Report Issue"
// button reads this log (via IPC) and pre-fills a GitHub issue with the
// last 50 errors + system info.
//
// The log is append-only + capped at 10MB by vault-policy.ts pruning.

const ERROR_LOG = join(nodeOs.homedir(), '.olympus', 'errors.log');
const ERROR_LOG_MAX_BYTES = 10 * 1024 * 1024;

/**
 * v0.0.98-10 — the error log is EVIDENCE, not a renderer console mirror.
 * The 2026-11-23 audit: 1,784 of 1,847 rows were Chromium preload warnings,
 * 59 were the generic Electron CSP warning, and only 3 were real errors.
 * Known-benign console noise never enters the crash log; the rest still does.
 */
function isBenignRendererNoise(message: string): boolean {
  const m = String(message || '');
  return /preloaded using link preload but not used within a few seconds/i.test(m)
    || /Electron Security Warning \(Insecure Content-Security-Policy\)/i.test(m)
    || /Access to fetch at 'https:\/\/api\.github\.com\/_private\/browser\/stats/i.test(m)
    || /Oversized browser stats delivery failed/i.test(m)
    || /ResizeObserver loop completed with undelivered notifications/i.test(m)
    || /Download the React DevTools/i.test(m);
}

function logError(source: string, error: any, context?: Record<string, any>): void {
  try {
    const entry = {
      ts: new Date().toISOString(),
      source,
      message: error?.message || String(error),
      stack: error?.stack || null,
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      electronVersion: process.versions.electron || 'unknown',
      appVersion: readAppVersion(),
      context: context || null,
    };
    mkdirSync(dirname(ERROR_LOG), { recursive: true });
    appendFileSync(ERROR_LOG, JSON.stringify(entry) + '\n', 'utf-8');

    // Cap the log at ERROR_LOG_MAX_BYTES — tail-truncate if it exceeds.
    try {
      const stat = require('node:fs').statSync(ERROR_LOG);
      if (stat.size > ERROR_LOG_MAX_BYTES) {
        // Keep the whole previous generation; never bisect a JSONL row.
        try { renameSync(ERROR_LOG, ERROR_LOG + '.1'); } catch {
          const content = readFileSync(ERROR_LOG, 'utf-8');
          const lines = content.split('\n');
          const keepLines = lines.slice(Math.floor(lines.length / 2));
          writeFileSync(ERROR_LOG, keepLines.join('\n'), 'utf-8');
        }
      }
    } catch {}
  } catch (err) {
    // Logging the logger's failure would be recursive — just console.error.
    console.error('[olympus:crash] failed to log error:', err);
  }
}

// Install global error handlers.
process.on('uncaughtException', (err) => {
  // #177: the crash logger must not depend on console.log — the same dead
  // stdout pipe that caused the EIO would recurse here. logError writes the
  // crash FILE first; the console echo is best-effort.
  logError('uncaughtException', err);
  safeConsole('error', '[olympus:crash] uncaughtException:', err);
});
process.on('unhandledRejection', (reason) => {
  logError('unhandledRejection', reason);
  safeConsole('error', '[olympus:crash] unhandledRejection:', reason);
});
// #177: a terminal that launched the app can close mid-run; writes to
// process.stdout/stderr then emit EIO. Swallow it — the app (and any
// server-side turn) must survive the launcher.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (err: any) => {
    const code = String(err?.code || '');
    if (code === 'EIO' || code === 'EPIPE') return;
    try { logError('process-stream-error', err); } catch { /* never recurse */ }
  });
}

// IPC: read the error log (for the "Report Issue" button in the renderer).
ipcMain.handle('olympus:read-error-log', (_e, maxLines: number = 50) => {
  try {
    if (!existsSync(ERROR_LOG)) return { ok: true, entries: [] };
    const raw = readFileSync(ERROR_LOG, 'utf-8');
    const lines = raw.split('\n').filter(Boolean);
    const tail = lines.slice(-(maxLines || 50));
    const entries = tail.map(line => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean);
    return { ok: true, entries, totalLines: lines.length };
  } catch (err: any) {
    return { ok: false, error: err.message, entries: [] };
  }
});

// IPC: clear the error log (after the user reports an issue).
ipcMain.handle('olympus:clear-error-log', () => {
  try {
    if (existsSync(ERROR_LOG)) writeFileSync(ERROR_LOG, '', 'utf-8');
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err.message };
  }
});

// IPC: build a GitHub issue URL pre-filled with system info + recent errors.
ipcMain.handle('olympus:build-issue-url', (_e, userDescription: string) => {
  const repo = 'https://github.com/texugo7badger/olympus';
  const title = `[v${readAppVersion()}] ${userDescription.slice(0, 80) || 'Bug report'}`;
  const sysInfo = [
    `**OLYMPUS version:** ${readAppVersion()}`,
    `**Platform:** ${process.platform} ${nodeOs.release()} (${process.arch})`,
    `**Node.js:** ${process.version}`,
    `**Electron:** ${process.versions.electron || 'unknown'}`,
    `**Date:** ${new Date().toISOString()}`,
    '',
    `**User description:**`,
    userDescription || '(no description provided)',
    '',
    '**Recent errors (last 10 from ~/.olympus/errors.log):**',
    '```',
  ];
  try {
    if (existsSync(ERROR_LOG)) {
      const raw = readFileSync(ERROR_LOG, 'utf-8');
      const lines = raw.split('\n').filter(Boolean);
      const tail = lines.slice(-10);
      for (const line of tail) {
        try {
          const e = JSON.parse(line);
          sysInfo.push(`[${e.ts}] ${e.source}: ${e.message}`);
          if (e.stack) sysInfo.push(`  ${e.stack.split('\n').slice(0, 3).join('\n  ')}`);
        } catch {
          sysInfo.push(line);
        }
      }
    }
  } catch {}
  sysInfo.push('```');
  const body = sysInfo.join('\n');
  // Copy to clipboard so the user can paste it into the GitHub issue
  // (the URL would be too long for a query parameter).
  try { clipboard.writeText(body); } catch {}
  return { ok: true, url: `${repo}/issues/new?title=${encodeURIComponent(title)}`, clipboardCopied: true };
});

// ─── Auto-Update ──────────────────────────────────────────────────────────
//
// Uses electron-updater to check GitHub Releases for new versions. The check
// runs 30 seconds after app launch (not immediately — don't slow down startup)
// + on the `olympus:check-for-updates` IPC (triggered from Settings →
// "Check for updates" button).
//
// Auto-downloading is DISABLED by default — the user gets a notification
// with a "Download + Install" button. This is safer than auto-downloading
// because the user might be in the middle of a task.
//


let autoUpdater: any = null;
let updateInfo: any = null;

/** v0.1.57 — normalize updater failures (404 metadata, network) for the UI/log. */
function updateErrorMessage(err: any): string {
  const raw = err?.message || String(err || 'update failed');
  if (/\b404\b|latest-linux\.yml|HttpError/i.test(raw)) {
    return 'Update metadata (latest-linux.yml) is not available for the published release yet.';
  }
  return raw;
}

/** v0.1.57 — electron-updater async calls reject; always settle them. */
function settleUpdatePromise(context: string, result: any): void {
  if (!result || typeof result.then !== 'function') return;
  Promise.resolve(result).catch((err: any) => {
    const message = updateErrorMessage(err);
    console.error(`[olympus:auto-update] ${context}:`, message);
    try { logError(context, err); } catch { /* logging must not throw */ }
    try { mainWindow?.webContents.send('olympus:update-error', { message }); } catch { /* window gone */ }
  });
}

function updaterPendingDir(): string {
  try {
    const fromHelper = autoUpdater?.downloadedUpdateHelper?.cacheDirForPendingUpdate;
    if (typeof fromHelper === 'string' && fromHelper) return fromHelper;
  } catch { /* fall through */ }
  const cacheHome = process.env.XDG_CACHE_HOME || join(nodeOs.homedir(), '.cache');
  return join(cacheHome, 'olympus-updater', 'pending');
}

/** v0.1.58 — locate the verified pending AppImage downloaded by electron-updater. */
function pendingUpdateInfo(): { file: string; expectedSha512: string | null } | null {
  try {
    const pendingDir = updaterPendingDir();
    let fileName: string | null = null;
    let expectedSha512: string | null = null;
    try {
      const info = JSON.parse(readFileSync(join(pendingDir, 'update-info.json'), 'utf-8'));
      if (typeof info?.fileName === 'string' && info.fileName && !/[\\/]/.test(info.fileName)) fileName = info.fileName;
      if (typeof info?.sha512 === 'string' && info.sha512) expectedSha512 = info.sha512;
    } catch { /* helper file fallback below */ }
    const helperFile = autoUpdater?.downloadedUpdateHelper?.file;
    const file = typeof helperFile === 'string' && existsSync(helperFile)
      ? helperFile
      : fileName ? join(pendingDir, fileName) : null;
    if (!file || !existsSync(file)) return null;
    return { file, expectedSha512 };
  } catch {
    return null;
  }
}

function sha512Of(file: string): string {
  return createHash('sha512').update(readFileSync(file)).digest('base64');
}

function shellQuote(value: string): string {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

/**
 * Relaunch through the desktop launcher so flags/env stay identical to the
 * icon. The helper waits for THIS process to exit first: OLYMPUS holds a
 * single-instance lock, and spawning the new AppImage while the old one is
 * still alive makes the new instance forward show-window to the dying process
 * and exit (the "update closed and never reopened" bug).
 */
function relaunchAfterInstall(appImageFile: string): void {
  let command = appImageFile;
  let args: string[] = ['--no-sandbox'];
  try {
    const launcher = join(nodeOs.homedir(), '.local', 'bin', 'olympus-desktop');
    if (existsSync(launcher)) {
      command = launcher;
      args = [];
    }
  } catch { /* fall through to direct spawn */ }
  const script = `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done; exec ${shellQuote(command)}${args.length ? ' ' + args.map(shellQuote).join(' ') : ''}`;
  const child = spawn('/bin/sh', ['-c', script], { detached: true, stdio: 'ignore', env: process.env });
  child.unref();
}

/**
 * v0.1.58 — Linux AppImage install without the stale-symlink trap:
 * verify SHA-512 → move to the versioned filename → repair
 * OLYMPUS-current.AppImage / OLYMPUS-<version>.AppImage → relaunch.
 */
function installDownloadedAppImage(): { ok: boolean; error?: string; target?: string } {
  if (process.platform !== 'linux' || !process.env.APPIMAGE) return { ok: false, error: 'not-appimage' };
  try {
    const pending = pendingUpdateInfo();
    if (!pending) return { ok: false, error: 'No downloaded update file found. Check for updates again.' };
    if (pending.expectedSha512 && sha512Of(pending.file) !== pending.expectedSha512) {
      return { ok: false, error: 'Downloaded update failed SHA-512 verification; it was not installed.' };
    }
    const current = process.env.APPIMAGE;
    const realCurrent = existsSync(current) ? realpathSync(current) : current;
    const dir = dirname(realCurrent);
    const existingBase = realCurrent.split('/').pop() || realCurrent;
    const target = /\d+\.\d+\.\d+/.test(existingBase)
      ? join(dir, pending.file.split('/').pop() || existingBase)
      : realCurrent;
    if (pending.file !== target) {
      try {
        renameSync(pending.file, target);
      } catch (err: any) {
        if (err?.code !== 'EXDEV') throw err;
        copyFileSync(pending.file, target);
        if (pending.expectedSha512 && sha512Of(target) !== pending.expectedSha512) {
          try { unlinkSync(target); } catch { /* best effort */ }
          return { ok: false, error: 'Update copy verification failed; it was not installed.' };
        }
        unlinkSync(pending.file);
      }
    }
    chmodSync(target, 0o755);
    const links = updateAppImageLinks(target);
    if (!links.ok) return { ok: false, error: 'Update installed but the launcher symlink could not be repaired.' };
    try { rmSync(updaterPendingDir(), { recursive: true, force: true }); } catch { /* cache cleanup */ }
    relaunchAfterInstall(target);
    return { ok: true, target };
  } catch (err: any) {
    return { ok: false, error: updateErrorMessage(err) };
  }
}

function initAutoUpdater(): void {
  // electron-updater is a devDependency — require it lazily so the dev
  // build (npm run dev) doesn't crash if it's not installed.
  try {
    autoUpdater = require('electron-updater').autoUpdater;
  } catch (err: any) {
    console.log('[olympus:auto-update] electron-updater not available (dev mode or not installed) — skipping.');
    logError('auto-update-init', err, { note: 'electron-updater not installed — this is expected in dev mode' });
    return;
  }

  // Configure: don't auto-download. Install only through the explicit
  // "Restart and install" path so the AppImage aliases are repaired and the
  // relaunch waits for this process to release the single-instance lock.
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on('update-available', (info: any) => {
    updateInfo = info;
    console.log(`[olympus:auto-update] Update available: v${info.version}`);
    // Notify the renderer — it shows a toast with a "Download + Install" button.
    mainWindow?.webContents.send('olympus:update-available', {
      version: info.version,
      releaseDate: info.releaseDate,
      releaseNotes: info.releaseNotes,
    });
  });

  autoUpdater.on('update-not-available', (info: any) => {
    console.log('[olympus:auto-update] No update available.');
    mainWindow?.webContents.send('olympus:update-not-available', { currentVersion: readAppVersion() });
  });

  autoUpdater.on('download-progress', (progress: any) => {
    mainWindow?.webContents.send('olympus:update-download-progress', {
      percent: progress.percent,
      transferred: progress.transferred,
      total: progress.total,
      bytesPerSecond: progress.bytesPerSecond,
    });
  });

  autoUpdater.on('update-downloaded', (info: any) => {
    console.log(`[olympus:auto-update] Update downloaded: v${info.version}`);
    mainWindow?.webContents.send('olympus:update-downloaded', {
      version: info.version,
    });
  });

  autoUpdater.on('error', (err: Error) => {
    const message = updateErrorMessage(err);
    console.error('[olympus:auto-update] Error:', message);
    try { logError('auto-update', err); } catch { /* logging must not throw */ }
    mainWindow?.webContents.send('olympus:update-error', { message });
  });

  // v0.1.58 — electron-updater moves the new AppImage to a versioned filename
  // before relaunching; keep OLYMPUS-current.AppImage pointing at it.
  autoUpdater.on('appimage-filename-updated', (newPath: string) => {
    try {
      updateAppImageLinks(newPath);
    } catch { /* launcher alias repair is best-effort here */ }
  });
}

function checkForUpdates(): void {
  if (!autoUpdater) {
    // Try to initialize if it wasn't available at startup (e.g. the user
    // installed electron-updater after launching).
    initAutoUpdater();
  }
  if (!autoUpdater) {
    mainWindow?.webContents.send('olympus:update-error', {
      message: 'electron-updater is not installed. Run `npm install --include=dev electron-updater`.',
    });
    return;
  }
  // Only check in packaged builds — dev builds don't have a valid app-update.yml.
  if (!app.isPackaged) {
    mainWindow?.webContents.send('olympus:update-not-available', {
      currentVersion: readAppVersion(),
      note: 'Dev build — auto-update is disabled. Build a packaged installer with `npm run build` to enable.',
    });
    return;
  }
  try {
    // v0.1.57 — checkForUpdates() returns a Promise that rejects on missing
    // metadata (404 latest-linux.yml) or network errors. Settle it here so it
    // never becomes an unhandledRejection.
    settleUpdatePromise('auto-update-check', autoUpdater.checkForUpdates());
  } catch (err: any) {
    logError('auto-update-check', err);
  }
}

// IPC: manually check for updates (Settings → "Check for updates" button).
ipcMain.handle('olympus:check-for-updates', () => {
  checkForUpdates();
  return { ok: true };
});

// IPC: download the available update (after the user clicks "Download + Install").
ipcMain.handle('olympus:download-update', () => {
  if (!autoUpdater || !updateInfo) {
    return { ok: false, error: 'No update available. Call check-for-updates first.' };
  }
  try {
    settleUpdatePromise('auto-update-download', autoUpdater.downloadUpdate());
    return { ok: true };
  } catch (err: any) {
    logError('auto-update-download', err);
    return { ok: false, error: updateErrorMessage(err) };
  }
});

// IPC: quit and install the downloaded update.
ipcMain.handle('olympus:quit-and-install', () => {
  if (!autoUpdater) return { ok: false, error: 'No update downloaded.' };
  if (globalQueueBusy() || hasActiveTurnMarker() || hasActiveWalkMarker() || memoryPressureNow().pressure) {
    return { ok: false, error: 'Wait for active work to finish and memory pressure to clear before installing.' };
  }
  try {
    const custom = installDownloadedAppImage();
    if (custom.ok) {
      // Let the IPC response reach the renderer, then quit; the relaunched
      // app (via olympus-desktop / fixed current symlink) takes over.
      setTimeout(() => { try { app.quit(); } catch { app.exit(0); } }, 400);
      return { ok: true };
    }
    if (custom.error !== 'not-appimage') return { ok: false, error: custom.error };
    // Non-AppImage targets keep electron-updater's installer; force relaunch.
    settleUpdatePromise('auto-update-install', autoUpdater.quitAndInstall(false, true));
    return { ok: true };
  } catch (err: any) {
    logError('auto-update-install', err);
    return { ok: false, error: updateErrorMessage(err) };
  }
});

// IPC: get the current app version (for the Settings → About section).
ipcMain.handle('olympus:get-version-info', () => {
  return {
    version: readAppVersion(),
    isPackaged: app.isPackaged,
    platform: process.platform,
    arch: process.arch,
    electron: process.versions.electron || 'unknown',
    node: process.version,
  };
});

// ─── App lifecycle ────────────────────────────────────────────────────────────

// Set the app name explicitly so Electron uses 'olympus' for its data
// directories and WM_CLASS on Linux (matching StartupWMClass in the
// .desktop entry). Must be called before app.whenReady().
app.setName('OLYMPUS');
// v0.2.10 — Linux/GNOME icon identity: the WM_CLASS must match the desktop
// entry's StartupWMClass even for source/development launches (otherwise the
// taskbar falls back to Electron's generic icon). setDesktopName ties the
// window to olympus.desktop under Wayland/GNOME as well.
if (process.platform === 'linux') {
  try { app.commandLine.appendSwitch('class', 'olympus'); } catch { /* old electron */ }
  try { app.setDesktopName('olympus.desktop'); } catch { /* old electron */ }
}

// #GPU-DISABLE (2026-10-25): the AMD Radeon RX 6600 on this machine crashes
// Electron's GPU process on launch (error_code=1002, "GPU process isn't
// usable. Goodbye."). The fallback marker + TTL approach doesn't work because
// the FATAL error kills the process before the marker is read.
//
// FIX: disable GPU UNCONDITIONALLY on this machine. The user can re-enable
// with --reset-gpu (which clears the marker and tries GPU again).
//
// The marker is kept for telemetry (when was GPU last disabled) but the
// decision is now: always disable unless --reset-gpu is explicitly passed.
const GPU_FALLBACK_MARKER = join(nodeOs.homedir(), '.olympus', 'gpu-fallback');
const GPU_FALLBACK_ARG = '--olympus-disable-gpu';
const GPU_FALLBACK_TTL_MS = 24 * 3600_000;
const GPU_FALLBACK_MAX_LAUNCHES = 5;

/**
 * v0.1.39 — a crash relaunch must stay inside the app's cgroup. The old
 * `app.relaunch()` re-exec'd the AppImage directly; when the app was started
 * by `olympus` inside `systemd-run --scope`, the new process could escape the
 * memory ceiling and the next GPU crash took the host down with it. When
 * OLYMPUS_SCOPED=1 (set by bin/olympus.js), relaunch through systemd-run with
 * the same slice/limits instead.
 */
function relaunchPreservingScope(relaunchArgs: string[]): void {
  const scoped = process.env.OLYMPUS_SCOPED === '1' && process.platform === 'linux';
  const systemdRun = existsSync('/usr/bin/systemd-run') ? '/usr/bin/systemd-run' : 'systemd-run';
  if (!scoped) {
    app.relaunch({ args: relaunchArgs });
    return;
  }
  const slice = process.env.OLYMPUS_SCOPE_SLICE || 'olympus-app.slice';
  const high = process.env.OLYMPUS_MEMORY_HIGH || '4G';
  const max = process.env.OLYMPUS_MEMORY_MAX || '6G';
  const swap = process.env.OLYMPUS_MEMORY_SWAP_MAX || '1G';
  const target = process.env.APPIMAGE || process.execPath;
  try {
    app.relaunch({
      execPath: systemdRun,
      args: [
        '--user', '--scope', '--quiet', '--collect',
        `--slice=${slice}`,
        '-p', `MemoryHigh=${high}`, '-p', `MemoryMax=${max}`, '-p', `MemorySwapMax=${swap}`,
        '-p', 'ManagedOOMMemoryPressure=auto', '-p', 'ManagedOOMMemoryPressureLimit=60%',
        '--setenv=OLYMPUS_SCOPED=1', `--setenv=OLYMPUS_SCOPE_SLICE=${slice}`,
        '--', target, ...relaunchArgs,
      ],
    });
  } catch (err) {
    logError('scoped-relaunch', err);
    app.relaunch({ args: relaunchArgs });
  }
}

/**
 * v0.1.38 — the software fallback is TIME-BOXED. The old marker was a bare
 * ISO string and never expired: two GPU crashes condemned every future launch
 * to software rendering. The marker now carries the app version + launch
 * count and expires after 24h, 5 launches or a version change.
 */
function writeGpuFallbackMarker(crashes: number, reason: string): void {
  try {
    mkdirSync(dirname(GPU_FALLBACK_MARKER), { recursive: true });
    const raw = {
      createdAt: new Date().toISOString(),
      appVersion: readAppVersion(),
      launches: 0,
      crashes,
      reason,
    };
    writeFileSync(GPU_FALLBACK_MARKER, JSON.stringify(raw, null, 2) + '\n', 'utf-8');
  } catch { /* the marker is best-effort; never block the crash path */ }
}

function gpuFallbackState(): { active: boolean; expired: boolean } {
  try {
    const text = readFileSync(GPU_FALLBACK_MARKER, 'utf-8').trim();
    if (!text) return { active: true, expired: false };
    let raw: any;
    try { raw = JSON.parse(text); } catch { raw = { createdAt: text }; }
    const created = Date.parse(String(raw?.createdAt || ''));
    const age = Number.isFinite(created) ? Date.now() - created : Infinity;
    const version = String(raw?.appVersion || '');
    const launches = Number(raw?.launches) || 0;
    // v0.1.38 — a legacy marker (bare ISO, no appVersion) is expired: the
    // release retries hardware acceleration once, then the new TTL applies.
    if (!version) {
      try { unlinkSync(GPU_FALLBACK_MARKER); } catch { /* already gone */ }
      return { active: false, expired: true };
    }
    if (!Number.isFinite(created) || age > GPU_FALLBACK_TTL_MS
      || (version && version !== readAppVersion())
      || launches >= GPU_FALLBACK_MAX_LAUNCHES) {
      try { unlinkSync(GPU_FALLBACK_MARKER); } catch { /* already gone */ }
      return { active: false, expired: true };
    }
    raw.launches = launches + 1;
    raw.lastSeenAt = new Date().toISOString();
    try { writeFileSync(GPU_FALLBACK_MARKER, JSON.stringify(raw, null, 2) + '\n', 'utf-8'); } catch { /* read-only home */ }
    return { active: true, expired: false };
  } catch {
    return { active: false, expired: false };
  }
}

// GPU policy (v0.0.38): hardware acceleration is the DEFAULT. The creative
// mode's canvas + plasma orb hold 60 FPS with the GPU and fall to ~20 FPS in
// software, so software is only the FALLBACK: an explicit --disable-gpu, the
// persisted marker from two crashes, or --olympus-disable-gpu (the relaunch
// path). `--reset-gpu` removes the marker and retries hardware acceleration.
// v0.0.93 — PERFORMANCE: isolate cross-site iframes (the live preview) into
// their own renderer. The preview is served from 127.0.0.2, a different site
// from the 127.0.0.1 shell, so a heavy project cannot drag the OLYMPUS UI to
// 30 FPS. Measured on AIME: parent 54→60, iframe 52→60.
app.commandLine.appendSwitch('site-per-process');
// v0.1.70 — GPU/WebGL/VA-API enabled by default with safe flags; software is
// only the crash recovery. These flags keep heavy pages and previews fluid.
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder,VaapiVideoEncoder');
const gpuState = gpuFallbackState();
const gpuMarkerPersisted = gpuState.active;
if (gpuState.expired) {
  console.log('[olympus:electron] GPU fallback expired (24h / 5 launches / version change) — retrying hardware acceleration');
}
const gpuExplicitlyOff = process.argv.includes('--disable-gpu') || process.argv.includes(GPU_FALLBACK_ARG);
const resetGpu = process.argv.includes('--reset-gpu');
if (resetGpu) {
  try { unlinkSync(GPU_FALLBACK_MARKER); } catch { /* already gone */ }
  console.log('[olympus:electron] --reset-gpu: GPU fallback marker cleared — trying hardware acceleration again.');
}
if (gpuExplicitlyOff || (gpuMarkerPersisted && !resetGpu)) {
  try {
    app.disableHardwareAcceleration();
    app.commandLine.appendSwitch('disable-gpu');
    app.commandLine.appendSwitch('disable-gpu-sandbox');
    app.commandLine.appendSwitch('disable-software-rasterizer');
    // v0.0.61 — software WebGL (SwiftShader) was crashing the renderer on
    // this machine. Force the Canvas2D brain fallback in software mode.
    app.commandLine.appendSwitch('disable-webgl');
    app.commandLine.appendSwitch('disable-webgl2');
    console.log('[olympus:electron] hardware acceleration DISABLED (software fallback — run with --reset-gpu to retry)');
  } catch (err) {
    console.error('[olympus:electron] GPU disable failed:', err);
  }
} else {
  console.log('[olympus:electron] hardware acceleration ENABLED — target 60 FPS');
}

// v0.0.50 — the Wayland backend can deadlock before app.whenReady() (the
// 2026-11-02 specimen). XWayland is the reliable default; override with
// OLYMPUS_OZONE=wayland.
if (process.platform === 'linux' && !process.env.OLYMPUS_OZONE) {
  app.commandLine.appendSwitch('ozone-platform', 'x11');
}

// v0.1.58 — heal the launcher aliases BEFORE the single-instance check: the
// updater may spawn this new AppImage while the old process is still alive,
// so even a short-lived second instance must repair OLYMPUS-current.AppImage.
if (app.isPackaged) {
  try { repairLinksFromEnv(); } catch { /* launcher alias repair is best-effort */ }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // A hidden-to-tray instance owns the lock; ITS second-instance handler
  // shows the window. This process exits without a second copy (the old
  // handler only focused a hidden window, so `olympus dev` looked dead).
  console.log('[olympus:electron] another instance is running — asking it to show the window');
  app.quit();
} else {
  ipcMain.on('olympus:hud-compact', (event, compact) => {
    if (!hudWindow || event.sender !== hudWindow.webContents) return;
    setHudCompact(compact === true);
  });

  ipcMain.handle('olympus:hibernate', () => {
    return hibernateNow();
    return true;
  });

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    } else {
      createWindow();
    }
  });

  app.on('before-quit', () => { writeHibernationMarker(false); stopHibernationWatch(); });

  app.whenReady().then(async () => {
    try { unlinkSync(join(nodeOs.homedir(), '.olympus', 'stopping.json')); } catch { /* no stale quit marker */ }
    try {
      const browserBoxSession = session.fromPartition(BROWSER_SESSION_PARTITION);
      installBrowserBoxSecurity(app, browserBoxSession, BASE_URL, (url) => { void shell.openExternal(url); });
    } catch (error) {
      console.error('[olympus:browser-box] security policy setup failed:', error);
    }
    // v0.0.34 — the microphone is a first-class input: allow the studio's
    // getUserMedia/MediaRecorder lane (permission prompts still appear where
    // the platform requires them).
    try {
      const allowed = new Set(['media', 'microphone', 'audioCapture', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
      session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.has(permission)));
      session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
    } catch { /* optional */ }
    // v0.0.61 — the desktop's own API calls must pass the LAN auth gate.
    // The token is set as an HttpOnly, SameSite=Strict cookie in THIS session;
    // the phone still uses the x-olympus-token header. No token reaches JS.
    try {
      const token = readFileSync(join(nodeOs.homedir(), '.olympus', 'session-token'), 'utf-8').trim();
      if (token) {
        for (const url of [BASE_URL, `http://localhost:${PORT}`]) {
          void session.defaultSession.cookies.set({ url, name: 'olympus_token', value: token, httpOnly: true, sameSite: 'strict' }).catch(() => {});
        }
      }
    } catch { /* local mode without a token */ }
    startNotifyTail();
    try { themedWindowIcon(); } catch { /* optional */ }
    // #V0.0.20: Auto-heal on boot — reconcile llm-providers.json with
    // active-strategy.json, repair opencode DB, prune stale lane-health.
    try {
      const os = require('os');
      const fs = require('fs');
      const path = require('path');
      const home = os.homedir();
      const olympusHome = path.join(home, '.olympus');
      // 1. Reconcile strategy
      const activePath = path.join(olympusHome, 'active-strategy.json');
      const providersPath = path.join(olympusHome, 'llm-providers.json');
      if (fs.existsSync(activePath)) {
        const active = JSON.parse(fs.readFileSync(activePath, 'utf-8'));
        const cfg = fs.existsSync(providersPath) ? JSON.parse(fs.readFileSync(providersPath, 'utf-8')) : {};
        if (cfg.strategy !== active.strategy) {
          cfg.strategy = active.strategy;
          cfg.per_god_overrides = cfg.per_god_overrides || {};
          fs.writeFileSync(providersPath, JSON.stringify(cfg, null, 2));
          console.log('[olympus:electron] Strategy reconciled:', active.strategy);
        }
      }
      // 2. Prune stale lane-health
      const lhPath = path.join(olympusHome, 'lane-health.json');
      if (fs.existsSync(lhPath)) {
        try {
          const lh = JSON.parse(fs.readFileSync(lhPath, 'utf-8'));
          const now = Date.now();
          let pruned = 0;
          for (const [lane, entry] of Object.entries(lh.lanes || {})) {
            if (now - (entry as any).at > 24 * 60 * 60 * 1000) {
              delete lh.lanes[lane];
              pruned++;
            }
          }
          if (pruned > 0) {
            lh.updatedAt = new Date().toISOString();
            fs.writeFileSync(lhPath, JSON.stringify(lh, null, 2));
            console.log(`[olympus:electron] Pruned ${pruned} stale lane-health entries`);
          }
        } catch {}
      } else {
        // Create empty lane-health
        fs.writeFileSync(lhPath, JSON.stringify({ version: 1, lanes: {}, updatedAt: new Date().toISOString() }, null, 2));
      }
    } catch (e) {
      console.error('[olympus:electron] Auto-heal failed:', e);
    }

    // Register the native terminal (node-pty + xterm.js) IPC handlers.
    // Now supports multiple PTY sessions (Map<ptyId, IPty>).
    registerNativeTerminal();

    // Register the Terminal Bridge WebSocket server (port 3740).
    // Exposes the in-app PTY sessions to external IDE extensions
    // (VSCode, VSCodium, Cursor, Zed) so the user can attach to the
    // same live terminal from inside their editor. Token-gated — only
    // local clients holding ~/.olympus/terminal-bridge-token can connect.
    registerTerminalBridge();

    // Epic N — OS suspend/resume. The marker lands before the freeze; the
    // resume call reconciles the campaign view and notifies the tray.
    try {
      powerMonitor.on('lock-screen', () => {
        try {
          const raw = JSON.parse(readFileSync(join(nodeOs.homedir(), '.olympus', 'power-prefs.json'), 'utf-8'));
          if (raw?.autoHibernateOnLock === false) return;
        } catch { /* default: hibernate */ }
        console.log('[olympus:power] screen locked — hibernating (the campaign stays)');
        void hibernateNow();
      });
      powerMonitor.on('suspend', () => {
        console.log('[olympus:power] OS suspend — marker written');
        writePowerMarker('suspend');
        void postPower('suspend');
      });
      powerMonitor.on('resume', () => {
        console.log('[olympus:power] OS resume — reconciling');
        writePowerMarker('resume');
        setTimeout(async () => {
          const d = await postPower('resume');
          const c = d?.campaign;
          notifyDesktop(
            'walk',
            'OLYMPUS resumed',
            c
              ? `Campaign ${c.project}: ${c.completed}/${c.total} hops${c.parked ? ` — parked at ${c.parked}` : ''}. Nothing was lost.`
              : 'No campaign running. Nothing was lost.',
          );
        }, 1_500);
      });
    } catch (e) {
      console.error('[olympus:power] powerMonitor unavailable:', e);
    }


    // Session defaults — allow webviews to load any origin.
    session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
      const resHeaders = { ...details.responseHeaders };
      for (const k of Object.keys(resHeaders)) {
        const lk = k.toLowerCase();
        if (lk === 'x-frame-options') delete resHeaders[k];
        if (lk === 'content-security-policy') {
          const csp = (resHeaders[k] as string | string[]) || '';
          const arr = Array.isArray(csp) ? csp : [csp];
          resHeaders[k] = arr
            .map((s) =>
              s
                .split(';')
                .filter((d) => !d.trim().toLowerCase().startsWith('frame-ancestors'))
                .join(';'),
            )
            .filter(Boolean);
        }
      }
      cb({ responseHeaders: resHeaders });
    });

    console.log('[olympus:electron] checking for existing Next.js server...');
    // v0.1.36 — START CLEAN BEFORE ATTACH. The old path only reaped orphans
    // when no server was listening; a hung standalone Next on 3737 was
    // reused and the window loaded forever. The script's parent guard keeps
    // a healthy Electron/Next from another live instance untouched.
    try {
      const cleanupScript = join(sourceRoot, 'scripts', 'olympus-cleanup.mjs');
      if (existsSync(cleanupScript)) {
        execFileSync(process.execPath, [cleanupScript, '--boot'], {
          env: { ...process.env, OLYMPUS_ROOT: sourceRoot, ELECTRON_RUN_AS_NODE: '1' },
          stdio: 'ignore',
          timeout: 6_000,
        });
      }
    } catch { /* the boot must never be blocked */ }
    const alreadyRunning = (await isPortListening('127.0.0.1', PORT, 750)) || (await isNextAlreadyRunning());
    if (alreadyRunning) {
      console.log('[olympus:electron] Next.js already running externally — skipping spawn.');
      nextWasSpawnedExternally = true;
      writeBootHealth({ boot: 'attached-external' });
    } else {
      // Production is the default: say WHICH build is being served, and warn
      // loudly when the standalone artifact predates the source tree.
      standaloneStalenessWarn();
      console.log('[olympus:electron] no external Next.js detected — spawning our own...');
      // v0.1.29 — START CLEAN. No external Next owns this app; reap detached
      // walkers, lane servers, previews and Playwright children from a
      // previous close before spawning the new Next.
      try {
        const cleanupScript = join(sourceRoot, 'scripts', 'olympus-cleanup.mjs');
        if (existsSync(cleanupScript)) {
          execFileSync(process.execPath, [cleanupScript, '--boot'], {
            // process.execPath is Electron here; RUN_AS_NODE makes it
            // behave as Node so the .mjs reaper runs, not a second app.
            env: { ...process.env, OLYMPUS_ROOT: sourceRoot, ELECTRON_RUN_AS_NODE: '1' },
            stdio: 'ignore',
            timeout: 6_000,
          });
        }
      } catch { /* the boot must never be blocked by cleanup */ }
      nextProcess = spawnNext();
      writeBootHealth({ boot: 'spawned' });
    }

    try {
      if (alreadyRunning) {
        // v0.1.11 — an external server is already listening. Never wait 60s
        // on its health route: a busy ledger scan used to look "dead" and
        // make the watchdog spawn a duplicate (EADDRINUSE loop).
        console.log('[olympus:electron] external Next.js is already listening; skipping the 60s wait.');
      } else {
        console.log(`[olympus:electron] waiting for ${BASE_URL}...`);
        await waitForNext();
      }
      console.log('[olympus:electron] Next.js is ready. Creating window.');
      writeBootHealth({ boot: nextWasSpawnedExternally ? 'external-ready' : 'ready' });
    } catch (err: any) {
      // v0.0.91 fix — a spawn can lose a race to a server that was already
      // booting (the GPU-fallback relaunch specimen: the orphan answered `/`
      // but the health route was not ready yet). Reuse it instead of showing a
      // dead-end dialog and leaving the app closed.
      if (await isNextAlreadyRunning()) {
        console.log('[olympus:electron] a server became ready after the spawn failed — using it (EADDRINUSE race).');
      } else {
        console.error(`[olympus:electron] ${err.message}`);
        const { dialog } = require('electron');
        dialog.showErrorBox(
          'Olympus failed to start',
          `The Next.js dev server did not become ready at ${BASE_URL}.\n\n` +
            `Error: ${err.message}\n\n` +
            `Check the console output for details.`,
        );
        app.quit();
        return;
      }
    }

    // Register a Linux .desktop entry so the taskbar shows the OLYMPUS
    // logo instead of the generic gear icon (Ubuntu/GNOME Wayland).
    ensureLinuxDesktopEntry();

    createWindow();

    // v0.1.19.1 — LIVE GO usage without asking the user to keep a window
    // open. If they synced the console before (the anchor file exists), a
    // hidden authenticated window reads it every 30s via the existing
    // preload. Stable/safe mode skips it (RAM), and OLYMPUS_GO_BACKGROUND_SYNC=0
    // disables it explicitly.
    try {
      const anchorFile = join(nodeOs.homedir(), '.olympus', 'go-console.json');
      if (!SAFE_MODE && process.env.OLYMPUS_GO_BACKGROUND_SYNC !== '0' && existsSync(anchorFile)) {
        setTimeout(() => { void openGoConsoleWindow('https://opencode.ai/console', true); }, 8_000);
      }
    } catch { /* the sync is optional, boot is not */ }

    // Initialize electron-updater + check for
    // updates 30s after launch (don't slow down startup). Only runs in
    // packaged builds — dev builds skip the check.
    initAutoUpdater();
    setTimeout(() => {
      if (app.isPackaged) {
        console.log('[olympus:auto-update] checking for updates (5s after launch)...');
        checkForUpdates();
      }
    }, 5_000);

    // Log renderer crashes + GPU crashes.
    // Electron 35 removed the deprecated `renderer-process-crashed` and
    // `gpu-process-crashed` app events. Their modern successors are:
    //   - GPU crashes      → app.on('child-process-gone', ...) with details.type === 'GPU'
    //   - renderer crashes → webContents.on('render-process-gone', ...) on each web contents
    //     (caught globally via 'web-contents-created' so we don't need to modify createWindow).
    app.on('web-contents-created', (_event, webContents) => {
      webContents.on('render-process-gone', (_e, details) => {
        rendererCrashTimes.push(Date.now());
        rendererCrashTimes = rendererCrashTimes.filter((t) => Date.now() - t < 120_000);
        logError('renderer-process-crashed', new Error('Renderer process gone'), {
          reason: details.reason,
          exitCode: details.exitCode,
          url: webContents?.getURL?.() || 'unknown',
          crashesInWindow: rendererCrashTimes.length,
        });
        // v0.0.61 — a crash LOOP must not become a restart loop. After the
        // third crash in two minutes, persist the GPU fallback and relaunch
        // ONCE in safe mode (no terminal/decorative surfaces). A further
        // crash exits with an explicit dialog instead of looping.
        if (rendererCrashTimes.length >= 3 && !safeRelaunching) {
          safeRelaunching = true;
          try {
            writeGpuFallbackMarker(1, 'renderer-crash-loop');
            const args = process.argv.slice(1).filter((a) => a !== '--olympus-safe-mode');
            args.push(GPU_FALLBACK_ARG, '--olympus-safe-mode');
            console.error('[olympus:electron] renderer crashed 3x in 2 min — relaunching in SAFE mode');
            relaunchPreservingScope(args);
            app.exit(0);
          } catch (err) {
            logError('safe-mode-relaunch', err);
          }
        } else if (rendererCrashTimes.length >= 6 && SAFE_MODE) {
          // Safe mode also crashed: stop, never loop.
          try {
            dialog.showErrorBox('OLYMPUS — renderer crashed', 'The renderer crashed repeatedly. The log is at ~/.olympus/errors.log. Please report it.');
          } catch { /* no dialog */ }
          app.exit(1);
        }
      });
      // #RENDERER-LOG (2026-10-24): capture the renderer's console so a
      // blank/frozen window is diagnosable instead of a mystery. The user's
      // 'tela congelada' specimen had zero evidence in errors.log before this.
      webContents.on('console-message', (_e, level, message, line, sourceId) => {
        const text = String(message);
        if (level >= 2 && !isBenignRendererNoise(text)) {
          // 2 = warning, 3 = error — the known Chromium/Electron noise is
          // filtered above, so a warning here is actionable evidence.
          logError('renderer-console', new Error(text), {
            level,
            source: sourceId || 'unknown',
            line,
          });
        }
      });
    });
    app.on('child-process-gone', (_event, details) => {
      if (details.type === 'GPU') {
        gpuCrashCount++;
        logError('gpu-process-crashed', new Error('GPU process gone'), {
          type: details.type,
          reason: details.reason,
          exitCode: details.exitCode,
          crashCount: gpuCrashCount,
        });
        // #177: two GPU crashes in a session → persist the fallback marker
        // and relaunch once with acceleration disabled. The marker makes the
        // recovery stick across launches (disableHardwareAcceleration is a
        // pre-ready switch). v0.1.19.1 — the threshold is TWO, not one: a
        // single transient GPU hiccup used to condemn the UI to software
        // rendering forever (~20 FPS). The user can retry with --reset-gpu.
        if (gpuCrashCount >= 2 && !process.argv.includes(GPU_FALLBACK_ARG)) {
          try {
            writeGpuFallbackMarker(gpuCrashCount, 'gpu-crash');
            // `app.disableHardwareAcceleration()` is a PRE-READY switch — the
            // old call here (after ready) threw "can only be called before app
            // is ready" and left the crash loop running with acceleration
            // still on (the errors.log specimen). The marker is the real
            // mechanism: the next boot reads it BEFORE app.whenReady() and
            // disables acceleration in the only window where it takes effect.
            safeConsole('error', '[olympus:electron] GPU crashed — persisting the fallback marker and relaunching '
              + '(acceleration is disabled at the next boot, before ready).');
            // v0.1.14 — NEVER kill Next for a GPU relaunch. The new Electron
            // attaches to the live server on 3737, so the campaign and the
            // active turn survive the renderer restart.
            console.log('[olympus:electron] GPU relaunch keeps the Next.js server alive; the new window attaches to it.');
            const relaunchArgs = process.argv.slice(1)
              .filter((a) => !a.startsWith('--olympus-disable-gpu'))
              .concat(GPU_FALLBACK_ARG);
            relaunchPreservingScope(relaunchArgs);
            app.exit(0);
          } catch (err) {
            logError('gpu-fallback-relaunch', err);
          }
        }
      }
    });

    // Spawn the incremental skill index watcher.
    // Watches .opencode/skills/**/*.md for changes and upserts single skill
    // vectors into skill-vec.db (no full rebuild). Detached so it survives
    // OLYMPUS quitting — the watcher will exit on its own when the parent
    // process dies (via SIGTERM handler).
    try {
      const watcherScript = join(appRoot, 'scripts', 'incremental-skill-index.js');
      if (existsSync(watcherScript)) {
        const watcher = spawn(process.execPath, [watcherScript], {
          cwd: appRoot,
          detached: true,
          stdio: 'ignore',
          env: { ...process.env, OLYMPUS_ROOT: appRoot },
        });
        watcher.unref();
        console.log(`[olympus:electron] incremental skill index watcher spawned (pid=${watcher.pid})`);
      }
    } catch (err: any) {
      console.error(`[olympus:electron] failed to spawn skill index watcher: ${err.message}`);
    }

    // Safety net: if ready-to-show never fires, force-show the window.
    setTimeout(() => {
      if (!mainWindow) return;
      try {
        const visible = mainWindow.isVisible();
        const bounds = mainWindow.getBounds();
        console.log(`[olympus:electron] window check: visible=${visible} bounds=${bounds.width}x${bounds.height}@${bounds.x},${bounds.y}`);
        if (!visible) {
          console.warn('[olympus:electron] window not visible after 6s — forcing show + center');
          mainWindow.center();
          mainWindow.show();
          mainWindow.focus();
        }
      } catch (e) {
        console.error('[olympus:electron] force-show failed:', e);
      }
    }, 6_000);
  });

  app.on('activate', () => {
    // v0.1.26 — activate must restore the SHELL, even when another window
    // (preview / GO console) is still open. The old check counted any window
    // and left a preview-only app with no main shell.
    if (!mainWindow) createWindow();
    else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('window-all-closed', () => {
    // v0.0.96 — hibernate destroys the window on purpose and keeps the app
    // (HUD/tray/campaign). A real X close quits; "Hide to tray" hides the
    // window without closing it, so it never reaches this handler.
    if (hibernating) return;
    app.quit();
  });

  app.on('before-quit', (event) => {
    closeHud();
    // v0.0.96 — a real quit must free the preview/MCP fleet, not leave them
    // in the app scope. The route runs before the Next child is killed below.
    void postJson('/api/olympus/power/quit-cleanup', {}, 4_000);
    // v0.1.29 — the route is best-effort and async; the cleanup script is the
    // synchronous last word. It kills only OLYMPUS-owned process groups and
    // never the foreign OpenCode harness.
    try {
      const cleanupScript = join(sourceRoot, 'scripts', 'olympus-cleanup.mjs');
      if (existsSync(cleanupScript)) {
        execFileSync(process.execPath, [cleanupScript, '--boot'], {
          // process.execPath is Electron here; RUN_AS_NODE makes it behave
          // as Node so the .mjs reaper runs instead of opening a second app.
          env: { ...process.env, OLYMPUS_ROOT: sourceRoot, ELECTRON_RUN_AS_NODE: '1' },
          stdio: 'ignore',
          timeout: 6_000,
        });
      }
    } catch { /* the quit below still runs */ }
    // Tear down the Terminal Bridge WebSocket server + any clients.
    try { shutdownTerminalBridge(); } catch {}

    if (nextWasSpawnedExternally) {
      return;
    }
    if (nextProcess) {
      event.preventDefault();
      console.log('[olympus:electron] killing Next.js process...');
      const proc = nextProcess;
      nextProcess = null;
      try {
        proc.kill('SIGTERM');
      } catch {}
      setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {}
        app.exit(0);
      }, 4500);
      proc.on('exit', () => app.exit(0));
    }
  });

  process.on('SIGINT', () => app.quit());
  process.on('SIGTERM', () => app.quit());
}
