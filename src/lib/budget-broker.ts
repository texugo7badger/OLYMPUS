/**
 * budget-broker.ts — v0.1.47: Chamber of Limits + per-phase reserve + 80%
 * breaker + visible Economy Mode.
 *
 * Pure policy module. It reads the existing cost caps/ledger read-only and
 * never rewrites the kernel's cap precedence (`cost-caps.ts`). The Broker is
 * a reserve layer in front of spend:
 *   - plan 15% · write 55% · review 30% [SEED];
 *   - the review reserve (30%) is protected from plan/write spending;
 *   - at 80% of the tightest configured window the breaker trips, Economy
 *     Mode activates and non-eco strategies degrade to eco / park;
 *   - no cap configured means "opt-in caps disabled", never a fabricated
 *     zero; unknown values stay null and are labelled.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import {
  describeCaps,
  readCostCaps,
  readLedgerRows,
  type CostWindowCaps,
} from './cost-caps';

export type BrokerPhase = 'plan' | 'write' | 'review';
export type BrokerWindow = '5h' | 'weekly' | 'monthly';
export type BudgetUnit = 'usd' | 'tokens';

export const BROKER_PHASE_RESERVE: Record<BrokerPhase, number> = {
  plan: 0.15,
  write: 0.55,
  review: 0.30,
};

export const BROKER_BREAKER_PCT = 80;
export const BROKER_REVIEW_RESERVE_PCT = 30;
const EPS = 1e-9;

export interface BrokerWindowSnapshot {
  window: BrokerWindow;
  unit: BudgetUnit;
  cap: number;
  spent: number;
  remaining: number;
  pctUsed: number;
}

export interface BudgetBrokerInput {
  strategy?: string | null;
  cap?: number | null;
  spent?: number | null;
  unit?: BudgetUnit;
  window?: BrokerWindow | null;
  phase?: BrokerPhase;
  /** Per-phase spending already recorded (optional). */
  phaseSpent?: Partial<Record<BrokerPhase, number>> | null;
  /** Estimated next spend in the same unit. */
  nextEstimate?: number | null;
  /** Manual Economy Mode override (user/config). */
  manualEconomy?: boolean;
  reserve?: Partial<Record<BrokerPhase, number>> | null;
  now?: number;
}

export interface BrokerDecision {
  ok: boolean;
  blocked: boolean;
  capKnown: boolean;
  reason: string | null;
  reasons: string[];
  degradation: 'none' | 'economy-mode' | 'review-reserve-protected' | 'phase-reserve' | 'cap-exceeded' | 'no-cap';
  strategy: string | null;
  effectiveStrategy: string | null;
  window: BrokerWindow | null;
  unit: BudgetUnit;
  cap: number | null;
  spent: number | null;
  remaining: number | null;
  pctUsed: number | null;
  phase: BrokerPhase;
  nextEstimate: number;
  projected: number | null;
  reserve: Record<BrokerPhase, number>;
  allocations: Record<BrokerPhase, number | null>;
  nonReviewCeiling: number | null;
  breakerPct: number;
  breakerTripped: boolean;
  economyMode: boolean;
  checkedAt: string;
}

