/**
 * spend-guard.ts — v0.1.28: one honest brake for chat, hops and campaigns.
 *
 * Two truths are combined:
 *   - the GO console anchor (the provider's 5h / weekly / monthly windows);
 *   - the local ledger caps (a forward USD allowance that counts only spend
 *     after `since`, so a user already at 77% can set the remaining budget).
 *
 * The guard is deliberately conservative: it blocks when EITHER truth is over
 * its hard line. Local/free strategies bypass the GO windows (they cost $0).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readGoConsoleAnchor } from './go-console';
import { readBudgetGuard, trialActive } from './budget-guard';
import { effectiveProjectStrategy } from './project-strategies';
import { budgetBrokerBlock } from './budget-broker';
import { burnGuardBlock, effectivePolicyStrategy } from './burn-guard';
import { normalizeStrategyId } from './policy-modes';
import {
  checkCostCaps,
  describeCaps,
  readCostCaps,
  readLedgerRows,
  type CostCaps,
} from './cost-caps';

export interface SpendGuardConfig {
  mode: 'eco' | 'standard' | 'open';
  /** v0.1.34 — the explicit "guard off, keep Eco" switch. */
  enabled: boolean;
  monthlyHardPct: number;
  weeklyHardPct: number;
  h5HardPct: number;
  /** The provider plan cap used for the remaining/daily display. */
  monthlyCapUsd: number;
  /** The forward allowance written to cost-caps.json by armSurvivalBudget. */
  forwardMonthlyUsd: number;
  forwardWeeklyUsd: number;
  forwardFiveHourUsd: number;
  updatedAt: string;
}

export interface SpendGuardStatus {
  ok: boolean;
  blocked: boolean;
  reasons: string[];
  warnings: string[];
  mode: SpendGuardConfig['mode'];
  config: SpendGuardConfig;
  caps: CostCaps;
  usage: ReturnType<typeof describeCaps>['usage'];
  provider: {
    monthlyPct: number | null;
    weeklyPct: number | null;
    h5Pct: number | null;
    capturedAt: string | null;
    stale: boolean;
    resetAt: string | null;
    weeklyResetAt: string | null;
  };
  daysLeft: number | null;
  remainingUsd: number | null;
  dailyAllowanceUsd: number | null;
  trial: { active: boolean; until: string | null; project: string | null; strategy: string | null };
  checkedAt: string;
}

const HOME = () => process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const CONFIG_FILE = () => path.join(HOME(), 'spend-guard.json');
const CAPS_FILE = () => path.join(HOME(), 'cost-caps.json');

const DEFAULTS: Omit<SpendGuardConfig, 'updatedAt'> = {
  mode: 'eco',
  enabled: true,
  monthlyHardPct: 85,
  weeklyHardPct: 75,
  h5HardPct: 40,
  monthlyCapUsd: 200,
  forwardMonthlyUsd: 20,
  forwardWeeklyUsd: 5,
  forwardFiveHourUsd: 0.75,
};

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function readSpendGuard(): SpendGuardConfig {
  let raw: any = {};
  try { raw = JSON.parse(fs.readFileSync(CONFIG_FILE(), 'utf-8')); } catch { /* defaults */ }
  return {
    mode: raw?.mode === 'standard' || raw?.mode === 'open' ? raw.mode : 'eco',
    enabled: raw?.enabled !== false,
    monthlyHardPct: num(raw?.monthlyHardPct, DEFAULTS.monthlyHardPct, 50, 100),
    weeklyHardPct: num(raw?.weeklyHardPct, DEFAULTS.weeklyHardPct, 40, 100),
    h5HardPct: num(raw?.h5HardPct, DEFAULTS.h5HardPct, 10, 100),
    monthlyCapUsd: num(raw?.monthlyCapUsd, DEFAULTS.monthlyCapUsd, 1, 10000),
    forwardMonthlyUsd: num(raw?.forwardMonthlyUsd, DEFAULTS.forwardMonthlyUsd, 0.5, 10000),
    forwardWeeklyUsd: num(raw?.forwardWeeklyUsd, DEFAULTS.forwardWeeklyUsd, 0.1, 10000),
    forwardFiveHourUsd: num(raw?.forwardFiveHourUsd, DEFAULTS.forwardFiveHourUsd, 0.05, 10000),
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
  };
}

