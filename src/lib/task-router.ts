/**
 * task-router.ts — v0.1.49: pure, deterministic, entitlement-aware router.
 *
 * Inputs are explicit; the clock is injected (`now`); there is NO Date.now(),
 * NO Math.random(), NO filesystem and NO network in this module. Same inputs
 * produce the same decision and the same tags.
 *
 * Laws:
 *   - Broker / cost-caps / BURN guard are evaluated BEFORE any lane choice;
 *   - BURN-only lanes are NEVER selected unless the active strategy is
 *     go-ultra AND an explicit, allowed BURN session is active — never as a
 *     fallback or upgrade, even when every other lane is dead;
 *   - judgment phases (judge/review) require confirmed entitlement; unknown
 *     quota blocks with a named reason (D2);
 *   - unknown quota never becomes unlimited: limits/remaining stay null and
 *     no headroom is claimed; windows with known remaining <= 0 are skipped;
 *   - degradation is explicit and downward, with from/to/reason and
 *     avoidedCostUsd tagged DESIGN-MATH (null until measured);
 *   - an explicitly requested local/ lane may serve judgment when entitlement
 *     is unknown, but nobody else is ever auto-routed to local as a fallback.
 *
 * Pure module. License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { normalizeStrategyId } from './policy-modes';
import type { EntitlementSummary, EntitlementRow } from './entitlement-ledger';

export const TASK_ROUTER_SCHEMA = 'olympus-task-router/1';

export type RouterPhase = 'plan' | 'write' | 'review' | 'judge';
export type RouterNumberTag = 'MEASURED' | 'VERIFIED' | 'SOURCE' | 'SEED' | 'DESIGN-MATH' | 'LOCAL';

/** Lanes that belong to the go-ultra (BURN) roster and are not part of ECO /
 *  BALANCED. They are only selectable inside an explicitly confirmed BURN
 *  session, never as a fallback or silent upgrade. */
export const BURN_ONLY_LANES: readonly string[] = [
  'opencode-go/kimi-k3.1-pro',
  'opencode-go/hy3',
  'opencode-go/hy4-preview',
  'opencode-go/mimo-v2.6-pro',
  'opencode-go/gpt-5.6-luna',
];

const JUDGMENT_PHASES: ReadonlySet<RouterPhase> = new Set(['review', 'judge']);
export const GO_QUOTA_MAX_AGE_MS = 30_000;

function goQuotaBlockReason(
  evidence: RouteTaskInput['goQuota'],
  now: number,
): string | null {
  // Optional/back-compat: callers that do not supply quota evidence keep the
  // v0.1.49 semantics. Runtime callers always supply fresh evidence.
  if (evidence === undefined) return null;
  if (!evidence) return 'quota-evidence-missing';
  if (evidence.state === 'exhausted') return `quota-exhausted:${evidence.reason || 'provider-reports-exhausted'}`;
  if (evidence.state !== 'available') return `quota-evidence-unknown:${evidence.reason || 'usage-unavailable'}`;
  const checkedAt = typeof evidence.checkedAt === 'string' ? Date.parse(evidence.checkedAt) : NaN;
  if (!Number.isFinite(checkedAt) || checkedAt > now || now - checkedAt > GO_QUOTA_MAX_AGE_MS) {
    return 'quota-evidence-stale';
  }
  return null;
}

export interface RouterLaneHealth {
  status: string;
  retryUntil?: number;
  at?: number;
  error?: string;
  errorClass?: string;
}

export interface RouterEntitlement {
  state: 'confirmed' | 'estimated' | 'unknown';
  planId: string | null;
  tag: RouterNumberTag | null;
  remainingUsd: number | null;
  remainingTokens: number | null;
  exhausted: boolean;
  exhaustedWindow: 'h5' | 'd7' | 'month' | null;
}

export interface CandidateDecision {
  model: string;
  eligible: boolean;
  reason: string | null;
  burnOnly: boolean;
  entitlement: RouterEntitlement;
  tags: RouterNumberTag[];
  laneAvailable: boolean;
}

export interface RouterDegradation {
  from: string | null;
  to: string;
  reason: string;
  avoidedCostUsd: number | null;
  tag: 'DESIGN-MATH';
}

