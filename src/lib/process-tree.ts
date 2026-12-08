/**
 * process-tree.ts — v0.1.38: the process TREE is the unit of shutdown.
 *
 * `opencode serve` is spawned detached, and the current OpenCode builds spawn
 * each MCP child as its own process-group leader. A group signal on the serve
 * PID therefore reaches the serve but NOT its MCP children (the live specimen:
 * 3 fleets, 20+ MCP processes, every child with `pgid == pid`). This module
 * walks the real PPID tree via `/proc`, so cleanup, hibernate and the orphan
 * reaper can kill exactly the descendants and verify the reclaimed RSS.
 *
 * Linux-first: `/proc` is the source of truth. On other platforms the helpers
 * degrade to a direct-PID signal and report no RSS.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';

export interface ProcInfo {
  pid: number;
  ppid: number;
  pgid: number;
  ageSec: number;
  command: string;
  cwd: string;
}

export interface TreeTermination {
  killed: number[];
  freedMb: number;
  gone: boolean;
}

/** Linux USER_HZ is 100 on every mainstream build. */
const HZ = 100;

function uptimeSec(): number {
  try {
    return Number(fs.readFileSync('/proc/uptime', 'utf-8').split(' ')[0]) || 0;
  } catch {
    return 0;
  }
}

export function isAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    // EPERM means the process exists but belongs to another user.
    return e?.code === 'EPERM';
  }
}

function readStat(pid: number): { ppid: number; pgid: number; starttime: number } | null {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/stat`, 'utf-8');
    // The comm field is parenthesised and may contain spaces; slice after the
    // LAST ')' and read from field 3 (state), 4 (ppid), 5 (pgrp), 22 (start).
    const rest = raw.slice(raw.lastIndexOf(')') + 2).split(' ');
    return {
      ppid: Number(rest[1]) || 0,
      pgid: Number(rest[2]) || 0,
      starttime: Number(rest[19]) || 0,
    };
  } catch {
    return null;
  }
}

function readCommand(pid: number): string {
  try {
    return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf-8').replace(/\0/g, ' ').trim();
  } catch {
    return '';
  }
}

function readCwd(pid: number): string {
  try {
    return fs.readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    return '';
  }
}

function readRssMb(pid: number): number {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf-8');
    const kb = Number((/^VmRSS:\s+(\d+)\s+kB/m.exec(status) ?? [])[1]) || 0;
    return Math.round(kb / 1024);
  } catch {
    return 0;
  }
}

/** Bounded /proc census: stat + command + cwd. Kernel threads are skipped. */
export function listProcessTree(): ProcInfo[] {
  const up = uptimeSec();
  let entries: string[] = [];
  try {
    entries = fs.readdirSync('/proc');
  } catch {
    return [];
  }
  const out: ProcInfo[] = [];
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    if (pid <= 1) continue;
    const stat = readStat(pid);
    if (!stat) continue;
    const command = readCommand(pid);
    if (!command) continue; // kernel thread — no userspace tree
    out.push({
      pid,
      ppid: stat.ppid,
      pgid: stat.pgid,
      ageSec: up > 0 ? Math.max(0, Math.round(up - stat.starttime / HZ)) : 0,
      command,
      cwd: readCwd(pid),
    });
  }
  return out;
}

/** Every descendant of `pid`, parents before children (BFS order). */
export function descendantsOf(pid: number, table: ProcInfo[] = listProcessTree()): ProcInfo[] {
  if (!Number.isInteger(pid) || pid <= 1) return [];
  const children = new Map<number, ProcInfo[]>();
  for (const proc of table) {
    const list = children.get(proc.ppid) ?? [];
    list.push(proc);
    children.set(proc.ppid, list);
  }
  const out: ProcInfo[] = [];
  const seen = new Set<number>([pid]);
  const queue = [...(children.get(pid) ?? [])];
  while (queue.length > 0) {
    const proc = queue.shift()!;
    if (seen.has(proc.pid)) continue;
    seen.add(proc.pid);
    out.push(proc);
    queue.push(...(children.get(proc.pid) ?? []));
  }
  return out;
}

/** The parent chain of `pid`, nearest parent first (root PID excluded). */
export function ancestorChain(pid: number, table: ProcInfo[] = listProcessTree()): ProcInfo[] {
  const byPid = new Map<number, ProcInfo>();
  for (const proc of table) byPid.set(proc.pid, proc);
  const out: ProcInfo[] = [];
  const seen = new Set<number>();
  let current = byPid.get(pid);
  while (current && !seen.has(current.pid)) {
    seen.add(current.pid);
    if (current.ppid <= 1) break;
    const parent = byPid.get(current.ppid);
    if (!parent) break;
    out.push(parent);
    current = parent;
  }
  return out;
}

/** RSS of the tree rooted at `pid` (root included). */
export function treeRssMb(pid: number, table: ProcInfo[] = listProcessTree()): number {
  if (!Number.isInteger(pid) || pid <= 1) return 0;
  const pids = new Set<number>([pid, ...descendantsOf(pid, table).map((p) => p.pid)]);
  let kb = 0;
  for (const p of pids) kb += readRssMb(p);
  return Math.round(kb / 1024);
}

/** RSS of a single PID, in MB (0 when it vanished). */
export function processRssMb(pid: number): number {
  return readRssMb(pid);
}

/**
 * Signal the whole tree, deepest first, root last. Synchronous: callers that
 * need to wait for death use `terminateTree`.
 */
export function killTree(pid: number, signal: NodeJS.Signals = 'SIGTERM', includeRoot = true): number[] {
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return [];
  const table = listProcessTree();
  const ordered = descendantsOf(pid, table).map((p) => p.pid).reverse();
  if (includeRoot) ordered.push(pid);
  const killed: number[] = [];
  for (const target of ordered) {
    if (target <= 1 || target === process.pid) continue;
    try {
      process.kill(target, signal);
      killed.push(target);
    } catch {
      /* already gone */
    }
  }
  return killed;
}

/**
 * SIGTERM the tree, wait `graceMs`, SIGKILL the survivors, verify. Returns the
 * PIDs signalled and the RSS delta measured from the tree before the signal.
 */
export async function terminateTree(pid: number, graceMs = 5_000): Promise<TreeTermination> {
  if (!Number.isInteger(pid) || pid <= 1) return { killed: [], freedMb: 0, gone: true };
  const table = listProcessTree();
  const targets = [pid, ...descendantsOf(pid, table).map((p) => p.pid)];
  const beforeMb = targets.reduce((sum, target) => sum + readRssMb(target), 0);
  const killed = killTree(pid, 'SIGTERM');

  const deadline = Date.now() + Math.max(0, graceMs);
  while (Date.now() < deadline && targets.some(isAlive)) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const survivors = targets.filter(isAlive);
  for (const target of survivors) {
    try {
      process.kill(target, 'SIGKILL');
    } catch {
      /* gone */
    }
  }
  const killDeadline = Date.now() + 1_000;
  while (Date.now() < killDeadline && survivors.some(isAlive)) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const remaining = targets.filter(isAlive);
  const afterMb = remaining.reduce((sum, target) => sum + readRssMb(target), 0);
  return {
    killed: [...new Set([...killed, ...survivors])],
    freedMb: Math.max(0, Math.round(beforeMb - afterMb)),
    gone: remaining.length === 0,
  };
}
