/**
 * subscription-first.ts — v0.1.57 pure routing policy for the paid-account
 * wallet: Go Plus for volume/writing, ChatGPT Plus (Codex OAuth) reserved for
 * architecture/escalation/final review via per-god pins.
 *
 * Laws:
 *   - quota unknown/stale/exhausted parks with a named reason; no model call;
 *   - BURN is blocked unless the existing burn guard confirmed a session;
 *   - PAYG (Zen/OpenRouter paid) is never an automatic fallback; it requires
 *     explicit approval and its own budget;
 *   - free lanes run only while fresh in the radar and always surface the
 *     training-on-data warning;
 *   - there is no fallback lane selection here: a blocked decision returns
 *     chosen=null and a cause.
 *
 * Pure module (no fs/network/clock/entropy). License: AGPL-3.0-or-later.
 */
import { normalizeStrategyId } from './policy-modes';
import { isModelId } from './model-pinning';
import { assessFreeRadarLane, type FreeRadarEntry } from './free-api-radar';

export const SUBSCRIPTION_FIRST_SCHEMA = 'olympus.subscription-first/1';
export const SUBSCRIPTION_QUOTA_MAX_AGE_MS = 30_000;

export type SubscriptionLaneProvider = 'go' | 'chatgpt' | 'local' | 'free' | 'payg' | 'unknown';
export type SubscriptionQuotaState = 'available' | 'exhausted' | 'unknown';

export interface SubscriptionQuotaEvidence {
  state: SubscriptionQuotaState;
  reason: string;
  checkedAt: string | null;
}

export interface SubscriptionFirstInput {
  god: string;
  phase: 'plan' | 'write' | 'review' | 'judge';
  strategy: string;
  /** Explicit caller lane (project override / user request); highest precedence. */
  explicitModel?: string | null;
  /** Per-god pin from model-pins.json. */
  pin?: string | null;
  /** Strategy-provided default lane. */
  strategyModel?: string | null;
  availableSubscriptions: string[];
  goQuota?: SubscriptionQuotaEvidence | null;
  chatgptQuota?: SubscriptionQuotaEvidence | null;
  freeRadar?: readonly FreeRadarEntry[];
  burnConfirmed?: boolean;
  /** Explicit purchase approval for a paid pay-as-you-go lane (never automatic). */
  paygApproved?: boolean;
  now: number;
}

export interface SubscriptionFirstDecision {
  schema: typeof SUBSCRIPTION_FIRST_SCHEMA;
  god: string;
  phase: SubscriptionFirstInput['phase'];
  strategy: string;
  model: string | null;
  modelSource: 'explicit' | 'pin' | 'strategy' | null;
  provider: SubscriptionLaneProvider;
  chosen: boolean;
  blocked: boolean;
  reason: string;
  parkingCause: string | null;
  trainingWarning: string | null;
  evidenceTags: string[];
  quotaCheckedAt: string | null;
  prechecks: string[];
  decidedAt: string;
}

