/**
 * guardrails-summary.ts — v0.2.14: visible guardrails for Model Pulse and routes.
 *
 * One read-only snapshot of the hard limits the owner asked to keep visible:
 * BURN (explicit session, kill switch), Astra (explicit permission), PAYG
 * (Workers + OpenCode consents) and cost caps. Never writes or changes state.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { burnGuardStatus } from './burn-guard';
import { astraPermissionStatus } from './astra-permission';
import { readCloudflarePaygConsent, readOpenCodePaygConsent } from './owner-consents';
import { checkCostCaps, readLedgerRows, windowUsage } from './cost-caps';

export interface GuardrailsSummary {
  burn: {
    active: boolean;
    allowed: boolean;
    killSwitch: boolean;
    blockedReason: string | null;
    ceilingUsd: number;
    remainingUsd: number;
  };
  astra: { granted: boolean; pending: boolean; note: string };
  payg: { workers: boolean; opencode: boolean; shared: boolean };
  costCaps: { ok: boolean; enabled: boolean; reason: string | null };
  /** Read-only 24h view of the local cost ledger (no writes, no provider call). */
  ledger: { rows: number; rows24h: number; spend24hUsd: number; tokens24h: number };
  ok: boolean;
  at: string;
}

export function buildGuardrailsSummary(opts: { now?: number; home?: string } = {}): GuardrailsSummary {
  const now = opts.now ?? Date.now();
  const home = opts.home;
  const burn = (() => {
    try { return burnGuardStatus(now, home ? { home } : {}); } catch { return null; }
  })();
  const astra = (() => {
    try { return astraPermissionStatus(now, home); } catch { return null; }
  })();
  const workers = readCloudflarePaygConsent(now, home).granted;
  const opencode = readOpenCodePaygConsent(now, home).granted;
  const caps = (() => {
    try { return checkCostCaps(home, now); } catch { return { ok: true as const, enabled: false }; }
  })();
  const ledgerRows = (() => {
    try { return readLedgerRows(home); } catch { return []; }
  })();
  const day = windowUsage(ledgerRows, 24 * 60 * 60 * 1000, now);
  return {
    burn: burn ? {
      active: burn.active,
      allowed: burn.allowed,
      killSwitch: burn.killSwitch,
      blockedReason: burn.blockedReason,
      ceilingUsd: burn.sessionCeilingUsd,
      remainingUsd: burn.remainingUsd,
    } : { active: false, allowed: false, killSwitch: false, blockedReason: 'unavailable', ceilingUsd: 0, remainingUsd: 0 },
    astra: {
      granted: Boolean(astra?.granted),
      pending: Boolean(astra?.pending),
      note: astra?.note || 'Astra is never used without an explicit, estimated user approval.',
    },
    payg: { workers, opencode, shared: workers || opencode },
    costCaps: {
      ok: caps.ok !== false,
      enabled: caps.ok === false ? true : caps.enabled === true,
      reason: caps.ok === false ? caps.reason : null,
    },
    ledger: {
      rows: ledgerRows.length,
      rows24h: day.rows,
      spend24hUsd: Math.round(day.spendUsd * 10000) / 10000,
      tokens24h: day.tokens,
    },
    ok: caps.ok !== false,
    at: new Date(now).toISOString(),
  };
}
