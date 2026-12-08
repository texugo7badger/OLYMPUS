#!/usr/bin/env node
/**
 * olympus-cleanup.mjs — v0.1.29: OLYMPUS owns its process tree.
 *
 * The app used to leave detached walkers, lane servers, Next previews and
 * Playwright/Chromium children alive after the window closed. This script
 * finds only OLYMPUS-owned processes (vault projects / OLYMPUS data dirs /
 * registered lanes) and kills their process groups. It never touches the
 * user's foreign `opencode serve` from ~/Projects/olympus or another app.
 *
 * Usage:
 *   node scripts/olympus-cleanup.mjs          # interactive/current cleanup
 *   node scripts/olympus-cleanup.mjs --boot   # startup reaper (same rules)
 *   node scripts/olympus-cleanup.mjs --json
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const VAULT = process.env.OLYMPUS_VAULT || path.join(os.homedir(), 'OLYMPUS-VAULT');
const DATA = path.join(os.homedir(), '.local', 'share', 'olympus');
const JSON_OUT = process.argv.includes('--json');
const BOOT = process.argv.includes('--boot');
// --dry-run only censuses; it never pauses a lane, kills a process or
// rewrites a registry. The memory panel uses it for the live count.
const DRY = process.argv.includes('--dry-run');
const APP_ROOT = process.env.OLYMPUS_ROOT || '';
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
function owned(pid) {
  if (!Number.isFinite(pid) || pid <= 1) return false;
  if (pid === process.pid || pid === process.ppid) return false;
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

function collect() {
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
  }
  return [...targets.entries()].map(([pid, reason]) => {
    let rssKb = 0;
    try {
      const status = fs.readFileSync(`/proc/${pid}/status`, 'utf-8');
      rssKb = Number((/^VmRSS:\s+(\d+)\s+kB/m.exec(status) ?? [])[1]) || 0;
    } catch { /* the process vanished */ }
    return { pid, reason, rssMb: Math.round(rssKb / 1024), cmd: cmd(pid).slice(0, 180), cwd: cwd(pid) };
  });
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

const targets = collect();
const rssMb = targets.reduce((sum, t) => sum + (t.rssMb || 0), 0);
if (DRY) {
  const out = { dryRun: true, killed: 0, count: targets.length, rssMb, details: targets };
  if (JSON_OUT) console.log(JSON.stringify(out, null, 2));
  else console.log(`[olympus-cleanup] dry run: ${targets.length} OLYMPUS process(es), ${rssMb} MB RSS`);
  process.exit(0);
}
for (const t of targets) killGroup(t.pid);
if (targets.length) await sleep(1500);
for (const t of targets) {
  if (!alive(t.pid)) continue;
  try { process.kill(-t.pid, 'SIGKILL'); } catch { try { process.kill(t.pid, 'SIGKILL'); } catch {} }
}
// Remove stale lane registry entries whose pids are dead.
try {
  const keep = readJson(path.join(HOME, 'hop-servers.json'), []).filter((e) => alive(Number(e.pid)));
  fs.writeFileSync(path.join(HOME, 'hop-servers.json'), JSON.stringify(keep, null, 2) + '\n');
} catch { /* diagnostics */ }
try { fs.unlinkSync(path.join(HOME, 'opencode-server.lock')); } catch {}
try { fs.unlinkSync(path.join(HOME, 'opencode-server.pid')); } catch {}

const summary = { boot: BOOT, killed: targets.length, rssMb, pids: targets.map((t) => t.pid), details: targets };
if (JSON_OUT) console.log(JSON.stringify(summary, null, 2));
else console.log(`[olympus-cleanup] killed ${targets.length} OLYMPUS process(es)${targets.length ? `: ${targets.map((t) => `${t.pid}(${t.reason})`).join(', ')}` : ''}`);
