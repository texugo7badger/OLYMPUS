/**
 * Fresh, read-only OpenCode Go quota evidence shared by every model dispatch.
 *
 * A model may run on GO only when all three provider windows are present,
 * positive, live and no more than 30 seconds old. Missing evidence is unknown,
 * never available.
 *
 * License: AGPL-3.0-or-later.
 */
import { parseGoUsageResponse, resolveSubscriptionAuth } from './subscriptions';

export const GO_QUOTA_MAX_AGE_MS = 30_000;

export interface GoQuotaAssessment {
  state: 'available' | 'exhausted' | 'unknown';
  reason: string;
  checkedAt: string | null;
}

export function assessGoQuotaSnapshot(snapshot: any, now = Date.now()): GoQuotaAssessment {
  const unknown = (reason: string, checkedAt: string | null = null): GoQuotaAssessment => ({ state: 'unknown', reason, checkedAt });
  const go = snapshot?.providers?.find((provider: any) => provider?.id === 'opencode-go') ?? snapshot?.go ?? null;
  const fetchedAt = typeof snapshot?.fetchedAt === 'string'
    ? snapshot.fetchedAt
    : typeof go?.fetchedAt === 'string' ? go.fetchedAt : null;
  const fetchedAtMs = fetchedAt ? Date.parse(fetchedAt) : NaN;
  if (!go || !Number.isFinite(fetchedAtMs)) return unknown('usage-evidence-missing', fetchedAt);
  if (fetchedAtMs > now || now - fetchedAtMs > GO_QUOTA_MAX_AGE_MS) return unknown('usage-evidence-stale', fetchedAt);
  if (go.status !== 'live' && go.status !== 'rate-limited') return unknown(`usage-${go.status || 'unavailable'}`, fetchedAt);
  if (go.source !== 'live-api') return unknown(`usage-${go.status || 'unavailable'}`, fetchedAt);

  for (const windowId of ['h5', 'weekly', 'monthly'] as const) {
    const window = go.windows?.find((candidate: any) => candidate?.id === windowId);
    if (!window || typeof window.remainingPct !== 'number' || !Number.isFinite(window.remainingPct)) {
      return unknown(`usage-window-${windowId}-unknown`, fetchedAt);
    }
    if (window.status === 'rate-limited' || window.remainingPct <= 0) {
      return { state: 'exhausted', reason: `usage-window-${windowId}-exhausted`, checkedAt: fetchedAt };
    }
    if (window.remainingPct > 100) return unknown(`usage-window-${windowId}-invalid`, fetchedAt);
  }
  if (go.status === 'rate-limited') return { state: 'exhausted', reason: 'provider-reports-rate-limited', checkedAt: fetchedAt };

  return { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: fetchedAt };
}

export async function readGoQuotaAssessment(fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<GoQuotaAssessment> {
  const checkedAt = new Date(now).toISOString();
  try {
    const auth = resolveSubscriptionAuth().go;
    if (!auth.key) return { state: 'unknown', reason: 'usage-credential-missing', checkedAt: null };
    const response = await fetchImpl('https://opencode.ai/zen/go/v1/usage', {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: {
        Authorization: `Bearer ${auth.key}`,
        Accept: 'application/json',
        'User-Agent': 'olympus-subscriptions/1.0',
      },
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => null);
    if (response.status === 429) {
      return { state: 'exhausted', reason: 'provider-reports-rate-limited', checkedAt };
    }
    if (!response.ok) return { state: 'unknown', reason: `usage-http-${response.status}`, checkedAt };
    const parsed = parseGoUsageResponse(payload, Date.parse(checkedAt));
    return assessGoQuotaSnapshot({
      fetchedAt: checkedAt,
      go: { id: 'opencode-go', status: parsed.status, source: 'live-api', windows: parsed.windows },
    }, now);
  } catch {
    return { state: 'unknown', reason: 'usage-read-failed', checkedAt: null };
  }
}
