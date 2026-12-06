/**
 * budget-guard.ts — v0.1.27: Budget-only by default.
 *
 * Quality and Ultra are allowed only after an explicit unlock. The guard is a
 * server-side file so a Settings dialog, the Apollo interview or a project
 * strategy cannot silently spend the monthly cap.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface BudgetGuard {
  mode: 'budget' | 'open';
  /** In budget mode, Balanced is allowed by default; Quality/Ultra are not. */
  allowBalanced: boolean;
  updatedAt: string;
}

const FILE = () => path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'budget-guard.json');

export function readBudgetGuard(): BudgetGuard {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf-8'));
    return {
      mode: raw?.mode === 'open' ? 'open' : 'budget',
      allowBalanced: raw?.allowBalanced !== false,
      updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : new Date(0).toISOString(),
    };
  } catch {
    return { mode: 'budget', allowBalanced: true, updatedAt: new Date(0).toISOString() };
  }
}

export function writeBudgetGuard(patch: Partial<BudgetGuard>): BudgetGuard {
  const current = readBudgetGuard();
  const next: BudgetGuard = {
    mode: patch.mode === 'open' ? 'open' : patch.mode === 'budget' ? 'budget' : current.mode,
    allowBalanced: typeof patch.allowBalanced === 'boolean' ? patch.allowBalanced : current.allowBalanced,
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  return next;
}

/** Why a strategy is blocked, or null when it is permitted. */
export function budgetGuardBlock(strategy: string | null | undefined): string | null {
  if (!strategy) return null;
  const guard = readBudgetGuard();
  if (guard.mode === 'open') return null;
  if (strategy === 'local' || strategy === 'go-budget') return null;
  if (guard.allowBalanced && strategy === 'go-balanced') return null;
  if (strategy.startsWith('zen-')) return `Budget-only: ${strategy} is a paid ZEN tier; switch to Budget/Balanced or unlock the guard.`;
  return `Budget-only: ${strategy} is blocked. Use GO Budget/Balanced, or unlock Quality/Ultra explicitly.`;
}
