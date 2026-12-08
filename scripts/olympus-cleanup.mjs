#!/usr/bin/env node
/**
 * olympus-cleanup.mjs — v0.1.39: host containment.
 *
 * The app used to leave detached walkers, lane servers, Next previews and
 * Playwright/Chromium children alive after the window closed. This script
 * finds only OLYMPUS-owned processes (vault projects / OLYMPUS data dirs /
 * registered lanes) and kills their process groups. It never touches the
 * user's foreign `opencode serve` from ~/Projects/olympus or another app.
 *
 * v0.1.39 adds explicit lanes (the host OOM of 2026-12-08 was a test lane and
 * idle MCP fleets, not the app):
 *   --tests       stop Playwright / Chromium / test-spawned `next dev` runs
 *   --mcp         stop MCP fleets whose cwd is not this session or the app
 *   --files       prune old logs, temp files and dead pid/lock files
 *   --deep        all three above (never the CLI — see --include-cli)
 *   --include-cli kill OTHER OpenCode CLI/serve trees (the current session,
 *                 its ancestors and the app serve are always protected)
 *
 * Usage:
 *   node scripts/olympus-cleanup.mjs                 # owned tree (v0.1.38)
 *   node scripts/olympus-cleanup.mjs --dry-run --deep --json
 *   node scripts/olympus-cleanup.mjs --boot           # startup reaper
 *
 * `--dry-run` only censuses; it never pauses a lane, kills a process, deletes
 * a file or rewrites a registry.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const VAULT = process.env.OLYMPUS_VAULT || path.join(os.homedir(), 'OLYMPUS-VAULT');
const DATA = path.join(os.homedir(), '.local', 'share', 'olympus');
const OPENCODE_LOG = path.join(os.homedir(), '.local', 'share', 'opencode', 'log');
const ARGS = process.argv.slice(2);
const JSON_OUT = ARGS.includes('--json');
const BOOT = ARGS.includes('--boot');
const DRY = ARGS.includes('--dry-run');
const DEEP = ARGS.includes('--deep');
const TESTS = DEEP || ARGS.includes('--tests');
const MCP = DEEP || ARGS.includes('--mcp');
const FILES = DEEP || ARGS.includes('--files');
const INCLUDE_CLI = ARGS.includes('--include-cli');
const APP_ROOT = process.env.OLYMPUS_ROOT || '';
const DAY_MS = 24 * 3600_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return fallback; }
}
function cmd(pid) {
  try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf-8').replace(/\0/g, ' ').trim(); } catch { return ''; }
}
function cwd(pid) {
  try { return fs.readlinkSync(`/proc/${pid}/cwd`); } catch { return ''; }
}
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function rssMb(pid) {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf-8');
    return Math.round((Number((/^VmRSS:\s+(\d+)\s+kB/m.exec(status) ?? [])[1]) || 0) / 1024);
  } catch { return 0; }
}

// v0.1.38 — the MCP fleet is part of the owned tree. OpenCode spawns every
// MCP child as its own process-group leader, so the old preview-only census
// left them alive. The ancestor guard protects a live foreign OpenCode CLI.
const MCP_RE = /(?:mcp-craft-launch\.mjs|@playwright\/mcp|playwright-mcp|server-github|mcp-nakkas\.mjs|context7-mcp|server-memory|server-filesystem|server-sequential-thinking|sequential-thinking[\/\\]dist|mcp-server-git|mcp-compressor|brave-search)/i;
const OPENCODE_RE = /(^|[\s/])opencode(\.exe)?($|\s)/i;
const TEST_RE = /(?:playwright|chrome-headless|chromium|workerProcessEntry|_pw-gen\d+|next dev|next-server|static-preview-server)/i;
function mcpName(a) {
  if (/playwright/i.test(a)) return 'playwright';
  if (/server-github|mcp-compressor/i.test(a)) return 'github';
  if (/context7/i.test(a)) return 'context7';
  if (/nakkas/i.test(a)) return 'nakkas';
  if (/mcp-server-git/i.test(a)) return 'git';
  if (/server-memory/i.test(a)) return 'memory';
  if (/server-filesystem/i.test(a)) return 'filesystem';
  if (/sequential-thinking/i.test(a)) return 'sequential-thinking';
  if (/mcp-craft/i.test(a)) return 'olympus-craft';
  return 'mcp';
}
function parentPid(pid) {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/stat`, 'utf-8');
    const rest = raw.slice(raw.lastIndexOf(')') + 2).split(' ');
    return Number(rest[1]) || 0;
  } catch { return 0; }
}
function ancestors(pid) {
  const set = new Set();
  let current = pid;
  while (current > 1 && !set.has(current)) {
    set.add(current);
    const parent = parentPid(current);
    if (!parent || parent <= 1) break;
    current = parent;
  }
  set.add(1);
  return set;
}
// The session that invoked the cleanup is sacred: this exact CLI/serve, its
// shell, and every helper on the path. `--include-cli` only kills OTHER trees.
const PROTECTED = ancestors(process.pid);
function ourServePid() {
  try {
    const raw = readJson(path.join(HOME, 'opencode-server.pid'), null);
    return Number(raw?.pid) || 0;
  } catch { return 0; }
}
const APP_SERVE = ourServePid();
if (APP_SERVE && alive(APP_SERVE)) {
  for (const pid of ancestors(APP_SERVE)) PROTECTED.add(pid);
  PROTECTED.add(APP_SERVE);
}
// The fleet this session actually uses. OpenCode can attach several sessions
// with different cwds to one serve; the fleet cwd, not the serve pid, is what
// separates "mine" from an idle AIME/release-truth fleet.
const KEEP_ROOTS = new Set();
for (const pid of PROTECTED) {
  if (!alive(pid)) continue;
  if (OPENCODE_RE.test(cmd(pid))) KEEP_ROOTS.add(cwd(pid));
}
if (APP_ROOT) KEEP_ROOTS.add(APP_ROOT);
for (const root of [...KEEP_ROOTS]) if (root) KEEP_ROOTS.add(root.replace(/\/+$/, ''));

function underRoot(dir, root) {
  if (!dir || !root) return false;
  return dir === root || dir.startsWith(root + path.sep);
}
function inAKeepRoot(dir) {
  for (const root of KEEP_ROOTS) if (underRoot(dir, root)) return true;
  return false;
}

function hasForeignCliAncestor(pid) {
  const ours = ourServePid();
  let current = pid;
  const seen = new Set();
  while (current > 1 && !seen.has(current)) {
    seen.add(current);
    const parent = parentPid(current);
    if (!parent || parent <= 1) break;
    if (parent === ours) return false;
    if (OPENCODE_RE.test(cmd(parent))) {
      const pcwd = cwd(parent);
      const ownedCwd = pcwd.startsWith(VAULT + path.sep) || pcwd.startsWith(DATA + path.sep);
      if (!ownedCwd) return true;
    }
    current = parent;
  }
  return false;
}
function owned(pid) {
  if (!Number.isFinite(pid) || pid <= 1) return false;
  if (PROTECTED.has(pid) || pid === process.pid || pid === process.ppid) return false;
  const c = cwd(pid);
  const a = cmd(pid);
  if (BOOT && APP_ROOT && c.startsWith(path.join(APP_ROOT, '.next', 'standalone'))) {
    // A previous OLYMPUS Next with a dead parent is an orphan; a live
    // parent means another app is running and we must not kill it.
    try {
      const ppid = Number(fs.readFileSync(`/proc/${pid}/stat`, 'utf-8').split(') ')[1].split(' ')[1]);
      if (ppid && alive(ppid) && /electron/.test(cmd(ppid))) return false;
    } catch { /* fall through */ }
    return true;
  }
  // v0.1.38 — never kill a fleet owned by a live foreign OpenCode CLI.
  if (hasForeignCliAncestor(pid)) return false;
  // Never touch the user's foreign OpenCode harness from ~/Projects/olympus.
  if (c.startsWith(path.join(os.homedir(), 'Projects', 'olympus'))) return false;
  if (a.includes(`${path.join(os.homedir(), 'Projects', 'olympus')}/node_modules`) && !a.includes('/OLYMPUS-VAULT/')) return false;
  // Test fixtures spawned by the battery live under /tmp/opencode (and the
  // legacy /home/<user>/aime-proof|aime-nobreak dirs). They are real Next
  // previews; before v0.1.34 they survived every run and could hold 3+ GB and
  // a full core each. Only preview commands are matched — never a shell.
  const testPreview = (c.startsWith('/tmp/opencode' + path.sep) || /aime-proof|aime-nobreak|gen12-proof|olympus-aime-bc/.test(c))
    && /next dev|next-server|static-preview-server|playwright|chromium/.test(a);
  if (testPreview) return true;
  return c.startsWith(VAULT + path.sep)
    || c.startsWith(DATA + path.sep)
    || c.startsWith('/tmp/opencode/aime-')
    || a.includes('/OLYMPUS-VAULT/02_Projects/')
    || a.includes(`${HOME}/hop-data/opencode`)
    || /walker|walk-lane/.test(a) && a.includes('olympus-015');
}

