/**
 * strategy-gate.ts — v0.2.11: ECO / MODERATE / BURN and Free may only change
 * while terminal/execution is paused.
 *
 * The gate refuses a mutation when:
 *   - any campaign walk lock is alive (execution running); or
 *   - an Apollo terminal turn is active (active-turn marker fresh).
 * Paused/parked/idle states allow the change. There is no client-side-only
 * bypass: every strategy/preset/free mutation route calls this gate.
 *
 * Server-only. License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { liveWalkLocks } from './hop-runtime/walk-lock';
import { getVaultRoot } from './vault-root';
import { hasActiveTurn } from './active-turn';

export interface StrategyChangeGate {
  allowed: boolean;
  code: 'EXECUTION_NOT_PAUSED' | null;
  reason: string | null;
  liveWalks: Array<{ slug: string; pid: number | null }>;
  terminalActive: boolean;
  checkedAt: string;
}

export function strategyChangeGate(now: number = Date.now()): StrategyChangeGate {
  let liveWalks: Array<{ slug: string; pid: number | null }> = [];
  try {
    liveWalks = liveWalkLocks(getVaultRoot()).map((w) => ({ slug: w.slug, pid: w.holder.pid ?? null }));
  } catch { /* no vault → no live walk */ }
  let terminalActive = false;
  try { terminalActive = hasActiveTurn(now); } catch { /* missing marker → idle */ }
  const checkedAt = new Date(now).toISOString();
  if (liveWalks.length > 0) {
    const first = liveWalks[0];
    return {
      allowed: false,
      code: 'EXECUTION_NOT_PAUSED',
      reason: `Campaign running in "${first.slug}"${first.pid ? ` (pid ${first.pid})` : ''} — pause/stop execution before changing ECO/MODERATE/BURN or Free routing`,
      liveWalks,
      terminalActive,
      checkedAt,
    };
  }
  if (terminalActive) {
    return {
      allowed: false,
      code: 'EXECUTION_NOT_PAUSED',
      reason: 'Terminal turn active — wait until execution is paused before changing ECO/MODERATE/BURN or Free routing',
      liveWalks,
      terminalActive,
      checkedAt,
    };
  }
  return { allowed: true, code: null, reason: null, liveWalks: [], terminalActive: false, checkedAt };
}
