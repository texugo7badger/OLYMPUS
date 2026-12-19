/**
 * quota-stop.ts — shared, conservative provider-quota/429 detection.
 * Pure helpers used by the action route and transport boundaries so a quota
 * refusal parks with a named cause and never triggers retry or fallback.
 * License: AGPL-3.0-or-later.
 */
const QUOTA_REFUSAL_RE = /\b429\b|rate[- ]?limit(?:ed)?|too many requests|quota[- ]?(?:exceeded|exhausted|exceeded)|usage[- ]?limit|insufficient_quota|provider[._-]quota|payment required|\b402\b/i;

export function isProviderQuotaFailure(text: unknown): boolean {
  if (typeof text !== 'string' || !text) return false;
  return QUOTA_REFUSAL_RE.test(text);
}

export interface QuotaParkInfo {
  park: boolean;
  reason: string;
}

export function quotaParkInfo(text: unknown): QuotaParkInfo {
  if (!isProviderQuotaFailure(text)) return { park: false, reason: '' };
  const value = String(text);
  if (/\b402\b|payment required/i.test(value)) return { park: true, reason: 'quota-exhausted:provider-reports-payment-required' };
  if (/\b429\b|rate[- ]?limit|too many requests/i.test(value)) return { park: true, reason: 'quota-exhausted:provider-reports-rate-limited' };
  if (/usage[- ]?limit|quota/i.test(value)) return { park: true, reason: 'quota-exhausted:provider-reports-quota-exhausted' };
  return { park: true, reason: 'quota-exhausted:provider-refusal' };
}