function projectHasPlaywrightConfig(dir) {
  if (!dir) return false;
  for (const name of ['playwright.config.ts', 'playwright.config.js', 'playwright.config.mjs', 'playwright.config.cjs']) {
    try { if (fs.existsSync(path.join(dir, name))) return true; } catch { /* gone */ }
  }
  return false;
}

function describe(pid, reason, kind = 'process') {
  return { pid, kind, reason, rssMb: rssMb(pid), cmd: cmd(pid).slice(0, 180), cwd: cwd(pid) };
}

function collectOwned() {
  const targets = new Map();
  const add = (pid, reason) => {
    if (!owned(pid)) return;
    targets.set(pid, reason);
  };
  // Registered lane servers.
  for (const e of readJson(path.join(HOME, 'hop-servers.json'), [])) {
    if (alive(Number(e.pid))) add(Number(e.pid), `lane:${path.basename(String(e.lane || ''))}`);
  }
  // Supervisor walkers.
  try {
    for (const f of fs.readdirSync(path.join(HOME, 'supervisor'))) {
      if (!f.endsWith('.json')) continue;
      const st = readJson(path.join(HOME, 'supervisor', f), null);
      if (st?.pid && alive(Number(st.pid)) && /walk-lane|tsx/.test(cmd(Number(st.pid)))) add(Number(st.pid), `walk:${st.slug || f}`);
    }
  } catch { /* no supervisors */ }
  // Preview Next servers and Playwright/Chromium children by cwd/cmdline.
  for (const ent of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(ent)) continue;
    const pid = Number(ent);
    if (!alive(pid)) continue;
    const c = cwd(pid);
    const a = cmd(pid);
    if (!c && !a) continue;
    const inProject = c.startsWith(VAULT + path.sep)
      || c.startsWith(DATA + path.sep)
      || c.startsWith('/tmp/opencode' + path.sep)
      || /aime-proof|aime-nobreak|gen12-proof|olympus-aime-bc/.test(c)
      || a.includes('/OLYMPUS-VAULT/02_Projects/');
    if (!inProject) continue;
    if (/next-server|next dev|static-preview-server|playwright|chrome-headless|chromium|walk-lane/.test(a)) {
      add(pid, `child:${path.basename(c || 'project')}`);
    }
    if (MCP_RE.test(a) && !hasForeignCliAncestor(pid)) {
      add(pid, `mcp:${mcpName(a)}`);
    }
  }
  return targets;
}

