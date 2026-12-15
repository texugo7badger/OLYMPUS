/**
 * agent-model.ts — v0.0.97: the verified model guard.
 *
 * The GO provider can reject a specific model (the observed qwen3.7-plus
 * `provider.auth` / "OpenCode Go requires an API key") while the rest of the
 * account works. The old warm chat kept the dead model on the SESSION even
 * after the turn was attributed to another god, so every following Apollo
 * prompt died on the same lane. This module resolves the model for a god and
 * maps a known-unverified GO qwen lane to the verified DeepSeek GO fallback.
 *
 * It is deliberately conservative: only the exact qwen3.7-plus family is
 * redirected; an explicit user model in a custom strategy is left alone
 * unless it is that lane.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { findOlympusRoot } from './opencode-spawn';
import { GO_SAFE_FALLBACKS } from './model-strategies';
import { isLaneAvailable, readLaneHealth } from './lane-health';
import { routeTask, type RouteDecision, type RouterPhase } from './task-router';
import { readStrategyState } from './strategy-state';
import { effectivePolicyStrategy, burnGuardStatus } from './burn-guard';
import { readGoPlan } from './go-usage';
import { loadProviderRegistry } from './provider-registry';
import { evaluateEntitlements } from './entitlement-ledger';
import { evaluateCurrentBudgetBroker } from './budget-broker';
import { checkCostCaps } from './cost-caps';
import { appendDecision, routerDecisionLedgerInput } from './decision-ledger';

export const VERIFIED_GO_FALLBACK = 'opencode-go/deepseek-v4.1-flash';

/** The model applied in opencode.json for a god, if readable. */
export function configuredModelForGod(god: string): string | null {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(findOlympusRoot(), 'opencode.json'), 'utf-8'));
    const model = cfg?.agent?.[god]?.model;
    return typeof model === 'string' && model ? model : null;
  } catch {
    return null;
  }
}

/** True for the exact GO qwen lane that returns provider.auth on this account. */
export function isUnverifiedQwenLane(model: string | null | undefined): boolean {
  return /^opencode-go\/qwen3\.7-plus$/i.test(String(model || ''));
}

/**
 * v0.1.49 — server-side routing context for the pure task router. Reads the
 * Entitlement Ledger, lane-health, policy/BURN state, Budget Broker and
 * cost-caps read-only; every failure degrades to the conservative value
 * (unknown entitlement / inactive BURN / no cap).
 */
function routerContext(god: string, requested: string | null, phase: RouterPhase, now: number): RouteDecision | null {
  let strategy = 'go-balanced';
  try { strategy = effectivePolicyStrategy(readStrategyState().strategy).strategy; } catch { /* default */ }
  let entitlements: ReturnType<typeof evaluateEntitlements> | null = null;
  try {
    const registry = loadProviderRegistry();
    entitlements = evaluateEntitlements({ registry, now });
  } catch { /* registry unavailable → unknown entitlement */ }
  let burn: { allowed: boolean; blockedReason: string | null; killSwitch: boolean } = { allowed: false, blockedReason: 'not-confirmed', killSwitch: false };
  try {
    const status = burnGuardStatus(now);
    burn = { allowed: status.allowed, blockedReason: status.blockedReason, killSwitch: status.killSwitch };
  } catch { /* keep conservative */ }
  const brokerPhase: 'plan' | 'write' | 'review' = phase === 'plan' ? 'plan' : (phase === 'review' || phase === 'judge') ? 'review' : 'write';
  let broker: ReturnType<typeof evaluateCurrentBudgetBroker> | null = null;
  try { broker = evaluateCurrentBudgetBroker({ strategy, phase: brokerPhase, now }); } catch { /* no broker verdict */ }
  let costCaps: { ok: boolean; enabled?: boolean; reason?: string | null } | null = null;
  try {
    const verdict = checkCostCaps(undefined, now);
    costCaps = verdict.ok ? { ok: true, enabled: verdict.enabled } : { ok: false, reason: verdict.reason };
  } catch { /* no caps verdict */ }
  let goPlan: 'go' | 'go-plus' | 'go-teams' = 'go-plus';
  try { goPlan = readGoPlan(); } catch { /* default */ }
  const health = readLaneHealth().lanes;
  const candidates = [requested, ...GO_SAFE_FALLBACKS].filter((x): x is string => typeof x === 'string' && x.length > 0);
  return routeTask({
    god,
    phase,
    requested,
    candidates,
    strategy,
    laneHealth: health,
    entitlements,
    goPlan,
    burn,
    broker,
    costCaps,
    knownRejectedLanes: requested && isUnverifiedQwenLane(requested) ? [requested] : [],
    now,
  });
}

