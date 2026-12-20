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
import { readGoQuotaAssessment, type GoQuotaAssessment, GO_QUOTA_MAX_AGE_MS } from './go-quota';
import { readChatGptQuotaAssessment, type ChatGptQuotaAssessment, CHATGPT_QUOTA_MAX_AGE_MS } from './chatgpt-quota';
import { pinnedModelForGod } from './model-pins';
import { presetModelForGod } from './user-presets';
import { readFreeRadar } from './free-api-radar-store';
import { assessFreeRadarLane, type FreeRadarEntry } from './free-api-radar';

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
function routerContext(
  god: string,
  requested: string | null,
  phase: RouterPhase,
  now: number,
  goQuota?: GoQuotaAssessment,
): RouteDecision | null {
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
    ...(goQuota !== undefined ? { goQuota } : {}),
    now,
  });
}

function modelResolution(god: string, requested?: string | null): string | null {
  const explicit = typeof requested === 'string' && requested.trim() ? requested.trim() : null;
  return explicit || pinnedModelForGod(god) || presetModelForGod(god) || configuredModelForGod(god);
}

function blockedCustomDecision(
  god: string,
  model: string,
  phase: RouterPhase,
  now: number,
  reason: string,
  prechecks: string[],
): RouteDecision {
  return {
    schema: 'olympus-task-router/1',
    god,
    phase,
    strategy: 'custom',
    decidedAt: new Date(now).toISOString(),
    chosen: null,
    blocked: true,
    reason,
    prechecks,
    candidates: [],
    degradation: null,
    evidenceTags: [],
    entitlementUnknown: true,
    explicitLocal: false,
    trainingWarning: null,
  };
}

function quotaBlockReason(quota: { state: string; reason: string; checkedAt: string | null } | null | undefined, maxAgeMs: number, now: number): string | null {
  if (quota === undefined || quota === null) return 'quota-evidence-missing';
  if (quota.state === 'exhausted') return `quota-exhausted:${quota.reason || 'provider-reports-exhausted'}`;
  if (quota.state !== 'available') return `quota-evidence-unknown:${quota.reason || 'usage-unavailable'}`;
  const checkedAt = typeof quota.checkedAt === 'string' ? Date.parse(quota.checkedAt) : NaN;
  if (!Number.isFinite(checkedAt) || checkedAt > now || now - checkedAt > maxAgeMs) return 'quota-evidence-stale';
  return null;
}

function customAllowedDecision(
  god: string,
  model: string,
  phase: RouterPhase,
  now: number,
  reason: string,
  opts: { explicitLocal?: boolean; trainingWarning?: string | null; prechecks?: string[]; evidenceTags?: RouteDecision['evidenceTags'] } = {},
): RouteDecision {
  return {
    schema: 'olympus-task-router/1',
    god,
    phase,
    strategy: 'custom',
    decidedAt: new Date(now).toISOString(),
    chosen: model,
    blocked: false,
    reason,
    prechecks: opts.prechecks ?? [],
    candidates: [],
    degradation: null,
    evidenceTags: opts.evidenceTags ?? [],
    entitlementUnknown: false,
    explicitLocal: opts.explicitLocal === true,
    trainingWarning: opts.trainingWarning ?? null,
  };
}

/** Full routing decision for a god/lane (used by guardedModelForGod + tests). */
export function routeGodModel(
  god: string,
  requested?: string | null,
  opts: {
    phase?: RouterPhase;
    now?: number;
    goQuota?: GoQuotaAssessment;
    chatgptQuota?: ChatGptQuotaAssessment;
    freeRadar?: readonly FreeRadarEntry[];
    /** Explicit, user-approved pay-as-you-go purchase (never automatic). */
    paygApproved?: boolean;
  } = {},
): RouteDecision | null {
  const model = modelResolution(god, requested);
  if (!model) return null;
  const phase = opts.phase ?? 'write';
  const now = opts.now ?? Date.now();
  // Local is the only remote-cost-free lane and is allowed only when explicitly
  // configured/requested.
  if (model.startsWith('local/')) {
    return customAllowedDecision(god, model, phase, now, 'explicit-local-lane', { explicitLocal: true, evidenceTags: ['LOCAL'] });
  }
  if (!model.startsWith('opencode-go/')) {
    // ChatGPT Plus (Codex OAuth) is a subscription lane: gate it with fresh
    // quota evidence, otherwise park with a named cause.
    if (model.startsWith('openai/')) {
      const reason = quotaBlockReason(opts.chatgptQuota, CHATGPT_QUOTA_MAX_AGE_MS, now);
      if (reason) return blockedCustomDecision(god, model, phase, now, reason, ['quota-evidence']);
      return customAllowedDecision(god, model, phase, now, 'chatgpt-plus-pinned', { evidenceTags: ['SOURCE'], prechecks: ['quota-evidence'] });
    }
    // Free lanes are allowed only while fresh in the radar and with a visible
    // training/data warning; other remote providers (Zen PAYG, custom) fail
    // closed instead of silently running without quota evidence.
    if (/:free$/.test(model) || /^free\//.test(model)) {
      const radar = opts.freeRadar ?? readFreeRadar().doc?.entries ?? [];
      const assessment = assessFreeRadarLane(radar, model, now);
      if (!assessment.usable) return blockedCustomDecision(god, model, phase, now, assessment.reason, ['free-radar']);
      return customAllowedDecision(god, model, phase, now, assessment.reason, {
        trainingWarning: assessment.trainingWarning,
        evidenceTags: [assessment.confidence ?? 'SEED'],
        prechecks: ['free-radar'],
      });
    }
    // OpenCode Zen / PAYG lanes are never an automatic fallback: they require
    // an explicit, approved purchase (own budget) or the turn parks.
    if (model.startsWith('opencode/')) {
      if (opts.paygApproved === true) {
        return customAllowedDecision(god, model, phase, now, 'explicit-payg-approved', { evidenceTags: ['SOURCE'], prechecks: ['payg-approval'] });
      }
      return blockedCustomDecision(god, model, phase, now, 'payg-not-authorized', ['payg-approval']);
    }
    return blockedCustomDecision(god, model, phase, now, 'quota-evidence-unsupported-provider', ['quota-evidence']);
  }
  return routerContext(god, model, phase, now, opts.goQuota);
}