function collectTests() {
  const targets = new Map();
  for (const ent of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(ent)) continue;
    const pid = Number(ent);
    if (!alive(pid) || PROTECTED.has(pid) || pid === process.pid || pid === process.ppid) continue;
    const a = cmd(pid);
    const c = cwd(pid);
    if (!a || !TEST_RE.test(a)) continue;
    // A browser/test runner is always a test lane.
    if (/playwright|chrome-headless|workerProcessEntry|_pw-gen\d+/i.test(a)) {
      targets.set(pid, `test:${path.basename(c || 'playwright')}`);
      continue;
    }
    // `next dev`/`next-server` is only a test lane when the cwd is a temp
    // fixture or the project owns a Playwright config (its webServer). A
    // normal preview/dev server is left alone.
    if (c.startsWith('/tmp/opencode' + path.sep) || /aime-proof|aime-nobreak|gen12-proof/.test(c)) {
      targets.set(pid, `test-dev:${path.basename(c || 'tmp')}`);
      continue;
    }
    if (projectHasPlaywrightConfig(c)) targets.set(pid, `test-dev:${path.basename(c)}`);
  }
  return targets;
}

function collectMcpFleets() {
  const targets = new Map();
  for (const ent of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(ent)) continue;
    const pid = Number(ent);
    if (!alive(pid) || PROTECTED.has(pid) || pid === process.pid || pid === process.ppid) continue;
    const a = cmd(pid);
    if (!a || !MCP_RE.test(a)) continue;
    const c = cwd(pid);
    // Keep the fleet attached to THIS session/app root; kill idle fleets even
    // when they share the same serve (the AIME + release-truth specimen).
    if (inAKeepRoot(c)) continue;
    targets.set(pid, `mcp:${mcpName(a)}:${path.basename(c || 'unknown')}`);
  }
  return targets;
}

