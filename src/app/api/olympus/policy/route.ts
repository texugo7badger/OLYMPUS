/**
 * /api/olympus/policy — v0.1.48: declarative policy, hashes and BURN guard.
 *
 * GET  → policy + builds hash snapshot (also records the hash in go-plan.json)
 *        + the three modes + BURN guard status.
 * POST → actions:
 *   { action: 'burn-confirm', confirm: true, minutes?, ceilingUsd? }
 *   { action: 'burn-stop' }
 *   { action: 'burn-kill' }
 *   { action: 'burn-reset-kill' }
 *   { action: 'hash-sync' }
 *
 * BURN is never activated by this route without explicit confirm:true, and
 * never while the kill switch is on. License: AGPL-3.0-or-later.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { policyModeEntries, normalizeStrategyId } from '@/lib/policy-modes';
import {
  computePolicyBundle,
  readPolicyGoPlanRecord,
  syncPolicyHashToGoPlan,
} from '@/lib/policy';
import {
  activateBurn,
  burnGuardStatus,
  deactivateBurn,
  effectivePolicyStrategy,
  killBurn,
  migrateLegacyStrategyState,
  resetBurnKillSwitch,
} from '@/lib/burn-guard';
import { readStrategyState, writeStrategyState } from '@/lib/strategy-state';
import { appendDecision } from '@/lib/decision-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function recordBurn(action: string, status: { allowed: boolean; blockedReason: string | null } | null): void {
  try {
    appendDecision({
      kind: 'burn',
      strategy: 'go-ultra',
      chosen: status?.allowed ? 'go-ultra' : null,
      blocked: !status?.allowed,
      reason: status?.blockedReason ? `${action}:${status.blockedReason}` : action,
      evidenceTags: ['MEASURED'],
    });
  } catch { /* ledger is evidence, never a blocker */ }
}

function fallbackStrategyStateFromBurn(): void {
  try {
    const state = readStrategyState();
    const eff = effectivePolicyStrategy(state.strategy);
    if (normalizeStrategyId(state.strategy) === 'go-ultra' && eff.degraded) {
      writeStrategyState({ strategy: eff.strategy, noOp: false });
    }
  } catch { /* best effort */ }
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const migrated = migrateLegacyStrategyState();
    const bundle = computePolicyBundle();
    const goPlan = syncPolicyHashToGoPlan();
    const state = readStrategyState();
    const strategy = effectivePolicyStrategy(state.strategy);
    return NextResponse.json({
      ok: true,
      schema: bundle.policy.schema,
      version: bundle.policy.version,
      policy: bundle.policy,
      modes: policyModeEntries(),
      hashes: {
        policyHash: bundle.policyHash,
        buildsHash: bundle.buildsHash,
        hash: bundle.hash,
        buildHashes: bundle.buildHashes,
      },
      builds: bundle.builds.map((r) => ({ file: r.file, id: r.build?.id ?? null, hash: r.hash, valid: r.valid, problems: r.problems })),
      buildProblems: bundle.builds.flatMap((r) => r.valid ? [] : r.problems.map((p) => `${r.file}: ${p}`)),
      goPlan,
      goPlanRecorded: readPolicyGoPlanRecord(),
      burn: burnGuardStatus(),
      strategy: {
        stored: state.strategy,
        canonical: normalizeStrategyId(state.strategy),
        effective: strategy.strategy,
        degraded: strategy.degraded,
        reason: strategy.reason,
      },
      migrated,
    }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({} as any));
  const action = typeof body?.action === 'string' ? body.action : '';
  try {
    if (action === 'burn-confirm') {
      const result = activateBurn({
        confirm: body?.confirm === true,
        minutes: body?.minutes,
        ceilingUsd: body?.ceilingUsd,
        confirmedBy: body?.confirmedBy,
      });
      if (!result.ok) {
        const status = burnGuardStatus();
        recordBurn('burn-confirm-refused', status);
        return NextResponse.json({
          ok: false,
          code: 'BURN_CONFIRM_REQUIRED',
          error: result.error,
          burn: status,
        }, { status: body?.confirm === true ? 409 : 403, headers: NO_CACHE_HEADERS });
      }
      recordBurn('burn-confirm', result.status ?? null);
      return NextResponse.json({ ok: true, burn: result.status }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'burn-stop') {
      const burn = deactivateBurn();
      fallbackStrategyStateFromBurn();
      recordBurn('burn-stop', burn);
      return NextResponse.json({ ok: true, burn }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'burn-kill') {
      const burn = killBurn();
      fallbackStrategyStateFromBurn();
      recordBurn('burn-kill', burn);
      return NextResponse.json({ ok: true, burn }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'burn-reset-kill') {
      const burn = resetBurnKillSwitch();
      recordBurn('burn-reset-kill', burn);
      return NextResponse.json({ ok: true, burn }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'hash-sync') {
      const goPlan = syncPolicyHashToGoPlan();
      return NextResponse.json({ ok: true, goPlan }, { headers: NO_CACHE_HEADERS });
    }
    return NextResponse.json({ ok: false, error: `unknown action: ${action || '(missing)'}` }, { status: 400, headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