export function writeSpendGuard(patch: Partial<SpendGuardConfig>): SpendGuardConfig {
  const current = readSpendGuard();
  const next: SpendGuardConfig = {
    mode: patch.mode === 'standard' || patch.mode === 'open' ? patch.mode : patch.mode === 'eco' ? 'eco' : current.mode,
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    monthlyHardPct: num(patch.monthlyHardPct, current.monthlyHardPct, 50, 100),
    weeklyHardPct: num(patch.weeklyHardPct, current.weeklyHardPct, 40, 100),
    h5HardPct: num(patch.h5HardPct, current.h5HardPct, 10, 100),
    monthlyCapUsd: num(patch.monthlyCapUsd, current.monthlyCapUsd, 1, 10000),
    forwardMonthlyUsd: num(patch.forwardMonthlyUsd, current.forwardMonthlyUsd, 0.5, 10000),
    forwardWeeklyUsd: num(patch.forwardWeeklyUsd, current.forwardWeeklyUsd, 0.1, 10000),
    forwardFiveHourUsd: num(patch.forwardFiveHourUsd, current.forwardFiveHourUsd, 0.05, 10000),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(CONFIG_FILE()), { recursive: true });
  fs.writeFileSync(CONFIG_FILE(), JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  return next;
}

/**
 * Start a forward allowance from NOW. The historical month is not counted;
 * the local caps apply to the remaining budget. Existing `models` caps are
 * preserved.
 */
export function armSurvivalBudget(now = new Date()): { capsFile: string; caps: CostCaps; config: SpendGuardConfig } {
  const config = readSpendGuard();
  let existing: any = {};
  try { existing = JSON.parse(fs.readFileSync(CAPS_FILE(), 'utf-8')); } catch { /* fresh */ }
  const next = {
    ...existing,
    since: now.toISOString(),
    global: {
      fiveHourUsd: config.forwardFiveHourUsd,
      weeklyUsd: config.forwardWeeklyUsd,
      monthlyUsd: config.forwardMonthlyUsd,
    },
  };
  fs.mkdirSync(path.dirname(CAPS_FILE()), { recursive: true });
  fs.writeFileSync(CAPS_FILE(), JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  return { capsFile: CAPS_FILE(), caps: readCostCaps(), config };
}

export function readSpendGuardStatus(now = Date.now()): SpendGuardStatus {
  const config = readSpendGuard();
  const caps = readCostCaps();
  const cost = checkCostCaps(undefined, now);
  const rows = readLedgerRows();
  const usage = describeCaps(caps, rows, now).usage;
  const anchor = readGoConsoleAnchor();
  const capturedAt = anchor?.capturedAt ?? null;
  const age = capturedAt ? now - Date.parse(capturedAt) : Infinity;
  const stale = !Number.isFinite(age) || age > 10 * 60_000;
  const monthlyPct = anchor ? anchor.monthlyPct : null;
  const weeklyPct = anchor ? anchor.weeklyPct : null;
  const h5Pct = anchor ? anchor.h5Pct : null;
  const reasons: string[] = [];
  if (!cost.ok) reasons.push(cost.reason);
  if (monthlyPct != null && monthlyPct >= config.monthlyHardPct) reasons.push(`provider monthly ${monthlyPct}% >= ${config.monthlyHardPct}%`);
  if (weeklyPct != null && weeklyPct >= config.weeklyHardPct) reasons.push(`provider weekly ${weeklyPct}% >= ${config.weeklyHardPct}%`);
  if (h5Pct != null && h5Pct >= config.h5HardPct) reasons.push(`provider 5h ${h5Pct}% >= ${config.h5HardPct}% (resets ${anchor?.rollingResetAt ?? 'soon'})`);
  const warnings: string[] = [];
  if (!config.enabled) {
    // The user's explicit switch: keep the provider numbers visible, but do
    // not stop a turn/hop. Eco remains the strategy.
    reasons.length = 0;
    warnings.push('Spend guard is OFF by the user — Eco remains the strategy; the provider hard stop can still rate-limit.');
  }
  if (stale) warnings.push('GO console anchor is stale — sync the console for an exact window.');
  if (!anchor) warnings.push('No GO console anchor; the local forward allowance is the only brake.');
  if (monthlyPct != null && monthlyPct >= config.monthlyHardPct - 10) warnings.push(`Monthly ${monthlyPct}% — reserve is nearly gone.`);
  const resetAt = anchor?.resetAt ?? null;
  const daysLeft = resetAt ? Math.max(0, (Date.parse(resetAt) - now) / 86400_000) : null;
  const remainingUsd = monthlyPct != null ? Math.max(0, config.monthlyCapUsd * (1 - monthlyPct / 100)) : null;
  const dailyAllowanceUsd = remainingUsd != null && daysLeft && daysLeft > 0 ? remainingUsd / daysLeft : null;
  const guard = readBudgetGuard();
  const trial = trialActive(guard) ? {
    active: true,
    until: guard.unlockedUntil ?? null,
    project: guard.trialProject ?? null,
    strategy: guard.trialStrategy ?? null,
  } : { active: false, until: null, project: null, strategy: null };
  return {
    ok: reasons.length === 0,
    blocked: reasons.length > 0,
    reasons,
    warnings,
    mode: config.mode,
    config,
    caps,
    usage,
    provider: {
      monthlyPct, weeklyPct, h5Pct, capturedAt,
      stale,
      resetAt,
      weeklyResetAt: anchor?.weeklyResetAt ?? null,
    },
    daysLeft,
    remainingUsd,
    dailyAllowanceUsd,
    trial,
    checkedAt: new Date(now).toISOString(),
  };
}

/**
 * A reason string when this project's next GO turn/hop must not run, or null.
 * Local/free strategies always pass. A trial does NOT bypass the caps.
 */
export function spendGuardBlockForProject(project: string | null | undefined): string | null {
  let strategy: string | null = null;
  try {
    strategy = normalizeStrategyId(effectiveProjectStrategy(project).strategy);
    // v0.1.48 — a stored BURN id without an allowed session degrades to
    // BALANCED (never implicit burn); an allowed session stays BURN.
    strategy = effectivePolicyStrategy(strategy).strategy;
    if (strategy === 'local') return null;
    if (String(strategy).startsWith('free-')) return null;
  } catch { /* fall through to the guard */ }
  // v0.1.48 — BURN guard. Additive in front of the broker/spend guard: BURN
  // has to be explicitly confirmed, unexpired, under its session ceiling and
  // not killed. It never removes the cost-cap / broker checks below.
  const burnBlock = burnGuardBlock(strategy);
  if (burnBlock) return burnBlock;
  if (!readSpendGuard().enabled) return null;
  // v0.1.47 — Chamber of Limits + Budget Broker reserve/breaker. Additive
  // pre-check: cost-caps remains the authority for the hard cap precedence.
  const brokerBlock = budgetBrokerBlock(strategy, { phase: 'write' });
  if (brokerBlock) return brokerBlock;
  const status = readSpendGuardStatus();
  if (!status.blocked) return null;
  return `spend-guard: ${status.reasons.join(' · ')} — use a local lane, wait for the reset, or start a trial.`;
}
