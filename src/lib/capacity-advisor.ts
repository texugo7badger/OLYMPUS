/**
 * capacity-advisor.ts — v0.1.32.
 *
 * The definitive answer to "how many projects can I run at once?", from two
 * independent constraints:
 *
 *   RAM  — the host's available memory, measured walk/preview footprints and
 *          the governor's floor. A walk is a lane server + walker + its MCP
 *          children (~1.1 GB measured on 7badger); a preview is ~1.5 GB
 *          (measured on AIME).
 *   COST — the provider monthly percentage, the 85% hard stop, the remaining
 *          days and the Eco burn measured on this machine (~$0.08/h). The
 *          binding number is the daily budget to the hard stop, not the
 *          monthly cap.
 *
 * The advice is deliberately conservative and capped by policy: 2 walks max,
 * 1 active + 1 background, 1 preview at a time. The UI shows the number and
 * the two reasons; Settings shows the same sentence.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { sampleResources } from './resource-governor';
import { readSpendGuard, readSpendGuardStatus } from './spend-guard';
import { readMultiProject } from './multi-project';

export const CAPACITY_POLICY = {
  /** A walk = lane opencode serve + walker + MCP children. Measured 2026-12-07. */
  walkMb: 1100,
  /** A managed preview (next dev) measured on AIME. */
  previewMb: 1500,
  /** Never plan below the governor floor. */
  floorMb: 1200,
  /** Plan with 15% headroom: MCP fleets grow. */
  headroom: 1.15,
  /** Hard policy caps, independent of the host. */
  maxWalks: 2,
  maxActive: 1,
  maxPreviews: 1,
  /** Measured Eco burn on this machine: ~$0.08/h including replans. */
  estProjectDayUsd: 0.5,
  /** Below this monthly share, two walks are acceptable. */
  twoWalkPct: 70,
} as const;

export interface CapacityAdvice {
  at: string;
  /** How many project walks can run now (RAM-bounded; manual max 4). */
  walks: number;
  mode: 'auto' | 'manual';
  quotaBlocks: boolean;
  ramBlocked: boolean;
  quotaWarning: string | null;
  active: number;
  background: number;
  previews: number;
  binding: 'ram' | 'cost' | 'policy' | 'blocked';
  ram: {
    availableMb: number;
    totalMb: number;
    walkMb: number;
    previewMb: number;
    floorMb: number;
    slots: number;
  };
  cost: {
    monthlyPct: number | null;
    hardPct: number;
    dailyToHardUsd: number | null;
    daysLeft: number | null;
    estProjectDayUsd: number;
    slots: number;
  };
  blocked: boolean;
}

let cached: { at: number; key: string; advice: CapacityAdvice } | null = null;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** One bounded sample, cached 15s so two polling surfaces cannot hammer the DB. */
export function capacityAdvice(opts: { cacheMs?: number } = {}): CapacityAdvice {
  const cacheMs = opts.cacheMs ?? 15_000;
  const now = Date.now();
  const multi = readMultiProject();
  const cacheKey = `${multi.mode}:${multi.maxWalks}:${multi.maxPreviews}:${multi.quotaBlocks}:${multi.floorMb}:${readSpendGuard().enabled}`;
  if (cached && cached.key === cacheKey && now - cached.at < cacheMs) return cached.advice;

  const res = sampleResources();
  const guard = readSpendGuardStatus(now);
  const p = CAPACITY_POLICY;
  // v0.1.40 — local capacity is mode-driven. `manual` allows parallel active
  // projects; `auto` keeps the conservative 2-walk / 1-preview policy.
  const effectiveWalks = multi.mode === 'manual' ? multi.maxWalks : Math.min(2, multi.maxWalks);
  const effectivePreviews = multi.mode === 'manual' ? multi.maxPreviews : 1;
  const guardOff = guard.config.enabled === false;
  const quotaBlocks = multi.quotaBlocks && !guardOff;

  // RAM: what fits above the floor, with headroom, then capped by policy.
  const usableMb = Math.max(0, res.availableMb - p.floorMb);
  const ramSlots = clamp(
    Math.floor(usableMb / (p.walkMb * p.headroom)),
    0,
    effectiveWalks,
  );

  // COST: daily budget to the hard stop vs the measured Eco project-day.
  const monthlyPct = guard.provider.monthlyPct;
  const hardPct = guard.config.monthlyHardPct;
  const daysLeft = guard.daysLeft;
  const monthlyCap = guard.config.monthlyCapUsd;
  const dailyToHardUsd = monthlyPct != null && daysLeft && daysLeft > 0
    ? Math.max(0, ((hardPct - monthlyPct) / 100) * monthlyCap / daysLeft)
    : null;
  let costSlots: number;
  if (!quotaBlocks) {
    // The user released the local ceiling. The provider numbers stay visible
    // as a warning, but they no longer zero the slots (the v0.1.39 bug: the
    // guard was OFF and the Parthenon still showed 0 projects).
    costSlots = effectiveWalks;
  } else if (guard.blocked || (monthlyPct != null && monthlyPct >= hardPct)) costSlots = 0;
  else if (monthlyPct == null || dailyToHardUsd == null) costSlots = 1; // unknown → be careful
  else if (monthlyPct <= p.twoWalkPct && dailyToHardUsd >= p.estProjectDayUsd) costSlots = effectiveWalks;
  else if (dailyToHardUsd >= p.estProjectDayUsd / 2) costSlots = 2;
  else costSlots = 1; // below half a project-day: one short session still fits
  costSlots = clamp(costSlots, 0, effectiveWalks);

  const walks = Math.min(ramSlots, costSlots);
  const ramBlocked = ramSlots === 0;
  const binding: CapacityAdvice['binding'] = ramBlocked
    ? 'ram'
    : costSlots === 0
      ? 'cost'
      : ramSlots < costSlots
        ? 'ram'
        : 'policy';
  const quotaWarning = !quotaBlocks && monthlyPct != null && monthlyPct >= hardPct
    ? `GO monthly ${Math.round(monthlyPct)}% is above the ${hardPct}% soft stop — local capacity is unlocked; the provider may rate-limit.`
    : !quotaBlocks && guard.provider.weeklyPct != null && guard.provider.weeklyPct >= 75
      ? `GO weekly ${Math.round(guard.provider.weeklyPct)}% — new walks may be rate-limited; local capacity is unlocked.`
      : null;
  const advice: CapacityAdvice = {
    at: new Date(now).toISOString(),
    walks,
    mode: multi.mode,
    quotaBlocks,
    ramBlocked,
    quotaWarning,
    // v0.1.40 — manual mode allows parallel ACTIVE projects. The old
    // "1 active + 1 background" rule was a policy cap, not a hardware limit.
    active: walks,
    background: 0,
    previews: walks > 0 ? effectivePreviews : 0,
    binding,
    ram: {
      availableMb: res.availableMb,
      totalMb: res.totalMb,
      walkMb: p.walkMb,
      previewMb: p.previewMb,
      floorMb: p.floorMb,
      slots: ramSlots,
    },
    cost: {
      monthlyPct,
      hardPct,
      dailyToHardUsd,
      daysLeft,
      estProjectDayUsd: p.estProjectDayUsd,
      slots: costSlots,
    },
    blocked: ramBlocked || (quotaBlocks && guard.blocked),
  };
  if (quotaWarning) advice.quotaWarning = quotaWarning;
  cached = { at: now, key: cacheKey, advice };
  return advice;
}
