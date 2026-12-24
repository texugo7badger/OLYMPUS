/**
 * host-pressure.mjs — v0.2.14: host memory/swap reading for local maintenance
 * scripts (the battery). Mirrors the thresholds in src/lib/memory-pressure.ts
 * so a heavy sweep pauses or declares a suite unverified before swap stalls
 * the whole machine.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';

export const PRESSURE_AVAILABLE_MB = 3072;
export const PRESSURE_SWAP_PCT = 90;
export const PRESSURE_SWAP_WARN_PCT = 80;
export const PRESSURE_SWAP_WARN_AVAILABLE_MB = 4608;

/** Parse /proc/meminfo text into byte counts. */
export function parseMeminfo(text) {
  const out = {};
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^(\w+):\s+(\d+)\s+kB/i);
    if (m) out[m[1]] = Number(m[2]) * 1024;
  }
  return out;
}

/** Same pressure rule as heavyWorkBlocked() in src/lib/memory-pressure.ts. */
export function pressureFromMeminfo(info) {
  const availableBytes = Number.isFinite(info?.MemAvailable) ? info.MemAvailable : 0;
  const swapTotal = Number.isFinite(info?.SwapTotal) ? info.SwapTotal : 0;
  const swapFree = Number.isFinite(info?.SwapFree) ? info.SwapFree : 0;
  const availableMB = Math.round(availableBytes / 1024 / 1024);
  const swapFreeMB = Math.round(swapFree / 1024 / 1024);
  const swapUsedPct = swapTotal > 0 ? Math.round(((swapTotal - swapFree) / swapTotal) * 100) : 0;
  const pressure = availableMB < PRESSURE_AVAILABLE_MB
    || (swapTotal > 0 && (swapUsedPct >= PRESSURE_SWAP_PCT
      || (swapUsedPct >= PRESSURE_SWAP_WARN_PCT && availableMB < PRESSURE_SWAP_WARN_AVAILABLE_MB)));
  return { pressure, availableMB, swapFreeMB, swapUsedPct };
}

export function readHostPressure() {
  try {
    return pressureFromMeminfo(parseMeminfo(fs.readFileSync('/proc/meminfo', 'utf-8')));
  } catch {
    return { pressure: false, availableMB: 0, swapFreeMB: 0, swapUsedPct: 0, unreadable: true };
  }
}

export function pressureLabel(sample) {
  if (sample?.unreadable) return 'host pressure unreadable';
  return `available ${sample?.availableMB ?? 0} MB · swap ${sample?.swapUsedPct ?? 0}%`;
}

/**
 * Wait up to timeoutMs for host pressure to clear. Returns the last sample
 * plus waitedMs. A timeoutMs of 0 performs a single check.
 */
export async function waitForHostRoom({
  timeoutMs = Number(process.env.OLYMPUS_BATTERY_PRESSURE_WAIT_MS ?? 60_000),
  pollMs = 2000,
  read = readHostPressure,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  const started = Date.now();
  let sample = read();
  const budget = Math.max(0, Number.isFinite(timeoutMs) ? timeoutMs : 0);
  while (sample.pressure && Date.now() - started < budget) {
    const remaining = budget - (Date.now() - started);
    await sleep(Math.min(Math.max(1, pollMs), Math.max(1, remaining)));
    sample = read();
  }
  return { ...sample, waitedMs: Date.now() - started };
}