export interface RouteTaskInput {
  god: string;
  phase: RouterPhase;
  /** Preferred lane (from the active strategy / hop override). */
  requested?: string | null;
  /** Ordered fallback ladder (same-provider lanes only by convention). */
  candidates: string[];
  /** Raw strategy id/alias (normalized inside). */
  strategy: string;
  laneHealth?: Record<string, RouterLaneHealth> | null;
  entitlements?: EntitlementSummary | null;
  goPlan?: 'go' | 'go-plus' | 'go-teams';
  burn: { allowed: boolean; blockedReason?: string | null; killSwitch?: boolean };
  broker?: { blocked: boolean; reason?: string | null; capKnown?: boolean; cap?: number | null; spent?: number | null; degradation?: string | null } | null;
  costCaps?: { ok: boolean; enabled?: boolean; reason?: string | null } | null;
  /** Lanes known to be rejected by the provider independent of lane-health. */
  knownRejectedLanes?: string[];
  /** Fresh live account-wide OpenCode Go quota evidence (optional for legacy callers). */
  goQuota?: { state: 'available' | 'exhausted' | 'unknown'; reason: string; checkedAt: string | null } | null;
  /** Injected clock — required for determinism. */
  now: number;
}

export interface RouteDecision {
  schema: typeof TASK_ROUTER_SCHEMA;
  god: string;
  phase: RouterPhase;
  strategy: string;
  decidedAt: string;
  chosen: string | null;
  blocked: boolean;
  reason: string;
  /** Ordered pre-lane checks that ran before any lane was considered. */
  prechecks: string[];
  candidates: CandidateDecision[];
  degradation: RouterDegradation | null;
  evidenceTags: RouterNumberTag[];
  /** True when the chosen lane had no usable entitlement evidence (unknown). */
  entitlementUnknown: boolean;
  /** True when the chosen lane was an explicitly requested local/ lane. */
  explicitLocal: boolean;
  /** Visible data-training warning for a fresh free radar lane. */
  trainingWarning?: string | null;
}

function normalizedPhase(phase: unknown): RouterPhase {
  return phase === 'plan' || phase === 'review' || phase === 'judge' ? phase : 'write';
}

function planForModel(model: string, goPlan: 'go' | 'go-plus' | 'go-teams'): { providerId: string; planId: string } | null {
  if (model.startsWith('opencode-go/')) {
    const planId = goPlan === 'go' ? 'go' : goPlan === 'go-teams' ? 'go_teams' : 'go_plus';
    return { providerId: planId, planId };
  }
  if (model.startsWith('opencode/')) return { providerId: 'zen', planId: 'zen' };
  if (model.startsWith('local/')) return { providerId: 'local', planId: 'local' };
  return null;
}

function findEntitlement(
  model: string,
  goPlan: 'go' | 'go-plus' | 'go-teams',
  summary: EntitlementSummary | null | undefined,
): RouterEntitlement {
  const mapping = planForModel(model, goPlan);
  if (!mapping || !summary || !Array.isArray(summary.rows)) {
    return { state: 'unknown', planId: mapping?.planId ?? null, tag: null, remainingUsd: null, remainingTokens: null, exhausted: false, exhaustedWindow: null };
  }
  const rows = summary.rows.filter((row: EntitlementRow) => row.providerId === mapping.providerId && row.planId === mapping.planId);
  const month = rows.find((row) => row.window === 'month') ?? rows[0] ?? null;
  if (!month) {
    return { state: 'unknown', planId: mapping.planId, tag: null, remainingUsd: null, remainingTokens: null, exhausted: false, exhaustedWindow: null };
  }
  const exhaustedRow = (['h5', 'd7', 'month'] as const)
    .map((window) => rows.find((row) => row.window === window && row.state !== 'unknown' && (
      (row.remainingUsd !== null && row.remainingUsd <= 0) ||
      (row.remainingTokens !== null && row.remainingTokens <= 0)
    )))
    .find((row): row is EntitlementRow => Boolean(row)) ?? null;
  const binding = exhaustedRow ?? month;
  return {
    state: binding.state,
    planId: mapping.planId,
    tag: (binding.tag as RouterNumberTag | null) ?? null,
    remainingUsd: binding.remainingUsd ?? null,
    remainingTokens: binding.remainingTokens ?? null,
    exhausted: Boolean(exhaustedRow),
    exhaustedWindow: exhaustedRow?.window ?? null,
  };
}

