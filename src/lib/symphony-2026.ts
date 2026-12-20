/**
 * symphony-2026.ts — v0.1.76: Symphony 2026 coordination rules (pure).
 *
 * Closes Sprint 2 with four deterministic guarantees:
 *   1. return_to(god, slice) — a bounded hand-back to one god for one
 *      artifact slice (never a broad re-plan).
 *   2. One writer per surface — at most one god/hop owns a surface at a time;
 *      a surface must be released before another writer may claim it.
 *   3. Layered review — deterministic gates first, then a cheap rubric, then
 *      expensive judgment only on survivors.
 *   4. Budget envelope — at most 2 cycles per slice, quality/judgment spend
 *      capped at 30% of the slice budget, and the cache hit rate must stay
 *      at or above 89.7% to avoid re-encoding the same context.
 *
 * Pure module (no I/O) so the walker, the API and tests share one truth.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export const SYMPHONY_2026_SCHEMA = 'olympus.symphony-2026/1';
export const MAX_RETURN_CYCLES = 2;
export const QUALITY_BUDGET_CAP = 0.30;
export const CACHE_HIT_FLOOR = 0.897;
export const GODS = [
  'apollo', 'atlas', 'artemis', 'athena', 'dionysus',
  'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus',
] as const;
export type SymphonyGod = (typeof GODS)[number];

export interface ReturnTo {
  kind: 'return_to';
  god: SymphonyGod;
  /** Artifact slice (file/glob/artifact id) handed back — never the whole repo. */
  slice: string;
  reason: string;
  cycle: number;
}

export interface SurfaceClaim {
  surface: string;
  god: SymphonyGod;
  hopId: string;
}

export interface SurfaceRegistry {
  writers: Record<string, SurfaceClaim>;
}

export function emptySurfaceRegistry(): SurfaceRegistry {
  return { writers: {} };
}

export interface ClaimResult {
  ok: boolean;
  registry: SurfaceRegistry;
  reason?: string;
}

/** One writer per surface: reject a second writer until the owner releases. */
export function claimSurface(registry: SurfaceRegistry, claim: SurfaceClaim): ClaimResult {
  const surface = String(claim.surface || '').trim();
  if (!surface || !GODS.includes(claim.god) || !String(claim.hopId || '').trim()) {
    return { ok: false, registry, reason: 'surface, god and hopId are required' };
  }
  const current = registry.writers[surface];
  if (current && (current.god !== claim.god || current.hopId !== claim.hopId)) {
    return {
      ok: false,
      registry,
      reason: `surface "${surface}" already has a writer (${current.god}/${current.hopId}); release it before ${claim.god}/${claim.hopId} may write`,
    };
  }
  return { ok: true, registry: { writers: { ...registry.writers, [surface]: { ...claim, surface } } } };
}

export function releaseSurface(registry: SurfaceRegistry, surface: string): SurfaceRegistry {
  const writers = { ...registry.writers };
  delete writers[surface];
  return { writers };
}

export function releaseWriter(registry: SurfaceRegistry, god: SymphonyGod, hopId: string): SurfaceRegistry {
  const writers: Record<string, SurfaceClaim> = {};
  for (const [surface, claim] of Object.entries(registry.writers)) {
    if (claim.god === god && claim.hopId === hopId) continue;
    writers[surface] = claim;
  }
  return { writers };
}

export interface ReturnToInput {
  god: string;
  slice: string;
  reason?: string;
  cycle?: number;
}

export interface ReturnToResult {
  ok: boolean;
  returnTo?: ReturnTo;
  reason?: string;
}

/**
 * Build a bounded return_to(god, slice). Cycles are 1-based; a third cycle on
 * the same slice is refused (the slice must be parked for a human decision).
 */
export function returnTo(input: ReturnToInput): ReturnToResult {
  const god = String(input?.god || '').toLowerCase().trim() as SymphonyGod;
  const slice = String(input?.slice || '').trim();
  if (!GODS.includes(god)) return { ok: false, reason: `unknown god "${input?.god ?? ''}"` };
  if (!slice) return { ok: false, reason: 'slice is required (one artifact slice, not the whole repo)' };
  if (slice === '*' || slice === '/' || slice === '**') {
    return { ok: false, reason: 'return_to targets one slice; broad re-plans are not allowed' };
  }
  const cycle = Number.isInteger(input?.cycle) ? Number(input.cycle) : 1;
  if (cycle < 1) return { ok: false, reason: 'cycle must be >= 1' };
  if (cycle > MAX_RETURN_CYCLES) {
    return { ok: false, reason: `cycle ${cycle} exceeds the ${MAX_RETURN_CYCLES}-cycle limit — park the slice for a human decision` };
  }
  return {
    ok: true,
    returnTo: {
      kind: 'return_to',
      god,
      slice,
      reason: String(input?.reason || 'targeted review of one slice').trim().slice(0, 240),
      cycle,
    },
  };
}

