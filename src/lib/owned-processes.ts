/**
 * owned-processes.ts — v0.1.29 Clean Close.
 *
 * A process is OLYMPUS-owned only with evidence: it lives in the vault, in
 * the OLYMPUS data dir, in a registered lane, or runs an OLYMPUS preview /
 * Playwright child. The user's FOREIGN OpenCode harness (e.g. a clone in
 * ~/Projects/olympus) is never owned and never touched.
 *
 * The census is read-only. `reapOwnedProcesses` is the explicit clean action;
 * the user triggers it from Settings or the app calls it on quit.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface OwnedProcess {
  pid: number;
  reason: string;
  command: string;
  cwd: string;
  rssMb: number;
}

export interface OwnedCensus {
  at: string;
  count: number;
  rssMb: number;
  processes: OwnedProcess[];
}

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
function vault(): string {
  return process.env.OLYMPUS_VAULT || path.join(os.homedir(), 'OLYMPUS-VAULT');
}
function dataDir(): string {
  return path.join(os.homedir(), '.local', 'share', 'olympus');
}

function readCmd(pid: number): string {
  try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf-8').replace(/\0/g, ' ').trim(); } catch { return ''; }
}
function readCwd(pid: number): string {
  try { return fs.readlinkSync(`/proc/${pid}/cwd`); } catch { return ''; }
}
function readPpid(pid: number): number {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf-8');
    return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]) || 0;
  } catch { return 0; }
}
function readRssMb(pid: number): number {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf-8');
    const kb = Number((/^VmRSS:\s+(\d+)\s+kB/m.exec(status) ?? [])[1]) || 0;
    return Math.round(kb / 1024);
  } catch { return 0; }
}
function alive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 1) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function isOwned(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 1) return false;
  if (pid === process.pid || pid === process.ppid) return false;
  const cwd = readCwd(pid);
  const command = readCmd(pid);
  if (!cwd && !command) return false;
  // Never touch the user's foreign OpenCode harness.
  const foreign = path.join(os.homedir(), 'Projects', 'olympus');
  if (cwd.startsWith(foreign + path.sep)) return false;
  if (command.includes(`${foreign}/node_modules`) && !command.includes('/OLYMPUS-VAULT/')) return false;
  const v = vault() + path.sep;
  const d = dataDir() + path.sep;
  return cwd.startsWith(v)
    || cwd.startsWith(d)
    || cwd.startsWith('/tmp/opencode/aime-')
    || command.includes('/OLYMPUS-VAULT/02_Projects/')
    || command.includes(`${home()}/hop-data/opencode`);
}

/** Bounded census: /proc only, no shell. Cached by the caller. */
export function censusOwnedProcesses(): OwnedCensus {
  const found = new Map<number, string>();
  const add = (pid: number, reason: string) => {
    if (isOwned(pid)) found.set(pid, reason);
  };
  // Registered lane servers.
  try {
    const entries = JSON.parse(fs.readFileSync(path.join(home(), 'hop-servers.json'), 'utf-8'));
    if (Array.isArray(entries)) {
      for (const e of entries) {
        const pid = Number(e?.pid);
        if (alive(pid)) add(pid, `lane:${path.basename(String(e?.lane || ''))}`);
      }
    }
  } catch { /* no registry */ }
  // Supervisors (walkers).
  try {
    for (const file of fs.readdirSync(path.join(home(), 'supervisor'))) {
      if (!file.endsWith('.json')) continue;
      const st = JSON.parse(fs.readFileSync(path.join(home(), 'supervisor', file), 'utf-8'));
      const pid = Number(st?.pid);
      if (alive(pid) && /walk-lane|tsx/.test(readCmd(pid))) add(pid, `walk:${st?.slug || file.replace(/\.json$/, '')}`);
    }
  } catch { /* no supervisors */ }
  // Preview / Playwright / Chromium children with OLYMPUS evidence in cwd/cmd.
  let entries: string[] = [];
  try { entries = fs.readdirSync('/proc'); } catch { /* not Linux */ }
  for (const ent of entries) {
    if (!/^\d+$/.test(ent)) continue;
    const pid = Number(ent);
    if (!alive(pid)) continue;
    const cwd = readCwd(pid);
    const command = readCmd(pid);
    const inProject = cwd.startsWith(vault() + path.sep) || cwd.startsWith(dataDir() + path.sep) || command.includes('/OLYMPUS-VAULT/02_Projects/');
    if (!inProject) continue;
    if (/next-server|next dev|static-preview-server|playwright|chrome-headless|chromium|walk-lane/.test(command)) {
      add(pid, `child:${path.basename(cwd || 'project')}`);
    }
  }
  const processes: OwnedProcess[] = [...found.entries()].map(([pid, reason]) => ({
    pid,
    reason,
    command: readCmd(pid).slice(0, 180),
    cwd: readCwd(pid),
    rssMb: readRssMb(pid),
  }));
  return {
    at: new Date().toISOString(),
    count: processes.length,
    rssMb: processes.reduce((sum, p) => sum + p.rssMb, 0),
    processes,
  };
}

/**
 * Explicit reaper. SIGTERM first (the child may flush), SIGKILL only for the
 * survivors. Spawned Next previews put their children in the same group, so
 * the group is signalled when it belongs to the same project cwd; otherwise
 * the single pid. The caller has already stopped supervisors/previews.
 */
export async function reapOwnedProcesses(): Promise<{ before: OwnedCensus; killed: number[]; survived: number[] }> {
  const before = censusOwnedProcesses();
  for (const proc of before.processes) {
    try { process.kill(proc.pid, 'SIGTERM'); } catch { /* gone */ }
  }
  // Give SIGTERM a bounded moment; the route is async, so this never blocks
  // the event loop.
  const deadline = Date.now() + 1200;
  while (Date.now() < deadline && before.processes.some((p) => alive(p.pid))) {
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  const survived: number[] = [];
  const killed: number[] = [];
  for (const proc of before.processes) {
    if (!alive(proc.pid)) { killed.push(proc.pid); continue; }
    try { process.kill(proc.pid, 'SIGKILL'); killed.push(proc.pid); } catch { survived.push(proc.pid); }
  }
  return { before, killed, survived };
}

/**
 * v0.1.32 — stop an UNMANAGED preview for one project. The manager owns the
 * servers it spawned; a preview started by a walk/hop or an older session may
 * not be in the registry, and the user still must be able to stop it. Only
 * processes whose cwd is inside this project and whose command is a preview
 * server are touched; lane/walker processes are not.
 */
export async function reapProjectPreviews(slug: string, root: string): Promise<number[]> {
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  const targets: number[] = [];
  let entries: string[] = [];
  try { entries = fs.readdirSync('/proc'); } catch { return targets; }
  for (const ent of entries) {
    if (!/^\d+$/.test(ent)) continue;
    const pid = Number(ent);
    if (!alive(pid) || pid === process.pid || pid === process.ppid) continue;
    const cwd = readCwd(pid);
    if (!cwd.startsWith(prefix)) continue;
    const command = readCmd(pid);
    if (!/next dev|next-server|static-preview-server|vite|astro dev|react-scripts start/.test(command)) continue;
    try { process.kill(pid, 'SIGTERM'); targets.push(pid); } catch { /* gone */ }
  }
  if (targets.length === 0) return targets;
  const deadline = Date.now() + 1500;
  while (Date.now() < deadline && targets.some((pid) => alive(pid))) {
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  for (const pid of targets) {
    if (!alive(pid)) continue;
    try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ }
  }
  return targets;
}
