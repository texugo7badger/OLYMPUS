/**
 * Pure evidence classification. Callers must authenticate the source and
 * bind its connection ID before supplying evidence; this function does not
 * authenticate producers, discover required windows, or authorize requests.
 */
export interface QuotaEvidenceInput {
  enabled: boolean;
  connectionId: string;
  evidence: {
    connectionId: string;
    source: string;
    observedAt: number;
    windows: Array<{ id: string; remainingPct: number; resetAt: number | null }>;
  } | null;
  requiredWindows: string[];
  now: number;
  maxAgeMs: number;
}

export function evaluateQuotaEvidence(input: QuotaEvidenceInput): { state: 'unknown' | 'positive' | 'exhausted' } {
  const unknown = { state: 'unknown' } as const;
  const { evidence, requiredWindows, now, maxAgeMs } = input;
  if (!input.enabled || !evidence || !input.connectionId ||
      evidence.connectionId !== input.connectionId || evidence.source !== 'provider' ||
      !Number.isFinite(now) || !Number.isFinite(evidence.observedAt) ||
      !Number.isFinite(maxAgeMs) || maxAgeMs <= 0 ||
      evidence.observedAt > now || now - evidence.observedAt > maxAgeMs ||
      !Array.isArray(requiredWindows) || requiredWindows.length === 0 ||
      requiredWindows.some((id) => typeof id !== 'string' || !id) ||
      new Set(requiredWindows).size !== requiredWindows.length ||
      !Array.isArray(evidence.windows)) return unknown;

  const seen = new Set<string>();
  for (const window of evidence.windows) {
    if (!window || typeof window.id !== 'string' || !window.id || seen.has(window.id) ||
        !Number.isFinite(window.remainingPct) || window.remainingPct < 0 || window.remainingPct > 100 ||
        typeof window.resetAt !== 'number' || !Number.isFinite(window.resetAt) || window.resetAt <= now) return unknown;
    seen.add(window.id);
  }
  if (requiredWindows.some((id) => !seen.has(id))) return unknown;
  return {
    state: evidence.windows.some((window) => window.remainingPct === 0) ? 'exhausted' : 'positive',
  };
}