function collectCli() {
  const targets = new Map();
  for (const ent of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(ent)) continue;
    const pid = Number(ent);
    if (!alive(pid) || PROTECTED.has(pid) || pid === process.pid || pid === process.ppid) continue;
    const a = cmd(pid);
    if (!a || !OPENCODE_RE.test(a)) continue;
    if (pid === APP_SERVE) continue;
    if (MCP_RE.test(a)) continue;
    if (/\b(status|--version|-v)\b/.test(a) && a.split(/\s+/).length <= 4) continue;
    targets.set(pid, 'cli:other-session');
  }
  return targets;
}

function collectFiles() {
  const now = Date.now();
  const found = [];
  const add = (file, reason, ageDays) => {
    try {
      const st = fs.lstatSync(file);
      if (!st.isFile() && !st.isSymbolicLink()) return;
      if (now - st.mtimeMs < ageDays * DAY_MS) return;
      found.push({ path: file, reason, sizeMb: Math.round((st.size / 1024 / 1024) * 10) / 10, mtime: st.mtime.toISOString() });
    } catch { /* gone */ }
  };
  const list = (dir, ageDays, reason, filter = () => true) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!filter(e.name)) continue;
      if (e.isFile() || e.isSymbolicLink()) add(path.join(dir, e.name), reason, ageDays);
      else if (e.isDirectory() && (e.name === 'perf' || dir === OPENCODE_LOG)) {
        // One level is enough for log/perf homes; never recursively delete a
        // project tree here.
        list(path.join(dir, e.name), ageDays, reason, filter);
      }
    }
  };
  // OpenCode's own logs (the CLI log dir is append-only and unbounded).
  list(OPENCODE_LOG, 7, 'opencode-log', (n) => n.endsWith('.log') || /\.log\.\d+$/.test(n));
  // OLYMPUS runtime logs + flight records.
  list(HOME, 7, 'olympus-log', (n) => /\.log(\.\d+)?$/.test(n));
  list(path.join(HOME, 'perf'), 14, 'flight-recorder');
  // Temp fixtures older than a week.
  list('/tmp/opencode', 7, 'tmp-opencode', (n) => /\.(log|pid|lock|jsonl)$/.test(n) || n.startsWith('battery-') || n.startsWith('soak-'));
  // Dead pid/lock files (never a live one).
  for (const name of ['opencode-server.pid', 'opencode-server.lock', 'desktop-launch.pid']) {
    const file = path.join(HOME, name);
    try {
      const text = fs.readFileSync(file, 'utf-8');
      const pid = Number((text.match(/\d{2,}/) ?? [])[0]) || 0;
      if (pid && alive(pid)) continue;
      const st = fs.statSync(file);
      if (now - st.mtimeMs > DAY_MS) {
        found.push({ path: file, reason: 'stale-pid', sizeMb: 0, mtime: st.mtime.toISOString() });
      }
    } catch { /* absent */ }
  }
  return found;
}

function killGroup(pid) {
  try { process.kill(-pid, 'SIGTERM'); return true; } catch { /* not a group */ }
  try { process.kill(pid, 'SIGTERM'); return true; } catch { return false; }
}

// Pause the lanes first so a restarted app does not auto-resume a campaign
// we are about to kill. The user resumes explicitly.
if (!DRY) try {
  const paused = readJson(path.join(HOME, 'atlas-paused.json'), {});
  const slugs = new Set();
  // Only a LIVE lane server or walker is a campaign we are stopping. Pausing
  // every historical supervisor file also paused dead fixtures/test lanes
  // (v0.1.31); registration alone is not evidence of a running campaign.
  for (const e of readJson(path.join(HOME, 'hop-servers.json'), [])) {
    if (alive(Number(e.pid))) slugs.add(path.basename(String(e.lane || '')));
  }
  try {
    for (const f of fs.readdirSync(path.join(HOME, 'supervisor'))) {
      if (!f.endsWith('.json')) continue;
      const st = readJson(path.join(HOME, 'supervisor', f), null);
      if (st?.pid && alive(Number(st.pid))) slugs.add(f.slice(0, -5));
    }
  } catch { /* no supervisors */ }
  for (const slug of slugs) if (slug) paused[slug] = { at: new Date().toISOString(), reason: 'OLYMPUS cleanup — campaign stopped' };
  fs.mkdirSync(HOME, { recursive: true });
  fs.writeFileSync(path.join(HOME, 'atlas-paused.json'), JSON.stringify(paused, null, 2) + '\n', { mode: 0o600 });
} catch { /* best effort */ }

