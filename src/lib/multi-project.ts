/**
 * multi-project.ts — v0.1.40: local capacity is a MODE, not a hidden ceiling.
 *
 * v0.1.32 hardcoded `maxWalks: 2 · maxActive: 1 · maxPreviews: 1`, and v0.1.39
 * kept blocking a new campaign from the GO weekly window even after the user
 * turned the spend guard OFF. The Parthenon then showed "0 projects" with no
 * control. This config separates the three concerns:
 *
 *   - local capacity: walks / previews / open tabs (manual mode, RAM-bounded)
 *   - provider quota: a warning by default; `quotaBlocks: true` restores the
 *     hard GO window block for users who want it
 *   - spend guard: its own switch (`spend-guard.json`), unchanged
 *
 * The default is manual with 4 walks / 4 previews / 8 tabs and a 1.2 GB host
 * floor. `mode: "auto"` restores the conservative v0.1.39 policy.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type CapacityMode = 'auto' | 'manual';

export interface MultiProjectConfig {
  mode: CapacityMode;
  maxWalks: number;
  maxPreviews: number;
  maxOpenTabs: number;
  /** true = the GO weekly/monthly window can block a NEW campaign. */
  quotaBlocks: boolean;
  /** Never plan below this much free RAM. */
  floorMb: number;
  updatedAt: string;
}

const DEFAULTS: Omit<MultiProjectConfig, 'updatedAt'> = {
  mode: 'manual',
  maxWalks: 4,
  maxPreviews: 4,
  maxOpenTabs: 8,
  quotaBlocks: false,
  floorMb: 1200,
};

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
export function multiProjectFile(): string {
  return path.join(home(), 'multi-project.json');
}

function clampInt(value: unknown, lo: number, hi: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fallback;
}

export function readMultiProject(): MultiProjectConfig {
  const envMode = process.env.OLYMPUS_MULTI_PROJECT === 'auto' || process.env.OLYMPUS_MULTI_PROJECT === 'manual'
    ? process.env.OLYMPUS_MULTI_PROJECT as CapacityMode
    : null;
  try {
    const raw = JSON.parse(fs.readFileSync(multiProjectFile(), 'utf-8'));
    const mode: CapacityMode = envMode ?? (raw?.mode === 'auto' ? 'auto' : 'manual');
    return {
      mode,
      maxWalks: clampInt(raw?.maxWalks, 1, 8, DEFAULTS.maxWalks),
      maxPreviews: clampInt(raw?.maxPreviews, 1, 8, DEFAULTS.maxPreviews),
      maxOpenTabs: clampInt(raw?.maxOpenTabs, 1, 16, DEFAULTS.maxOpenTabs),
      quotaBlocks: raw?.quotaBlocks === true,
      floorMb: clampInt(raw?.floorMb, 512, 4096, DEFAULTS.floorMb),
      updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
    };
  } catch {
    return {
      ...DEFAULTS,
      mode: envMode ?? DEFAULTS.mode,
      updatedAt: new Date(0).toISOString(),
    };
  }
}

export function writeMultiProject(patch: Partial<MultiProjectConfig>): MultiProjectConfig {
  const current = readMultiProject();
  const next: MultiProjectConfig = {
    mode: patch.mode === 'auto' ? 'auto' : patch.mode === 'manual' ? 'manual' : current.mode,
    maxWalks: clampInt(patch.maxWalks, 1, 8, current.maxWalks),
    maxPreviews: clampInt(patch.maxPreviews, 1, 8, current.maxPreviews),
    maxOpenTabs: clampInt(patch.maxOpenTabs, 1, 16, current.maxOpenTabs),
    quotaBlocks: typeof patch.quotaBlocks === 'boolean' ? patch.quotaBlocks : current.quotaBlocks,
    floorMb: clampInt(patch.floorMb, 512, 4096, current.floorMb),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(multiProjectFile()), { recursive: true });
  const tmp = `${multiProjectFile()}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, multiProjectFile());
  return next;
}