/** Pure mirror of lane-health.isLaneAvailable with an injected clock. */
export function isRouterLaneAvailable(
  model: string,
  health: Record<string, RouterLaneHealth> | null | undefined,
  now: number,
): { available: boolean; reason: string | null } {
  const entry = health?.[model];
  if (!entry) return { available: true, reason: null };
  if (entry.status === 'alive' || entry.status === 'slow') return { available: true, reason: null };
  if (entry.status === 'no-route' || entry.status === 'auth') {
    return { available: false, reason: `lane-health:${entry.status}` };
  }
  if (typeof entry.retryUntil === 'number' && entry.retryUntil > now) {
    return { available: false, reason: `lane-health:${entry.status}` };
  }
  return { available: true, reason: null };
}

function dedupe(list: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const model = typeof raw === 'string' ? raw.trim() : '';
    if (!model || seen.has(model)) continue;
    seen.add(model);
    out.push(model);
  }
  return out;
}

/** The pure decision. Never throws for malformed optional inputs. */
export function routeTask(input: RouteTaskInput): RouteDecision {
  const phase = normalizedPhase(input.phase);
  const strategy = normalizeStrategyId(input.strategy);
  const now = Number.isFinite(input.now) ? input.now : 0;
  const goPlan = input.goPlan === 'go' || input.goPlan === 'go-teams' ? input.goPlan : 'go-plus';
  const requested = typeof input.requested === 'string' && input.requested.trim() ? input.requested.trim() : null;
  const order = dedupe([requested, ...(Array.isArray(input.candidates) ? input.candidates : [])]);
  const prechecks: string[] = [];

  const baseDecision = (partial: Partial<RouteDecision> & { chosen: string | null; blocked: boolean; reason: string }): RouteDecision => ({
    schema: TASK_ROUTER_SCHEMA,
    god: String(input.god || ''),
    phase,
    strategy,
    decidedAt: new Date(now).toISOString(),
    prechecks,
    candidates: [],
    degradation: null,
    evidenceTags: [],
    entitlementUnknown: false,
    explicitLocal: false,
    trainingWarning: null,
    ...partial,
  });

  // 1) Broker first — before any lane is chosen.
  prechecks.push('broker');
  if (input.broker && input.broker.blocked === true) {
    return baseDecision({
      chosen: null,
      blocked: true,
      reason: `budget-broker:${input.broker.reason ?? 'blocked'}`,
    });
  }
  // 2) cost-caps hard cap — before any lane is chosen.
  prechecks.push('cost-caps');
  if (input.costCaps && input.costCaps.ok === false) {
    return baseDecision({
      chosen: null,
      blocked: true,
      reason: `cost-caps:${input.costCaps.reason ?? 'exceeded'}`,
    });
  }
  // 3) BURN guard — before any lane is chosen.
  prechecks.push('burn-guard');
  const burnActive = strategy === 'go-ultra' && input.burn?.allowed === true;
  if (strategy === 'go-ultra' && !burnActive) {
    return baseDecision({
      chosen: null,
      blocked: true,
      reason: `burn-guard:${input.burn?.blockedReason ?? (input.burn?.killSwitch ? 'kill-switch' : 'not-confirmed')}`,
    });
  }
  prechecks.push('entitlement');

  const knownRejected = new Set((input.knownRejectedLanes ?? []).filter((x) => typeof x === 'string'));
  const judgment = JUDGMENT_PHASES.has(phase);
  const explicitLocalRequested = Boolean(requested && requested.startsWith('local/'));
  const judgmentBlocked = judgment && !(input.entitlements?.canRouteJudgment === true);

  // Judgment with unknown entitlement: block with a named reason. The ONLY
  // exception is a local lane the user explicitly requested (never an
  // automatic local fallback), and it is still subject to broker/caps above.
  if (judgmentBlocked) {
    const reason = `judgment-blocked:${input.entitlements?.judgmentReason ?? 'no-entitlements'}`;
    const localAllowed = explicitLocalRequested && order.includes(requested as string);
    if (localAllowed) {
      const localModel = requested as string;
      const health = isRouterLaneAvailable(localModel, input.laneHealth, now);
      if (health.available && !knownRejected.has(localModel)) {
        const ent: RouterEntitlement = {
          state: 'unknown', planId: 'local', tag: 'LOCAL', remainingUsd: null, remainingTokens: null, exhausted: false, exhaustedWindow: null,
        };
        return baseDecision({
          chosen: localModel,
          blocked: false,
          reason: 'explicit-local-lane (judgment unknown entitlement; user-requested local lane only)',
          candidates: [{ model: localModel, eligible: true, reason: null, burnOnly: false, entitlement: ent, tags: ['LOCAL'], laneAvailable: true }],
          evidenceTags: ['LOCAL'],
          entitlementUnknown: true,
          explicitLocal: true,
        });
      }
      return baseDecision({
        chosen: null,
        blocked: true,
        reason: health.available ? 'judgment-blocked:local-lane-rejected' : `judgment-blocked:${health.reason}`,
      });
    }
    return baseDecision({ chosen: null, blocked: true, reason });
  }

  const decisions: CandidateDecision[] = [];
  let chosen: CandidateDecision | null = null;
  const goQuotaReason = goQuotaBlockReason(input.goQuota, now);
  if (input.goQuota !== undefined) prechecks.push('go-quota');
  for (const model of order) {
    const burnOnly = BURN_ONLY_LANES.includes(model);
    const entitlement = findEntitlement(model, goPlan, input.entitlements);
    const health = isRouterLaneAvailable(model, input.laneHealth, now);
    const tags: RouterNumberTag[] = [];
    if (entitlement.tag) tags.push(entitlement.tag);
    if (entitlement.state === 'unknown' && !tags.length) tags.push('SEED');
    let reason: string | null = null;

    if (model.startsWith('opencode-go/') && goQuotaReason) reason = goQuotaReason;
    else if (burnOnly && !burnActive) reason = 'burn-not-active';
    else if (knownRejected.has(model)) reason = 'known-rejected';
    else if (!health.available) reason = health.reason;
    else if (entitlement.exhausted) reason = 'entitlement-exhausted';
    else if (judgment && entitlement.state === 'unknown') reason = 'entitlement-unknown';
    else if (model.startsWith('local/') && model !== requested) reason = 'local-not-explicit';

    const eligible = reason === null;
    const decision: CandidateDecision = {
      model,
      eligible,
      reason,
      burnOnly,
      entitlement,
      tags,
      laneAvailable: health.available,
    };
    decisions.push(decision);
    if (eligible && chosen === null) chosen = decision;
  }

  if (!chosen) {
    const firstReject = decisions.find((d) => d.reason)?.reason;
    return baseDecision({
      chosen: null,
      blocked: true,
      reason: `no-eligible-lane${firstReject ? `:${firstReject}` : ''}`,
      candidates: decisions,
    });
  }

  const changed = chosen.model !== requested;
  const rejectedRequested = requested ? decisions.find((d) => d.model === requested)?.reason ?? 'preferred-unavailable' : 'preferred-missing';
  const degradation: RouterDegradation | null = changed
    ? {
        from: requested,
        to: chosen.model,
        reason: rejectedRequested,
        avoidedCostUsd: null,
        tag: 'DESIGN-MATH',
      }
    : null;

  const evidenceTags: RouterNumberTag[] = [...chosen.tags];
  if (changed) evidenceTags.push('DESIGN-MATH');
  if (chosen.entitlement.state === 'unknown' && !evidenceTags.includes('SEED')) evidenceTags.push('SEED');

  return baseDecision({
    chosen: chosen.model,
    blocked: false,
    reason: degradation ? `degraded:${degradation.reason}` : 'requested-lane',
    candidates: decisions,
    degradation,
    evidenceTags: [...new Set(evidenceTags)],
    entitlementUnknown: chosen.entitlement.state === 'unknown',
    explicitLocal: chosen.model === requested && chosen.model.startsWith('local/'),
  });
}
