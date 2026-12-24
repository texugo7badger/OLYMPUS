/**
 * free-routing.ts — v0.2.11: pure free-lane eligibility for automatic routing.
 *
 * Eligibility accounts for ALL of:
 *   - Free toggle + canary consent/kill switch (freeActive);
 *   - freshness (checkedAt/expiresAt/max age);
 *   - canary state (only passed/shadow may route; pending/failed never);
 *   - breaker (failStreak >= 3 open);
 *   - provider availability;
 *   - quota (verified daily ceiling and known current usage);
 *   - data-training policy (secret never; internal training=no; public warns);
 *   - task phase/mode: free lanes are write/QA/eco writers only — they can
 *     never perform planning, architecture, judgment or review alone.
 *
 * Mode + Free policy:
 *   ECO      + Free → free-first for write/QA; GPT/Sol (or Astra when
 *                     permitted) for planning/review/judge.
 *   MODERATE + Free → free only for minimal tasks; subscriptions generally.
 *   BURN     + Free → strongest subscription lanes; free only minimal write.
 *
 * Pure module (no fs/network/clock/entropy). License: AGPL-3.0-or-later.
 */
export type FreeRouteMode = 'eco' | 'moderate' | 'burn';
export type FreeRoutePhase = 'plan' | 'write' | 'review' | 'judge';
export type FreeRouteDataClass = 'public' | 'internal' | 'secret';

export interface FreePolicy {
  mode: FreeRouteMode;
  freeActive: boolean;
  write: 'free-first' | 'free-minimal' | 'subscription';
  plan: 'subscription';
  review: 'subscription';
  judge: 'subscription';
  note: string;
}

export function freePolicyForMode(mode: FreeRouteMode, freeActive: boolean): FreePolicy {
  const m: FreeRouteMode = mode === 'eco' || mode === 'burn' ? mode : 'moderate';
  if (!freeActive) {
    return {
      mode: m, freeActive: false,
      write: 'subscription', plan: 'subscription', review: 'subscription', judge: 'subscription',
      note: 'Free routing is off; all phases use subscription/free-consent policy as before.',
    };
  }
  if (m === 'eco') {
    return {
      mode: m, freeActive: true,
      write: 'free-first', plan: 'subscription', review: 'subscription', judge: 'subscription',
      note: 'ECO + Free: best eligible free endpoints for write/QA; Sol 6.2 (or Astra when permitted) for planning/review; no PAYG.',
    };
  }
  if (m === 'burn') {
    return {
      mode: m, freeActive: true,
      write: 'free-minimal', plan: 'subscription', review: 'subscription', judge: 'subscription',
      note: 'BURN + Free: strongest subscription lanes (Astra 6.3) for planning/architecture/review; free only minimal write; no PAYG.',
    };
  }
  return {
    mode: m, freeActive: true,
    write: 'free-minimal', plan: 'subscription', review: 'subscription', judge: 'subscription',
    note: 'MODERATE + Free: free for minimal tasks only; subscriptions generally; no PAYG.',
  };
}

export interface FreePolicyVerdict {
  allowed: boolean;
  reason: string;
  rule: 'free-first' | 'free-minimal' | 'subscription';
  policy: FreePolicy;
}

export function freePolicyForPhase(input: {
  mode: FreeRouteMode;
  freeActive: boolean;
  phase: FreeRoutePhase;
  minimal?: boolean;
}): FreePolicyVerdict {
  const policy = freePolicyForMode(input.mode, input.freeActive);
  const rule = input.phase === 'write' ? policy.write : 'subscription';
  if (!input.freeActive) return { allowed: false, reason: 'free-toggle-off', rule, policy };
  if (input.phase !== 'write') return { allowed: false, reason: 'free-lane-cannot-plan-review-or-judge', rule, policy };
  if (rule === 'subscription') return { allowed: false, reason: 'free-subscription-preferred', rule, policy };
  if (rule === 'free-minimal' && input.minimal !== true) return { allowed: false, reason: 'free-minimal-task-only', rule, policy };
  return { allowed: true, reason: rule === 'free-first' ? 'free-first-for-write' : 'free-minimal-for-write', rule, policy };
}

