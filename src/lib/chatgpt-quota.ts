/**
 * Fresh, read-only ChatGPT Plus (Codex OAuth) quota evidence.
 *
 * Mirrors go-quota.ts: missing, stale, expired or non-positive evidence is
 * unknown/exhausted, never available. A quota stop parks the lane with a
 * named cause and never falls back to pay-as-you-go.
 *
 * License: AGPL-3.0-or-later.
 */
import { parseChatGptUsageResponse, resolveSubscriptionAuth } from './subscriptions';
import { assessChatGptBrowserUsage, readChatGptBrowserUsage } from './chatgpt-browser-usage';

export const CHATGPT_QUOTA_MAX_AGE_MS = 30_000;

export interface ChatGptQuotaAssessment {
  state: 'available' | 'exhausted' | 'unknown';
  reason: string;
  checkedAt: string | null;
}

export function assessChatGptQuotaSnapshot(snapshot: any, now = Date.now()): ChatGptQuotaAssessment {
  const unknown = (reason: string, checkedAt: string | null = null): ChatGptQuotaAssessment => ({ state: 'unknown', reason, checkedAt });
  const provider = snapshot?.providers?.find((item: any) => item?.id === 'chatgpt') ?? snapshot?.chatgpt ?? null;
  const fetchedAt = typeof snapshot?.fetchedAt === 'string'
    ? snapshot.fetchedAt
    : typeof provider?.fetchedAt === 'string' ? provider.fetchedAt : null;
  const fetchedAtMs = fetchedAt ? Date.parse(fetchedAt) : NaN;
  if (!provider || !Number.isFinite(fetchedAtMs)) return unknown('usage-evidence-missing', fetchedAt);
  if (fetchedAtMs > now || now - fetchedAtMs > CHATGPT_QUOTA_MAX_AGE_MS) return unknown('usage-evidence-stale', fetchedAt);
  if (provider.status === 'rate-limited') return { state: 'exhausted', reason: 'provider-reports-rate-limited', checkedAt: fetchedAt };
  if (provider.status !== 'live' || provider.source !== 'live-api') return unknown(`usage-${provider.status || 'unavailable'}`, fetchedAt);
  const windows = Array.isArray(provider.windows) ? provider.windows : [];
  if (!windows.length) return unknown('usage-windows-missing', fetchedAt);
  for (const window of windows) {
    if (!window || typeof window.remainingPct !== 'number' || !Number.isFinite(window.remainingPct)) {
      return unknown(`usage-window-${window?.id || 'unknown'}-unknown`, fetchedAt);
    }
    if (window.remainingPct <= 0) {
      return { state: 'exhausted', reason: `usage-window-${window.id}-exhausted`, checkedAt: fetchedAt };
    }
    if (window.remainingPct > 100) return unknown(`usage-window-${window.id}-invalid`, fetchedAt);
  }
  return { state: 'available', reason: 'fresh-live-windows-positive', checkedAt: fetchedAt };
}

export async function readChatGptQuotaAssessment(fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<ChatGptQuotaAssessment> {
  const checkedAt = new Date(now).toISOString();
  const browserFallback = (apiReason: string, apiCheckedAt: string | null): ChatGptQuotaAssessment => {
    const browser = assessChatGptBrowserUsage(readChatGptBrowserUsage(), now);
    if (browser.state !== 'unknown') {
      // The browser anchor is valid for 10 minutes, but the router's quota
      // evidence window is 30s. This assessment was read NOW from a fresh
      // anchor, so checkedAt is the probe instant (not the anchor timestamp).
      return { state: browser.state, reason: `${browser.reason} (api: ${apiReason})`, checkedAt };
    }
    return { state: 'unknown', reason: apiReason, checkedAt: apiCheckedAt };
  };
  try {
    const auth = resolveSubscriptionAuth().chatgpt;
    if (!auth.token) return browserFallback('usage-credential-missing', null);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${auth.token}`,
      Accept: 'application/json',
      'User-Agent': 'olympus-subscriptions/1.0',
    };
    if (auth.accountId) headers['chatgpt-account-id'] = auth.accountId;
    const response = await fetchImpl('https://chatgpt.com/backend-api/wham/usage', {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers,
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => null);
    if (response.status === 429) {
      return { state: 'exhausted', reason: 'provider-reports-rate-limited', checkedAt };
    }
    if (!response.ok) return browserFallback(`usage-http-${response.status}`, checkedAt);
    const parsed = parseChatGptUsageResponse(payload, Date.parse(checkedAt));
    const live = assessChatGptQuotaSnapshot({
      fetchedAt: checkedAt,
      chatgpt: { id: 'chatgpt', status: parsed.status, source: 'live-api', windows: parsed.windows },
    }, now);
    return live.state === 'unknown' ? browserFallback(live.reason, live.checkedAt) : live;
  } catch {
    return browserFallback('usage-read-failed', null);
  }
}