export type ReviewLayer = 'gates' | 'rubric' | 'judgment';

export interface ReviewLayerInput {
  gatesPassed: boolean;
  rubricScore: number; // 0..1
  rubricFloor?: number;
  estimatedJudgmentUsd?: number;
  sliceBudgetUsd?: number;
  judgmentSpentUsd?: number;
}

export interface ReviewDecision {
  next: ReviewLayer | 'accept' | 'reject';
  judgmentAllowed: boolean;
  reason: string;
}

/**
 * Layered review: deterministic gates (~$0) → cheap rubric → expensive
 * judgment only for survivors and only while quality spend ≤ 30% of budget.
 */
export function layeredReview(input: ReviewLayerInput): ReviewDecision {
  if (!input.gatesPassed) return { next: 'reject', judgmentAllowed: false, reason: 'deterministic gates failed — no judgment spend' };
  const floor = input.rubricFloor ?? 0.7;
  if (!(input.rubricScore >= floor)) {
    return { next: 'reject', judgmentAllowed: false, reason: `rubric ${input.rubricScore.toFixed(2)} below floor ${floor.toFixed(2)}` };
  }
  const budget = Math.max(0, input.sliceBudgetUsd ?? 0);
  const spent = Math.max(0, input.judgmentSpentUsd ?? 0);
  const next = Math.max(0, input.estimatedJudgmentUsd ?? 0);
  if (budget > 0 && spent + next > budget * QUALITY_BUDGET_CAP + 1e-9) {
    return {
      next: 'accept',
      judgmentAllowed: false,
      reason: `quality cap reached (${QUALITY_BUDGET_CAP * 100}% of slice budget) — accept on gates+rubric`,
    };
  }
  return { next: 'judgment', judgmentAllowed: true, reason: 'gates and rubric passed — judgment may run within the quality cap' };
}

export interface SymphonyBudgetInput {
  sliceBudgetUsd: number;
  judgmentSpentUsd?: number;
  cacheHitRate?: number;
  cycles?: number;
}

export interface SymphonyBudgetVerdict {
  ok: boolean;
  qualityCapUsd: number;
  judgmentRemainingUsd: number;
  cacheHitFloor: number;
  cacheOk: boolean;
  cyclesOk: boolean;
  problems: string[];
}

export function checkSymphonyBudget(input: SymphonyBudgetInput): SymphonyBudgetVerdict {
  const budget = Math.max(0, input.sliceBudgetUsd || 0);
  const cap = budget * QUALITY_BUDGET_CAP;
  const spent = Math.max(0, input.judgmentSpentUsd || 0);
  const cache = typeof input.cacheHitRate === 'number' ? input.cacheHitRate : 1;
  const cycles = input.cycles ?? 0;
  const problems: string[] = [];
  if (spent > cap + 1e-9) problems.push(`judgment spend $${spent.toFixed(4)} exceeds quality cap $${cap.toFixed(4)} (30%)`);
  if (cache + 1e-12 < CACHE_HIT_FLOOR) problems.push(`cache hit rate ${(cache * 100).toFixed(1)}% below floor ${(CACHE_HIT_FLOOR * 100).toFixed(1)}%`);
  if (cycles > MAX_RETURN_CYCLES) problems.push(`cycles ${cycles} exceed limit ${MAX_RETURN_CYCLES}`);
  return {
    ok: problems.length === 0,
    qualityCapUsd: cap,
    judgmentRemainingUsd: Math.max(0, cap - spent),
    cacheHitFloor: CACHE_HIT_FLOOR,
    cacheOk: cache + 1e-12 >= CACHE_HIT_FLOOR,
    cyclesOk: cycles <= MAX_RETURN_CYCLES,
    problems,
  };
}

export function symphony2026Config() {
  return {
    schema: SYMPHONY_2026_SCHEMA,
    maxCycles: MAX_RETURN_CYCLES,
    qualityCap: QUALITY_BUDGET_CAP,
    cacheHitFloor: CACHE_HIT_FLOOR,
    gods: [...GODS],
    rules: {
      returnTo: 'return_to(god, slice) targets one god and one artifact slice',
      writer: 'one writer per surface (release before another claims)',
      review: 'gates → rubric → judgment (quality spend ≤ 30% of slice budget)',
      cycles: 'at most 2 cycles per slice; a third parks for a human',
      cache: 'cache hit rate ≥ 89.7% before reusing encoded context',
    },
  };
}
