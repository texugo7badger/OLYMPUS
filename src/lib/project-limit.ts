/**
 * project-limit.ts — v0.1.27: how many projects can run at once, honestly.
 *
 * The limit is the MINIMUM of two independent ceilings:
 *   - the user's hardware: CPU cores, RAM, free RAM and current load;
 *   - the GO account: monthly / weekly / 5-hour usage windows.
 *
 * One project may run up to 3 concurrent hops (the walker's #106 law), so the
 * walk limit is also the hop budget: maxWalks × 3. Open tabs may be higher
 * than running walks; opening a tab is cheap, a walk is not.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import os from 'node:os';
import { readGoConsoleAnchor } from './go-console';
import { readMultiProject, type MultiProjectConfig } from './multi-project';

export interface ProjectLimitUsage {
  monthlyPct: number | null;
  weeklyPct: number | null;
  h5Pct: number | null;
  resetAt: string | null;
  weeklyResetAt: string | null;
  anchorAgeMs: number | null;
}

export interface ProjectLimitHardware {
  cores: number;
  totalMemGB: number;
  freeMemGB: number;
  load1: number;
  loadPerCore: number;
}

export interface ProjectLimit {
  /** Tabs that can stay open. Cheap; bounded by hardware/RAM. */
  maxOpenProjects: number;
  /** Walks that may run at the same time. Bounded by hardware AND quota. */
  maxConcurrentWalks: number;
  /** maxConcurrentWalks × 3 (the hop runtime's hard concurrency). */
  maxConcurrentHops: number;
  /** Walks already alive (provided by the caller). */
  activeWalks: number;
  /** maxConcurrentWalks - activeWalks, floored at 0. */
  remainingWalks: number;
  /** true when activeWalks is already above the quota ceiling. */
  overLimit: boolean;
  /** 0 = no new walk may start; the UI must show the reason. */
  blocked: boolean;
  hardware: ProjectLimitHardware;
  usage: ProjectLimitUsage;
  mode: 'auto' | 'manual';
  quotaBlocks: boolean;
  hardwareTier: 'small' | 'medium' | 'large' | 'workstation';
  accountTier: 'unknown' | 'comfortable' | 'watch' | 'reserve' | 'critical';
  reason: string;
  warnings: string[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function readProjectLimitHardware(): ProjectLimitHardware {
  const cores = Math.max(1, os.cpus()?.length || 1);
  const totalMemGB = os.totalmem() / 1024 ** 3;
  const freeMemGB = os.freemem() / 1024 ** 3;
  const load1 = (() => { try { return os.loadavg()[0] || 0; } catch { return 0; } })();
  return {
    cores,
    totalMemGB: round1(totalMemGB),
    freeMemGB: round1(freeMemGB),
    load1: round1(load1),
    loadPerCore: cores > 0 ? round1(load1 / cores) : 0,
  };
}

function hardwareWalks(h: ProjectLimitHardware, mode: 'auto' | 'manual' = 'auto'): number {
  if (mode === 'manual') {
    // v0.1.40 — manual mode trusts the measured host, not the old 2-walk
    // policy. 4 GB stays reserved for GNOME/Firefox/WPE; the rest is slots.
    let walks = h.cores >= 8 && h.totalMemGB >= 16 ? 5 : h.cores >= 4 ? 4 : 2;
    if (h.freeMemGB < 2) walks = 1;
    else if (h.freeMemGB < 4) walks = Math.min(walks, 2);
    else if (h.freeMemGB < 5) walks = Math.min(walks, 3);
    if (h.loadPerCore >= 1.2) walks = Math.max(1, walks - 2);
    else if (h.loadPerCore >= 0.9) walks = Math.max(1, walks - 1);
    return Math.max(1, Math.min(6, walks));
  }
  let walks =
    h.cores >= 16 && h.totalMemGB >= 32 ? 4 :
    h.cores >= 8 && h.totalMemGB >= 16 ? 3 :
    h.cores >= 4 && h.totalMemGB >= 8 ? 2 : 1;
  // Keep one project's headroom for the desktop/OpenCode/Next processes.
  if (h.freeMemGB < 4) walks = Math.min(walks, 1);
  else if (h.freeMemGB < 8) walks = Math.min(walks, 2);
  // A loaded machine should not multiply walks just because it has cores.
  if (h.loadPerCore >= 0.9) walks = Math.max(1, walks - 1);
  return Math.max(1, Math.min(4, walks));
}

function hardwareTier(h: ProjectLimitHardware): ProjectLimit['hardwareTier'] {
  if (h.cores >= 16 && h.totalMemGB >= 32) return 'workstation';
  if (h.cores >= 8 && h.totalMemGB >= 16) return 'large';
  if (h.cores >= 4 && h.totalMemGB >= 8) return 'medium';
  return 'small';
}

function accountWalks(usage: ProjectLimitUsage, quotaBlocks = true): { walks: number; tier: ProjectLimit['accountTier']; reason: string; warnings: string[] } {
  if (!quotaBlocks) {
    return {
      walks: 6,
      tier: 'comfortable',
      reason: 'quota override — the user unlocked local capacity',
      warnings: [
        'GO quota is advisory now: new walks can hit provider rate limits until the window resets.',
      ],
    };
  }
  const known = [usage.monthlyPct, usage.weeklyPct, usage.h5Pct].filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (known.length === 0) {
    return { walks: 4, tier: 'unknown', reason: 'quota unknown — hardware ceiling', warnings: ['GO console anchor is missing; sync the GO console for an exact limit.'] };
  }
  const peak = Math.max(...known);
  // The weekly is the long window; the 5h is the burst. Any one at a hard line
  // stops new walks. Budget-only projects still consume the shared allowance.
  if (peak >= 95) return { walks: 0, tier: 'critical', reason: `GO usage ${Math.round(peak)}% — new walks are blocked until the window resets`, warnings: ['No new walk: the account is at the hard ceiling.'] };
  if (peak >= 80) return { walks: 1, tier: 'critical', reason: `GO usage ${Math.round(peak)}% — only 1 concurrent walk`, warnings: ['One walk only; wait for the weekly reset before adding another.'] };
  if (peak >= 65) return { walks: 2, tier: 'reserve', reason: `GO usage ${Math.round(peak)}% — 2 concurrent walks`, warnings: ['Reserve mode: keep Quality/Ultra off.'] };
  if (peak >= 50) return { walks: 3, tier: 'watch', reason: `GO usage ${Math.round(peak)}% — 3 concurrent walks`, warnings: [] };
  return { walks: 4, tier: 'comfortable', reason: `GO usage ${Math.round(peak)}% — comfortable`, warnings: [] };
}

/**
 * Pure decision. `activeWalks` is the number of OTHER lanes already alive;
 * the caller excludes the lane it is about to start.
 */
export function computeProjectLimit(activeWalks: number, opts: {
  hardware?: ProjectLimitHardware;
  usage?: ProjectLimitUsage;
  multi?: MultiProjectConfig;
} = {}): ProjectLimit {
  const multi = opts.multi ?? readMultiProject();
  const hardware = opts.hardware ?? readProjectLimitHardware();
  const usage = opts.usage ?? (() => {
    const a = readGoConsoleAnchor();
    return {
      monthlyPct: typeof a?.monthlyPct === 'number' ? a.monthlyPct : null,
      weeklyPct: typeof a?.weeklyPct === 'number' ? a.weeklyPct : null,
      h5Pct: typeof a?.h5Pct === 'number' ? a.h5Pct : null,
      resetAt: a?.resetAt ?? null,
      weeklyResetAt: a?.weeklyResetAt ?? null,
      anchorAgeMs: a?.capturedAt ? Date.now() - Date.parse(a.capturedAt) : null,
    };
  })();
  const hw = hardwareWalks(hardware, multi.mode);
  const acct = accountWalks(usage, multi.quotaBlocks);
  const maxConcurrentWalks = multi.mode === 'manual'
    ? Math.max(0, Math.min(hw, multi.maxWalks))
    : Math.min(hw, acct.walks, multi.maxWalks);
  const maxOpenProjects = multi.mode === 'manual'
    ? multi.maxOpenTabs
    : Math.min(4, Math.max(1, maxConcurrentWalks + 1));
  const active = Math.max(0, Math.floor(activeWalks));
  const remainingWalks = Math.max(0, maxConcurrentWalks - active);
  const warnings = [...acct.warnings];
  if (multi.mode === 'manual') warnings.push(`Multi-project manual mode: up to ${multi.maxOpenTabs} tabs / ${multi.maxWalks} walks; RAM floor ${multi.floorMb} MB.`);
  if (!multi.quotaBlocks && (usage.weeklyPct != null || usage.monthlyPct != null)) warnings.push('Quota blocks are OFF; the provider hard stop is still enforced upstream.');
  if (usage.anchorAgeMs != null && usage.anchorAgeMs > 5 * 60_000) {
    warnings.push('GO anchor is stale (>5 min); sync the GO console for an exact limit.');
  }
  if (usage.weeklyPct != null && usage.weeklyPct >= 70) warnings.push(`Weekly ${Math.round(usage.weeklyPct)}% — the weekly window is the binding limit.`);
  if (usage.h5Pct != null && usage.h5Pct >= 70) warnings.push(`5h ${Math.round(usage.h5Pct)}% — burst headroom is low.`);
  return {
    maxOpenProjects,
    maxConcurrentWalks,
    maxConcurrentHops: maxConcurrentWalks * 3,
    activeWalks: active,
    remainingWalks,
    overLimit: active > maxConcurrentWalks,
    blocked: maxConcurrentWalks === 0,
    hardware,
    usage,
    mode: multi.mode,
    quotaBlocks: multi.quotaBlocks,
    hardwareTier: hardwareTier(hardware),
    accountTier: acct.tier,
    reason: `${acct.reason}; hardware ${hardware.cores} cores / ${hardware.totalMemGB} GB → ${hw} walks`,
    warnings,
  };
}
