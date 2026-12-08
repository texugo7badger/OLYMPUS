/**
 * host-guard.ts — v0.1.39 flight recorder.
 *
 * The 2026-12-08 host freeze had no local evidence of what grew: the kernel
 * log said "Free swap = 172 kB", but not which process tree did it. This
 * sampler appends one JSON line per interval to ~/.olympus/perf/host.jsonl
 * with memory/swap/load, this process's cgroup usage, and the top RSS
 * processes. It is deliberately tiny (a few KB every 15s), synchronous (no
 * worker), and unref'd (never keeps the app alive).
 *
 * `OLYMPUS_HOST_GUARD=off` disables it. The file rotates at 8 MB to
 * host.jsonl.1 so a long-running app cannot fill the disk.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface HostSample {
  ts: string;
  memTotalMb: number;
  memAvailableMb: number;
  swapTotalMb: number;
  swapFreeMb: number;
  load1: number;
  load5: number;
  cgroupMemoryMb: number | null;
  cgroupMaxMb: number | null;
  top: Array<{ pid: number; rssMb: number; command: string }>;
}

interface HostGuardOptions {
  intervalMs?: number;
  maxBytes?: number;
  topN?: number;
}

let timer: NodeJS.Timeout | null = null;
let started = false;
let lastSample: HostSample | null = null;
let flightFile = '';

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

function mb(kb: number): number {
  return Math.round(kb / 1024);
}
function bytesToMb(bytes: number): number {
  return Math.round(bytes / 1024 / 1024);
}

function readMeminfo(): { totalKb: number; availableKb: number; swapTotalKb: number; swapFreeKb: number } {
  try {
    const raw = fs.readFileSync('/proc/meminfo', 'utf-8');
    const pick = (name: string) => {
      const m = new RegExp(`^${name}:\\s+(\\d+)\\s+kB`, 'm').exec(raw);
      return Number(m?.[1]) || 0;
    };
    return {
      totalKb: pick('MemTotal'),
      availableKb: pick('MemAvailable'),
      swapTotalKb: pick('SwapTotal'),
      swapFreeKb: pick('SwapFree'),
    };
  } catch {
    return { totalKb: 0, availableKb: 0, swapTotalKb: 0, swapFreeKb: 0 };
  }
}

function readCgroupMemory(): { currentMb: number | null; maxMb: number | null } {
  try {
    const cgroup = fs.readFileSync('/proc/self/cgroup', 'utf-8');
    const line = cgroup.split('\n').find((l) => l.startsWith('0::')) || '';
    const rel = line.slice(3).trim();
    const base = path.join('/sys/fs/cgroup', rel);
    const current = Number(fs.readFileSync(path.join(base, 'memory.current'), 'utf-8').trim());
    const maxRaw = fs.readFileSync(path.join(base, 'memory.max'), 'utf-8').trim();
    const max = maxRaw === 'max' ? null : Number(maxRaw);
    return {
      currentMb: Number.isFinite(current) ? bytesToMb(current) : null,
      maxMb: Number.isFinite(max) && max ? bytesToMb(max as number) : null,
    };
  } catch {
    return { currentMb: null, maxMb: null };
  }
}

function readCommand(pid: number): string {
  try {
    return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf-8').replace(/\0/g, ' ').trim().slice(0, 120);
  } catch {
    return '';
  }
}

function readRssMb(pid: number): number {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf-8');
    return mb(Number((/^VmRSS:\s+(\d+)\s+kB/m.exec(status) ?? [])[1]) || 0);
  } catch {
    return 0;
  }
}

function topProcesses(limit: number): Array<{ pid: number; rssMb: number; command: string }> {
  const rows: Array<{ pid: number; rssMb: number; command: string }> = [];
  let entries: string[] = [];
  try { entries = fs.readdirSync('/proc'); } catch { return rows; }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    if (pid === process.pid) continue;
    const rss = readRssMb(pid);
    if (rss < 50) continue;
    rows.push({ pid, rssMb: rss, command: readCommand(pid) });
  }
  rows.sort((a, b) => b.rssMb - a.rssMb);
  return rows.slice(0, limit);
}

export function sampleHost(topN = 5): HostSample {
  const mem = readMeminfo();
  const cg = readCgroupMemory();
  const load = os.loadavg();
  return {
    ts: new Date().toISOString(),
    memTotalMb: mb(mem.totalKb),
    memAvailableMb: mb(mem.availableKb),
    swapTotalMb: mb(mem.swapTotalKb),
    swapFreeMb: mb(mem.swapFreeKb),
    load1: Math.round((load[0] || 0) * 100) / 100,
    load5: Math.round((load[1] || 0) * 100) / 100,
    cgroupMemoryMb: cg.currentMb,
    cgroupMaxMb: cg.maxMb,
    top: topProcesses(topN),
  };
}

function rotate(file: string, maxBytes: number): void {
  try {
    const st = fs.statSync(file);
    if (st.size > maxBytes) fs.renameSync(file, `${file}.1`);
  } catch { /* first write */ }
}

function writeSample(sample: HostSample, maxBytes: number): void {
  rotate(flightFile, maxBytes);
  try {
    fs.appendFileSync(flightFile, JSON.stringify(sample) + '\n', { mode: 0o600 });
  } catch { /* read-only home — the guard is diagnostics */ }
}

export function startHostGuard(options: HostGuardOptions = {}): { started: boolean; file: string; reason?: string } {
  if (process.env.OLYMPUS_HOST_GUARD === 'off') return { started: false, file: '', reason: 'OLYMPUS_HOST_GUARD=off' };
  if (started) return { started: false, file: flightFile, reason: 'already running' };
  const intervalMs = Math.max(5_000, options.intervalMs || 15_000);
  const maxBytes = Math.max(256 * 1024, options.maxBytes || 8 * 1024 * 1024);
  const topN = Math.max(1, options.topN || 5);
  const dir = path.join(home(), 'perf');
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch { /* read-only */ }
  flightFile = path.join(dir, 'host.jsonl');
  started = true;
  const tick = () => {
    lastSample = sampleHost(topN);
    writeSample(lastSample, maxBytes);
  };
  timer = setInterval(tick, intervalMs);
  timer.unref?.();
  setTimeout(tick, 2_000).unref?.();
  return { started: true, file: flightFile };
}

export function hostGuardStatus(): { running: boolean; file: string; last: HostSample | null } {
  return { running: started, file: flightFile, last: lastSample };
}

export function stopHostGuard(): void {
  if (timer) clearInterval(timer);
  timer = null;
  started = false;
}