const ownedTargets = collectOwned();
const testTargets = TESTS ? collectTests() : new Map();
const mcpTargets = MCP ? collectMcpFleets() : new Map();
const cliTargets = INCLUDE_CLI ? collectCli() : new Map();
const fileTargets = FILES ? collectFiles() : [];

// Union by pid; the first (most specific) reason wins.
const targets = new Map();
for (const [pid, reason] of ownedTargets) targets.set(pid, reason);
for (const [pid, reason] of testTargets) targets.set(pid, reason);
for (const [pid, reason] of mcpTargets) targets.set(pid, reason);
for (const [pid, reason] of cliTargets) targets.set(pid, reason);

const details = [...targets.entries()].map(([pid, reason]) => describe(pid, reason));
const rssTotal = details.reduce((sum, t) => sum + (t.rssMb || 0), 0);
const filesMb = fileTargets.reduce((sum, f) => sum + f.sizeMb, 0);

if (DRY) {
  const out = {
    dryRun: true,
    deep: DEEP,
    tests: TESTS,
    mcp: MCP,
    files: FILES,
    includeCli: INCLUDE_CLI,
    killed: 0,
    count: details.length,
    rssMb: rssTotal,
    fileCount: fileTargets.length,
    filesMb,
    details,
    fileDetails: fileTargets,
  };
  if (JSON_OUT) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`[olympus-cleanup] dry run: ${details.length} process(es), ${rssTotal} MB RSS; `
      + `${fileTargets.length} file(s), ${filesMb} MB`);
    for (const d of details) console.log(`  ${d.pid} ${d.reason} ${d.rssMb} MB ${d.cwd}`);
    for (const f of fileTargets) console.log(`  file ${f.path} ${f.reason}`);
  }
  process.exit(0);
}

for (const t of details) killGroup(t.pid);
if (details.length) await sleep(1500);
for (const t of details) {
  if (!alive(t.pid)) continue;
  try { process.kill(-t.pid, 'SIGKILL'); } catch { try { process.kill(t.pid, 'SIGKILL'); } catch {} }
}

let filesRemoved = 0;
let filesFreedMb = 0;
for (const f of fileTargets) {
  try {
    fs.rmSync(f.path, { force: true });
    filesRemoved++;
    filesFreedMb += f.sizeMb;
  } catch { /* read-only / already gone */ }
}

// Remove stale lane registry entries whose pids are dead.
try {
  const keep = readJson(path.join(HOME, 'hop-servers.json'), []).filter((e) => alive(Number(e.pid)));
  fs.writeFileSync(path.join(HOME, 'hop-servers.json'), JSON.stringify(keep, null, 2) + '\n');
} catch { /* diagnostics */ }
// The server pid/lock belong to a serve this cleanup may have just killed;
// only unlink them when the recorded pid is actually gone.
try {
  const raw = readJson(path.join(HOME, 'opencode-server.pid'), null);
  const pid = Number(raw?.pid) || Number(raw);
  if (!pid || !alive(pid)) {
    try { fs.unlinkSync(path.join(HOME, 'opencode-server.lock')); } catch {}
    try { fs.unlinkSync(path.join(HOME, 'opencode-server.pid')); } catch {}
  }
} catch { /* absent */ }

const summary = {
  boot: BOOT,
  deep: DEEP,
  tests: TESTS,
  mcp: MCP,
  files: FILES,
  includeCli: INCLUDE_CLI,
  killed: details.length,
  rssMb: rssTotal,
  pids: details.map((t) => t.pid),
  details,
  filesRemoved,
  filesFreedMb,
  fileDetails: fileTargets,
};
if (JSON_OUT) console.log(JSON.stringify(summary, null, 2));
else {
  console.log(`[olympus-cleanup] killed ${details.length} process(es)${details.length ? `: ${details.map((t) => `${t.pid}(${t.reason})`).join(', ')}` : ''}`);
  if (filesRemoved) console.log(`[olympus-cleanup] removed ${filesRemoved} file(s), ${filesFreedMb} MB`);
}
