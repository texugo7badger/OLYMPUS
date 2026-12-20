/**
 * freeze-2026.ts — v0.1.99: final calibration, pruning and feature freeze.
 *
 *   - Feature freeze: from v0.1.99 the surface list is frozen. A guard refuses
 *     new primary surfaces/features unless they are on the explicit allowlist
 *     (bug fixes, docs, tests, release engineering).
 *   - Pruning: inventory items are classified keep / opt-in / prune based on
 *     usage, with a protected set (kernel, gates, cost caps, quota, privacy,
 *     security) that can never be pruned.
 *   - Calibration: given composite scores and price ledger rows, produce a
 *     calibrated lane order and thresholds (quality floor, cost ceiling) for
 *     the release; stale prices are excluded from calibration.
 *
 * Pure module — no I/O.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export const FREEZE_2026_SCHEMA = 'olympus.freeze-2026/1';
export const FEATURE_FREEZE = true;
export const FROZEN_SURFACES = ['terminal', 'brain', 'preview', 'gods', 'cost', 'more', 'market', 'skills', 'builds'] as const;
export const FROZEN_PANES = ['strategy', 'benchmarks', 'vault', 'timeline', 'logs', 'craft-apps', 'references', 'mcp-config'] as const;
export const ALLOWED_DURING_FREEZE = ['bugfix', 'docs', 'tests', 'release-engineering', 'security', 'calibration'] as const;

export const PROTECTED_AREAS = ['kernel', 'gates', 'cost-caps', 'quota', 'privacy', 'security', 'auth'] as const;

export interface FreezeChange {
  kind: string;
  name: string;
  area?: string;
}

export interface FreezeVerdict {
  allowed: boolean;
  reason: string;
}

/** Feature freeze guard: only allowlisted change kinds pass; new surfaces are refused. */
export function guardChange(change: FreezeChange): FreezeVerdict {
  const kind = String(change?.kind || '').toLowerCase();
  const name = String(change?.name || '').trim();
  if (!name) return { allowed: false, reason: 'change name is required' };
  if ((FROZEN_SURFACES as readonly string[]).includes(name) || (FROZEN_PANES as readonly string[]).includes(name)) {
    return { allowed: false, reason: `"${name}" is frozen until after v0.2.0` };
  }
  if ((ALLOWED_DURING_FREEZE as readonly string[]).includes(kind)) {
    return { allowed: true, reason: `${kind} changes are allowed during the feature freeze` };
  }
  return { allowed: false, reason: `change kind "${kind}" is not allowed during the feature freeze (allowed: ${ALLOWED_DURING_FREEZE.join(', ')})` };
}

export interface InventoryItem {
  id: string;
  area: string;
  enabledByDefault: boolean;
  usageCount: number;
  lastUsedAt?: string;
  /** Optional override: keep even if unused. */
  keep?: boolean;
}

export type PruneAction = 'keep' | 'opt-in' | 'prune';

export interface PruneDecision {
  id: string;
  action: PruneAction;
  reason: string;
}

export interface PruneReport {
  decisions: PruneDecision[];
  counts: Record<PruneAction, number>;
  protectedSkipped: string[];
}

/**
 * Prune/opt-in classification: protected areas are always kept; explicitly
 * kept items stay; used items stay; unused default-on items become opt-in
 * (not deleted); only unused non-protected opt-in/experimental items are
 * marked prune candidates.
 */
export function planPruning(items: InventoryItem[], now = Date.now(), unusedDays = 45): PruneReport {
  const decisions: PruneDecision[] = [];
  const protectedSkipped: string[] = [];
  const counts: Record<PruneAction, number> = { keep: 0, 'opt-in': 0, prune: 0 };
  for (const item of items || []) {
    if (!item || typeof item.id !== 'string') continue;
    if ((PROTECTED_AREAS as readonly string[]).includes(String(item.area))) {
      protectedSkipped.push(item.id);
      decisions.push({ id: item.id, action: 'keep', reason: `protected area (${item.area}) — never pruned` });
      counts.keep++;
      continue;
    }
    if (item.keep === true) {
      decisions.push({ id: item.id, action: 'keep', reason: 'explicitly kept' });
      counts.keep++;
      continue;
    }
    const used = Number(item.usageCount) > 0;
    const last = item.lastUsedAt ? Date.parse(item.lastUsedAt) : NaN;
    const recent = Number.isFinite(last) && (now - last) / 86_400_000 <= unusedDays;
    if (used && (recent || !Number.isFinite(last))) {
      decisions.push({ id: item.id, action: 'keep', reason: 'used recently' });
      counts.keep++;
      continue;
    }
    if (item.enabledByDefault) {
      decisions.push({ id: item.id, action: 'opt-in', reason: 'unused and on by default — keep available as opt-in' });
      counts['opt-in']++;
      continue;
    }
    decisions.push({ id: item.id, action: 'prune', reason: `unused for more than ${unusedDays} days and not on by default` });
    counts.prune++;
  }
  return { decisions, counts, protectedSkipped };
}

export interface CalibrationLane {
  lane: string;
  compositeScore: number; // 0..100
  blendedPriceUsd: number; // per 1M tokens
  stalePrice?: boolean;
}

export interface CalibrationResult {
  lanes: CalibrationLane[];
  recommendedOrder: string[];
  thresholds: { minQualityScore: number; maxBlendedPriceUsd: number };
  excludedStale: string[];
}

/** Calibrate lane order/thresholds from composite scores + fresh prices. */
export function calibrateLanes(lanes: CalibrationLane[]): CalibrationResult {
  const all = (lanes || []).filter((l) => l && typeof l.lane === 'string');
  const fresh = all.filter((l) => !l.stalePrice);
  const excludedStale = all.filter((l) => l.stalePrice).map((l) => l.lane);
  const order = [...fresh].sort((a, b) => b.compositeScore - a.compositeScore || a.blendedPriceUsd - b.blendedPriceUsd).map((l) => l.lane);
  const scores = fresh.map((l) => l.compositeScore).sort((a, b) => a - b);
  const prices = fresh.map((l) => l.blendedPriceUsd).sort((a, b) => a - b);
  const median = (arr: number[]) => (arr.length ? arr[Math.floor(arr.length / 2)] : 0);
  return {
    lanes: fresh,
    recommendedOrder: order,
    thresholds: {
      minQualityScore: Math.max(50, Math.round((median(scores) - 5) * 10) / 10),
      maxBlendedPriceUsd: Math.round(median(prices) * 1000) / 1000,
    },
    excludedStale,
  };
}

export function freeze2026Config() {
  return {
    schema: FREEZE_2026_SCHEMA,
    featureFreeze: FEATURE_FREEZE,
    frozenSurfaces: [...FROZEN_SURFACES],
    frozenPanes: [...FROZEN_PANES],
    allowedDuringFreeze: [...ALLOWED_DURING_FREEZE],
    protectedAreas: [...PROTECTED_AREAS],
    rules: {
      freeze: 'no new primary surfaces/features until after v0.2.0; only allowlisted change kinds pass',
      pruning: 'unused default-on items become opt-in (never deleted); protected areas are never pruned',
      calibration: 'lanes ordered by composite score with fresh prices only; stale prices excluded',
    },
  };
}