function recordDecision(decision: RouteDecision, observe?: (decision: RouteDecision) => void): void {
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
    console.warn(`[agent-model] no eligible lane for '${decision.god}': ${decision.reason}`);
    return;
  }
  if (decision.trainingWarning) console.warn(`[agent-model] ${decision.trainingWarning}`);
  if (decision.degradation) {
    console.warn(
      `[agent-model] lane degradation for '${decision.god}': ${decision.degradation.from ?? '(none)'} → ${decision.degradation.to} (${decision.degradation.reason})`,
    );
  }
}

/**
 * Resolve the model with fresh live quota evidence before any dispatch. This
 * is the async runtime path; unknown/stale/exhausted quota returns a blocked
 * decision with a named cause and the caller must not call a model.
 */
export async function resolveGuardedModelRoute(
  god: string,
  requested?: string | null,
  opts: {
    phase?: RouterPhase;
    now?: number;
    goQuota?: GoQuotaAssessment;
    chatgptQuota?: ChatGptQuotaAssessment;
    freeRadar?: readonly FreeRadarEntry[];
    paygApproved?: boolean;
    fetchImpl?: typeof fetch;
    observe?: (decision: RouteDecision) => void;
  } = {},
): Promise<RouteDecision | null> {
  const now = opts.now ?? Date.now();
  const model = modelResolution(god, requested);
  if (!model) return null;
  let goQuota = opts.goQuota;
  let chatgptQuota = opts.chatgptQuota;
  if (model.startsWith('opencode-go/') && goQuota === undefined) {
    goQuota = await readGoQuotaAssessment(opts.fetchImpl, now);
  }
  if (model.startsWith('openai/') && chatgptQuota === undefined) {
    chatgptQuota = await readChatGptQuotaAssessment(opts.fetchImpl, now);
  }
  const decision = routeGodModel(god, model, {
    phase: opts.phase, now, goQuota, chatgptQuota,
    freeRadar: opts.freeRadar, paygApproved: opts.paygApproved,
  });
  if (decision) recordDecision(decision, opts.observe);
  return decision;
}

/** Async runtime helper: fresh quota gate, same ledger/observe semantics. */
export async function guardedModelForGodWithQuota(
  god: string,
  requested?: string | null,
  observe?: (decision: RouteDecision) => void,
  opts: {
    phase?: RouterPhase;
    now?: number;
    goQuota?: GoQuotaAssessment;
    chatgptQuota?: ChatGptQuotaAssessment;
    freeRadar?: readonly FreeRadarEntry[];
    paygApproved?: boolean;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<string | null> {
  const decision = await resolveGuardedModelRoute(god, requested, { ...opts, observe });
  if (!decision || decision.blocked || !decision.chosen) return null;
  return decision.chosen;
}

/**
 * Resolve the model for a turn synchronously (legacy callers/tests; no live
 * quota read). New runtime dispatch paths use guardedModelForGodWithQuota so
 * unknown/stale/exhausted quota parks before any model call.
 */
export function guardedModelForGod(god: string, requested?: string | null, observe?: (decision: RouteDecision) => void): string | null {
  const decision = routeGodModel(god, requested);
  if (!decision) return null;
  recordDecision(decision, observe);
  if (decision.blocked || !decision.chosen) return null;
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
