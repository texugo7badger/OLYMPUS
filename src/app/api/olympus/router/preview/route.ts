/**
 * /api/olympus/router/preview — v0.1.49: read-only Task Router preview.
 *
 * Shows how the pure entitlement-aware router would route one god/phase under
 * the current policy, BURN guard, lane-health, Budget Broker, cost-caps and
 * Entitlement Ledger. No writes, no credentials, no provider keys. Uses the
 * same requireReadAuth Host/Origin guard as every other read route.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { routeTask, TASK_ROUTER_SCHEMA, type RouterPhase } from '@/lib/task-router';
import { normalizeStrategyId } from '@/lib/policy-modes';
import { effectivePolicyStrategy, burnGuardStatus } from '@/lib/burn-guard';
import { readStrategyState } from '@/lib/strategy-state';
import { readGoPlan } from '@/lib/go-usage';
import { readLaneHealth } from '@/lib/lane-health';
import { loadProviderRegistry } from '@/lib/provider-registry';
import { evaluateEntitlements } from '@/lib/entitlement-ledger';
import { evaluateCurrentBudgetBroker } from '@/lib/budget-broker';
import { checkCostCaps } from '@/lib/cost-caps';
import { GO_SAFE_FALLBACKS } from '@/lib/model-strategies';
import { configuredModelForGod } from '@/lib/agent-model';
import { readGoQuotaAssessment } from '@/lib/go-quota';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function phaseParam(value: string | null): RouterPhase {
  return value === 'plan' || value === 'review' || value === 'judge' ? value : 'write';
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const now = Date.now();
    const sp = req.nextUrl.searchParams;
    const god = (sp.get('god') || 'apollo').trim().toLowerCase();
    const phase = phaseParam(sp.get('phase'));
    const requestedParam = sp.get('model') || sp.get('requested');
    const requested = requestedParam && requestedParam.trim()
      ? requestedParam.trim()
      : configuredModelForGod(god);
    const rawStrategy = sp.get('strategy') || readStrategyState().strategy;
    const effective = sp.get('strategy')
      ? normalizeStrategyId(rawStrategy)
      : effectivePolicyStrategy(rawStrategy).strategy;

    const registry = loadProviderRegistry();
    const entitlements = evaluateEntitlements({ registry, now });
    const status = burnGuardStatus(now);
    const brokerPhase: 'plan' | 'write' | 'review' = phase === 'plan' ? 'plan' : (phase === 'review' || phase === 'judge') ? 'review' : 'write';
    const broker = evaluateCurrentBudgetBroker({ strategy: effective, phase: brokerPhase, now });
    const capVerdict = checkCostCaps(undefined, now);
    const costCaps = capVerdict.ok
      ? { ok: true, enabled: capVerdict.enabled }
      : { ok: false, reason: capVerdict.reason };
    const candidates = [requested, ...GO_SAFE_FALLBACKS].filter((x): x is string => typeof x === 'string' && x.length > 0);
    // v0.1.57 — subscription-first preview: fresh live quota evidence decides
    // whether GO lanes are eligible. Unknown/stale/exhausted parks with a
    // named cause; no secret ever enters the response.
    const goQuota = await readGoQuotaAssessment();
    const decision = routeTask({
      god,
      phase,
      requested,
      candidates,
      strategy: effective,
      laneHealth: readLaneHealth().lanes,
      entitlements,
      goPlan: readGoPlan(),
      burn: { allowed: status.allowed, blockedReason: status.blockedReason, killSwitch: status.killSwitch },
      broker: {
        blocked: broker.blocked,
        reason: broker.reason,
        capKnown: broker.capKnown,
        cap: broker.cap,
        spent: broker.spent,
        degradation: broker.degradation,
      },
      costCaps,
      knownRejectedLanes: requested && /^opencode-go\/qwen3\.7-plus$/i.test(requested) ? [requested] : [],
      goQuota,
      now,
    });

    return NextResponse.json({
      ok: true,
      schema: TASK_ROUTER_SCHEMA,
      readOnly: true,
      registry: { hash: registry.hash, updatedAt: registry.updatedAt },
      entitlement: {
        canRouteJudgment: entitlements.canRouteJudgment,
        judgmentReason: entitlements.judgmentReason,
        unknownCount: entitlements.unknown.length,
      },
      burnGuard: { allowed: status.allowed, blockedReason: status.blockedReason, active: status.active, killSwitch: status.killSwitch },
      quota: { state: goQuota.state, reason: goQuota.reason, checkedAt: goQuota.checkedAt },
      decision,
    }, { headers: NO_CACHE_HEADERS });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: 'router preview unavailable',
      detail: error instanceof Error ? error.message.slice(0, 160) : 'unknown error',
    }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}
