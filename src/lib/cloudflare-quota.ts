/**
 * cloudflare-quota.ts — v0.2.11: fresh Cloudflare Workers AI budget gate.
 *
 * The token check verifies the credential. The local UTC-day ledger estimates
 * recorded usage. Neither proves the account has a provider-enforced cap, so
 * positive local headroom does not authorize Workers AI dispatch.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { resolveSubscriptionAuth } from './subscriptions';
import {
  buildCloudflareBudget,
  evaluateCloudflareBudgetState,
  formatCloudflareNeurons,
  readCloudflareDailyUsage,
  CLOUDFLARE_OVERAGE_NOTE,
  type CloudflareBudgetState,
} from './cloudflare-usage';

export const CLOUDFLARE_QUOTA_MAX_AGE_MS = 30_000;
export const CLOUDFLARE_DISPATCH_BLOCK = 'cloudflare-zero-overage-unverified';
export { CLOUDFLARE_DAILY_NEURON_LIMIT, CLOUDFLARE_OVERAGE_NOTE } from './cloudflare-usage';
export type { CloudflareBudgetState } from './cloudflare-usage';

export interface CloudflareQuotaAssessment {
  state: 'available' | 'exhausted' | 'unknown';
  reason: string;
  checkedAt: string | null;
  /** Local UTC-day neuron budget evidence (always present on real reads). */
  budget?: CloudflareBudgetState;
  note?: string;
}

export interface CloudflareQuotaOptions {
  /** Override ledger paths (tests). */
  dbPaths?: readonly string[];
  /** Skip the token-verify request (local budget-only tests). */
  skipTokenVerify?: boolean;
}

function withBudget(
  state: CloudflareQuotaAssessment['state'],
  reason: string,
  checkedAt: string | null,
  budget: CloudflareBudgetState,
): CloudflareQuotaAssessment {
  return { state, reason, checkedAt, budget, note: CLOUDFLARE_OVERAGE_NOTE };
}

export async function readCloudflareQuotaAssessment(
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
  opts: CloudflareQuotaOptions = {},
): Promise<CloudflareQuotaAssessment> {
  const checkedAt = new Date(now).toISOString();
  const usage = readCloudflareDailyUsage(now, { dbPaths: opts.dbPaths });
  const budget = buildCloudflareBudget(usage);
  try {
    const auth = resolveSubscriptionAuth().extras.cloudflare;
    if (!auth.token) return withBudget('unknown', 'usage-credential-missing', null, budget);
    if (!auth.accountId) return withBudget('unknown', 'account-id-missing', null, budget);
    // Local budget evidence is checked before any provider call: an exhausted
    // day parks immediately even when the network is down.
    const local = evaluateCloudflareBudgetState(budget);
    if (local.state !== 'available') return withBudget(local.state, local.reason, checkedAt, budget);
    if (opts.skipTokenVerify) return withBudget('unknown', CLOUDFLARE_DISPATCH_BLOCK, checkedAt, budget);
    const response = await fetchImpl('https://api.cloudflare.com/client/v4/user/tokens/verify', {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: {
        Authorization: `Bearer ${auth.token}`,
        Accept: 'application/json',
        'User-Agent': 'olympus-subscriptions/1.0',
      },
      cache: 'no-store',
    });
    if (response.status === 429) return withBudget('exhausted', 'provider-reports-rate-limited', checkedAt, budget);
    if (!response.ok) return withBudget('unknown', `usage-http-${response.status}`, checkedAt, budget);
    const payload = await response.json().catch(() => null);
    if (payload?.success !== true) return withBudget('unknown', 'token-verification-failed', checkedAt, budget);
    const status = typeof payload?.result?.status === 'string' ? payload.result.status : '';
    if (status !== 'active') return withBudget('unknown', 'token-not-active', checkedAt, budget);
    return withBudget('unknown', CLOUDFLARE_DISPATCH_BLOCK, checkedAt, budget);
  } catch {
    return withBudget('unknown', 'usage-read-failed', null, budget);
  }
}

/** Compact human-readable budget summary for logs and API payloads. */
export function describeCloudflareBudget(assessment: CloudflareQuotaAssessment): string {
  const b = assessment.budget;
  if (!b || !b.ledgerOk || b.usedNeurons == null) {
    return `Cloudflare Workers AI budget unavailable (${b?.ledgerReason || assessment.reason}); dispatch blocked.`;
  }
  return `Cloudflare Workers AI local estimate: ${formatCloudflareNeurons(b.usedNeurons)} / ${formatCloudflareNeurons(b.limitNeurons)} neurons today (${b.usedPct ?? 0}%, resets ${b.resetAt}); dispatch blocked until a zero-overage limit is verified.`;
}