export interface FreeRouteCandidate {
  id: string;
  model: string;
  lane: string;
  provider: string;
  tier: 'A' | 'B' | 'watchlist' | string;
  training: 'yes' | 'no' | 'unknown';
  canary: 'pending' | 'passed' | 'failed' | 'shadow' | string;
  roles: string[];
  quota: { unit: string; day?: number; state: string } | null;
  checkedAt: string;
  expiresAt: string;
  gateGreenRate: number | null;
  failStreak: number;
  source: 'free-lanes' | 'free-radar';
}

export interface FreeOwnerOverrideInput {
  granted?: boolean;
  allowPendingCanary?: boolean;
  allowUnknownQuota?: boolean;
  allowUnknownTraining?: boolean;
}

export interface FreeCandidateGateInput {
  now: number;
  phase: FreeRoutePhase;
  mode: FreeRouteMode;
  freeActive: boolean;
  minimal?: boolean;
  dataClass?: FreeRouteDataClass;
  providersAvailable: Record<string, boolean>;
  quotaUsed?: Record<string, number>;
  maxAgeMs?: number;
  /** Explicit local owner override; absent/false keeps the fail-closed default. */
  ownerOverride?: FreeOwnerOverrideInput;
}

export interface FreeCandidateAssessment {
  candidate: FreeRouteCandidate;
  usable: boolean;
  reason: string;
  trainingWarning: string | null;
  tag: 'MEASURED' | 'SOURCE' | 'SEED';
}

export const FREE_ROUTE_MAX_AGE_MS = 7 * 86_400_000;

export function freeTrainingWarning(candidate: FreeRouteCandidate): string | null {
  if (candidate.training === 'no') return null;
  const raw = candidate.training === 'unknown' ? 'unknown (treated as YES)' : 'yes';
  return `Data-training warning: ${candidate.provider} lane ${candidate.model} training=${raw} — do not send private code, credentials or customer data.`;
}

