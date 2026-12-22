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
import { readCloudflareQuotaAssessment, type CloudflareQuotaAssessment, CLOUDFLARE_QUOTA_MAX_AGE_MS } from './cloudflare-quota';
import { pinnedModelForGod } from './model-pins';
import { presetModelForGod } from './user-presets';
import { readFreeRadar } from './free-api-radar-store';
import { assessFreeRadarLane, type FreeRadarEntry } from './free-api-radar';
import { ASTRA, EXECUTOR, confirmAstraReady } from './phase-routing';

export const VERIFIED_GO_FALLBACK = 'opencode-go/deepseek-v4.1-flash';

/**
 * Automatic provider ladder when the preferred lane is quota-blocked or
 * unavailable. Order: the strongest subscription reasoning lane first, then
 * the verified Workers AI DeepSeek planner and its open-weight peers. Every
 * step still passes the same quota/connection gate; no PAYG or BURN lane is
 * ever selected here. Disable with OLYMPUS_AUTO_PROVIDER_FALLBACK=0.
 */
export const AUTO_FALLBACK_LADDER = [
  'openai/gpt-6.1-sol',
  'cloudflare-workers-ai/@cf/deepseek-ai/deepseek-v4.1-flash-1214',
  'cloudflare-workers-ai/@cf/zai-org/glm-5.3',
  'cloudflare-workers-ai/@cf/openai/gpt-oss-120b',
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
    cloudflareQuota?: CloudflareQuotaAssessment;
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
    // Cloudflare Workers AI: free hard-ceiling lane, gated by verified
    // token + account evidence. Used only when explicitly selected or by the
    // automatic provider ladder below.
    if (model.startsWith('cloudflare-workers-ai/')) {
      const reason = quotaBlockReason(opts.cloudflareQuota, CLOUDFLARE_QUOTA_MAX_AGE_MS, now);
      if (reason) return blockedCustomDecision(god, model, phase, now, reason, ['cloudflare-evidence']);
      return customAllowedDecision(god, model, phase, now, 'cloudflare-workers-ai-verified', {
        evidenceTags: ['SOURCE'], prechecks: ['cloudflare-evidence'],
      });
    }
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

type AutoFallbackOpts = {
  phase?: RouterPhase;
  now: number;
  goQuota?: GoQuotaAssessment;
  chatgptQuota?: ChatGptQuotaAssessment;
  cloudflareQuota?: CloudflareQuotaAssessment;
  freeRadar?: readonly FreeRadarEntry[];
  paygApproved?: boolean;
  fetchImpl?: typeof fetch;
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
  opts: AutoFallbackOpts,
): Promise<RouteDecision | null> {
  let chatgptQuota = opts.chatgptQuota;
  let cloudflareQuota = opts.cloudflareQuota;
  for (const fallback of AUTO_FALLBACK_LADDER) {
    if (!isLaneAvailable(fallback, undefined, opts.now)) continue;
    if (fallback === requested) continue;
    if (fallback.startsWith('openai/') && chatgptQuota === undefined) {
      chatgptQuota = await readChatGptQuotaAssessment(opts.fetchImpl, opts.now);
    }
    if (fallback.startsWith('cloudflare-workers-ai/') && cloudflareQuota === undefined) {
      cloudflareQuota = await readCloudflareQuotaAssessment(opts.fetchImpl, opts.now);
    }
    const candidate = routeGodModel(god, fallback, {
      phase, now: opts.now, goQuota: opts.goQuota, chatgptQuota, cloudflareQuota,
      freeRadar: opts.freeRadar, paygApproved: opts.paygApproved,
    });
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
 * the best verified alternative (ChatGPT → Cloudflare Workers AI) with a
 * visible degradation record. Hard safety blocks (broker/caps/BURN) never
 * fall back. Disable with OLYMPUS_AUTO_PROVIDER_FALLBACK=0.
 */
export async function resolveGuardedModelRoute(
  god: string,
  requested?: string | null,
  opts: {
    phase?: RouterPhase;
    now?: number;
    goQuota?: GoQuotaAssessment;
    chatgptQuota?: ChatGptQuotaAssessment;
    cloudflareQuota?: CloudflareQuotaAssessment;
    freeRadar?: readonly FreeRadarEntry[];
    paygApproved?: boolean;
    autoProviderFallback?: boolean;
    fetchImpl?: typeof fetch;
    observe?: (decision: RouteDecision) => void;
  } = {},
): Promise<RouteDecision | null> {
  const now = opts.now ?? Date.now();
  const model = modelResolution(god, requested);
  if (!model) return null;
  let goQuota = opts.goQuota;
  let chatgptQuota = opts.chatgptQuota;
  let cloudflareQuota = opts.cloudflareQuota;
  if (model.startsWith('opencode-go/') && goQuota === undefined) {
    goQuota = await readGoQuotaAssessment(opts.fetchImpl, now);
  }
  if (model.startsWith('openai/') && chatgptQuota === undefined) {
    chatgptQuota = await readChatGptQuotaAssessment(opts.fetchImpl, now);
  }
  if (model.startsWith('cloudflare-workers-ai/') && cloudflareQuota === undefined) {
    cloudflareQuota = await readCloudflareQuotaAssessment(opts.fetchImpl, now);
  }
  let decision = routeGodModel(god, model, {
    phase: opts.phase, now, goQuota, chatgptQuota, cloudflareQuota,
    freeRadar: opts.freeRadar, paygApproved: opts.paygApproved,
  });
  const fallbackEnabled = opts.autoProviderFallback !== false && process.env.OLYMPUS_AUTO_PROVIDER_FALLBACK !== '0';
  const hardBlock = Boolean(decision?.reason && /^(burn-guard|budget-broker|cost-caps):/.test(decision.reason));
  const quotaBlocked = /^(?:no-eligible-lane:)?quota-(?:unknown|exhausted|stale|missing)/.test(decision?.reason ?? '');
  const byPhase = process.env.OLYMPUS_PHASE_ROUTING === '1' && opts.phase && model.startsWith('opencode-go/');
  // An unknown GO allowance is not entitlement evidence for any other provider.
  // The independent subscription/Workers gate below must succeed in its own right.
  const goUnavailable = /^judgment-blocked:unknown:go:|^no-eligible-lane:lane-health:quota/.test(decision?.reason ?? '');
  if (decision && fallbackEnabled && !hardBlock && byPhase && (!decision.blocked || quotaBlocked || goUnavailable)) {
    const phase = opts.phase!;
    if (phase !== 'write' && isLaneAvailable(ASTRA, undefined, now)) {
      chatgptQuota ??= await readChatGptQuotaAssessment(opts.fetchImpl, now);
      const canProbe = opts.chatgptQuota === undefined && !opts.fetchImpl &&
        chatgptQuota.state === 'unknown' && chatgptQuota.reason === 'usage-http-401';
      if (canProbe && await confirmAstraReady()) {
        decision = customAllowedDecision(god, ASTRA, phase, now, 'astra-oauth-probe-ok-quota-unknown',
          { evidenceTags: ['SOURCE'], prechecks: ['oauth-model-probe'] });
      } else {
        const gpt = routeGodModel(god, ASTRA, { phase, now, chatgptQuota });
        if (gpt?.chosen && !gpt.blocked) decision = gpt;
      }
    }
    if (decision.chosen !== ASTRA && isLaneAvailable(EXECUTOR, undefined, now)) {
      cloudflareQuota ??= await readCloudflareQuotaAssessment(opts.fetchImpl, now);
      const cf = routeGodModel(god, EXECUTOR, { phase, now, cloudflareQuota });
      if (cf?.chosen && !cf.blocked) decision = cf;
    }
  } else if (decision && fallbackEnabled && !hardBlock && quotaBlocked && model.startsWith('opencode-go/')) {
    const phase = opts.phase ?? 'write';
    const fallback = await tryAutoProviderFallback(god, model, phase, decision, {
      phase: opts.phase, now, goQuota, chatgptQuota, cloudflareQuota,
      freeRadar: opts.freeRadar, paygApproved: opts.paygApproved, fetchImpl: opts.fetchImpl,
    });
    if (fallback) decision = fallback;
  }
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
    cloudflareQuota?: CloudflareQuotaAssessment;
    freeRadar?: readonly FreeRadarEntry[];
    paygApproved?: boolean;
    autoProviderFallback?: boolean;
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