export function providerForLane(model: string): SubscriptionLaneProvider {
  const value = String(model || '').trim();
  if (/^opencode-go\//.test(value)) return 'go';
  if (/^openai\//.test(value)) return 'chatgpt';
  if (/^local\//.test(value)) return 'local';
  if (/^opencode\//.test(value)) return 'payg';
  if (/:free$/.test(value) || /^free\//.test(value)) return 'free';
  return 'unknown';
}

function providerAvailable(provider: 'go' | 'chatgpt', subs: Set<string>): boolean {
  if (provider === 'go') return subs.has('go_plus') || subs.has('go');
  return subs.has('chatgpt_plus');
}

function quotaParkReason(quota: SubscriptionQuotaEvidence | null | undefined, now: number): string | null {
  if (quota === undefined || quota === null) return 'quota-evidence-missing';
  if (quota.state === 'exhausted') return `quota-exhausted:${quota.reason || 'provider-reports-exhausted'}`;
  if (quota.state !== 'available') return `quota-evidence-unknown:${quota.reason || 'usage-unavailable'}`;
  const checkedAt = typeof quota.checkedAt === 'string' ? Date.parse(quota.checkedAt) : NaN;
  if (!Number.isFinite(checkedAt) || checkedAt > now || now - checkedAt > SUBSCRIPTION_QUOTA_MAX_AGE_MS) {
    return 'quota-evidence-stale';
  }
  return null;
}

export function resolveSubscriptionFirstRoute(input: SubscriptionFirstInput): SubscriptionFirstDecision {
  const now = Number.isFinite(input.now) ? input.now : 0;
  const strategy = normalizeStrategyId(input.strategy);
  const prechecks: string[] = ['subscription-policy'];

  const base = (partial: Partial<SubscriptionFirstDecision> & { reason: string }): SubscriptionFirstDecision => {
    const { reason, ...rest } = partial;
    return {
      schema: SUBSCRIPTION_FIRST_SCHEMA,
      god: String(input.god || ''),
      phase: input.phase,
      strategy,
      model: null,
      modelSource: null,
      provider: 'unknown',
      chosen: false,
      blocked: true,
      reason,
      parkingCause: rest.blocked === false ? null : reason,
      trainingWarning: null,
      evidenceTags: [],
      quotaCheckedAt: null,
      prechecks: [...prechecks],
      decidedAt: new Date(now).toISOString(),
      ...rest,
    };
  };

  if (strategy === 'go-ultra' && input.burnConfirmed !== true) {
    prechecks.push('burn-guard');
    return base({ reason: 'burn-guard:not-confirmed' });
  }
  if (strategy === 'go-ultra') prechecks.push('burn-guard');

  const candidates: Array<['explicit' | 'pin' | 'strategy', string | null | undefined]> = [
    ['explicit', input.explicitModel],
    ['pin', input.pin],
    ['strategy', input.strategyModel],
  ];
  let model: string | null = null;
  let source: 'explicit' | 'pin' | 'strategy' | null = null;
  for (const [candidateSource, raw] of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    if (!isModelId(raw.trim())) return base({ reason: 'invalid-model-id', modelSource: candidateSource });
    model = raw.trim();
    source = candidateSource;
    break;
  }
  if (!model || !source) return base({ reason: 'no-model-configured' });

  const provider = providerForLane(model);
  const subs = new Set((input.availableSubscriptions || []).map((item) => String(item).trim().toLowerCase()));
  const common = { model, modelSource: source, provider };

  if (provider === 'go') {
    if (!providerAvailable('go', subs)) return base({ ...common, reason: 'subscription-missing:go' });
    const quotaReason = quotaParkReason(input.goQuota, now);
    if (quotaReason) return base({ ...common, reason: quotaReason });
    prechecks.push('quota-evidence');
    return base({
      ...common,
      chosen: true,
      blocked: false,
      reason: 'subscription-first-go-lane',
      evidenceTags: ['SOURCE'],
      quotaCheckedAt: input.goQuota?.checkedAt ?? null,
    });
  }

  if (provider === 'chatgpt') {
    if (!providerAvailable('chatgpt', subs)) return base({ ...common, reason: 'subscription-missing:chatgpt_plus' });
    const quotaReason = quotaParkReason(input.chatgptQuota, now);
    if (quotaReason) return base({ ...common, reason: quotaReason });
    prechecks.push('quota-evidence');
    return base({
      ...common,
      chosen: true,
      blocked: false,
      reason: 'subscription-first-chatgpt-lane',
      evidenceTags: ['SOURCE'],
      quotaCheckedAt: input.chatgptQuota?.checkedAt ?? null,
    });
  }

  if (provider === 'local') {
    if (source !== 'explicit') return base({ ...common, reason: 'local-not-explicit' });
    return base({ ...common, chosen: true, blocked: false, reason: 'explicit-local-lane', evidenceTags: ['LOCAL'] });
  }

  if (provider === 'payg') {
    if (input.paygApproved !== true) return base({ ...common, reason: 'payg-not-authorized' });
    return base({ ...common, chosen: true, blocked: false, reason: 'explicit-payg-approved', evidenceTags: ['SOURCE'] });
  }

  if (provider === 'free') {
    const entries = input.freeRadar ?? [];
    const assessment = assessFreeRadarLane(entries, model, now);
    if (!assessment.usable) return base({ ...common, reason: assessment.reason });
    return base({
      ...common,
      chosen: true,
      blocked: false,
      reason: assessment.reason,
      trainingWarning: assessment.trainingWarning,
      evidenceTags: [assessment.confidence ?? 'SEED'],
    });
  }

  return base({ ...common, reason: 'quota-evidence-unsupported-provider' });
}

/** Default model per god for the wallet: writing on Go Plus, judgment pinned to ChatGPT Plus when present. */
export const SUBSCRIPTION_RESERVE_BUDGET = { planPct: 15, writePct: 55, reviewPct: 30 } as const;