function finiteNonNeg(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function normalizePhase(value: unknown): BrokerPhase {
  return value === 'plan' || value === 'review' ? value : 'write';
}

/** Stable strategy classification: local/free/eco are never blocked by the breaker. */
export function isEcoStrategy(strategy: string | null | undefined): boolean {
  const s = String(strategy ?? '').trim().toLowerCase();
  return s === 'local' || s.startsWith('free-') || s === 'go-eco' || s === 'go-budget' || s === 'eco';
}

export function defaultReserve(): Record<BrokerPhase, number> {
  const raw = BROKER_PHASE_RESERVE;
  return { plan: raw.plan, write: raw.write, review: raw.review };
}

export function evaluateBudgetBroker(input: BudgetBrokerInput): BrokerDecision {
  const now = typeof input.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now();
  const strategy = typeof input.strategy === 'string' && input.strategy.trim() ? input.strategy.trim() : null;
  const phase = normalizePhase(input.phase);
  const unit: BudgetUnit = input.unit === 'tokens' ? 'tokens' : 'usd';
  const cap = finiteNonNeg(input.cap);
  const spent = finiteNonNeg(input.spent);
  const nextEstimate = finiteNonNeg(input.nextEstimate) ?? 0;
  const reserve = defaultReserve();
  if (input.reserve && typeof input.reserve === 'object') {
    for (const key of ['plan', 'write', 'review'] as const) {
      const value = finiteNonNeg(input.reserve[key]);
      if (value !== null) reserve[key] = value;
    }
  }
  const economyAllowed = isEcoStrategy(strategy);
  const manualEconomy = input.manualEconomy === true;

  if (cap === null || cap <= 0) {
    return {
      ok: true,
      blocked: false,
      capKnown: false,
      reason: null,
      reasons: ['no-cap-configured'],
      degradation: 'no-cap',
      strategy,
      effectiveStrategy: strategy,
      window: input.window ?? null,
      unit,
      cap: null,
      spent,
      remaining: null,
      pctUsed: null,
      phase,
      nextEstimate,
      projected: spent === null ? null : spent + nextEstimate,
      reserve,
      allocations: { plan: null, write: null, review: null },
      nonReviewCeiling: null,
      breakerPct: BROKER_BREAKER_PCT,
      breakerTripped: false,
      economyMode: manualEconomy,
      checkedAt: new Date(now).toISOString(),
    };
  }

  const used = spent ?? 0;
  const pctUsed = Math.max(0, (used / cap) * 100);
  const remaining = Math.max(0, cap - used);
  const allocations: Record<BrokerPhase, number | null> = {
    plan: cap * reserve.plan,
    write: cap * reserve.write,
    review: cap * reserve.review,
  };
  const nonReviewCeiling = cap * (1 - reserve.review);
  const projected = used + nextEstimate;
  const breakerTripped = pctUsed >= BROKER_BREAKER_PCT - EPS;
  const economyMode = breakerTripped || manualEconomy;
  const effectiveStrategy = economyMode && strategy && !economyAllowed ? 'eco' : strategy;
  const reasons: string[] = [];
  let reason: string | null = null;
  let degradation: BrokerDecision['degradation'] = 'none';

  if (projected > cap + EPS) {
    reason = 'cap-exceeded';
    degradation = 'cap-exceeded';
    reasons.push(`projected ${projected} exceeds cap ${cap} (${unit})`);
  } else if (phase !== 'review' && projected > nonReviewCeiling + EPS) {
    reason = 'review-reserve-protected';
    degradation = 'review-reserve-protected';
    reasons.push(`${Math.round((1 - reserve.review) * 100)}% ceiling protects the ${Math.round(reserve.review * 100)}% review reserve`);
  } else if (economyMode && !economyAllowed) {
    reason = 'economy-mode';
    degradation = 'economy-mode';
    reasons.push(`breaker at ${BROKER_BREAKER_PCT}%: strategy ${strategy ?? 'unknown'} degrades to eco`);
  } else if (phase !== 'review' && input.phaseSpent) {
    const phaseKey = phase;
    const phaseAlready = finiteNonNeg(input.phaseSpent?.[phaseKey]) ?? 0;
    const phaseAllocation = allocations[phaseKey];
    if (phaseAllocation !== null && phaseAlready + nextEstimate > phaseAllocation + EPS) {
      reason = 'phase-reserve-exceeded';
      degradation = 'phase-reserve';
      reasons.push(`${phaseKey} phase spend ${phaseAlready} + ${nextEstimate} exceeds ${phaseAllocation.toFixed(2)} ${unit}`);
    }
  }

  if (reason === null && economyMode) {
    degradation = 'economy-mode';
    reasons.push('economy-mode active');
  }

  const blocked = reason !== null;
  return {
    ok: !blocked,
    blocked,
    capKnown: true,
    reason,
    reasons,
    degradation,
    strategy,
    effectiveStrategy,
    window: input.window ?? null,
    unit,
    cap,
    spent: used,
    remaining,
    pctUsed,
    phase,
    nextEstimate,
    projected,
    reserve,
    allocations,
    nonReviewCeiling,
    breakerPct: BROKER_BREAKER_PCT,
    breakerTripped,
    economyMode,
    checkedAt: new Date(now).toISOString(),
  };
}

function tightestWindow(caps: CostWindowCaps, usage: ReturnType<typeof describeCaps>['usage'], window: BrokerWindow): BrokerWindowSnapshot | null {
  const capUsd = window === '5h' ? caps.fiveHourUsd : window === 'weekly' ? caps.weeklyUsd : caps.monthlyUsd;
  const capTokens = window === '5h' ? caps.fiveHourTokens : window === 'weekly' ? caps.weeklyTokens : caps.monthlyTokens;
  const u = window === '5h' ? usage.fiveHour : window === 'weekly' ? usage.weekly : usage.monthly;
  if (typeof capUsd === 'number' && capUsd > 0) {
    const spent = u.spendUsd;
    return { window, unit: 'usd', cap: capUsd, spent, remaining: Math.max(0, capUsd - spent), pctUsed: (spent / capUsd) * 100 };
  }
  if (typeof capTokens === 'number' && capTokens > 0) {
    const spent = u.tokens;
    return { window, unit: 'tokens', cap: capTokens, spent, remaining: Math.max(0, capTokens - spent), pctUsed: (spent / capTokens) * 100 };
  }
  return null;
}

/** Snapshot of the tightest configured window from cost-caps + ledger (read-only). */
export function readCurrentBudget(home?: string, now = Date.now()): BrokerWindowSnapshot | null {
  const caps = readCostCaps(home);
  if (!caps.enabled) return null;
  const rows = readLedgerRows(home);
  const described = describeCaps(caps, rows, now);
  const candidates = (['5h', 'weekly', 'monthly'] as const)
    .map((w) => tightestWindow(caps.global, described.usage, w))
    .filter((x): x is BrokerWindowSnapshot => Boolean(x));
  if (candidates.length === 0) return null;
  // Tightest = highest used percentage; ties resolve to the narrower window.
  return candidates.sort((a, b) => b.pctUsed - a.pctUsed)[0];
}

export interface CurrentBrokerOptions {
  strategy?: string | null;
  phase?: BrokerPhase;
  nextEstimate?: number | null;
  manualEconomy?: boolean;
  home?: string;
  now?: number;
}

/** Evaluate the Broker against the user's current caps/ledger. */
export function evaluateCurrentBudgetBroker(opts: CurrentBrokerOptions = {}): BrokerDecision {
  const now = opts.now ?? Date.now();
  const current = readCurrentBudget(opts.home, now);
  if (!current) {
    return evaluateBudgetBroker({
      strategy: opts.strategy,
      cap: null,
      spent: null,
      phase: opts.phase,
      nextEstimate: opts.nextEstimate,
      manualEconomy: opts.manualEconomy,
      now,
    });
  }
  return evaluateBudgetBroker({
    strategy: opts.strategy,
    cap: current.cap,
    spent: current.spent,
    unit: current.unit,
    window: current.window,
    phase: opts.phase,
    nextEstimate: opts.nextEstimate,
    manualEconomy: opts.manualEconomy,
    now,
  });
}

/** One-line block reason for hooks that already call spendGuardBlockForProject. */
export function budgetBrokerBlock(strategy: string | null | undefined, opts: { phase?: BrokerPhase; nextEstimate?: number | null; home?: string; now?: number } = {}): string | null {
  const decision = evaluateCurrentBudgetBroker({
    strategy,
    phase: opts.phase,
    nextEstimate: opts.nextEstimate,
    home: opts.home,
    now: opts.now,
  });
  if (!decision.blocked) return null;
  const label = decision.reason ?? 'blocked';
  const windowLabel = decision.window ? ` ${decision.window}` : '';
  return `budget-broker:${label}${windowLabel} — ${decision.reasons[0] ?? 'reserve policy'}`;
}
