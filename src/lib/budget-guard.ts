/**
 * budget-guard.ts — v0.1.28: Budget-only by default, with a controlled trial.
 *
 * Quality/Ultra/Zen are blocked unless the user explicitly unlocks them. The
 * unlock is now a TIME-BOXED trial (default 30 min) scoped to one project, so
 * an experiment cannot silently become the all-day default. The spend caps in
 * cost-caps remain the real brake: a trial never raises them.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeStrategyId } from './policy-modes';
import { burnGuardBlock } from './burn-guard';

export interface BudgetGuard {
  mode: 'budget' | 'open';
  /** In budget mode, Balanced is allowed by default; Quality/Ultra are not. */
  allowBalanced: boolean;
  /** v0.1.28 — an active trial window (ISO). Null/expired = budget mode. */
  unlockedUntil?: string | null;
  /** The project the trial is scoped to. Null = the whole app. */
  trialProject?: string | null;
  /** The strategy the trial permits. */
  trialStrategy?: string | null;
  updatedAt: string;
}

const FILE = () => path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'budget-guard.json');

function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

export function readBudgetGuard(): BudgetGuard {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf-8'));
    return {
      mode: raw?.mode === 'open' ? 'open' : 'budget',
      allowBalanced: raw?.allowBalanced !== false,
      unlockedUntil: isoOrNull(raw?.unlockedUntil),
      trialProject: typeof raw?.trialProject === 'string' && raw.trialProject ? raw.trialProject : null,
      trialStrategy: typeof raw?.trialStrategy === 'string' && raw.trialStrategy ? raw.trialStrategy : null,
      updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
    };
  } catch {
    return { mode: 'budget', allowBalanced: true, unlockedUntil: null, trialProject: null, trialStrategy: null, updatedAt: new Date(0).toISOString() };
  }
}

export function writeBudgetGuard(patch: Partial<BudgetGuard>): BudgetGuard {
  const current = readBudgetGuard();
  const nextMode = patch.mode === 'open' ? 'open' : patch.mode === 'budget' ? 'budget' : current.mode;
  // Switching explicitly to Budget-only ends any trial. A simple
  // allowBalanced edit must not silently keep an expired unlock alive.
  const clearTrial = patch.mode === 'budget';
  const next: BudgetGuard = {
    mode: nextMode,
    allowBalanced: typeof patch.allowBalanced === 'boolean' ? patch.allowBalanced : current.allowBalanced,
    unlockedUntil: clearTrial ? null : (patch.unlockedUntil !== undefined ? isoOrNull(patch.unlockedUntil) : (current.unlockedUntil ?? null)),
    trialProject: clearTrial ? null : (patch.trialProject !== undefined
      ? (typeof patch.trialProject === 'string' && patch.trialProject ? patch.trialProject : null)
      : (current.trialProject ?? null)),
    trialStrategy: clearTrial ? null : (patch.trialStrategy !== undefined
      ? (typeof patch.trialStrategy === 'string' && patch.trialStrategy ? patch.trialStrategy : null)
      : (current.trialStrategy ?? null)),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  return next;
}

/** True while the time-boxed trial is alive (and for the scoped project). */
export function trialActive(guard: BudgetGuard = readBudgetGuard(), project?: string | null): boolean {
  if (!guard.unlockedUntil) return false;
  const until = Date.parse(guard.unlockedUntil);
  if (!Number.isFinite(until) || until <= Date.now()) return false;
  if (guard.trialProject && project && guard.trialProject !== project) return false;
  return true;
}

/** Why a strategy is blocked, or null when it is permitted.
 *  v0.1.48: aliases normalize to the three policy ids. BURN (go-ultra and the
 *  legacy quality/ultra aliases) is ALWAYS gated by burn-guard first — neither
 *  a trial nor budget-guard "open" mode unlocks it implicitly. */
export function budgetGuardBlock(strategy: string | null | undefined, project?: string | null): string | null {
  if (!strategy) return null;
  const canonical = normalizeStrategyId(strategy);
  const burnBlock = burnGuardBlock(canonical);
  if (burnBlock) return burnBlock;
  const guard = readBudgetGuard();
  if (guard.mode === 'open' && !guard.trialProject) return null;
  if (trialActive(guard, project)) {
    const trialCanonical = guard.trialStrategy ? normalizeStrategyId(guard.trialStrategy) : null;
    if (!trialCanonical || trialCanonical === canonical) return null;
    return `Budget-only: the active trial permits ${guard.trialStrategy}, not ${strategy}.`;
  }
  if (canonical === 'go-ultra') return null; // an allowed BURN session is explicit + guarded
  if (canonical === 'local' || canonical === 'go-eco') return null;
  if (guard.allowBalanced && canonical === 'go-balanced') return null;
  if (canonical.startsWith('zen-')) return `Budget-only: ${strategy} is a paid ZEN tier; switch to ECO/MODERATE or start a trial.`;
  return `Budget-only: ${strategy} is blocked. Use ECO/MODERATE, or start a time-boxed trial.`;
}

/** Close an expired trial. Returns the project whose trial ended, if any. */
export function sweepBudgetGuard(): { expired: boolean; project: string | null; strategy: string | null } {
  const guard = readBudgetGuard();
  if (!guard.unlockedUntil) return { expired: false, project: null, strategy: null };
  const until = Date.parse(guard.unlockedUntil);
  if (Number.isFinite(until) && until > Date.now()) return { expired: false, project: null, strategy: null };
  const project = guard.trialProject ?? null;
  const strategy = guard.trialStrategy ?? null;
  writeBudgetGuard({ mode: 'budget', unlockedUntil: null, trialProject: null, trialStrategy: null });
  return { expired: true, project, strategy };
}

/**
 * Start a time-boxed trial. The caller writes the project strategy after this
 * returns; the trial itself never raises the spend caps.
 */
export function startBudgetTrial(input: {
  project: string;
  strategy: string;
  minutes?: number;
}): BudgetGuard {
  const minutes = Math.max(5, Math.min(120, Math.floor(Number(input.minutes) || 30)));
  return writeBudgetGuard({
    mode: 'open',
    unlockedUntil: new Date(Date.now() + minutes * 60_000).toISOString(),
    trialProject: input.project,
    trialStrategy: input.strategy,
  });
}

export function stopBudgetTrial(): BudgetGuard {
  return writeBudgetGuard({ mode: 'budget', unlockedUntil: null, trialProject: null, trialStrategy: null });
}