export function evaluateFreeCandidate(candidate: FreeRouteCandidate, input: FreeCandidateGateInput): FreeCandidateAssessment {
  const policy = freePolicyForPhase({
    mode: input.mode, freeActive: input.freeActive, phase: input.phase, minimal: input.minimal,
  });
  const base = { candidate, trainingWarning: freeTrainingWarning(candidate), tag: 'SOURCE' as const };
  if (!input.freeActive) return { ...base, usable: false, reason: 'free-toggle-off' };
  if (input.phase !== 'write') return { ...base, usable: false, reason: 'free-lane-cannot-plan-review-or-judge' };
  if (!policy.allowed) return { ...base, usable: false, reason: policy.reason };
  if (!candidate.roles.some((r) => r === 'write' || r === 'qa' || r === 'assist')) {
    return { ...base, usable: false, reason: 'free-role-not-writer' };
  }
  const checked = Date.parse(candidate.checkedAt);
  const expires = Date.parse(candidate.expiresAt);
  const maxAge = input.maxAgeMs ?? FREE_ROUTE_MAX_AGE_MS;
  if (!Number.isFinite(checked) || !Number.isFinite(expires)) return { ...base, usable: false, reason: 'free-freshness-invalid' };
  if (checked > input.now) return { ...base, usable: false, reason: 'free-not-yet-checked' };
  if (input.now > expires || input.now - checked > maxAge) return { ...base, usable: false, reason: 'free-lane-expired' };
  if (candidate.canary === 'failed') return { ...base, usable: false, reason: 'free-canary-failed' };
  const pendingCanaryAllowed = input.ownerOverride?.granted === true && input.ownerOverride.allowPendingCanary === true;
  if (candidate.canary !== 'passed' && candidate.canary !== 'shadow' && !pendingCanaryAllowed) {
    return { ...base, usable: false, reason: 'free-canary-pending' };
  }
  if (candidate.failStreak >= 3) return { ...base, usable: false, reason: 'free-breaker-open' };
  const dataClass = input.dataClass ?? 'internal';
  if (dataClass === 'secret') return { ...base, usable: false, reason: 'free-data-class-secret' };
  const unknownTrainingAllowed = input.ownerOverride?.granted === true && input.ownerOverride.allowUnknownTraining === true;
  if (dataClass === 'internal' && candidate.training !== 'no' && !unknownTrainingAllowed) {
    return { ...base, usable: false, reason: 'free-training-blocked-for-internal' };
  }
  if (input.providersAvailable[candidate.provider] !== true) return { ...base, usable: false, reason: 'free-provider-unavailable' };
  const used = input.quotaUsed?.[candidate.model] ?? input.quotaUsed?.[candidate.provider];
  const unknownQuotaAllowed = input.ownerOverride?.granted === true && input.ownerOverride.allowUnknownQuota === true;
  const quotaKnown = candidate.quota?.state === 'confirmed' && Number.isFinite(candidate.quota.day)
    && Boolean(candidate.quota.day) && candidate.quota.day! >= 0
    && used !== undefined && Number.isFinite(used) && used >= 0;
  if (!quotaKnown && !unknownQuotaAllowed) {
    return { ...base, usable: false, reason: 'free-quota-unknown' };
  }
  if (quotaKnown && used! >= candidate.quota!.day! * 0.9) {
    return { ...base, usable: false, reason: 'free-quota-exhausted' };
  }
  const ownerOverrideUsed = !quotaKnown || (candidate.training !== 'no' && unknownTrainingAllowed)
    || (candidate.canary !== 'passed' && candidate.canary !== 'shadow' && pendingCanaryAllowed);
  return {
    ...base,
    usable: true,
    reason: ownerOverrideUsed
      ? 'free-eligible-owner-override'
      : candidate.training === 'no' ? 'free-eligible' : 'free-eligible-with-training-warning',
  };
}

function rankTier(tier: string): number {
  return tier === 'A' ? 3 : tier === 'B' ? 2 : 1;
}
function rankCanary(canary: string): number {
  return canary === 'passed' ? 2 : canary === 'shadow' ? 1 : 0;
}
function rankTraining(training: string): number {
  return training === 'no' ? 1 : 0;
}

export interface FreeSelection {
  policy: FreePolicyVerdict;
  candidates: FreeCandidateAssessment[];
  usable: FreeCandidateAssessment[];
  chosen: FreeCandidateAssessment | null;
  blockedReasons: Record<string, string>;
}

export function selectFreeCandidates(candidates: readonly FreeRouteCandidate[], input: FreeCandidateGateInput): FreeSelection {
  const policy = freePolicyForPhase({
    mode: input.mode, freeActive: input.freeActive, phase: input.phase, minimal: input.minimal,
  });
  const assessed = candidates.map((candidate) => evaluateFreeCandidate(candidate, input));
  const blockedReasons: Record<string, string> = {};
  for (const a of assessed) if (!a.usable) blockedReasons[a.candidate.model] = a.reason;
  const usable = assessed
    .filter((a) => a.usable)
    .sort((a, b) => {
      const tier = rankTier(b.candidate.tier) - rankTier(a.candidate.tier);
      if (tier) return tier;
      const canary = rankCanary(b.candidate.canary) - rankCanary(a.candidate.canary);
      if (canary) return canary;
      const training = rankTraining(b.candidate.training) - rankTraining(a.candidate.training);
      if (training) return training;
      const gate = (b.candidate.gateGreenRate ?? -1) - (a.candidate.gateGreenRate ?? -1);
      if (gate) return gate;
      return a.candidate.model.localeCompare(b.candidate.model);
    });
  return { policy, candidates: assessed, usable, chosen: usable[0] ?? null, blockedReasons };
}