/** Full routing decision for a god/lane (used by guardedModelForGod + tests). */
export function routeGodModel(
  god: string,
  requested?: string | null,
  opts: { phase?: RouterPhase; now?: number } = {},
): RouteDecision | null {
  const model = (requested && String(requested).trim()) || configuredModelForGod(god);
  if (!model) return null;
  // Non-GO lanes keep their explicit configuration (Zen/local/custom).
  if (!model.startsWith('opencode-go/')) {
    return {
      schema: 'olympus-task-router/1',
      god,
      phase: opts.phase ?? 'write',
      strategy: 'custom',
      decidedAt: new Date(opts.now ?? Date.now()).toISOString(),
      chosen: model,
      blocked: false,
      reason: 'non-go-lane-explicit',
      prechecks: [],
      candidates: [],
      degradation: null,
      evidenceTags: [],
      entitlementUnknown: false,
      explicitLocal: model.startsWith('local/'),
    };
  }
  return routerContext(god, model, opts.phase ?? 'write', opts.now ?? Date.now());
}

/**
 * Resolve the model for a turn. v0.1.49: the Entitlement-aware Task Router
 * chooses the lane. A dead/rejected GO lane falls back only to an eligible
 * live GO lane inside the same policy; BURN-only lanes are never selected
 * without an explicit allowed BURN session; Broker/cost-caps/BURN guard are
 * evaluated before any lane choice. Degradation is logged loudly with the
 * router reason.
 */
export function guardedModelForGod(god: string, requested?: string | null, observe?: (decision: RouteDecision) => void): string | null {
  const decision = routeGodModel(god, requested);
  if (!decision) return null;
  try { observe?.(decision); } catch { /* evidence must not affect routing */ }
  // v0.1.51 — every routing decision is recorded in the hash-chained ledger
  // (safe fields only; failures are non-fatal). Disable with OLYMPUS_DECISION_LEDGER=0.
  if (process.env.OLYMPUS_DECISION_LEDGER !== '0') {
    try {
      const decidedAt = Date.parse(decision.decidedAt);
      appendDecision(routerDecisionLedgerInput(decision), { now: Number.isFinite(decidedAt) ? decidedAt : Date.now() });
    } catch { /* ledger is evidence, never a blocker */ }
  }
  if (decision.blocked || !decision.chosen) {
    console.warn(`[agent-model] no eligible lane for '${god}': ${decision.reason}`);
    return null;
  }
  if (decision.degradation) {
    console.warn(
      `[agent-model] lane degradation for '${god}': ${decision.degradation.from ?? '(none)'} → ${decision.degradation.to} (${decision.degradation.reason})`,
    );
  }
  return decision.chosen;
}

/** The first GO lane the provider has not rejected, in roster order. */
export function firstAvailableGoLane(entries = readLaneHealth().lanes): string {
  for (const lane of GO_SAFE_FALLBACKS) {
    if (isLaneAvailable(lane, entries)) return lane;
  }
  return VERIFIED_GO_FALLBACK;
}

let activeLaneCache: { at: number; lanes: Set<string> } | null = null;

/**
 * v0.1.0 — A LANE NOBODY ASSIGNED IS NOT A DEAD LANE.
 *
 * The GO account refuses qwen/minimax models with "requires an API key". Once
 * no agent (and no fallback) uses those lanes, they must not appear as three
 * red "dead" errors in Model lanes: that reads as a broken install when the
 * configured roster is healthy. This set is the current config's assignments
 * plus the GO-safe fallbacks, cached briefly.
 */
export function activeLaneIds(): Set<string> {
  if (activeLaneCache && Date.now() - activeLaneCache.at < 10_000) return activeLaneCache.lanes;
  const lanes = new Set<string>(GO_SAFE_FALLBACKS as readonly string[]);
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(findOlympusRoot(), 'opencode.json'), 'utf-8'));
    for (const key of ['model', 'small_model']) {
      if (typeof cfg?.[key] === 'string' && cfg[key].includes('/')) lanes.add(cfg[key]);
    }
    for (const agent of Object.values(cfg?.agent || {}) as any[]) {
      if (typeof agent?.model === 'string' && agent.model.includes('/')) lanes.add(agent.model);
    }
  } catch { /* no config — keep the fallbacks */ }
  activeLaneCache = { at: Date.now(), lanes };
  return lanes;
}

/** The blocked lanes the current config actually uses, with the honest cause. */
export function blockedLanesInUse(entries = readLaneHealth().lanes, now = Date.now()) {
  const active = activeLaneIds();
  return Object.entries(entries)
    .filter(([lane, e]) => e && active.has(lane) && !isLaneAvailable(lane, entries, now))
    .map(([lane, e]) => ({ lane, ...e }));
}
