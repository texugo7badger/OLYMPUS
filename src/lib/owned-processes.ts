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
import { listProcessTree, processRssMb, type ProcInfo } from './process-tree';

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

/**
 * v0.1.38 — MCP processes are part of the OLYMPUS-owned tree. The current
 * OpenCode builds spawn every MCP child as its own process-group leader, so
 * the old group-only cleanup left them alive; the census now names them and
 * the focused reaper can kill only the orphaned ones.
 */
const MCP_COMMAND_RE = /(?:mcp-craft-launch\.mjs|@playwright\/mcp|playwright-mcp|server-github|mcp-nakkas\.mjs|context7-mcp|server-memory|server-filesystem|server-sequential-thinking|sequential-thinking[\/\\]dist|mcp-server-git|mcp-compressor)/i;
const OPENCODE_RE = /(^|[\s/])opencode(\.exe)?($|\s)/i;

export function isMcpCommand(command: string): boolean {
  return MCP_COMMAND_RE.test(command);
}

function mcpName(command: string): string {
  if (/playwright/i.test(command)) return 'playwright';
  if (/server-github|mcp-compressor/i.test(command)) return 'github';
  if (/context7/i.test(command)) return 'context7';
  if (/nakkas/i.test(command)) return 'nakkas';
  if (/mcp-server-git/i.test(command)) return 'git';
  if (/server-memory/i.test(command)) return 'memory';
  if (/server-filesystem/i.test(command)) return 'filesystem';
  if (/sequential-thinking/i.test(command)) return 'sequential-thinking';
  if (/mcp-craft/i.test(command)) return 'olympus-craft';
  return 'mcp';
}

function indexTree(): { tree: ProcInfo[]; byPid: Map<number, ProcInfo> } {
  const tree = listProcessTree();
  return { tree, byPid: new Map(tree.map((p) => [p.pid, p])) };
}

/** The app's own warm serve from the pid file (never a foreign CLI). */
function ourServePid(): number {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home(), 'opencode-server.pid'), 'utf-8'));
    return Number(raw?.pid) || 0;
  } catch {
    return 0;
  }
}

/**
 * A live foreign OpenCode CLI (a terminal session outside the OLYMPUS home /
 * vault) owns its own MCP fleet. We never kill it. The app-spawned serve is a
 * `serve` child of Next (or detached), and a lane serve is a `serve` child of
 * the walker — neither has an OpenCode TUI ancestor.
 */
function hasForeignCliAncestor(pid: number, byPid: Map<number, ProcInfo>): boolean {
  const v = vault() + path.sep;
  const d = dataDir() + path.sep;
  const ours = ourServePid();
  let current = byPid.get(pid);
  const seen = new Set<number>();
  while (current && !seen.has(current.pid)) {
    seen.add(current.pid);
    const parent = byPid.get(current.ppid);
    if (!parent) break;
    if (parent.pid === ours) return false;
    if (OPENCODE_RE.test(parent.command)) {
      const ownedCwd = parent.cwd.startsWith(v) || parent.cwd.startsWith(d);
      if (!ownedCwd) return true;
    }
    current = parent;
  }
  return false;
}

/** A live OLYMPUS/lane serve still owns its MCP children; keep them. */
function hasLiveOwnedServeAncestor(pid: number, byPid: Map<number, ProcInfo>): boolean {
  const v = vault() + path.sep;
  const d = dataDir() + path.sep;
  const ours = ourServePid();
  let current = byPid.get(pid);
  const seen = new Set<number>();
  while (current && !seen.has(current.pid)) {
    seen.add(current.pid);
    const parent = byPid.get(current.ppid);
    if (!parent) break;
    if (OPENCODE_RE.test(parent.command) && /\bserve\b/.test(parent.command)) {
      if (parent.pid === ours) return true;
      if (alive(parent.pid) && (parent.cwd.startsWith(v) || parent.cwd.startsWith(d))) return true;
    }
    current = parent;
  }
  return false;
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
  // Preview / Playwright / Chromium / MCP children with OLYMPUS evidence.
  const { tree, byPid } = indexTree();
  for (const proc of tree) {
    const pid = proc.pid;
    if (!alive(pid)) continue;
    const cwd = proc.cwd;
    const command = proc.command;
    const inProject = cwd.startsWith(vault() + path.sep)
      || cwd.startsWith(dataDir() + path.sep)
      || command.includes('/OLYMPUS-VAULT/02_Projects/');
    if (!inProject) continue;
    if (/next-server|next dev|static-preview-server|playwright|chrome-headless|chromium|walk-lane/.test(command)) {
      add(pid, `child:${path.basename(cwd || 'project')}`);
    }
    if (isMcpCommand(command) && !hasForeignCliAncestor(pid, byPid)) {
      add(pid, `mcp:${mcpName(command)}`);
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
 * v0.1.38 — the focused MCP orphan reaper. Unlike `reapOwnedProcesses`, this
 * never touches walkers, previews or a live lane serve: it only kills MCP
 * processes whose owning OpenCode serve is gone (or whose parent chain has no
 * serve at all), and it skips every fleet owned by the user's foreign CLI.
 */
export interface McpReapResult {
  killed: number[];
  freedMb: number;
  orphans: number;
}

export async function reapOrphanedMcpProcesses(): Promise<McpReapResult> {
  const { tree, byPid } = indexTree();
  const owned = tree.filter((p) => isMcpCommand(p.command)
    && isOwned(p.pid)
    && !hasForeignCliAncestor(p.pid, byPid));
  const orphans = owned.filter((p) => !hasLiveOwnedServeAncestor(p.pid, byPid));
  if (orphans.length === 0) return { killed: [], freedMb: 0, orphans: 0 };

  const pids = [...new Set(orphans.map((p) => p.pid))];
  const before = pids.reduce((sum, pid) => sum + processRssMb(pid), 0);
  for (const pid of pids) {
    try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ }
  }
  const deadline = Date.now() + 1_500;
  while (Date.now() < deadline && pids.some(alive)) {
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  const killed: number[] = [];
  for (const pid of pids) {
    if (!alive(pid)) { killed.push(pid); continue; }
    try { process.kill(pid, 'SIGKILL'); killed.push(pid); } catch { /* gone */ }
  }
  const after = pids.reduce((sum, pid) => sum + (alive(pid) ? processRssMb(pid) : 0), 0);
  return { killed, freedMb: Math.max(0, before - after), orphans: orphans.length };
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
