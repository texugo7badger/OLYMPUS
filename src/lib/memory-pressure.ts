/**
 * memory-pressure.ts — v0.1.14: stop the background fleet before swap does.
 *
 * The machine can be at 235 MB free with swap full while the watchdog still
 * respawns, ledger scans and hop servers keep starting. This module is the
 * single pressure signal shared by the Electron watchdog and the Next jobs.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface MemoryPressure {
  pressure: boolean;
  availableMB: number;
  swapFreeMB: number;
  swapUsedPct: number;
  at: string;
}

const TTL_MS = 90_000;

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
export function memoryPressurePath(): string { return path.join(home(), 'memory-pressure.json'); }

function meminfo(): Record<string, number> {
  try {
    const out: Record<string, number> = {};
    for (const line of fs.readFileSync('/proc/meminfo', 'utf-8').split('\n')) {
      const m = line.match(/^(\w+):\s+(\d+)\s+kB/i);
      if (m) out[m[1]] = Number(m[2]) * 1024;
    }
    return out;
  } catch { return {}; }
}

export function computeMemoryPressure(): MemoryPressure {
  const info = meminfo();
  const availableBytes = Number.isFinite(info.MemAvailable)
    ? info.MemAvailable
    : (() => { try { return os.freemem(); } catch { return 0; } })();
  const swapTotal = Number.isFinite(info.SwapTotal) ? info.SwapTotal : 0;
  const swapFree = Number.isFinite(info.SwapFree) ? info.SwapFree : 0;
  const availableMB = Math.round(availableBytes / 1024 / 1024);
  const swapFreeMB = Math.round(swapFree / 1024 / 1024);
  const swapUsedPct = swapTotal > 0 ? Math.round(((swapTotal - swapFree) / swapTotal) * 100) : 0;
  return {
    pressure: availableMB < 3072 || (swapTotal > 0 && (swapUsedPct >= 90 || (swapUsedPct >= 80 && availableMB < 4608))),
    availableMB,
    swapFreeMB,
    swapUsedPct,
    at: new Date().toISOString(),
  };
}

export function writeMemoryPressure(value = computeMemoryPressure()): MemoryPressure {
  try {
    fs.mkdirSync(path.dirname(memoryPressurePath()), { recursive: true });
    const tmp = `${memoryPressurePath()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(tmp, memoryPressurePath());
  } catch { /* signal is best effort */ }
  return value;
}

export function readMemoryPressure(now = Date.now(), ttlMs = TTL_MS): MemoryPressure {
  try {
    const d = JSON.parse(fs.readFileSync(memoryPressurePath(), 'utf-8')) as MemoryPressure;
    const at = Date.parse(d.at);
    if (Number.isFinite(at) && now - at <= ttlMs && typeof d.pressure === 'boolean') return d;
  } catch { /* compute below */ }
  return computeMemoryPressure();
}

export function isMemoryPressure(): boolean {
  return readMemoryPressure().pressure;
}

/** Read the host again at dispatch: a 15-second watchdog sample can miss a build spike. */
export function heavyWorkBlocked(sample: Pick<MemoryPressure, 'availableMB' | 'swapUsedPct'> = computeMemoryPressure()) {
  return sample.availableMB < 3072 || sample.swapUsedPct >= 90 ||
    (sample.swapUsedPct >= 80 && sample.availableMB < 4608);
}

export function serialHost(): boolean {
  return os.totalmem() <= 18 * 1024 ** 3 || process.env.OLYMPUS_HOP_CONCURRENCY === '1';
}
