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
import { CLOUDFLARE_DISPATCH_BLOCK, type CloudflareQuotaAssessment } from './cloudflare-quota';
import { pinnedModelForGod } from './model-pins';
import { presetModelForGod } from './user-presets';
import { ASTRA, EXECUTOR, SOL } from './phase-routing';
import { ownerPaygApproved } from './owner-consents';
import { hasAstraPermission } from './astra-permission';
import { presetModeForStrategy, type WeeklyPresetMode } from './weekly-presets';
import { bestFreeModelFor, resolveFreeRouting, type FreeRoutingOptions } from './free-routing-store';
import { readWeeklyPresets } from './weekly-presets-store';

export const VERIFIED_GO_FALLBACK = 'opencode-go/deepseek-v4.1-flash';

/**
 * Automatic provider ladder when the preferred lane is quota-blocked or
 * unavailable. Only the verified subscription alternative participates.
 * Disable with OLYMPUS_AUTO_PROVIDER_FALLBACK=0.
 */
export const AUTO_FALLBACK_LADDER = [
  SOL,
] as const;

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
  requestedStrategy?: string | null,
): RouteDecision | null {
  let strategy = 'go-balanced';
  try { strategy = effectivePolicyStrategy(requestedStrategy ?? readStrategyState().strategy, { now }).strategy; } catch { /* default */ }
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

function isWorkersAiModel(model: string): boolean {
  return /^(?:cloudflare-workers-ai|cloudflare|workers-ai|cloudflare-ai|cloudflare-ai-gateway)\//i.test(model);
}

type RouteOptions = Partial<FreeRoutingOptions> & {
  goQuota?: GoQuotaAssessment;
  chatgptQuota?: ChatGptQuotaAssessment;
  cloudflareQuota?: CloudflareQuotaAssessment;
  paygApproved?: boolean;
  astraPermitted?: boolean;
  strategy?: string | null;
};

function routingMode(opts: RouteOptions, now: number): WeeklyPresetMode {
  if (opts.mode === 'eco' || opts.mode === 'moderate' || opts.mode === 'burn') return opts.mode;
  const effective = effectivePolicyStrategy(opts.strategy ?? readStrategyState().strategy, { now, root: opts.root, home: opts.home }).strategy;
  return presetModeForStrategy(effective);
}

/** Full routing decision for a god/lane (used by guardedModelForGod + tests). */
export function routeGodModel(
  god: string,
  requested?: string | null,
  opts: RouteOptions = {},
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
    if (isWorkersAiModel(model)) {
      const payg = opts.paygApproved === true || ownerPaygApproved(now, opts.home);
      if (payg) {
        const caps = checkCostCaps(undefined, now);
        if (!caps.ok) return blockedCustomDecision(god, model, phase, now, `cost-caps:${caps.reason}`, ['cost-caps']);
        return customAllowedDecision(god, model, phase, now, 'explicit-payg-approved-cloudflare', {
          evidenceTags: ['SOURCE'], prechecks: ['payg-approval', 'cloudflare-payg'],
        });
      }
      const reason = phase !== 'write'
        ? 'free-lane-cannot-plan-review-or-judge'
        : opts.cloudflareQuota?.state === 'exhausted'
          ? `quota-exhausted:${opts.cloudflareQuota.reason || 'provider-reports-exhausted'}`
          : CLOUDFLARE_DISPATCH_BLOCK;
      return blockedCustomDecision(god, model, phase, now, reason, ['cloudflare-budget']);
    }
    const caps = checkCostCaps(undefined, now);
    if (!caps.ok) return blockedCustomDecision(god, model, phase, now, `cost-caps:${caps.reason}`, ['cost-caps']);
    // ChatGPT Plus (Codex OAuth) is a subscription lane: gate it with fresh
    // quota evidence, otherwise park with a named cause. Astra additionally
    // always requires an active, estimated user permission grant.
    if (model.startsWith('openai/')) {
      if (model === ASTRA) {
        const permitted = opts.astraPermitted ?? hasAstraPermission(now);
        if (!permitted) return blockedCustomDecision(god, model, phase, now, 'astra-permission-required', ['astra-permission']);
      }
      const reason = quotaBlockReason(opts.chatgptQuota, CHATGPT_QUOTA_MAX_AGE_MS, now);
      if (reason) return blockedCustomDecision(god, model, phase, now, reason, ['quota-evidence']);
      return customAllowedDecision(god, model, phase, now, model === ASTRA ? 'astra-permitted-chatgpt-plus' : 'chatgpt-plus-pinned', {
        evidenceTags: ['SOURCE'], prechecks: model === ASTRA ? ['quota-evidence', 'astra-permission'] : ['quota-evidence'],
      });
    }
    const free = resolveFreeRouting({ ...opts, now, phase, mode: routingMode(opts, now) });
    const assessment = free.selection.candidates.find((lane) => lane.candidate.model === model);
    if (assessment || /(?:[:/-]free)$|^free\//.test(model)) {
      const prechecks = ['free-toggle', 'free-eligibility'];
      if (!assessment?.usable || !isLaneAvailable(model, undefined, now)) {
        const reason = assessment?.usable ? 'free-lane-unhealthy' : assessment?.reason ?? 'free-lane-unlisted';
        return blockedCustomDecision(god, model, phase, now, reason, prechecks);
      }
      return customAllowedDecision(god, model, phase, now, `free-routing:${assessment.reason}`, {
        trainingWarning: assessment.trainingWarning, evidenceTags: [assessment.tag], prechecks,
      });
    }
    // OpenCode Zen / PAYG lanes are never an automatic fallback: they require
    // an explicit, approved purchase (own budget) or the turn parks.
    if (model.startsWith('opencode/')) {
      if (opts.paygApproved === true || ownerPaygApproved(now, opts.home)) {
        const caps = checkCostCaps(undefined, now);
        if (!caps.ok) return blockedCustomDecision(god, model, phase, now, `cost-caps:${caps.reason}`, ['cost-caps']);
        return customAllowedDecision(god, model, phase, now, 'explicit-payg-approved', { evidenceTags: ['SOURCE'], prechecks: ['payg-approval', 'opencode-payg'] });
      }
      return blockedCustomDecision(god, model, phase, now, 'payg-not-authorized', ['payg-approval']);
    }
    return blockedCustomDecision(god, model, phase, now, 'quota-evidence-unsupported-provider', ['quota-evidence']);
  }
  if (model.startsWith('opencode-go/')) {
    const base = routerContext(god, model, phase, now, opts.goQuota, opts.strategy);
    // v0.2.13 — the owner's shared PAYG toggle also covers OpenCode credits
    // (Go Extra Usage): when the subscription window is exhausted/unknown and
    // no hard guard (BURN/broker/cost-caps) blocks the turn, the requested GO
    // lane may continue on credits. The degradation is explicit in the reason.
    if (base?.blocked
        && (opts.paygApproved === true || ownerPaygApproved(now, opts.home))
        && /^(?:no-eligible-lane:)?quota-(?:exhausted|unknown|stale|missing)/.test(base.reason ?? '')) {
      const caps = checkCostCaps(undefined, now);
      if (!caps.ok) return blockedCustomDecision(god, model, phase, now, `cost-caps:${caps.reason}`, ['cost-caps']);
      return customAllowedDecision(god, model, phase, now, 'explicit-payg-approved-opencode-go', {
        evidenceTags: ['SOURCE'],
        prechecks: [...new Set([...(base.prechecks || []), 'payg-approval', 'opencode-payg'])],
      });
    }
    return base;
  }
  return routerContext(god, model, phase, now, opts.goQuota, opts.strategy);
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

type RuntimeRouteOptions = RouteOptions & {
  fetchImpl?: typeof fetch;
  autoProviderFallback?: boolean;
  observe?: (decision: RouteDecision) => void;
};

/**
 * Try the explicit best-available ladder only after the preferred lane is
 * blocked (normally by quota). Hard safety blocks (broker, cost caps, BURN)
 * never reach this function. Each candidate passes the same gate and the
 * returned decision carries the visible degradation from → to.
 */
async function tryAutoProviderFallback(
  god: string,
  requested: string,
  phase: RouterPhase,
  primary: RouteDecision,
  opts: RuntimeRouteOptions,
): Promise<RouteDecision | null> {
  let chatgptQuota = opts.chatgptQuota;
  for (const fallback of AUTO_FALLBACK_LADDER) {
    if (!isLaneAvailable(fallback, undefined, opts.now)) continue;
    if (fallback === requested) continue;
    if (fallback.startsWith('openai/') && chatgptQuota === undefined) {
      chatgptQuota = await readChatGptQuotaAssessment(opts.fetchImpl, opts.now);
    }
    const candidate = routeGodModel(god, fallback, { ...opts, phase, chatgptQuota });
    if (!candidate || candidate.blocked || !candidate.chosen) continue;
    return {
      ...candidate,
      strategy: primary.strategy,
      reason: `degraded:${primary.reason}`,
      degradation: {
        from: requested, to: candidate.chosen, reason: primary.reason,
        avoidedCostUsd: null, tag: 'DESIGN-MATH',
      },
      evidenceTags: [...new Set([...(candidate.evidenceTags || []), 'DESIGN-MATH' as const])],
      prechecks: [...new Set([...(primary.prechecks || []), ...(candidate.prechecks || [])])],
    };
  }
  return null;
}

/**
 * Resolve the model with fresh live quota evidence before any dispatch. This
 * is the async runtime path; unknown/stale/exhausted quota returns a blocked
 * decision with a named cause and the caller must not call a model. When the
 * preferred lane is blocked by quota, the automatic provider ladder may pick
 * a verified subscription alternative with a
 * visible degradation record. Hard safety blocks (broker/caps/BURN) never
 * fall back. Disable with OLYMPUS_AUTO_PROVIDER_FALLBACK=0.
 */
export async function resolveGuardedModelRoute(
  god: string,
  requested?: string | null,
  opts: RuntimeRouteOptions = {},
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
  const astraPermitted = opts.astraPermitted ?? hasAstraPermission(now);
  const paygApproved = opts.paygApproved ?? ownerPaygApproved(now, opts.home);
  let decision = routeGodModel(god, model, {
    ...opts, now, goQuota, chatgptQuota, astraPermitted, paygApproved,
  });
  const fallbackEnabled = opts.autoProviderFallback !== false && process.env.OLYMPUS_AUTO_PROVIDER_FALLBACK !== '0';
  const hardBlock = Boolean(decision?.reason && /^(burn-guard|budget-broker|cost-caps):/.test(decision.reason));
  const quotaBlocked = /^(?:no-eligible-lane:)?quota-(?:unknown|exhausted|stale|missing)/.test(decision?.reason ?? '');
  const byPhase = process.env.OLYMPUS_PHASE_ROUTING !== '0' && opts.phase && model.startsWith('opencode-go/');
  // An unknown GO allowance is not entitlement evidence for any other provider.
  // The independent subscription gate below must succeed in its own right.
  const goUnavailable = /^judgment-blocked:|^no-eligible-lane:lane-health:quota/.test(decision?.reason ?? '');
  const phase: RouterPhase = opts.phase ?? 'write';
  const mode = routingMode(opts, now);
  // Free routing (ECO/MODERATE/BURN + Free toggle) is evaluated for write/QA
  // only; planning/review/judge always stay on subscription lanes. Explicit
  // local/payg/free lanes are never overridden.
  let freeApplied = false;
  if (decision && fallbackEnabled && !hardBlock && model.startsWith('opencode-go/') && phase === 'write') {
    try {
      const free = bestFreeModelFor({
        now, phase, mode, minimal: opts.minimal === true, dataClass: opts.dataClass,
        root: opts.root, home: opts.home,
      });
      const freeDecision = free.model ? routeGodModel(god, free.model, { ...opts, now, phase, mode }) : null;
      if (freeDecision?.chosen && !freeDecision.blocked && freeDecision.reason.startsWith('free-routing:')) {
        const prior = decision;
        decision = {
          ...freeDecision,
          strategy: prior.strategy,
          degradation: prior.chosen && prior.chosen !== freeDecision.chosen
            ? { from: prior.chosen, to: freeDecision.chosen, reason: 'free-routing-eligible', avoidedCostUsd: null, tag: 'DESIGN-MATH' }
            : prior.degradation,
        };
        freeApplied = true;
      }
    } catch { /* free routing failure never blocks subscription routing */ }
  }
  if (decision && fallbackEnabled && !hardBlock && !freeApplied && byPhase && (!decision.blocked || quotaBlocked || goUnavailable)) {
    const tryChatGptLane = async (candidateModel: string): Promise<boolean> => {
      if ((candidateModel !== ASTRA && candidateModel !== SOL) || !isLaneAvailable(candidateModel, undefined, now)) return false;
      if (candidateModel === ASTRA && !astraPermitted) return false;
      chatgptQuota ??= await readChatGptQuotaAssessment(opts.fetchImpl, now);
      const routed = routeGodModel(god, candidateModel, { phase, now, chatgptQuota, astraPermitted });
      if (routed?.chosen && !routed.blocked) {
        decision = (candidateModel === SOL && !astraPermitted && mode !== 'eco')
          ? {
            ...routed,
            reason: `astra-permission-required:${routed.reason}`,
            prechecks: [...new Set([...(routed.prechecks || []), 'astra-permission'])],
          }
          : routed;
        return true;
      }
      return false;
    };
    try {
      const preset = readWeeklyPresets({ now, root: opts.root, home: opts.home }).presets[mode];
      const phaseModel = { plan: preset.planningModel, write: preset.writeModel, review: preset.reviewModel, judge: preset.judgeModel }[phase];
      for (const candidateModel of new Set([phaseModel, preset.fallbackModel])) {
        if (await tryChatGptLane(candidateModel)) break;
      }
    } catch {
      // Missing runtime evidence fails closed: keep the existing decision
      // instead of routing on a preset whose source could not be resolved.
    }
  } else if (decision && fallbackEnabled && !hardBlock && !freeApplied && quotaBlocked && model.startsWith('opencode-go/')) {
    const phase = opts.phase ?? 'write';
    const fallback = await tryAutoProviderFallback(god, model, phase, decision, {
      ...opts, now, goQuota, chatgptQuota, astraPermitted, paygApproved,
    });
    if (fallback) decision = fallback;
  }
  // Owner-authorized Workers AI PAYG: last execution fallback after free/GO/
  // ChatGPT fail. Explicit consent is required; cost caps still apply and the
  // decision records the degradation from the blocked preferred lane.
  if (decision && fallbackEnabled && !hardBlock && paygApproved
      && (decision.blocked || !decision.chosen)
      && !isWorkersAiModel(decision.chosen ?? '') && model !== EXECUTOR) {
    const workers = routeGodModel(god, EXECUTOR, {
      ...opts, now, phase, chatgptQuota, paygApproved: true,
    });
    if (workers?.chosen && !workers.blocked) {
      const prior = decision;
      decision = {
        ...workers,
        strategy: prior.strategy,
        reason: `degraded:${prior.reason}`,
        degradation: {
          from: model, to: workers.chosen, reason: prior.reason,
          avoidedCostUsd: null, tag: 'DESIGN-MATH',
        },
        evidenceTags: [...new Set([...(workers.evidenceTags || []), 'DESIGN-MATH' as const])],
        prechecks: [...new Set([...(prior.prechecks || []), ...(workers.prechecks || [])])],
      };
    }
  }
  if (decision) recordDecision(decision, opts.observe);
  return decision;
}

/** Async runtime helper: fresh quota gate, same ledger/observe semantics. */
export async function guardedModelForGodWithQuota(
  god: string,
  requested?: string | null,
  observe?: (decision: RouteDecision) => void,
  opts: RuntimeRouteOptions = {},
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
