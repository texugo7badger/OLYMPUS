/**
 * Fresh, read-only Cloudflare Workers AI connection evidence.
 *
 * Workers AI's free tier has a hard daily neuron ceiling and never bills the
 * card, but it does not expose a live usage window. The honest gate is the
 * token + account verification; a missing/rejected token is unknown and never
 * treated as unlimited. This lane is only used as an explicit automatic
 * fallback after the preferred subscription lane is exhausted.
 *
 * License: AGPL-3.0-or-later.
 */
import { resolveSubscriptionAuth } from './subscriptions';

export const CLOUDFLARE_QUOTA_MAX_AGE_MS = 30_000;

export interface CloudflareQuotaAssessment {
  state: 'available' | 'exhausted' | 'unknown';
  reason: string;
  checkedAt: string | null;
}

export async function readCloudflareQuotaAssessment(
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<CloudflareQuotaAssessment> {
  const checkedAt = new Date(now).toISOString();
  try {
    const auth = resolveSubscriptionAuth().extras.cloudflare;
    if (!auth.token) return { state: 'unknown', reason: 'usage-credential-missing', checkedAt: null };
    if (!auth.accountId) return { state: 'unknown', reason: 'account-id-missing', checkedAt: null };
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
    if (response.status === 429) return { state: 'exhausted', reason: 'provider-reports-rate-limited', checkedAt };
    if (!response.ok) return { state: 'unknown', reason: `usage-http-${response.status}`, checkedAt };
    const payload = await response.json().catch(() => null);
    if (payload && payload.success === false) return { state: 'unknown', reason: 'token-verification-failed', checkedAt };
    return { state: 'available', reason: 'workers-ai-token-verified', checkedAt };
  } catch {
    return { state: 'unknown', reason: 'usage-read-failed', checkedAt: null };
  }
}
